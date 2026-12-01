import {
  ALLOWED_PARTNERSHIPS,
  DEFAULT_FILTER_TERMS,
  Partnership,
  STANDARD_SESSION_TYPES,
  TheaterConfig,
} from './catalog';

export interface IngressoDateEntry {
  date: string;
  dateFormatted?: string;
  dayOfWeek?: string;
  isToday?: boolean;
  sessionTypes?: string[];
}

export interface IngressoSessionTypeDetail {
  id?: number;
  name?: string;
  alias?: string;
  display?: boolean;
}

export interface IngressoSessionItem {
  id?: string;
  price?: number | null;
  room?: string;
  type?: string[];
  types?: IngressoSessionTypeDetail[];
  date?: { localDate?: string };
  time?: string;
  siteURL?: string;
  hasSeatSelection?: boolean;
}

export interface IngressoMovieSessionGroup {
  type?: string[];
  sessions?: IngressoSessionItem[];
}

export interface IngressoMovieEntry {
  id?: string;
  title?: string;
  sessionTypes?: IngressoMovieSessionGroup[];
}

export interface IngressoGroupByDayPayload {
  date: string;
  dateFormatted?: string;
  dayOfWeek?: string;
  isToday?: boolean;
  movies?: IngressoMovieEntry[];
}

export interface MatchedSession {
  sessionId: string;
  date: string;
  dateFormatted: string;
  dayOfWeek: string;
  time: string;
  movieTitle: string;
  theaterName: string;
  theaterId: number;
  city: TheaterConfig['city'];
  cityId: number;
  chain: TheaterConfig['chain'];
  sessionTypes: string[];
  room: string;
  price: number | null;
  siteURL: string | null;
  matchedTerms: string[];
  unknownTypes: string[];
  matchSource: 'sessionType' | 'unknownType' | 'movieTitle';
}

export interface TheaterScanResult {
  theater: TheaterConfig;
  status: 'ok' | 'error';
  httpStatus: number | null;
  errorMessage: string | null;
  isWafBlocked: boolean;
  datesCheckedCount: number;
  flaggedDatesCount: number;
  stage2CallsCount: number;
  seenSessionTypes: string[];
  unknownSessionTypes: string[];
  matchedSessions: MatchedSession[];
  latencyMs: number;
}

export type SourceMode = 'live' | 'fixture' | 'fixture_empty' | 'fixture_waf';

export interface ScanConfig {
  filterTerms: string[];
  daysAhead: number;
  partnership: Partnership;
  flagUnknownTypes: boolean;
  deepScanTitles: boolean;
  notifyAlways: boolean;
  sourceMode: SourceMode;
}

export interface ScanReport {
  executedAtIso: string;
  executedAtBrt: string;
  windowStart: string;
  windowEnd: string;
  config: ScanConfig;
  theaters: TheaterScanResult[];
  totalMatchedSessions: number;
  totalErrors: number;
  totalStage1Calls: number;
  totalStage2Calls: number;
  emailSubject: string;
  emailBody: string;
}

const STANDARD_SET = new Set<string>(STANDARD_SESSION_TYPES.map((t) => normalizeText(t)));

export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseFilterTerms(raw: string | readonly string[] | undefined): string[] {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(',')
      : [...DEFAULT_FILTER_TERMS];
  const cleaned = list
    .map((item) => normalizeText(String(item)))
    .filter((item) => item.length > 0);
  return Array.from(new Set(cleaned));
}

export function validatePartnership(raw: unknown): Partnership {
  if (typeof raw === 'string' && (ALLOWED_PARTNERSHIPS as readonly string[]).includes(raw)) {
    return raw as Partnership;
  }
  return 'home';
}

export function clampDaysAhead(raw: unknown): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return 10;
  return Math.max(0, Math.min(15, Math.floor(parsed)));
}

