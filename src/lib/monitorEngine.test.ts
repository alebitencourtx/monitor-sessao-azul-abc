import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_FILTER_TERMS, THEATERS } from './catalog';
import { SPEC_UCI_DATES_SAMPLE, SPEC_UCI_GROUPBY_SAMPLE } from './fixtures';
import {
  extractMatchingSessions,
  formatEmailReport,
  getSaoPauloDateWindow,
  isUnknownSessionType,
  LiveScheduleSnapshot,
  matchesFilterTerms,
  normalizeText,
  parseFilterTerms,
  runScanFromLiveSnapshot,
  sanitizeCheckoutUrl,
  sortMatchedSessionsChronologically,
  summarizeDistinctSessionTypes,
  TheaterLiveSnapshot,
  triageTheaterDates,
} from './monitorEngine';

test('catalog contains exactly 7 confirmed theaters in Santo André (45) and São Bernardo (43) without JK Iguatemi', () => {
  assert.equal(THEATERS.length, 7);
  const santoAndre = THEATERS.filter((t) => t.cityId === 45);
  const saoBernardo = THEATERS.filter((t) => t.cityId === 43);
  assert.equal(santoAndre.length, 3);
  assert.equal(saoBernardo.length, 4);
  assert.equal(
    THEATERS.some((t) => normalizeText(t.name).includes('iguatemi')),
    false
  );
});

test('normalizeText strips accents, lowercases, and collapses whitespace', () => {
  assert.equal(normalizeText('Sessão Azul'), 'sessao azul');
  assert.equal(normalizeText('  CINE   INCLUSIVO  '), 'cine inclusivo');
  assert.equal(normalizeText('Macro XE'), 'macro xe');
  assert.equal(normalizeText('Vip'), 'vip');
});

test('matchesFilterTerms handles accents, case-insensitivity, and short acronym word boundaries', () => {
  const terms = parseFilterTerms(DEFAULT_FILTER_TERMS);
  assert.deepEqual(matchesFilterTerms('Sessão Azul', terms), ['azul']);
  assert.deepEqual(matchesFilterTerms('Cine Inclusivo', terms), ['inclusiv']);
  assert.deepEqual(matchesFilterTerms('Sessão Adaptada TEA', terms), ['adaptad', 'tea']);
  assert.deepEqual(matchesFilterTerms('Teatro Musical', terms), []);
  assert.deepEqual(matchesFilterTerms('Vip', parseFilterTerms('vip')), ['vip']);
  assert.deepEqual(matchesFilterTerms('MACRO XE', parseFilterTerms('macro xe')), ['macro xe']);
});

test('isUnknownSessionType distinguishes standard formats from unusual formats', () => {
  assert.equal(isUnknownSessionType('Normal'), false);
  assert.equal(isUnknownSessionType('Vip'), false);
  assert.equal(isUnknownSessionType('XPLUS'), false);
  assert.equal(isUnknownSessionType('Macro XE'), false);
  assert.equal(isUnknownSessionType('Cinematerna'), false);
  assert.equal(isUnknownSessionType('Infinity Vision'), false);
  assert.equal(isUnknownSessionType('Sessão Azul'), true);
  assert.equal(isUnknownSessionType('Cine Sensorial'), true);
});

test('getSaoPauloDateWindow computes America/Sao_Paulo date rather than UTC date', () => {
  // 2026-12-01T01:30:00Z is still 2026-11-30 22:30 in America/Sao_Paulo (UTC-3)
  const utcMidnightAfter = new Date('2026-12-01T01:30:00Z');
  const win = getSaoPauloDateWindow(10, utcMidnightAfter);
  assert.equal(win.startDate, '2026-11-30');
  assert.equal(win.endDate, '2026-12-10');
  assert.equal(win.dates.length, 11);
});

