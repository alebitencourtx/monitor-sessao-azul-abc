import { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { ScanReport } from '../lib/monitorEngine';

interface ReportViewProps {
  report: ScanReport | null;
}

export function ReportView({ report }: ReportViewProps) {
  const [copied, setCopied] = useState(false);

  if (!report) {
    return (
      <section className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
        Execute uma varredura primeiro para gerar a prévia do relatório por e-mail.
      </section>
    );
  }

  const fullEmailPreview = `Assunto: ${report.emailSubject}\n\n${report.emailBody}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(fullEmailPreview);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleDownloadTxt = () => {
    const blob = new Blob([fullEmailPreview], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `relatorio-sessao-azul-${report.windowStart}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Relatório por E-mail (SMTP)
            </h1>
            <p className="text-xs text-slate-600">
              Política <code className="font-mono text-slate-800">NOTIFY_ALWAYS=true</code> ·
              Tamanho:{' '}
              <span className="font-mono tabular-nums text-slate-800">
                {report.emailBody.length} caracteres
              </span>{' '}
              · Canal configurado para envio via SMTP no GitHub Actions
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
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
                  <span>Copiar relatório</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadTxt}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Baixar .txt</span>
            </button>
          </div>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 text-xs">
          <span className="font-medium text-slate-500 shrink-0">Assunto:</span>
          <span className="font-mono text-slate-900 break-all">{report.emailSubject}</span>
        </div>

        <div className="p-5 sm:p-6 bg-slate-50/50">
          <pre
            data-testid="notification-preview-text"
            className="font-mono text-xs leading-relaxed text-slate-800 whitespace-pre-wrap break-words bg-white border border-slate-200 rounded-lg p-5 overflow-x-auto"
          >
            {report.emailBody}
          </pre>
        </div>

        <div className="px-5 py-4 border-t border-slate-200 bg-white">
          <p className="text-xs text-slate-600">
            Para disparo automático a cada 6h (05h07, 11h07, 17h07 e 23h07 BRT) via GitHub Actions,
            configure os Secrets <code className="font-mono text-slate-800">SMTP_HOST</code>,{' '}
            <code className="font-mono text-slate-800">SMTP_PORT</code> (587 STARTTLS ou 465 SSL),{' '}
            <code className="font-mono text-slate-800">SMTP_USER</code>,{' '}
            <code className="font-mono text-slate-800">SMTP_PASSWORD</code>,{' '}
            <code className="font-mono text-slate-800">SMTP_FROM</code> e{' '}
            <code className="font-mono text-slate-800">SMTP_TO</code> no repositório.
          </p>
        </div>
      </section>
    </div>
  );
}
