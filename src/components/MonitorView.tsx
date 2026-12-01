import { useMemo, useState } from 'react';
import { AlertTriangle, ExternalLink, RefreshCw, Search } from 'lucide-react';
import { Partnership, SCAN_PRESETS } from '../lib/catalog';
import {
  formatCurrencyBrl,
  formatIsoDateBr,
  normalizeText,
  ScanReport,
  sortMatchedSessionsChronologically,
  SourceMode,
} from '../lib/monitorEngine';

export interface ScanFormState {
  presetId: string;
  filterTerms: string;
  daysAhead: number;
  partnership: Partnership;
  flagUnknownTypes: boolean;
  deepScanTitles: boolean;
  notifyAlways: boolean;
  sourceMode: SourceMode;
}

interface MonitorViewProps {
  form: ScanFormState;
  onChangeForm: (next: ScanFormState) => void;
  onRunScan: (override?: Partial<ScanFormState>) => void;
  isLoading: boolean;
  isStaticSnapshot?: boolean;
  report: ScanReport | null;
  requestError: string | null;
  onOpenReportTab: () => void;
}

const SOURCE_OPTIONS: { id: SourceMode; label: string }[] = [
  { id: 'live', label: 'API ao vivo' },
  { id: 'fixture', label: 'Payloads reais (com Azul)' },
  { id: 'fixture_empty', label: 'Simular 0 sessões' },
  { id: 'fixture_waf', label: 'Simular bloqueio WAF' },
];

