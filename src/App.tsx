import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Menu, Play } from 'lucide-react';
import { CatalogView } from './components/CatalogView';
import { MonitorView, ScanFormState } from './components/MonitorView';
import { PythonRepoView } from './components/PythonRepoView';
import { ReportView } from './components/ReportView';
import { SessionTypesView } from './components/SessionTypesView';
import { NavSection, Sidebar } from './components/Sidebar';
import { DEFAULT_FILTER_TERMS, THEATERS } from './lib/catalog';
import { getFixtureDatesForTheater, getFixtureDayPayload } from './lib/fixtures';
import {
  clampDaysAhead,
  extractMatchingSessions,
  formatEmailReport,
  getSaoPauloDateWindow,
  LiveScheduleSnapshot,
  parseFilterTerms,
  runScanFromLiveSnapshot,
  ScanConfig,
  ScanReport,
  sortMatchedSessionsChronologically,
  summarizeDistinctSessionTypes,
  TheaterScanResult,
  triageTheaterDates,
  validatePartnership,
} from './lib/monitorEngine';

const SECTION_LABELS: Record<NavSection, string> = {
  monitor: 'Monitoramento',
  types: 'Tipos de Sessão (DISTINCT)',
  catalog: 'Catálogo de Cinemas',
  report: 'Relatório & Alertas',
  python: 'Python & GitHub Actions',
};

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('monitor');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [form, setForm] = useState<ScanFormState>({
    presetId: 'producao',
    filterTerms: DEFAULT_FILTER_TERMS.join(','),
    daysAhead: 10,
    partnership: 'home',
    flagUnknownTypes: true,
    deepScanTitles: false,
    notifyAlways: true,
    sourceMode: 'live',
  });

  const [report, setReport] = useState<ScanReport | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [isStaticSnapshot, setIsStaticSnapshot] = useState<boolean>(
    typeof window !== 'undefined' && window.location.hostname.endsWith('.github.io')
  );
  const abortRef = useRef<AbortController | null>(null);
  const staticHostRef = useRef<boolean>(
    typeof window !== 'undefined' && window.location.hostname.endsWith('.github.io')
  );
  const liveSnapshotCacheRef = useRef<LiveScheduleSnapshot | null>(null);

  const runScan = useCallback(
    async (override?: Partial<ScanFormState>) => {
      const target = { ...form, ...override };
      if (!target.filterTerms.trim()) {
        setRequestError('Informe ao menos um termo em FILTER_TERMS antes de executar.');
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setIsLoading(true);
      setRequestError(null);

      try {
        if (!staticHostRef.current) {
          const res = await fetch('/api/scan', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              filterTerms: target.filterTerms,
              daysAhead: target.daysAhead,
              partnership: target.partnership,
              flagUnknownTypes: target.flagUnknownTypes,
              deepScanTitles: target.deepScanTitles,
              notifyAlways: target.notifyAlways,
              sourceMode: target.sourceMode,
            }),
          });

          const contentType = res.headers.get('content-type') || '';
          if (res.ok && contentType.includes('application/json')) {
            const payload = (await res.json()) as ScanReport;
            setReport(payload);
            return;
          }

          if (res.status !== 404 && res.status !== 405 && contentType.includes('application/json')) {
            const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
            throw new Error(errPayload.error || `Erro HTTP ${res.status}`);
          }

          staticHostRef.current = true;
          setIsStaticSnapshot(true);
        }

        // Static GitHub Pages mode: dynamically filter over real cached Ingresso.com schedule or validated fixtures
        const config: ScanConfig = {
          filterTerms: parseFilterTerms(target.filterTerms),
          daysAhead: clampDaysAhead(target.daysAhead),
          partnership: validatePartnership(target.partnership),
          flagUnknownTypes: target.flagUnknownTypes,
          deepScanTitles: target.deepScanTitles,
          notifyAlways: target.notifyAlways,
          sourceMode: target.sourceMode,
        };

        if (target.sourceMode === 'live') {
          let snapshot = liveSnapshotCacheRef.current;
          if (!snapshot) {
            const snapRes = await fetch('./data/live-schedule.json', {
              cache: 'no-cache',
              signal: controller.signal,
            });
            if (!snapRes.ok) {
              throw new Error('Não foi possível carregar o snapshot ao vivo do GitHub Pages.');
            }
            snapshot = (await snapRes.json()) as LiveScheduleSnapshot;
            liveSnapshotCacheRef.current = snapshot;
          }
          setIsStaticSnapshot(true);
          setReport(runScanFromLiveSnapshot(snapshot, THEATERS, config, new Date()));
          return;
        }

        // Deterministic validated payload scan locally in browser
        const now = new Date();
        const { startDate, endDate, dates, executedAtBrt } = getSaoPauloDateWindow(
          config.daysAhead,
          now
        );
        const theaters: TheaterScanResult[] = THEATERS.map((theater) => {
          const datesResp = getFixtureDatesForTheater(theater, dates, config.sourceMode);
          if (datesResp.httpStatus !== 200 || !datesResp.data) {
            return {
              theater,
              status: 'error',
              httpStatus: datesResp.httpStatus,
              errorMessage: datesResp.errorMessage || `HTTP ${datesResp.httpStatus}`,
              isWafBlocked: datesResp.httpStatus === 403 || datesResp.httpStatus === 429,
              datesCheckedCount: 0,
              flaggedDatesCount: 0,
              stage2CallsCount: 0,
              seenSessionTypes: [],
              unknownSessionTypes: [],
              matchedSessions: [],
              latencyMs: 12,
            };
          }
          const triage = triageTheaterDates(datesResp.data, {
            startDate,
            endDate,
            normalizedTerms: config.filterTerms,
            flagUnknownTypes: config.flagUnknownTypes,
            deepScanTitles: config.deepScanTitles,
          });
          const matchedSessions = sortMatchedSessionsChronologically(
            triage.flaggedDates.flatMap((entry) =>
              extractMatchingSessions(
                theater,
                getFixtureDayPayload(
                  theater,
                  entry.date,
                  config.partnership,
                  dates,
                  config.sourceMode
                ),
                {
                  normalizedTerms: config.filterTerms,
                  flagUnknownTypes: config.flagUnknownTypes,
                  deepScanTitles: config.deepScanTitles,
                }
              )
            )
          );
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
            latencyMs: 15,
          };
        });
        const formatted = formatEmailReport(
          { executedAtBrt, windowStart: startDate, windowEnd: endDate, config },
          theaters
        );
        setReport({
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
        });
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') return;
        setRequestError(
          err instanceof Error ? err.message : 'Falha inesperada ao consultar o servidor.'
        );
      } finally {
        if (abortRef.current === controller) {
          setIsLoading(false);
        }
      }
    },
    [form]
  );

  useEffect(() => {
    // Execute initial scan automatically on mount so dashboard is immediately live
    void runScan({
      presetId: 'producao',
      filterTerms: DEFAULT_FILTER_TERMS.join(','),
      daysAhead: 10,
      partnership: 'home',
      flagUnknownTypes: true,
      deepScanTitles: false,
      notifyAlways: true,
      sourceMode: 'live',
    });

    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const distinctTypesCount = useMemo(
    () => (report ? summarizeDistinctSessionTypes(report.theaters).length : null),
    [report]
  );

  const handleApplyFilterTerms = useCallback(
    (termsCsv: string) => {
      const next: ScanFormState = {
        ...form,
        presetId: 'custom',
        filterTerms: termsCsv,
        flagUnknownTypes: false,
      };
      setForm(next);
      setActiveSection('monitor');
      void runScan(next);
    },
    [form, runScan]
  );

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        matchedCount={report ? report.totalMatchedSessions : null}
        distinctTypesCount={distinctTypesCount}
        errorCount={report ? report.totalErrors : 0}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb on left + 1 Primary CTA on right */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu de navegação"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>

            <nav
              aria-label="Localização atual"
              className="flex items-center gap-2 text-sm min-w-0"
            >
              <span className="text-slate-500 hidden sm:inline whitespace-nowrap">
                Monitor ABC
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-slate-900 truncate">
                {SECTION_LABELS[activeSection]}
              </span>
            </nav>
          </div>

          <button
            type="button"
            disabled={isLoading}
            onClick={() => {
              if (activeSection === 'python') {
                setActiveSection('monitor');
              }
              void runScan();
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
            <span>{isLoading ? 'Consultando...' : 'Executar varredura'}</span>
          </button>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-6xl w-full mx-auto">
          {activeSection === 'monitor' && (
            <MonitorView
              form={form}
              onChangeForm={setForm}
              onRunScan={(override) => void runScan(override)}
              isLoading={isLoading}
              isStaticSnapshot={isStaticSnapshot}
              report={report}
              requestError={requestError}
              onOpenReportTab={() => setActiveSection('report')}
            />
          )}

          {activeSection === 'types' && (
            <SessionTypesView report={report} onApplyFilterTerms={handleApplyFilterTerms} />
          )}

          {activeSection === 'catalog' && <CatalogView report={report} />}

          {activeSection === 'report' && <ReportView report={report} />}

          {activeSection === 'python' && <PythonRepoView />}
        </main>
      </div>
    </div>
  );
}
