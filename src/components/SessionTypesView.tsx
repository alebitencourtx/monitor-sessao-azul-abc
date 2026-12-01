import { useMemo, useState } from 'react';
import { Check, Copy, Filter, Plus, Search } from 'lucide-react';
import {
  formatIsoDateBr,
  normalizeText,
  ScanReport,
  summarizeDistinctSessionTypes,
} from '../lib/monitorEngine';

interface SessionTypesViewProps {
  report: ScanReport | null;
  onApplyFilterTerms: (termsCsv: string) => void;
}

export function SessionTypesView({ report, onApplyFilterTerms }: SessionTypesViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | 'unknown' | 'standard'>('all');
  const [cityFilter, setCityFilter] = useState<'all' | '45' | '43'>('all');
  const [selectedTerms, setSelectedTerms] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);

  const distinctTypes = useMemo(() => {
    if (!report) return [];
    return summarizeDistinctSessionTypes(report.theaters);
  }, [report]);

  const unknownCount = useMemo(
    () => distinctTypes.filter((item) => item.isUnknown).length,
    [distinctTypes]
  );

  const cityTotal = cityFilter === '45' ? 3 : cityFilter === '43' ? 4 : 7;

  const filteredTypes = useMemo(() => {
    const q = normalizeText(searchQuery);
    return distinctTypes.filter((item) => {
      if (kindFilter === 'unknown' && !item.isUnknown) return false;
      if (kindFilter === 'standard' && item.isUnknown) return false;
      if (
        cityFilter !== 'all' &&
        !item.theaters.some((t) => String(t.cityId) === cityFilter)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        normalizeText(item.label).includes(q) ||
        item.normalized.includes(q) ||
        item.theaters.some(
          (t) =>
            normalizeText(t.name).includes(q) ||
            normalizeText(t.city).includes(q)
        )
      );
    });
  }, [cityFilter, distinctTypes, kindFilter, searchQuery]);

  const toggleSelectTerm = (term: string) => {
    setSelectedTerms((prev) =>
      prev.includes(term) ? prev.filter((t) => t !== term) : [...prev, term]
    );
  };

  const handleCopySelected = async () => {
    const text =
      selectedTerms.length > 0
        ? selectedTerms.join(',')
        : filteredTypes.map((t) => t.normalized).join(',');
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  if (!report) {
    return (
      <section className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
        Execute uma varredura para listar os tipos distintos de sessão encontrados nos 7 cinemas.
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Tipos de Sessão (DISTINCT)
            </h1>
            <p className="text-xs text-slate-600">
              <span className="font-mono tabular-nums text-slate-900 font-medium">
                {distinctTypes.length}
              </span>{' '}
              tipos únicos encontrados nos 7 cinemas ·{' '}
              <span className="font-mono tabular-nums text-slate-900 font-medium">
                {unknownCount}
              </span>{' '}
              fora da lista padrão · Janela {formatIsoDateBr(report.windowStart)} –{' '}
              {formatIsoDateBr(report.windowEnd)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedTerms.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => onApplyFilterTerms(selectedTerms.join(','))}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <Filter className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Aplicar selecionados ({selectedTerms.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedTerms([])}
                  className="px-2.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline whitespace-nowrap shrink-0"
                >
                  Limpar
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handleCopySelected}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                  <span>Copiado</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {selectedTerms.length > 0
                      ? `Copiar seleção (${selectedTerms.length})`
                      : 'Copiar lista'}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Filter Controls Row */}
        <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Buscar tipo de sessão ou cinema"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar tipo ou cinema..."
                className="h-9 pl-9 pr-3 w-56 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>

            <div
              role="group"
              aria-label="Filtrar classificação do tipo"
              className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-lg"
            >
              {(
                [
                  { id: 'all', label: `Todos (${distinctTypes.length})` },
                  { id: 'unknown', label: `Incomuns (${unknownCount})` },
                  { id: 'standard', label: 'Padrão' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setKindFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    kindFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div
            role="group"
            aria-label="Filtrar tipos por município"
            className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-lg self-start md:self-auto"
          >
            {(
              [
                { id: 'all', label: 'ABC Completo' },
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
        </div>

        {/* Distinct Types Data Grid */}
        {filteredTypes.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Nenhum tipo de sessão corresponde aos filtros aplicados.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4 whitespace-nowrap">Tipo (sessionType)</th>
                  <th className="py-3 px-4 whitespace-nowrap">Termo p/ FILTER_TERMS</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Cinemas</th>
                  <th className="py-3 px-4">Unidades onde aparece</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Usar no filtro</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredTypes.map((item) => {
                  const isSelected = selectedTerms.includes(item.normalized);
                  const visibleTheaters =
                    cityFilter === 'all'
                      ? item.theaters
                      : item.theaters.filter((t) => String(t.cityId) === cityFilter);

                  return (
                    <tr
                      key={item.normalized}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        isSelected ? 'bg-blue-50/40' : ''
                      }`}
                    >
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-medium text-slate-900">{item.label}</div>
                        <div
                          className={`text-xs ${
                            item.isUnknown ? 'text-amber-700 font-medium' : 'text-slate-500'
                          }`}
                        >
                          {item.isUnknown ? 'Fora da lista padrão' : 'Formato padrão'}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-slate-800 whitespace-nowrap">
                        {item.normalized}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {visibleTheaters.length} / {cityTotal}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 min-w-[240px]">
                        {visibleTheaters.map((t) => t.name).join(' · ')}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => toggleSelectTerm(item.normalized)}
                            aria-pressed={isSelected}
                            aria-label={
                              isSelected
                                ? `Remover ${item.label} da seleção`
                                : `Selecionar ${item.label} para combinar no filtro`
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                              isSelected
                                ? 'bg-blue-50 border-blue-300 text-blue-800'
                                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {isSelected ? (
                              <>
                                <Check className="w-3 h-3" aria-hidden="true" />
                                <span>Selecionado</span>
                              </>
                            ) : (
                              <>
                                <Plus className="w-3 h-3" aria-hidden="true" />
                                <span>Combinar</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => onApplyFilterTerms(item.normalized)}
                            aria-label={`Filtrar agora por ${item.label}`}
                            className="px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:text-blue-900 hover:underline"
                          >
                            Filtrar agora
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
