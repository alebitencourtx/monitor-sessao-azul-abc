import 'dotenv/config';
import express, { Request, Response } from 'express';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { Partnership, THEATERS, TheaterConfig } from './src/lib/catalog';
import { getFixtureDatesForTheater, getFixtureDayPayload } from './src/lib/fixtures';
import {
  clampDaysAhead,
  extractMatchingSessions,
  formatEmailReport,
  getSaoPauloDateWindow,
  IngressoDateEntry,
  IngressoGroupByDayPayload,
  parseFilterTerms,
  ScanConfig,
  ScanReport,
  SourceMode,
  TheaterScanResult,
  triageTheaterDates,
  validatePartnership,
} from './src/lib/monitorEngine';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const INGRESSO_BASE_URL = 'https://api-content.ingresso.com/v0';
const REQUEST_TIMEOUT_MS = 15000;
const POLITENESS_PAUSE_MS = 320;
const MAX_RETRIES = 2;

const BROWSER_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
  Origin: 'https://www.ingresso.com',
  Referer: 'https://www.ingresso.com/',
};

const VALID_SOURCE_MODES = new Set<SourceMode>([
  'live',
  'fixture',
  'fixture_empty',
  'fixture_waf',
]);

interface PythonFileManifestItem {
  relativePath: string;
  language: 'python' | 'yaml' | 'text' | 'markdown';
  description: string;
}

const PYTHON_FILE_MANIFEST: readonly PythonFileManifestItem[] = [
  {
    relativePath: 'src/config.py',
    language: 'python',
    description: 'Catálogo confirmado dos 7 cinemas (Santo André e SBC), termos padrão e leitura de variáveis de ambiente.',
  },
  {
    relativePath: 'src/ingresso_api.py',
    language: 'python',
    description: 'Cliente HTTP com requests.Session, User-Agent de navegador, retry exponencial e pausa entre chamadas.',
  },
  {
    relativePath: 'src/main.py',
    language: 'python',
    description: 'Orquestrador em 2 etapas, janela America/Sao_Paulo, isolamento de falhas por unidade e formatação de relatório.',
  },
  {
    relativePath: 'src/notifier.py',
    language: 'python',
    description: 'Envio de relatório diário via e-mail SMTP com STARTTLS.',
  },
  {
    relativePath: 'tests/test_filter.py',
    language: 'python',
    description: 'Testes unitários validando normalização, fuso horário BRT, filtro VIP e payloads reais da seção 5.',
  },
  {
    relativePath: '.github/workflows/monitor.yml',
    language: 'yaml',
    description: 'Workflow do GitHub Actions agendado para 11h07 BRT (cron 7 14 * * *) com inputs de POC via workflow_dispatch.',
  },
  {
    relativePath: 'requirements.txt',
    language: 'text',
    description: 'Dependências enxutas de produção (requests e tzdata).',
  },
  {
    relativePath: 'README.md',
    language: 'markdown',
    description: 'Guia rápido de execução local, POCs (VIP e Macro XE) e configuração de Secrets no GitHub Actions.',
  },
] as const;

class UpstreamHttpError extends Error {
  statusCode: number | null;
  isWafBlocked: boolean;

  constructor(message: string, statusCode: number | null) {
    super(message);
    this.statusCode = statusCode;
    this.isWafBlocked = statusCode === 403 || statusCode === 429;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchIngressoJson<T>(url: string): Promise<T> {
  let lastError: UpstreamHttpError | null = null;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: BROWSER_HEADERS,
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (response.status === 200) {
        return (await response.json()) as T;
      }

      if (response.status >= 400 && response.status < 500) {
        throw new UpstreamHttpError(
          response.status === 403
            ? 'HTTP 403 Forbidden — possível bloqueio WAF/Cloudflare'
            : response.status === 429
              ? 'HTTP 429 Too Many Requests — limite de taxa excedido'
              : `HTTP ${response.status} ${response.statusText}`,
          response.status
        );
      }

      lastError = new UpstreamHttpError(
        `HTTP ${response.status} (tentativa ${attempt}/${MAX_RETRIES})`,
        response.status
      );
    } catch (err: unknown) {
      clearTimeout(timer);
      if (err instanceof UpstreamHttpError) {
        if (err.statusCode && err.statusCode >= 400 && err.statusCode < 500) {
          throw err;
        }
        lastError = err;
      } else {
        const message =
          err instanceof Error && err.name === 'AbortError'
            ? `Timeout de ${REQUEST_TIMEOUT_MS / 1000}s excedido`
            : err instanceof Error
              ? err.message
              : 'Erro de rede ao consultar Ingresso.com';
        lastError = new UpstreamHttpError(message, null);
      }
    }

    if (attempt < MAX_RETRIES) {
      await sleep(500 * attempt);
    }
  }

