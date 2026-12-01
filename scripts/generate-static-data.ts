import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { DEFAULT_FILTER_TERMS, THEATERS, TheaterConfig } from '../src/lib/catalog';
import {
  extractMatchingSessions,
  formatEmailReport,
  getSaoPauloDateWindow,
  IngressoDateEntry,
  IngressoGroupByDayPayload,
  parseFilterTerms,
  ScanConfig,
  ScanReport,
  TheaterScanResult,
  triageTheaterDates,
} from '../src/lib/monitorEngine';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DATA_DIR = path.join(ROOT_DIR, 'public', 'data');
const PYTHON_ROOT = path.join(ROOT_DIR, 'python-monitor');

const INGRESSO_BASE_URL = 'https://api-content.ingresso.com/v0';
const BROWSER_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
  Origin: 'https://www.ingresso.com',
  Referer: 'https://www.ingresso.com/',
};

const PYTHON_FILE_MANIFEST = [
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
    description: 'Guia rápido de execução local, POCs (VIP e Macro XE) e configuração de Secrets SMTP no GitHub Actions.',
  },
] as const;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJson<T>(url: string): Promise<{ status: number; data?: T; error?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, { headers: BROWSER_HEADERS, signal: controller.signal });
    clearTimeout(timer);
    if (res.status !== 200) {
      return {
        status: res.status,
        error:
          res.status === 403
            ? 'HTTP 403 Forbidden — possível bloqueio WAF/Cloudflare'
            : res.status === 429
              ? 'HTTP 429 Too Many Requests'
              : `HTTP ${res.status}`,
      };
    }
    return { status: 200, data: (await res.json()) as T };
  } catch (err: unknown) {
    clearTimeout(timer);
    return {
      status: 0,
      error: err instanceof Error ? err.message : 'Erro de rede',
    };
  }
}

async function scanTheaterLive(
  theater: TheaterConfig,
  config: ScanConfig,
  windowStart: string,
  windowEnd: string,
  index: number
): Promise<TheaterScanResult> {
  const startedAt = Date.now();
  if (index > 0) await sleep(320);

  const datesUrl = `${INGRESSO_BASE_URL}/sessions/city/${theater.cityId}/theater/${theater.theaterId}/dates/partnership/${config.partnership}`;
  const datesResp = await fetchJson<unknown>(datesUrl);
  if (datesResp.status !== 200) {
    return {
      theater,
      status: 'error',
      httpStatus: datesResp.status || null,
      errorMessage: datesResp.error || 'Falha ao consultar datas',
      isWafBlocked: datesResp.status === 403 || datesResp.status === 429,
      datesCheckedCount: 0,
      flaggedDatesCount: 0,
      stage2CallsCount: 0,
      seenSessionTypes: [],
      unknownSessionTypes: [],
      matchedSessions: [],
      latencyMs: Date.now() - startedAt,
    };
  }

  const datesPayload = Array.isArray(datesResp.data) ? (datesResp.data as IngressoDateEntry[]) : [];
  const triage = triageTheaterDates(datesPayload, {
    startDate: windowStart,
    endDate: windowEnd,
    normalizedTerms: config.filterTerms,
    flagUnknownTypes: config.flagUnknownTypes,
    deepScanTitles: config.deepScanTitles,
  });

  const matchedSessions = [];
  let stage2CallsCount = 0;

  for (const entry of triage.flaggedDates) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.date)) continue;
    stage2CallsCount += 1;
    await sleep(320);
    const detailUrl = `${INGRESSO_BASE_URL}/sessions/city/${theater.cityId}/theater/${theater.theaterId}/partnership/${config.partnership}/groupBy/sessionType?date=${encodeURIComponent(entry.date)}`;
    const detailResp = await fetchJson<unknown>(detailUrl);
    if (detailResp.status !== 200) continue;

    const raw = detailResp.data;
    const dayPayload: IngressoGroupByDayPayload = Array.isArray(raw)
      ? ((raw[0] as IngressoGroupByDayPayload) ?? { date: entry.date, movies: [] })
      : raw && typeof raw === 'object'
        ? (raw as IngressoGroupByDayPayload)
        : { date: entry.date, movies: [] };

    matchedSessions.push(
      ...extractMatchingSessions(theater, dayPayload, {
        normalizedTerms: config.filterTerms,
        flagUnknownTypes: config.flagUnknownTypes,
        deepScanTitles: config.deepScanTitles,
      })
    );
  }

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
}

async function main() {
  await fs.mkdir(PUBLIC_DATA_DIR, { recursive: true });

  // 1. Export static python-files.json for GitHub Pages
  const pythonFiles = [];
  for (const item of PYTHON_FILE_MANIFEST) {
    const resolved = path.resolve(PYTHON_ROOT, item.relativePath);
    if (!resolved.startsWith(PYTHON_ROOT + path.sep)) continue;
    const content = await fs.readFile(resolved, 'utf8');
    pythonFiles.push({
      path: item.relativePath,
      language: item.language,
      description: item.description,
      content,
    });
  }
  await fs.writeFile(
    path.join(PUBLIC_DATA_DIR, 'python-files.json'),
    JSON.stringify({ files: pythonFiles }, null, 2),
    'utf8'
  );

  // 2. Run live 2-stage scan for GitHub Pages snapshot
  const filterTerms = parseFilterTerms(process.env.FILTER_TERMS || DEFAULT_FILTER_TERMS);
  const daysAhead = Number(process.env.DAYS_AHEAD ?? 10);
  const partnership = process.env.PARTNERSHIP === 'ingresso.com' ? 'ingresso.com' : 'home';

  const config: ScanConfig = {
    filterTerms,
    daysAhead: Number.isFinite(daysAhead) ? Math.max(0, Math.min(15, daysAhead)) : 10,
    partnership,
    flagUnknownTypes: process.env.FLAG_UNKNOWN_TYPES !== 'false',
    deepScanTitles: process.env.DEEP_SCAN_TITLES === 'true',
    notifyAlways: true,
    sourceMode: 'live',
  };

  const now = new Date();
  const { startDate, endDate, executedAtBrt } = getSaoPauloDateWindow(config.daysAhead, now);

  const theaters: TheaterScanResult[] = [];
  for (let i = 0; i < THEATERS.length; i++) {
    theaters.push(await scanTheaterLive(THEATERS[i], config, startDate, endDate, i));
  }

  const formatted = formatEmailReport(
    { executedAtBrt, windowStart: startDate, windowEnd: endDate, config },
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

  await fs.writeFile(
    path.join(PUBLIC_DATA_DIR, 'latest-scan.json'),
    JSON.stringify(report, null, 2),
    'utf8'
  );

  console.log(
    `Static data generated: ${report.theaters.length - report.totalErrors}/${report.theaters.length} theaters OK, ${report.totalMatchedSessions} matched sessions.`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
