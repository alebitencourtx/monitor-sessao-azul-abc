import { useEffect, useState } from 'react';
import { Check, Copy, Download, FileCode2 } from 'lucide-react';

interface PythonRepoFile {
  path: string;
  language: string;
  description: string;
  content: string;
}

export function PythonRepoView() {
  const [files, setFiles] = useState<PythonRepoFile[]>([]);
  const [selectedPath, setSelectedPath] = useState<string>('src/main.py');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    const loadFiles = async () => {
      try {
        const isStaticPages =
          typeof window !== 'undefined' && window.location.hostname.endsWith('.github.io');
        let res = await fetch(isStaticPages ? './data/python-files.json' : '/api/python-files');
        const contentType = res.headers.get('content-type') || '';
        if (!isStaticPages && (!res.ok || !contentType.includes('application/json'))) {
          res = await fetch('./data/python-files.json');
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { files: PythonRepoFile[] };
        if (!active) return;
        setFiles(data.files);
        if (data.files.length > 0 && !data.files.some((f) => f.path === selectedPath)) {
          setSelectedPath(data.files[0].path);
        }
      } catch {
        if (!active) return;
        setError('Não foi possível carregar os arquivos Python.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadFiles();

    return () => {
      active = false;
    };
  }, []);

  const currentFile = files.find((f) => f.path === selectedPath) ?? files[0] ?? null;

  const handleCopyFile = async () => {
    if (!currentFile) return;
    try {
      await navigator.clipboard.writeText(currentFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleDownloadFile = () => {
    if (!currentFile) return;
    const blob = new Blob([currentFile.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = currentFile.path.split('/').pop() || 'file.txt';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadSetupScript = () => {
    if (files.length === 0) return;
    const lines: string[] = [
      '#!/usr/bin/env bash',
      'set -euo pipefail',
      '',
      'mkdir -p monitor-sessao-azul/src monitor-sessao-azul/tests monitor-sessao-azul/.github/workflows',
      'cd monitor-sessao-azul',
      'touch src/__init__.py tests/__init__.py',
      '',
    ];

    for (const file of files) {
      const marker = 'EOF_MONITOR_FILE';
      lines.push(`cat <<'${marker}' > "${file.path}"`);
      lines.push(file.content.trimEnd());
      lines.push(marker);
      lines.push('');
    }

    lines.push('echo "Projeto Python + GitHub Actions criado em ./monitor-sessao-azul"');

    const blob = new Blob([lines.join('\n')], { type: 'text/x-shellscript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'criar-monitor-sessao-azul.sh';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Pacote Python + GitHub Actions
            </h1>
            <p className="text-xs text-slate-600">
              Implementação completa pronta para deploy em repositório GitHub (cron{' '}
              <code className="font-mono text-slate-800">7 2,8,14,20 * * *</code> · a cada 6h em
              Brasília + <code className="font-mono text-slate-800">workflow_dispatch</code> para
              POCs).
            </p>
          </div>

          <button
            type="button"
            disabled={files.length === 0}
            onClick={handleDownloadSetupScript}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:bg-slate-300 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Baixar repositório (.sh)</span>
          </button>
        </div>

        {loading ? (
          <div className="p-6 space-y-3">
            <div className="h-8 bg-slate-100 rounded animate-pulse w-1/3" />
            <div className="h-64 bg-slate-100 rounded animate-pulse" />
          </div>
        ) : error ? (
          <div className="p-6 text-sm text-red-700">{error}</div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12">
            {/* File Explorer Sidebar */}
            <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 p-3 bg-slate-50/50 space-y-1">
              {files.map((file) => {
                const active = currentFile?.path === file.path;
                return (
                  <button
                    key={file.path}
                    type="button"
                    title={file.path}
                    onClick={() => setSelectedPath(file.path)}
                    aria-current={active ? 'true' : undefined}
                    className={`w-full text-left flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-mono focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                      active
                        ? 'bg-blue-50 text-blue-800 font-semibold'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <FileCode2
                      className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-blue-700' : 'text-slate-400'}`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{file.path}</span>
                  </button>
                );
              })}
            </div>

            {/* File Content Viewer */}
            <div className="lg:col-span-8 flex flex-col min-w-0">
              {currentFile && (
                <>
                  <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white">
                    <div className="min-w-0 space-y-0.5">
                      <p
                        data-testid="selected-python-filepath"
                        className="font-mono text-xs font-semibold text-slate-900 truncate"
                      >
                        {currentFile.path}
                      </p>
                      <p className="text-xs text-slate-500">{currentFile.description}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={handleCopyFile}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                      >
                        {copied ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                            <span>Copiado</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Copiar</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadFile}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Baixar</span>
                      </button>
                    </div>
                  </div>
                  <div className="p-5 bg-slate-950 text-slate-100 overflow-x-auto max-h-[560px]">
                    <pre className="font-mono text-xs leading-relaxed">
                      <code>{currentFile.content}</code>
                    </pre>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