test('Stage 1 triage flags UCI Metrópole date when filtering for vip', () => {
  const triage = triageTheaterDates([SPEC_UCI_DATES_SAMPLE], {
    startDate: '2026-12-01',
    endDate: '2026-12-11',
    normalizedTerms: parseFilterTerms('vip'),
    flagUnknownTypes: false,
    deepScanTitles: false,
  });

  assert.equal(triage.datesInWindow.length, 1);
  assert.equal(triage.flaggedDates.length, 1);
  assert.equal(triage.unknownSessionTypes.length, 0);
  assert.ok(triage.seenSessionTypes.includes('Vip'));
});

test('Stage 2 extracts VIP session from real Section 5 JSON payload with price 47.88 and Sala 3', () => {
  const uci = THEATERS.find((t) => t.theaterId === 1581)!;
  const sessions = extractMatchingSessions(uci, SPEC_UCI_GROUPBY_SAMPLE, {
    normalizedTerms: parseFilterTerms('vip'),
    flagUnknownTypes: false,
    deepScanTitles: false,
  });

  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].movieTitle, 'A Escolha Perfeita 2');
  assert.equal(sessions[0].price, 47.88);
  assert.equal(sessions[0].room, 'Sala 3');
  assert.equal(sessions[0].time, '19:15');
  assert.equal(sessions[0].matchSource, 'sessionType');
  assert.ok(sessions[0].siteURL?.startsWith('https://checkout.ingresso.com/'));
});

test('DEEP_SCAN_TITLES catches Sessão Azul in movie title under Normal sessionType', () => {
  const playarte = THEATERS.find((t) => t.theaterId === 599)!;
  const payload = {
    date: '2026-12-03',
    dateFormatted: '03/12',
    dayOfWeek: 'quinta-feira',
    movies: [
      {
        id: '999',
        title: 'Divertida Mente 2 (Sessão Azul)',
        sessionTypes: [
          {
            type: ['Normal', 'Dublado'],
            sessions: [
              {
                id: '555',
                price: 20,
                room: 'Sala 1',
                type: ['Normal', 'Dublado'],
                time: '11:00',
                siteURL: 'https://checkout.ingresso.com/?sessionId=555&partnership=home',
              },
            ],
          },
        ],
      },
    ],
  };

  const withoutDeep = extractMatchingSessions(playarte, payload, {
    normalizedTerms: parseFilterTerms(DEFAULT_FILTER_TERMS),
    flagUnknownTypes: true,
    deepScanTitles: false,
  });
  assert.equal(withoutDeep.length, 0);

  const withDeep = extractMatchingSessions(playarte, payload, {
    normalizedTerms: parseFilterTerms(DEFAULT_FILTER_TERMS),
    flagUnknownTypes: true,
    deepScanTitles: true,
  });
  assert.equal(withDeep.length, 1);
  assert.equal(withDeep[0].matchSource, 'movieTitle');
});

test('sanitizeCheckoutUrl blocks javascript: and data: URLs while keeping https checkout links', () => {
  assert.equal(sanitizeCheckoutUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeCheckoutUrl('data:text/html,<h1>hi</h1>'), null);
  assert.equal(
    sanitizeCheckoutUrl('https://checkout.ingresso.com/?sessionId=123&partnership=home'),
    'https://checkout.ingresso.com/?sessionId=123&partnership=home'
  );
});

test('formatEmailReport reports empty state with seenSessionTypes and WAF errors cleanly', () => {
  const result = formatEmailReport(
    {
      executedAtBrt: '01/12/2026, 11:00:00 BRT',
      windowStart: '2026-12-01',
      windowEnd: '2026-12-11',
      config: {
        filterTerms: ['azul'],
        daysAhead: 10,
        partnership: 'home',
        flagUnknownTypes: true,
        deepScanTitles: false,
        notifyAlways: true,
        sourceMode: 'fixture_waf',
      },
    },
    [
      {
        theater: THEATERS[0],
        status: 'error',
        httpStatus: 403,
        errorMessage: 'Forbidden',
        isWafBlocked: true,
        datesCheckedCount: 0,
        flaggedDatesCount: 0,
        stage2CallsCount: 0,
        seenSessionTypes: [],
        unknownSessionTypes: [],
        matchedSessions: [],
        latencyMs: 120,
      },
      {
        theater: THEATERS[6],
        status: 'ok',
        httpStatus: 200,
        errorMessage: null,
        isWafBlocked: false,
        datesCheckedCount: 4,
        flaggedDatesCount: 0,
        stage2CallsCount: 0,
        seenSessionTypes: ['Normal', 'Vip', 'XPLUS'],
        unknownSessionTypes: [],
        matchedSessions: [],
        latencyMs: 90,
      },
    ]
  );

  assert.match(result.emailSubject, /0 sessoes/);
  assert.match(result.emailBody, /Nenhuma sessao compativel encontrada/);
  assert.match(result.emailBody, /Normal, Vip, XPLUS/);
  assert.match(result.emailBody, /HTTP 403/);
  assert.match(result.emailBody, /WAF\/Cloudflare/);
});

