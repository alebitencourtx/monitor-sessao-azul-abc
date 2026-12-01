import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { THEATERS, TheaterConfig } from '../src/lib/catalog';
import {
  getSaoPauloDateWindow,
  IngressoDateEntry,
  IngressoGroupByDayPayload,
  LiveScheduleSnapshot,
  TheaterLiveSnapshot,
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
    description:
      'Catálogo confirmado dos 7 cinemas (Santo André e SBC), termos padrão e leitura de variáveis de ambiente.',
  },
  {
    relativePath: 'src/ingresso_api.py',
    language: 'python',
    description:
      'Cliente HTTP com requests.Session, User-Agent de navegador, retry exponencial e pausa entre chamadas.',
  },
  {
    relativePath: 'src/main.py',
    language: 'python',
    description:
      'Orquestrador em 2 etapas, janela America/Sao_Paulo, isolamento de falhas por unidade e formatação de relatório.',
  },
  {
    relativePath: 'src/notifier.py',
    language: 'python',
    description: 'Envio de relatório diário via e-mail SMTP com STARTTLS.',
  },
  {
    relativePath: 'tests/test_filter.py',
    language: 'python',
    description:
      'Testes unitários validando normalização, fuso horário BRT, filtro VIP e payloads reais da seção 5.',
  },
  {
    relativePath: '.github/workflows/monitor.yml',
    language: 'yaml',
    description:
      'Workflow do GitHub Actions agendado para 11h07 BRT (cron 7 14 * * *) com inputs de POC via workflow_dispatch.',
  },
  {
    relativePath: 'requirements.txt',
    language: 'text',
    description: 'Dependências enxutas de produção (requests e tzdata).',
  },
  {
    relativePath: 'README.md',
    language: 'markdown',
    description:
      'Guia rápido de execução local, POCs (VIP e Macro XE) e configuração de Secrets SMTP no GitHub Actions.',
  },
] as const;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJson<T>(url: string): Promise<{ status: number; data?: T; error?: string }> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(url, { headers: BROWSER_HEADERS, signal: controller.signal });
      clearTimeout(timer);
      if (res.status === 200) {
        return { status: 200, data: (await res.json()) as T };
      }
      if (res.status >= 400 && res.status < 500) {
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
      if (attempt === 2) {
        return { status: res.status, error: `HTTP ${res.status}` };
      }
    } catch (err: unknown) {
      clearTimeout(timer);
      if (attempt === 2) {
        return {
          status: 0,
          error: err instanceof Error ? err.message : 'Erro de rede',
        };
      }
    }
    await sleep(400 * attempt);
  }
  return { status: 0, error: 'Falha desconhecida' };
}

function compactDayPayload(raw: IngressoGroupByDayPayload): IngressoGroupByDayPayload {
  return {
    date: raw.date,
    dateFormatted: raw.dateFormatted,
    dayOfWeek: raw.dayOfWeek,
    isToday: raw.isToday,
    movies: (raw.movies || []).map((movie) => ({
      id: movie.id,
      title: movie.title,
      sessionTypes: (movie.sessionTypes || []).map((group) => ({
        type: group.type,
        sessions: (group.sessions || []).map((s) => ({
          id: s.id,
          price: s.price,
          room: s.room,
          type: s.type,
          time: s.time,
          siteURL: s.siteURL,
        })),
      })),
    })),
  };
}

async function captureTheaterFullSchedule(
  theater: TheaterConfig,
  windowStart: string,
  windowEnd: string,
  partnership: 'home' | 'ingresso.com',
  index: number
): Promise<TheaterLiveSnapshot> {
  const startedAt = Date.now();
  if (index > 0) await sleep(220);

  const datesUrl = `${INGRESSO_BASE_URL}/sessions/city/${theater.cityId}/theater/${theater.theaterId}/dates/partnership/${partnership}`;
  const datesResp = await fetchJson<unknown>(datesUrl);
  if (datesResp.status !== 200) {
    return {
      theaterId: theater.theaterId,
      status: 'error',
      httpStatus: datesResp.status || null,
      errorMessage: datesResp.error || 'Falha ao consultar datas',
      isWafBlocked: datesResp.status === 403 || datesResp.status === 429,
      latencyMs: Date.now() - startedAt,
      dates: [],
      daysByDate: {},
    };
  }

  const rawDates = Array.isArray(datesResp.data) ? (datesResp.data as IngressoDateEntry[]) : [];
  const datesInWindow: IngressoDateEntry[] = rawDates
    .filter(
      (entry) =>
        typeof entry.date === 'string' &&
        entry.date >= windowStart &&
        entry.date <= windowEnd
    )
    .map((entry) => ({
      date: entry.date,
      dateFormatted: entry.dateFormatted,
      dayOfWeek: entry.dayOfWeek,
      isToday: entry.isToday,
      sessionTypes: Array.isArray(entry.sessionTypes) ? entry.sessionTypes : [],
    }));

  const daysByDate: Record<string, IngressoGroupByDayPayload> = {};
  for (const entry of datesInWindow) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.date)) continue;
    await sleep(180);
    const detailUrl = `${INGRESSO_BASE_URL}/sessions/city/${theater.cityId}/theater/${theater.theaterId}/partnership/${partnership}/groupBy/sessionType?date=${encodeURIComponent(entry.date)}`;
    const detailResp = await fetchJson<unknown>(detailUrl);
    if (detailResp.status !== 200) continue;

    const raw = detailResp.data;
    const dayPayload: IngressoGroupByDayPayload = Array.isArray(raw)
      ? ((raw[0] as IngressoGroupByDayPayload) ?? { date: entry.date, movies: [] })
      : raw && typeof raw === 'object'
        ? (raw as IngressoGroupByDayPayload)
        : { date: entry.date, movies: [] };

    daysByDate[entry.date] = compactDayPayload(dayPayload);
  }

  return {
    theaterId: theater.theaterId,
    status: 'ok',
    httpStatus: 200,
    errorMessage: null,
    isWafBlocked: false,
    latencyMs: Date.now() - startedAt,
    dates: datesInWindow,
    daysByDate,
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
    JSON.stringify({ files: pythonFiles }),
    'utf8'
  );

  // 2. Capture full 15-day real schedule across all 7 cinemas so GitHub Pages can dynamically filter ANY term (azul, vip, macro xe, xd, etc.)
  const partnership = process.env.PARTNERSHIP === 'ingresso.com' ? 'ingresso.com' : 'home';
  const now = new Date();
  const { startDate, endDate, executedAtBrt } = getSaoPauloDateWindow(14, now);

  const theaters: TheaterLiveSnapshot[] = [];
  for (let i = 0; i < THEATERS.length; i++) {
    theaters.push(await captureTheaterFullSchedule(THEATERS[i], startDate, endDate, partnership, i));
  }

  const snapshot: LiveScheduleSnapshot = {
    capturedAtIso: now.toISOString(),
    capturedAtBrt: executedAtBrt,
    windowStart: startDate,
    windowEnd: endDate,
    theaters,
  };

  const outPath = path.join(PUBLIC_DATA_DIR, 'live-schedule.json');
  const jsonText = JSON.stringify(snapshot);
  await fs.writeFile(outPath, jsonText, 'utf8');

  const okCount = theaters.filter((t) => t.status === 'ok').length;
  const totalDays = theaters.reduce((acc, t) => acc + Object.keys(t.daysByDate).length, 0);
  console.log(
    `Live schedule snapshot generated: ${okCount}/${theaters.length} theaters OK, ${totalDays} theater-days cached (${Math.round(jsonText.length / 1024)} KB).`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
