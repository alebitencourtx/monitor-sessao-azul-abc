import { Bell, Building2, Code2, ListFilter, Radar, X } from 'lucide-react';

export type NavSection = 'monitor' | 'types' | 'catalog' | 'report' | 'python';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  matchedCount: number | null;
  distinctTypesCount: number | null;
  errorCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface NavItemConfig {
  id: NavSection;
  label: string;
  icon: typeof Radar;
  meta?: string;
}

export function Sidebar({
  activeSection,
  onSelectSection,
  matchedCount,
  distinctTypesCount,
  errorCount,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navItems: NavItemConfig[] = [
    {
      id: 'monitor',
      label: 'Monitoramento',
      icon: Radar,
      meta: matchedCount !== null ? String(matchedCount) : undefined,
    },
    {
      id: 'types',
      label: 'Tipos de Sessão',
      icon: ListFilter,
      meta: distinctTypesCount !== null ? String(distinctTypesCount) : undefined,
    },
    {
      id: 'catalog',
      label: 'Catálogo de Cinemas',
      icon: Building2,
      meta: '7',
    },
    {
      id: 'report',
      label: 'Relatório & Alertas',
      icon: Bell,
      meta: errorCount > 0 ? `${errorCount} erro${errorCount > 1 ? 's' : ''}` : undefined,
    },
    {
      id: 'python',
      label: 'Python & Actions',
      icon: Code2,
      meta: '8 arq.',
    },
  ];

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      <div className="flex items-center justify-between px-6 h-16 border-b border-slate-200">
        <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          Sessão Azul ABC
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Fechar menu de navegação"
          className="lg:hidden p-2 -mr-2 text-slate-500 hover:text-slate-900 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      <nav aria-label="Navegação principal" className="flex-1 px-3 py-5 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                onCloseMobile();
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                isActive
                  ? 'bg-blue-50 text-blue-800'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${isActive ? 'text-blue-700' : 'text-slate-400'}`}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </span>
              {item.meta && (
                <span
                  className={`font-mono text-xs tabular-nums shrink-0 ${
                    isActive ? 'text-blue-700 font-semibold' : 'text-slate-400'
                  }`}
                >
                  {item.meta}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="px-6 py-4 border-t border-slate-200 text-xs text-slate-500 space-y-1">
        <p className="font-medium text-slate-700">Rotina GitHub Actions</p>
        <p className="font-mono tabular-nums text-slate-500">A cada 6h · D+0 a D+10</p>
        <p className="text-slate-500">05:07 · 11:07 · 17:07 · 23:07 BRT</p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block lg:w-64 lg:shrink-0">{sidebarContent}</aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Menu de navegação"
        >
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[82vw] h-full z-10">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