test('runScanFromLiveSnapshot dynamically filters VIP vs Azul on static GitHub Pages snapshot', () => {
  const snapshot: LiveScheduleSnapshot = {
    capturedAtIso: '2026-12-01T04:00:00Z',
    capturedAtBrt: '01/12/2026, 01:00:00 BRT',
    windowStart: '2026-12-01',
    windowEnd: '2026-12-11',
    theaters: THEATERS.map((t): TheaterLiveSnapshot =>
      t.theaterId === 1581
        ? {
            theaterId: t.theaterId,
            status: 'ok',
            httpStatus: 200,
            errorMessage: null,
            isWafBlocked: false,
            latencyMs: 85,
            dates: [SPEC_UCI_DATES_SAMPLE],
            daysByDate: { '2026-12-01': SPEC_UCI_GROUPBY_SAMPLE },
          }
        : {
            theaterId: t.theaterId,
            status: 'ok',
            httpStatus: 200,
            errorMessage: null,
            isWafBlocked: false,
            latencyMs: 50,
            dates: [],
            daysByDate: {},
          }
    ),
  };

  const vipReport = runScanFromLiveSnapshot(snapshot, THEATERS, {
    filterTerms: parseFilterTerms('vip'),
    daysAhead: 10,
    partnership: 'home',
    flagUnknownTypes: false,
    deepScanTitles: false,
    notifyAlways: true,
    sourceMode: 'live',
  });
  assert.equal(vipReport.totalMatchedSessions, 1);
  assert.equal(vipReport.theaters.find((t) => t.theater.theaterId === 1581)?.matchedSessions[0].price, 47.88);
  assert.ok(
    vipReport.theaters
      .find((t) => t.theater.theaterId === 1581)
      ?.matchedSessions[0].siteURL?.includes('partnership=home')
  );

  const azulReport = runScanFromLiveSnapshot(snapshot, THEATERS, {
    filterTerms: parseFilterTerms(DEFAULT_FILTER_TERMS),
    daysAhead: 10,
    partnership: 'home',
    flagUnknownTypes: true,
    deepScanTitles: false,
    notifyAlways: true,
    sourceMode: 'live',
  });
  assert.equal(azulReport.totalMatchedSessions, 0);
});

test('summarizeDistinctSessionTypes deduplicates types across theaters and prioritizes unknown types', () => {
  const summary = summarizeDistinctSessionTypes([
    {
      theater: THEATERS[6], // UCI Metrópole
      status: 'ok',
      httpStatus: 200,
      errorMessage: null,
      isWafBlocked: false,
      datesCheckedCount: 5,
      flaggedDatesCount: 0,
      stage2CallsCount: 0,
      seenSessionTypes: ['Normal', 'Vip', 'XPLUS'],
      unknownSessionTypes: [],
      matchedSessions: [],
      latencyMs: 80,
    },
    {
      theater: THEATERS[5], // Cinépolis SBC
      status: 'ok',
      httpStatus: 200,
      errorMessage: null,
      isWafBlocked: false,
      datesCheckedCount: 5,
      flaggedDatesCount: 1,
      stage2CallsCount: 1,
      seenSessionTypes: ['normal', 'Macro XE', 'Sessão Azul'],
      unknownSessionTypes: ['Sessão Azul'],
      matchedSessions: [],
      latencyMs: 90,
    },
  ]);

  assert.equal(summary.length, 5);
  // Unknown type comes first
  assert.equal(summary[0].normalized, 'sessao azul');
  assert.equal(summary[0].isUnknown, true);
  assert.equal(summary[0].theaterCount, 1);
  // Deduplicated "Normal" / "normal" counts both theaters
  const normal = summary.find((s) => s.normalized === 'normal');
  assert.equal(normal?.theaterCount, 2);
});