  throw lastError ?? new UpstreamHttpError('Falha desconhecida na API do Ingresso.com', null);
}

async function scanSingleTheater(
  theater: TheaterConfig,
  config: ScanConfig,
  windowStart: string,
  windowEnd: string,
  windowDates: readonly string[],
  requestIndex: number
): Promise<TheaterScanResult> {
  const startedAt = Date.now();
  const isFixture = config.sourceMode !== 'live';

  try {
    let datesPayload: IngressoDateEntry[];

    if (isFixture) {
      const fixtureResp = getFixtureDatesForTheater(theater, windowDates, config.sourceMode);
      if (fixtureResp.httpStatus !== 200 || !fixtureResp.data) {
        throw new UpstreamHttpError(
          fixtureResp.errorMessage || `HTTP ${fixtureResp.httpStatus}`,
          fixtureResp.httpStatus
        );
      }
      datesPayload = fixtureResp.data;
    } else {
      if (requestIndex > 0) {
        await sleep(POLITENESS_PAUSE_MS);
      }
      const datesUrl = `${INGRESSO_BASE_URL}/sessions/city/${theater.cityId}/theater/${theater.theaterId}/dates/partnership/${config.partnership}`;
      const raw = await fetchIngressoJson<unknown>(datesUrl);
      datesPayload = Array.isArray(raw) ? (raw as IngressoDateEntry[]) : [];
    }

    const triage = triageTheaterDates(datesPayload, {
      startDate: windowStart,
      endDate: windowEnd,
      normalizedTerms: config.filterTerms,
      flagUnknownTypes: config.flagUnknownTypes,
      deepScanTitles: config.deepScanTitles,
    });

    const matchedSessions = [];
    let stage2CallsCount = 0;

    for (const dateEntry of triage.flaggedDates) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateEntry.date)) continue;
      stage2CallsCount += 1;

      let dayPayload: IngressoGroupByDayPayload;
      if (isFixture) {
        dayPayload = getFixtureDayPayload(
          theater,
          dateEntry.date,
          config.partnership,
          windowDates,
          config.sourceMode
        );
      } else {
        await sleep(POLITENESS_PAUSE_MS);
        const detailUrl = `${INGRESSO_BASE_URL}/sessions/city/${theater.cityId}/theater/${theater.theaterId}/partnership/${config.partnership}/groupBy/sessionType?date=${encodeURIComponent(dateEntry.date)}`;
        const rawDetail = await fetchIngressoJson<unknown>(detailUrl);
        if (Array.isArray(rawDetail)) {
          dayPayload = (rawDetail[0] as IngressoGroupByDayPayload) ?? {
            date: dateEntry.date,
            movies: [],
          };
        } else if (rawDetail && typeof rawDetail === 'object') {
          dayPayload = rawDetail as IngressoGroupByDayPayload;
        } else {
          dayPayload = { date: dateEntry.date, movies: [] };
        }
      }

      const dayMatches = extractMatchingSessions(theater, dayPayload, {
        normalizedTerms: config.filterTerms,
        flagUnknownTypes: config.flagUnknownTypes,
        deepScanTitles: config.deepScanTitles,
      });
      matchedSessions.push(...dayMatches);
    }

    matchedSessions.sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return a.time.localeCompare(b.time);
    });

    return {
      theater,
      status: 'ok',
      httpStatus: 200,
      errorMessage: null,
      isWafBlocked: false,
      datesCheckedCount: triage.datesInWindow.length,
      flaggedDatesCount: triage.flaggedDates.length,
      stage2CallsCount,
      seenSessionTypes: triage.seenSessionTypes,
      unknownSessionTypes: triage.unknownSessionTypes,
      matchedSessions,
      latencyMs: Date.now() - startedAt,
    };
  } catch (err: unknown) {
    const upstreamErr = err instanceof UpstreamHttpError ? err : null;
    return {
      theater,
      status: 'error',
      httpStatus: upstreamErr?.statusCode ?? null,
      errorMessage: upstreamErr?.message ?? (err instanceof Error ? err.message : 'Erro desconhecido'),
      isWafBlocked: upstreamErr?.isWafBlocked ?? false,
      datesCheckedCount: 0,
      flaggedDatesCount: 0,
      stage2CallsCount: 0,
      seenSessionTypes: [],
      unknownSessionTypes: [],
      matchedSessions: [],
      latencyMs: Date.now() - startedAt,
    };
  }
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/config/status', (_req: Request, res: Response) => {
    const smtpConfigured = Boolean(
      process.env.SMTP_HOST?.trim() &&
        process.env.SMTP_USER?.trim() &&
        process.env.SMTP_PASSWORD?.trim() &&
        process.env.SMTP_TO?.trim()
    );
    res.json({
      smtpConfigured,
      defaultPartnership: validatePartnership(process.env.PARTNERSHIP),
      defaultDaysAhead: clampDaysAhead(process.env.DAYS_AHEAD ?? 10),
      theatersCount: THEATERS.length,
    });
  });

  app.post('/api/scan', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;

    const rawTerms =
      typeof body.filterTerms === 'string' || Array.isArray(body.filterTerms)
        ? body.filterTerms
        : undefined;
    const filterTerms = parseFilterTerms(rawTerms);
    if (filterTerms.length === 0) {
      res.status(400).json({ error: 'Informe ao menos um termo em FILTER_TERMS.' });
      return;
    }

    const sourceMode: SourceMode =
      typeof body.sourceMode === 'string' && VALID_SOURCE_MODES.has(body.sourceMode as SourceMode)
        ? (body.sourceMode as SourceMode)
        : 'live';

    const config: ScanConfig = {
      filterTerms,
      daysAhead: clampDaysAhead(body.daysAhead ?? 10),
      partnership: validatePartnership(body.partnership) as Partnership,
      flagUnknownTypes: body.flagUnknownTypes !== false,
      deepScanTitles: body.deepScanTitles === true,
      notifyAlways: body.notifyAlways !== false,
      sourceMode,
    };

    const now = new Date();
    const { startDate, endDate, dates, executedAtBrt } = getSaoPauloDateWindow(
      config.daysAhead,
      now
    );

    const theaters: TheaterScanResult[] = [];
    for (let i = 0; i < THEATERS.length; i++) {
      const theaterResult = await scanSingleTheater(
        THEATERS[i],
        config,
        startDate,
        endDate,
        dates,
        i
      );
      theaters.push(theaterResult);
    }

    const formatted = formatEmailReport(
      {
        executedAtBrt,
        windowStart: startDate,
        windowEnd: endDate,
        config,
      },
      theaters
    );

    const report: ScanReport = {
      executedAtIso: now.toISOString(),
      executedAtBrt,
      windowStart: startDate,
      windowEnd: endDate,
      config,
      theaters,
      totalMatchedSessions: theaters.reduce((acc, t) => acc + t.matchedSessions.length, 0),
      totalErrors: theaters.filter((t) => t.status === 'error').length,
      totalStage1Calls: THEATERS.length,
      totalStage2Calls: theaters.reduce((acc, t) => acc + t.stage2CallsCount, 0),
      ...formatted,
    };

    res.json(report);
  });

  app.get('/api/python-files', async (_req: Request, res: Response) => {
    const pythonRoot = path.resolve(__dirname, 'python-monitor');
    const files = [];

    for (const item of PYTHON_FILE_MANIFEST) {
      const resolved = path.resolve(pythonRoot, item.relativePath);
      if (!resolved.startsWith(pythonRoot + path.sep)) {
        continue;
      }
      try {
        const content = await fs.readFile(resolved, 'utf8');
        files.push({
          path: item.relativePath,
          language: item.language,
          description: item.description,
          content,
        });
      } catch {
        // Ignore missing optional file
      }
    }

    res.json({ files });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Monitor de Sessões Azuis rodando em http://0.0.0.0:${port}`);
  });
}

createApp().catch((err) => {
  console.error('Erro ao iniciar o servidor:', err);
  process.exit(1);
});