export function MonitorView({
  form,
  onChangeForm,
  onRunScan,
  isLoading,
  isStaticSnapshot = false,
  report,
  requestError,
  onOpenReportTab,
}: MonitorViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [cityFilter, setCityFilter] = useState<'all' | '45' | '43'>('all');

  const allMatches = useMemo(() => {
    if (!report) return [];
    return sortMatchedSessionsChronologically(
      report.theaters.flatMap((t) => t.matchedSessions)
    );
  }, [report]);

  const filteredMatches = useMemo(() => {
    const q = normalizeText(searchQuery);
    return allMatches.filter((item) => {
      if (cityFilter !== 'all' && String(item.cityId) !== cityFilter) {
        return false;
      }
      if (!q) return true;
      return (
        normalizeText(item.movieTitle).includes(q) ||
        normalizeText(item.theaterName).includes(q) ||
        normalizeText(item.city).includes(q) ||
        normalizeText(item.room).includes(q) ||
        item.sessionTypes.some((s) => normalizeText(s).includes(q))
      );
    });
  }, [allMatches, cityFilter, searchQuery]);

  const failedTheaters = useMemo(() => {
    if (!report) return [];
    return report.theaters.filter((t) => t.status === 'error');
  }, [report]);

  const okTheaters = useMemo(() => {
    if (!report) return [];
    return report.theaters.filter((t) => t.status === 'ok');
  }, [report]);

  const handlePresetClick = (presetId: string) => {
    const preset = SCAN_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const next: ScanFormState = {
      ...form,
      presetId: preset.id,
      filterTerms: preset.filterTerms,
      daysAhead: preset.daysAhead,
      flagUnknownTypes: preset.flagUnknownTypes,
      deepScanTitles: preset.deepScanTitles,
    };
    onChangeForm(next);
    onRunScan(next);
  };

  const handleSourceChange = (mode: SourceMode) => {
    const next: ScanFormState = { ...form, sourceMode: mode };
    onChangeForm(next);
    onRunScan(next);
  };

  return (
    <div className="space-y-6">
      {/* Configuration Bar */}
      <section
        aria-label="Parâmetros da varredura"
        className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Monitoramento em 2 Etapas
            </h1>
            <p className="text-sm text-slate-600">
              Triagem via <code className="font-mono text-xs text-slate-800">/dates</code> nos 7
              cinemas do ABC e detalhamento sob demanda em{' '}
              <code className="font-mono text-xs text-slate-800">/groupBy/sessionType</code>.
            </p>
          </div>

          <div
            role="group"
            aria-label="Perfis de execução"
            className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start xl:self-auto max-w-full overflow-x-auto"
          >
            {SCAN_PRESETS.map((preset) => {
              const active = form.presetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handlePresetClick(preset.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                    active
                      ? 'bg-white text-blue-800 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {preset.shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onRunScan();
          }}
          className="space-y-4 pt-4 border-t border-slate-100"
        >
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-6">
              <label
                htmlFor="filter-terms-input"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Termos de filtro (FILTER_TERMS)
              </label>
              <input
                id="filter-terms-input"
                type="text"
                value={form.filterTerms}
                onChange={(e) =>
                  onChangeForm({ ...form, presetId: 'custom', filterTerms: e.target.value })
                }
                placeholder="azul,inclusiv,adaptad,tea,autis,sensorial"
                className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>

            <div className="md:col-span-3">
              <label
                htmlFor="days-ahead-select"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Janela (DAYS_AHEAD)
              </label>
              <select
                id="days-ahead-select"
                value={form.daysAhead}
                onChange={(e) => {
                  const next: ScanFormState = { ...form, daysAhead: Number(e.target.value) };
                  onChangeForm(next);
                  onRunScan(next);
                }}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              >
                <option value={0}>Hoje (D+0)</option>
                <option value={3}>D+0 a D+3 (4 dias)</option>
                <option value={7}>D+0 a D+7 (8 dias)</option>
                <option value={10}>D+0 a D+10 (11 dias — Padrão)</option>
                <option value={14}>D+0 a D+14 (15 dias)</option>
              </select>
            </div>

            <div className="md:col-span-3">
              <label
                htmlFor="partnership-select"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Parâmetro partnership (path)
              </label>
              <select
                id="partnership-select"
                value={form.partnership}
                onChange={(e) => {
                  const next: ScanFormState = {
                    ...form,
                    partnership: e.target.value as Partnership,
                  };
                  onChangeForm(next);
                  onRunScan(next);
                }}
                className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              >
                <option value="home">home (siteURL limpa)</option>
                <option value="ingresso.com">ingresso.com (ing_*)</option>
              </select>
            </div>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pt-1">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-slate-700">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.flagUnknownTypes}
                  onChange={(e) => {
                    const next: ScanFormState = {
                      ...form,
                      presetId: 'custom',
                      flagUnknownTypes: e.target.checked,
                    };
                    onChangeForm(next);
                    onRunScan(next);
                  }}
                  className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                />
                <span>Sinalizar tipos incomuns</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.deepScanTitles}
                  onChange={(e) => {
                    const next: ScanFormState = {
                      ...form,
                      presetId: 'custom',
                      deepScanTitles: e.target.checked,
                    };
                    onChangeForm(next);
                    onRunScan(next);
                  }}
                  className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                />
                <span>Varredura profunda em títulos</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-500 mr-1">Fonte:</span>
              <div
                role="group"
                aria-label="Fonte dos dados"
                className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg"
              >
                {SOURCE_OPTIONS.map((opt) => {
                  const active = form.sourceMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSourceChange(opt.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </form>
      </section>

      {/* Request Error Banner */}
      {requestError && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3 text-sm text-red-900"
        >
          <AlertTriangle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold">Erro ao executar a consulta</p>
            <p className="text-red-800">{requestError}</p>
          </div>
        </div>
      )}

      {/* 4-Column Metric Summary Strip */}
      <section
        aria-label="Resumo da última varredura"
        className="bg-slate-200 border border-slate-200 rounded-xl overflow-hidden grid grid-cols-2 lg:grid-cols-4 gap-px"
      >
        <div className="bg-white p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Sessões encontradas</p>
          <p
            data-testid="metric-matched-count"
            className="font-mono text-2xl font-semibold text-slate-900 tabular-nums"
          >
            {isLoading ? '—' : report ? report.totalMatchedSessions : '0'}
          </p>
          <p className="text-xs text-slate-500">
            {report
              ? report.config.sourceMode === 'live'
                ? isStaticSnapshot
                  ? 'Snapshot ao vivo (atualizado a cada 6h)'
                  : 'API Ingresso.com ao vivo'
                : 'Modo de simulação validado'
              : 'Aguardando execução'}
          </p>
        </div>

        <div className="bg-white p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Unidades consultadas</p>
          <p
            data-testid="metric-theaters-ok"
            className="font-mono text-2xl font-semibold text-slate-900 tabular-nums"
          >
            {isLoading
              ? '—'
              : report
                ? `${report.theaters.length - report.totalErrors} / ${report.theaters.length}`
                : '0 / 7'}
          </p>
          <p
            className={`text-xs ${
              report && report.totalErrors > 0 ? 'text-red-700 font-medium' : 'text-emerald-700'
            }`}
          >
            {report
              ? report.totalErrors > 0
                ? `${report.totalErrors} unidade(s) com falha HTTP`
                : 'Todas as 7 unidades responderam 200'
              : 'Santo André e São Bernardo'}
          </p>
        </div>

        <div className="bg-white p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Eficiência em 2 etapas</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {isLoading
              ? '—'
              : report
                ? `${report.totalStage1Calls} + ${report.totalStage2Calls}`
                : '7 + 0'}
          </p>
          <p className="text-xs text-slate-500">
            {report
              ? `${report.totalStage1Calls} triagens · ${report.totalStage2Calls} detalhes`
              : 'Chamadas /dates + /groupBy'}
          </p>
        </div>

        <div className="bg-white p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Janela (America/Sao_Paulo)</p>
          <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums leading-8">
            {report
              ? `${formatIsoDateBr(report.windowStart)} – ${formatIsoDateBr(report.windowEnd)}`
              : 'D+0 – D+10'}
          </p>
          <p className="text-xs text-slate-500 truncate">
            {report ? report.executedAtBrt : 'Fuso horário oficial BRT'}
          </p>
        </div>
      </section>

      {/* Partial Errors / WAF Block Alert */}
      {!isLoading && failedTheaters.length > 0 && (
        <section
          aria-label="Alertas de falha por cinema"
          className="bg-red-50/70 border border-red-200 rounded-xl p-5 space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-red-900">
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-semibold">
                Falha parcial em {failedTheaters.length} de 7 cinemas (isolamento ativo)
              </h2>
            </div>
            <button
              type="button"
              onClick={() => handleSourceChange('fixture')}
              className="text-xs font-medium text-blue-800 hover:underline self-start sm:self-auto whitespace-nowrap"
            >
              Testar com payloads validados da especificação
            </button>
          </div>
          <p className="text-xs text-red-800">
            As demais unidades continuaram sendo verificadas normalmente. Em runners de nuvem/GitHub
            Actions, códigos HTTP 403 ou 429 indicam possível bloqueio WAF/Cloudflare.
          </p>
          <div className="divide-y divide-red-200/70 border-t border-red-200/70 pt-2">
            {failedTheaters.map((f) => (
              <div
                key={f.theater.theaterId}
                className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
              >
                <span className="font-medium text-red-950">
                  {f.theater.name}{' '}
                  <span className="font-mono text-red-700">
                    ({f.theater.cityId}/{f.theater.theaterId})
                  </span>
                </span>
                <span className="font-mono text-red-800 tabular-nums">
                  {f.httpStatus ? `HTTP ${f.httpStatus}` : 'Erro de rede'} ·{' '}
                  {f.errorMessage || 'Sem resposta'}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Main Results Area */}
      <section
        aria-label="Resultados da programação"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        {isLoading ? (
          <div className="p-6 space-y-4" aria-busy="true" aria-label="Consultando os 7 cinemas">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5 text-sm font-medium text-slate-700">
                <RefreshCw className="w-4 h-4 animate-spin text-blue-700" aria-hidden="true" />
                <span>Consultando programação dos 7 cinemas no ABC Paulista...</span>
              </div>
              <span className="font-mono text-xs text-slate-500">Etapa 1 → Etapa 2</span>
            </div>
            <div className="space-y-2.5 pt-2">
              {Array.from({ length: 5 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-11 bg-slate-100 rounded-lg animate-pulse"
                />
              ))}
            </div>
          </div>
        ) : !report ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm font-medium text-slate-900">Nenhuma varredura executada ainda</p>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              Execute a verificação nos 7 cinemas confirmados de Santo André e São Bernardo do Campo.
            </p>
            <button
              type="button"
              onClick={() => onRunScan()}
              className="mt-2 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors"
            >
              Executar varredura
            </button>
          </div>
        ) : allMatches.length > 0 ? (
          <div>
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <h2 className="text-base font-semibold text-slate-900">
                  Sessões compatíveis (
                  {filteredMatches.length === allMatches.length
                    ? filteredMatches.length
                    : `${filteredMatches.length} de ${allMatches.length}`}
                  )
                </h2>
                <p className="text-xs text-slate-500">
                  Filtro aplicado: <span className="font-mono text-slate-700">{report.config.filterTerms.join(', ')}</span> · Partnership:{' '}
                  <span className="font-mono text-slate-700">{report.config.partnership}</span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    aria-label="Filtrar resultados por filme, cinema ou sala"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar filme ou cinema..."
                    className="h-9 pl-9 pr-3 w-52 sm:w-60 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                  />
                </div>

                <div
                  role="group"
                  aria-label="Filtrar por município"
                  className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg"
                >
                  {(
                    [
                      { id: 'all', label: 'Todos' },
                      { id: '45', label: 'Santo André' },
                      { id: '43', label: 'São Bernardo' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setCityFilter(tab.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        cityFilter === tab.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={onOpenReportTab}
                  className="px-3 py-1.5 text-xs font-medium text-blue-800 hover:text-blue-900 hover:underline whitespace-nowrap shrink-0"
                >
                  Ver relatório por e-mail
                </button>
              </div>
            </div>

            {filteredMatches.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Nenhuma sessão corresponde ao filtro de busca atual.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="py-3 px-4 whitespace-nowrap">Data / Dia</th>
                      <th className="py-3 px-4 whitespace-nowrap">Horário</th>
                      <th className="py-3 px-4">Filme</th>
                      <th className="py-3 px-4">Cinema / Município</th>
                      <th className="py-3 px-4">Tipo de sessão / Sala</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Preço</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Checkout</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredMatches.map((session) => (
                      <tr
                        key={session.sessionId}
                        className="hover:bg-slate-50/80 transition-colors"
                      >
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-mono text-xs font-medium text-slate-900 tabular-nums">
                            {session.dateFormatted}
                          </div>
                          <div className="text-xs text-slate-500 capitalize">
                            {session.dayOfWeek || session.date}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-sm font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          {session.time}
                        </td>
                        <td className="py-3 px-4 min-w-[200px]">
                          <div className="font-medium text-slate-900">{session.movieTitle}</div>
                          <div className="text-xs text-slate-500">
                            {session.matchSource === 'unknownType'
                              ? `Tipo incomum: ${session.unknownTypes.join(', ')}`
                              : session.matchSource === 'movieTitle'
                                ? `Encontrado no título · ${session.matchedTerms.join(', ')}`
                                : `Termo: ${session.matchedTerms.join(', ')}`}
                          </div>
                        </td>
                        <td className="py-3 px-4 min-w-[200px]">
                          <div className="font-medium text-slate-900">{session.theaterName}</div>
                          <div className="text-xs text-slate-500">
                            {session.city} · {session.chain}
                          </div>
                        </td>
                        <td className="py-3 px-4 min-w-[180px]">
                          <div className="text-xs font-medium text-slate-800">
                            {session.sessionTypes.join(' · ')}
                          </div>
                          <div className="text-xs text-slate-500">{session.room}</div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs font-medium text-slate-900 tabular-nums whitespace-nowrap">
                          {formatCurrencyBrl(session.price)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {session.siteURL ? (
                            <a
                              href={session.siteURL}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                            >
                              <span>Comprar</span>
                              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                            </a>
                          ) : (
                            <span className="text-xs text-slate-400">Indisponível</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          /* Empty State Confirmed (Rule 4b: confirm scan across 7 units + show sessionTypes seen per cinema) */
          <div>
            <div className="px-5 py-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-slate-900">
                  Nenhuma sessão compatível encontrada no período
                </h2>
                <p className="text-xs text-slate-600">
                  Monitoramento confirmado de {formatIsoDateBr(report.windowStart)} a{' '}
                  {formatIsoDateBr(report.windowEnd)} (D+0 a D+{report.config.daysAhead}) · Termos:{' '}
                  <span className="font-mono text-slate-800">
                    {report.config.filterTerms.join(', ')}
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => handlePresetClick('poc-vip')}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Testar POC VIP
                </button>
                <button
                  type="button"
                  onClick={onOpenReportTab}
                  className="px-3 py-1.5 text-xs font-medium text-blue-800 hover:underline whitespace-nowrap shrink-0"
                >
                  Ver resumo por e-mail
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Cinema</th>
                    <th className="py-3 px-4">Município</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Datas na janela</th>
                    <th className="py-3 px-4">SessionTypes vistos na triagem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {okTheaters.map((item) => (
                    <tr key={item.theater.theaterId} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                        {item.theater.name}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {item.theater.city}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {item.datesCheckedCount}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        {item.seenSessionTypes.length > 0
                          ? item.seenSessionTypes.join(' · ')
                          : 'Sem datas publicadas na janela'}
                      </td>
                    </tr>
                  ))}
                  {okTheaters.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-6 px-4 text-center text-xs text-slate-500">
                        Nenhuma unidade retornou HTTP 200 nesta execução. Verifique os alertas acima
                        ou alterne para o modo de simulação com payloads reais.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