test('sortMatchedSessionsChronologically orders sessions across theaters by date, time, then theaterName', () => {
  const sorted = sortMatchedSessionsChronologically([
    {
      sessionId: 'b',
      date: '2026-12-05',
      dateFormatted: '05/12',
      dayOfWeek: 'sábado',
      time: '11:00',
      movieTitle: 'Filme B',
      theaterName: 'Cinemark Atrium',
      theaterId: 1173,
      city: 'Santo André (SP)',
      cityId: 45,
      chain: 'Cinemark',
      sessionTypes: ['Sessão Azul'],
      room: 'Sala 1',
      price: 20,
      siteURL: null,
      matchedTerms: ['azul'],
      unknownTypes: [],
      matchSource: 'sessionType',
    },
    {
      sessionId: 'a',
      date: '2026-12-02',
      dateFormatted: '02/12',
      dayOfWeek: 'quarta-feira',
      time: '14:00',
      movieTitle: 'Filme A',
      theaterName: 'UCI Metrópole',
      theaterId: 1581,
      city: 'São Bernardo do Campo (SP)',
      cityId: 43,
      chain: 'UCI',
      sessionTypes: ['Sessão Azul'],
      room: 'Sala 2',
      price: 22,
      siteURL: null,
      matchedTerms: ['azul'],
      unknownTypes: [],
      matchSource: 'sessionType',
    },
  ]);

  assert.deepEqual(
    sorted.map((s) => s.sessionId),
    ['a', 'b']
  );
});

test('runScanFromLiveSnapshot clamps windowStart to today BRT when snapshot crosses midnight', () => {
  const snapshot: LiveScheduleSnapshot = {
    capturedAtIso: '2026-12-01T02:00:00Z',
    capturedAtBrt: '30/11/2026, 23:00:00 BRT',
    windowStart: '2026-11-30',
    windowEnd: '2026-12-14',
    theaters: THEATERS.map((t): TheaterLiveSnapshot =>
      t.theaterId === 1581
        ? {
            theaterId: t.theaterId,
            status: 'ok',
            httpStatus: 200,
            errorMessage: null,
            isWafBlocked: false,
            latencyMs: 85,
            dates: [
              { ...SPEC_UCI_DATES_SAMPLE, date: '2026-11-30', dateFormatted: '30/11' },
              SPEC_UCI_DATES_SAMPLE,
            ],
            daysByDate: {
              '2026-11-30': { ...SPEC_UCI_GROUPBY_SAMPLE, date: '2026-11-30', dateFormatted: '30/11' },
              '2026-12-01': SPEC_UCI_GROUPBY_SAMPLE,
            },
          }
        : {
            theaterId: t.theaterId,
            status: 'ok',
            httpStatus: 200,
            errorMessage: null,
            isWafBlocked: false,
            latencyMs: 50,
            dates: [],
            daysByDate: {},
          }
    ),
  };

  // Reference date is 2026-12-01 12:00 BRT (15:00Z) -> yesterday (2026-11-30) should be excluded
  const report = runScanFromLiveSnapshot(
    snapshot,
    THEATERS,
    {
      filterTerms: parseFilterTerms('vip'),
      daysAhead: 14,
      partnership: 'home',
      flagUnknownTypes: false,
      deepScanTitles: false,
      notifyAlways: true,
      sourceMode: 'live',
    },
    new Date('2026-12-01T15:00:00Z')
  );

  assert.equal(report.windowStart, '2026-12-01');
  assert.equal(report.windowEnd, '2026-12-14');
  assert.equal(report.totalMatchedSessions, 1);
});