export function formatIsoDateBr(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}`;
}

export function formatIsoDateFullBr(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function getSaoPauloDateWindow(
  daysAhead: number,
  referenceDate: Date = new Date()
): { startDate: string; endDate: string; dates: string[]; executedAtBrt: string } {
  const safeDays = clampDaysAhead(daysAhead);
  const dateFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const startDate = dateFmt.format(referenceDate);

  const [y, m, d] = startDate.split('-').map(Number);
  const dates: string[] = [];
  for (let offset = 0; offset <= safeDays; offset++) {
    const dt = new Date(Date.UTC(y, m - 1, d + offset));
    const yy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    dates.push(`${yy}-${mm}-${dd}`);
  }

  const timeFmt = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  return {
    startDate: dates[0],
    endDate: dates[dates.length - 1],
    dates,
    executedAtBrt: `${timeFmt.format(referenceDate)} BRT`,
  };
}

export function isUnknownSessionType(sessionType: string): boolean {
  const norm = normalizeText(sessionType);
  if (!norm) return false;
  return !STANDARD_SET.has(norm);
}

export function matchesFilterTerms(text: string, normalizedTerms: readonly string[]): string[] {
  const norm = normalizeText(text);
  if (!norm) return [];
  const hits: string[] = [];
  for (const term of normalizedTerms) {
    if (!term) continue;
    // Short acronyms like "tea" should match whole word boundaries to avoid false positives like "teatro"
    if (term.length <= 3 && /^[a-z0-9]+$/.test(term)) {
      const regex = new RegExp(`(^|[^a-z0-9])${term}([^a-z0-9]|$)`, 'i');
      if (regex.test(norm)) {
        hits.push(term);
      }
    } else if (norm.includes(term)) {
      hits.push(term);
    }
  }
  return hits;
}

export function sanitizeCheckoutUrl(rawUrl: string | undefined | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export interface TriageResult {
  datesInWindow: IngressoDateEntry[];
  flaggedDates: IngressoDateEntry[];
  seenSessionTypes: string[];
  unknownSessionTypes: string[];
}

export function triageTheaterDates(
  datesPayload: readonly IngressoDateEntry[],
  options: {
    startDate: string;
    endDate: string;
    normalizedTerms: readonly string[];
    flagUnknownTypes: boolean;
    deepScanTitles: boolean;
  }
): TriageResult {
  const datesInWindow = datesPayload.filter(
    (entry) =>
      typeof entry.date === 'string' &&
      entry.date >= options.startDate &&
      entry.date <= options.endDate
  );

  const seenMap = new Map<string, string>();
  const unknownMap = new Map<string, string>();
  const flaggedDates: IngressoDateEntry[] = [];

  for (const entry of datesInWindow) {
    const types = Array.isArray(entry.sessionTypes) ? entry.sessionTypes : [];
    let shouldFetchDetail = options.deepScanTitles;

    for (const rawType of types) {
      if (typeof rawType !== 'string' || !rawType.trim()) continue;
      const norm = normalizeText(rawType);
      if (!seenMap.has(norm)) {
        seenMap.set(norm, rawType.trim());
      }

      const termHits = matchesFilterTerms(rawType, options.normalizedTerms);
      if (termHits.length > 0) {
        shouldFetchDetail = true;
      }

      if (isUnknownSessionType(rawType)) {
        if (!unknownMap.has(norm)) {
          unknownMap.set(norm, rawType.trim());
        }
        if (options.flagUnknownTypes) {
          shouldFetchDetail = true;
        }
      }
    }

    if (shouldFetchDetail) {
      flaggedDates.push(entry);
    }
  }

  return {
    datesInWindow,
    flaggedDates,
    seenSessionTypes: Array.from(seenMap.values()).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    unknownSessionTypes: Array.from(unknownMap.values()).sort((a, b) => a.localeCompare(b, 'pt-BR')),
  };
}

export function extractMatchingSessions(
  theater: TheaterConfig,
  dayPayload: IngressoGroupByDayPayload,
  options: {
    normalizedTerms: readonly string[];
    flagUnknownTypes: boolean;
    deepScanTitles: boolean;
  }
): MatchedSession[] {
  const results: MatchedSession[] = [];
  const seenSessionIds = new Set<string>();
  const movies = Array.isArray(dayPayload.movies) ? dayPayload.movies : [];

  for (const movie of movies) {
    const movieTitle = movie.title?.trim() || 'Filme sem título';
    const titleTermHits = options.deepScanTitles
      ? matchesFilterTerms(movieTitle, options.normalizedTerms)
      : [];

    const groups = Array.isArray(movie.sessionTypes) ? movie.sessionTypes : [];
    for (const group of groups) {
      const groupTypes = Array.isArray(group.type) ? group.type : [];
      const sessions = Array.isArray(group.sessions) ? group.sessions : [];

      for (const session of sessions) {
        const sessionTypesList = Array.from(
          new Set([
            ...groupTypes,
            ...(Array.isArray(session.type) ? session.type : []),
            ...(Array.isArray(session.types)
              ? session.types.map((t) => t.name || '').filter(Boolean)
              : []),
          ])
        );

        const typeTermHits = new Set<string>();
        const unknownHits = new Set<string>();

        for (const label of sessionTypesList) {
          for (const hit of matchesFilterTerms(label, options.normalizedTerms)) {
            typeTermHits.add(hit);
          }
          if (options.flagUnknownTypes && isUnknownSessionType(label)) {
            unknownHits.add(label);
          }
        }

        const matchedTerms = Array.from(new Set([...typeTermHits, ...titleTermHits]));
        const unknownTypes = Array.from(unknownHits);

        if (matchedTerms.length === 0 && unknownTypes.length === 0) {
          continue;
        }

        const matchSource: MatchedSession['matchSource'] =
          typeTermHits.size > 0
            ? 'sessionType'
            : unknownTypes.length > 0
              ? 'unknownType'
              : 'movieTitle';

        const dedupeKey =
          session.id ||
          `${theater.theaterId}-${dayPayload.date}-${session.time || ''}-${session.room || ''}-${movieTitle}`;
        if (seenSessionIds.has(dedupeKey)) {
          continue;
        }
        seenSessionIds.add(dedupeKey);

        results.push({
          sessionId: session.id || dedupeKey,
          date: dayPayload.date,
          dateFormatted: dayPayload.dateFormatted || formatIsoDateBr(dayPayload.date),
          dayOfWeek: dayPayload.dayOfWeek || '',
          time: session.time || '--:--',
          movieTitle,
          theaterName: theater.name,
          theaterId: theater.theaterId,
          city: theater.city,
          cityId: theater.cityId,
          chain: theater.chain,
          sessionTypes: sessionTypesList,
          room: session.room || 'Sala não informada',
          price: typeof session.price === 'number' && Number.isFinite(session.price) ? session.price : null,
          siteURL: sanitizeCheckoutUrl(session.siteURL),
          matchedTerms,
          unknownTypes,
          matchSource,
        });
      }
    }
  }

  return results.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.time !== b.time) return a.time.localeCompare(b.time);
    return a.theaterName.localeCompare(b.theaterName, 'pt-BR');
  });
}

export function formatCurrencyBrl(price: number | null): string {
  if (price === null || !Number.isFinite(price)) return 'N/D';
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(price);
}

export function sortMatchedSessionsChronologically(
  sessions: readonly MatchedSession[]
): MatchedSession[] {
  return [...sessions].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.time !== b.time) return a.time.localeCompare(b.time);
    return a.theaterName.localeCompare(b.theaterName, 'pt-BR');
  });
}

export function formatEmailReport(
  meta: {
    executedAtBrt: string;
    windowStart: string;
    windowEnd: string;
    config: ScanConfig;
  },
  theaters: readonly TheaterScanResult[]
): { emailSubject: string; emailBody: string } {
  const allMatches = sortMatchedSessionsChronologically(
    theaters.flatMap((t) => t.matchedSessions)
  );
  const failedTheaters = theaters.filter((t) => t.status === 'error');
  const okTheaters = theaters.filter((t) => t.status === 'ok');

  const lines: string[] = [];
  const periodo = `${formatIsoDateFullBr(meta.windowStart)} a ${formatIsoDateFullBr(meta.windowEnd)} (D+0 a D+${meta.config.daysAhead})`;
  const termosStr = meta.config.filterTerms.join(', ');

  if (allMatches.length > 0) {
    lines.push(`MONITOR DE SESSOES AZUIS — ${allMatches.length} SESSAO(OES) ENCONTRADA(S)`);
  } else {
    lines.push('MONITOR DE SESSOES AZUIS — Nenhuma sessao compativel encontrada');
  }

  lines.push(`Execucao: ${meta.executedAtBrt}`);
  lines.push(`Periodo: ${periodo}`);
  lines.push(`Filtro: ${termosStr} | Partnership: ${meta.config.partnership}`);
  lines.push(`Cinemas verificados: ${okTheaters.length}/${theaters.length} OK`);
  lines.push('');

  if (allMatches.length > 0) {
    lines.push('SESSOES ENCONTRADAS:');
    for (const s of allMatches) {
      const priceLabel = formatCurrencyBrl(s.price);
      const dayLabel = s.dayOfWeek ? `${s.dateFormatted} (${s.dayOfWeek})` : s.dateFormatted;
      const reason =
        s.matchSource === 'unknownType'
          ? `Tipo incomum: ${s.unknownTypes.join(', ')}`
          : s.matchSource === 'movieTitle'
            ? `Titulo (${s.matchedTerms.join(', ')})`
            : `Filtro: ${s.matchedTerms.join(', ')}`;

      lines.push(`- ${dayLabel} ${s.time} | ${s.movieTitle}`);
      lines.push(`  ${s.theaterName} (${s.city}) | ${s.room} | ${priceLabel}`);
      lines.push(`  Tipo: ${s.sessionTypes.join(', ')} [${reason}]`);
      if (s.siteURL) {
        lines.push(`  Compra: ${s.siteURL}`);
      }
    }
    lines.push('');
  } else {
    lines.push('RESUMO DOS SESSIONTYPES VISTOS POR UNIDADE:');
    for (const t of okTheaters) {
      const typesText =
        t.seenSessionTypes.length > 0
          ? t.seenSessionTypes.join(', ')
          : 'Nenhuma data disponivel na janela';
      lines.push(`- ${t.theater.name} (${t.theater.city}): ${typesText}`);
    }
    lines.push('');
  }

  if (failedTheaters.length > 0) {
    lines.push('ALERTA — FALHAS / BLOQUEIOS POR UNIDADE:');
    for (const f of failedTheaters) {
      const code = f.httpStatus ? `HTTP ${f.httpStatus}` : 'Erro de rede';
      const wafHint = f.isWafBlocked ? ' [Possivel bloqueio WAF/Cloudflare]' : '';
      lines.push(
        `- ${f.theater.name} (${f.theater.cityId}/${f.theater.theaterId}): ${code}${wafHint} — ${f.errorMessage || 'Falha na consulta'}`
      );
    }
    lines.push('');
  }

  const emailBody = lines.join('\n').trim();

  const emailSubject =
    allMatches.length > 0
      ? `[Sessao Azul ABC] ${allMatches.length} sessao(oes) encontrada(s) (${formatIsoDateBr(meta.windowStart)}–${formatIsoDateBr(meta.windowEnd)})`
      : failedTheaters.length > 0
        ? `[Sessao Azul ABC] 0 sessoes (${failedTheaters.length} cinema(s) com erro HTTP)`
        : `[Sessao Azul ABC] 0 sessoes no periodo ${formatIsoDateBr(meta.windowStart)}–${formatIsoDateBr(meta.windowEnd)}`;

  return {
    emailSubject,
    emailBody,
  };
}

export interface TheaterLiveSnapshot {
  theaterId: number;
  status: 'ok' | 'error';
  httpStatus: number | null;
  errorMessage: string | null;
  isWafBlocked: boolean;
  latencyMs: number;
  dates: IngressoDateEntry[];
  daysByDate: Record<string, IngressoGroupByDayPayload>;
}

export interface LiveScheduleSnapshot {
  capturedAtIso: string;
  capturedAtBrt: string;
  windowStart: string;
  windowEnd: string;
  theaters: TheaterLiveSnapshot[];
}

function applyPartnershipToUrl(rawUrl: string | undefined, partnership: Partnership): string | undefined {
  if (!rawUrl) return rawUrl;
  try {
    const u = new URL(rawUrl);
    u.searchParams.set('partnership', partnership);
    return u.toString();
  } catch {
    return rawUrl;
  }
}

export function runScanFromLiveSnapshot(
  snapshot: LiveScheduleSnapshot,
  theatersCatalog: readonly TheaterConfig[],
  config: ScanConfig,
  referenceDate?: Date
): ScanReport {
  // Use today in America/Sao_Paulo when referenceDate falls inside the cached window so past days aren't shown after midnight
  let windowStart = snapshot.windowStart;
  if (referenceDate) {
    const todayBrt = getSaoPauloDateWindow(0, referenceDate).startDate;
    if (todayBrt > snapshot.windowStart && todayBrt <= snapshot.windowEnd) {
      windowStart = todayBrt;
    }
  }

  // Compute end date within snapshot's cached window using requested daysAhead
  const [y, m, d] = windowStart.split('-').map(Number);
  const endDt = new Date(Date.UTC(y, m - 1, d + clampDaysAhead(config.daysAhead)));
  const requestedEnd = `${endDt.getUTCFullYear()}-${String(endDt.getUTCMonth() + 1).padStart(2, '0')}-${String(endDt.getUTCDate()).padStart(2, '0')}`;
  const windowEnd = requestedEnd > snapshot.windowEnd ? snapshot.windowEnd : requestedEnd;

  const snapByTheater = new Map(snapshot.theaters.map((t) => [t.theaterId, t]));

  const theaters: TheaterScanResult[] = theatersCatalog.map((theater) => {
    const entry = snapByTheater.get(theater.theaterId);
    if (!entry || entry.status === 'error') {
      return {
        theater,
        status: 'error',
        httpStatus: entry?.httpStatus ?? null,
        errorMessage: entry?.errorMessage ?? 'Unidade ausente no snapshot',
        isWafBlocked: entry?.isWafBlocked ?? false,
        datesCheckedCount: 0,
        flaggedDatesCount: 0,
        stage2CallsCount: 0,
        seenSessionTypes: [],
        unknownSessionTypes: [],
        matchedSessions: [],
        latencyMs: entry?.latencyMs ?? 0,
      };
    }

    const triage = triageTheaterDates(entry.dates, {
      startDate: windowStart,
      endDate: windowEnd,
      normalizedTerms: config.filterTerms,
      flagUnknownTypes: config.flagUnknownTypes,
      deepScanTitles: config.deepScanTitles,
    });

    const matchedSessions: MatchedSession[] = [];
    for (const dateEntry of triage.flaggedDates) {
      const dayPayload = entry.daysByDate[dateEntry.date];
      if (!dayPayload) continue;
      const dayMatches = extractMatchingSessions(theater, dayPayload, {
        normalizedTerms: config.filterTerms,
        flagUnknownTypes: config.flagUnknownTypes,
        deepScanTitles: config.deepScanTitles,
      }).map((session) => ({
        ...session,
        siteURL: sanitizeCheckoutUrl(applyPartnershipToUrl(session.siteURL ?? undefined, config.partnership)),
      }));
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
      stage2CallsCount: triage.flaggedDates.length,
      seenSessionTypes: triage.seenSessionTypes,
      unknownSessionTypes: triage.unknownSessionTypes,
      matchedSessions,
      latencyMs: entry.latencyMs,
    };
  });

  const formatted = formatEmailReport(
    {
      executedAtBrt: snapshot.capturedAtBrt,
      windowStart,
      windowEnd,
      config,
    },
    theaters
  );

  return {
    executedAtIso: snapshot.capturedAtIso,
    executedAtBrt: snapshot.capturedAtBrt,
    windowStart,
    windowEnd,
    config,
    theaters,
    totalMatchedSessions: theaters.reduce((acc, t) => acc + t.matchedSessions.length, 0),
    totalErrors: theaters.filter((t) => t.status === 'error').length,
    totalStage1Calls: theatersCatalog.length,
    totalStage2Calls: theaters.reduce((acc, t) => acc + t.stage2CallsCount, 0),
    ...formatted,
  };
}

export interface DistinctSessionTypeSummary {
  label: string;
  normalized: string;
  isUnknown: boolean;
  theaterCount: number;
  theaters: {
    theaterId: number;
    name: string;
    city: TheaterConfig['city'];
    cityId: number;
    chain: TheaterConfig['chain'];
  }[];
}

export function summarizeDistinctSessionTypes(
  theaters: readonly TheaterScanResult[]
): DistinctSessionTypeSummary[] {
  const map = new Map<
    string,
    {
      label: string;
      normalized: string;
      isUnknown: boolean;
      theaterMap: Map<number, DistinctSessionTypeSummary['theaters'][number]>;
    }
  >();

  for (const item of theaters) {
    if (item.status !== 'ok') continue;
    for (const rawType of item.seenSessionTypes) {
      const cleaned = rawType.trim();
      const norm = normalizeText(cleaned);
      if (!norm) continue;

      let entry = map.get(norm);
      if (!entry) {
        entry = {
          label: cleaned,
          normalized: norm,
          isUnknown: isUnknownSessionType(cleaned),
          theaterMap: new Map(),
        };
        map.set(norm, entry);
      }

      if (!entry.theaterMap.has(item.theater.theaterId)) {
        entry.theaterMap.set(item.theater.theaterId, {
          theaterId: item.theater.theaterId,
          name: item.theater.name,
          city: item.theater.city,
          cityId: item.theater.cityId,
          chain: item.theater.chain,
        });
      }
    }
  }

  return Array.from(map.values())
    .map((entry) => ({
      label: entry.label,
      normalized: entry.normalized,
      isUnknown: entry.isUnknown,
      theaterCount: entry.theaterMap.size,
      theaters: Array.from(entry.theaterMap.values()).sort((a, b) =>
        a.name.localeCompare(b.name, 'pt-BR')
      ),
    }))
    .sort((a, b) => {
      if (a.isUnknown !== b.isUnknown) return a.isUnknown ? -1 : 1;
      if (a.theaterCount !== b.theaterCount) return b.theaterCount - a.theaterCount;
      return a.label.localeCompare(b.label, 'pt-BR');
    });
}
