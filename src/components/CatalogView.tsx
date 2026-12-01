import { useMemo, useState } from 'react';
import { THEATERS } from '../lib/catalog';
import { ScanReport } from '../lib/monitorEngine';

interface CatalogViewProps {
  report: ScanReport | null;
}

export function CatalogView({ report }: CatalogViewProps) {
  const [cityFilter, setCityFilter] = useState<'all' | '45' | '43'>('all');

  const rows = useMemo(() => {
    const resultByTheater = new Map(
      (report?.theaters ?? []).map((item) => [item.theater.theaterId, item])
    );
    return THEATERS.filter(
      (t) => cityFilter === 'all' || String(t.cityId) === cityFilter
    ).map((theater) => ({
      theater,
      scan: resultByTheater.get(theater.theaterId) ?? null,
    }));
  }, [cityFilter, report]);

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Catálogo Confirmado dos 7 Cinemas
            </h1>
            <p className="text-xs text-slate-600">
              IDs extraídos de{' '}
              <code className="font-mono text-slate-800">
                https://api-content.ingresso.com/v0/theaters
              </code>
              . Regra de exclusão: Cinépolis JK Iguatemi e demais unidades fora da tabela são
              ignoradas.
            </p>
          </div>

          <div
            role="group"
            aria-label="Filtrar catálogo por município"
            className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto"
          >
            {(
              [
                { id: 'all', label: 'Todos (7)' },
                { id: '45', label: 'Santo André (3)' },
                { id: '43', label: 'São Bernardo (4)' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCityFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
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

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-3 px-4">Município</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">cityId</th>
                <th className="py-3 px-4">Cinema</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">theaterId</th>
                <th className="py-3 px-4">Rede</th>
                <th className="py-3 px-4 whitespace-nowrap">Último status</th>
                <th className="py-3 px-4">SessionTypes observados</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {rows.map(({ theater, scan }) => (
                <tr key={theater.theaterId} className="hover:bg-slate-50/70">
                  <td className="py-3.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                    {theater.city}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                    {theater.cityId}
                  </td>
                  <td className="py-3.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                    {theater.name}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-900 font-medium tabular-nums">
                    {theater.theaterId}
                  </td>
                  <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                    {theater.chain}
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    {!scan ? (
                      <span className="text-xs text-slate-400">Não consultado</span>
                    ) : scan.status === 'ok' ? (
                      <span className="font-mono text-xs text-emerald-700 font-medium tabular-nums">
                        HTTP 200 · {scan.latencyMs}ms
                      </span>
                    ) : (
                      <span className="font-mono text-xs text-red-700 font-medium tabular-nums">
                        {scan.httpStatus ? `HTTP ${scan.httpStatus}` : 'Erro rede'}
                        {scan.isWafBlocked ? ' (WAF)' : ''}
                      </span>
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-xs text-slate-600 max-w-md">
                    {!scan
                      ? '—'
                      : scan.status === 'error'
                        ? scan.errorMessage
                        : scan.seenSessionTypes.length > 0
                          ? scan.seenSessionTypes.join(' · ')
                          : 'Nenhuma data na janela'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Validated API Endpoints Reference */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">
          Endpoints Validados (Ingresso.com API v0)
        </h2>
        <div className="divide-y divide-slate-100 text-xs">
          <div className="py-3 flex flex-col gap-1">
            <span className="font-medium text-slate-800">Etapa 1 — Triagem de datas e sessionTypes</span>
            <code className="font-mono text-slate-600 break-all">
              GET https://api-content.ingresso.com/v0/sessions/city/{'{cityId}'}/theater/{'{theaterId}'}/dates/partnership/{'{partnership}'}
            </code>
          </div>
          <div className="py-3 flex flex-col gap-1">
            <span className="font-medium text-slate-800">
              Etapa 2 — Detalhe leve (~6,6 KB gzip) agrupado por sessionType
            </span>
            <code className="font-mono text-slate-600 break-all">
              GET https://api-content.ingresso.com/v0/sessions/city/{'{cityId}'}/theater/{'{theaterId}'}/partnership/{'{partnership}'}/groupBy/sessionType?date=YYYY-MM-DD
            </code>
          </div>
          <div className="py-3 flex flex-col gap-1">
            <span className="font-medium text-slate-800">Regra de partnership no path</span>
            <p className="text-slate-600">
              O parâmetro <code className="font-mono text-slate-800">partnership</code> é sempre
              enviado no path (<code className="font-mono text-slate-800">home</code> gera{' '}
              <code className="font-mono text-slate-800">siteURL</code> mais limpa;{' '}
              <code className="font-mono text-slate-800">ingresso.com</code> adiciona parâmetros{' '}
              <code className="font-mono text-slate-800">ing_*</code>).
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
