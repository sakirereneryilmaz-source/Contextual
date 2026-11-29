import type { JSX } from 'react'
import {
  BookMarked,
  ChevronsLeft,
  ChevronsRight,
  History,
  Home,
  LibraryBig,
  Plus,
  Settings,
  Sparkles
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useAppStore, type AppView } from '../../stores/appStore'
import { useSettingsStore } from '../../stores/settingsStore'
import { useLibraryStore } from '../../stores/libraryStore'
import { useOpenPdf } from '../../hooks/useOpenPdf'
import { errorMessage } from '../../services/ipc'
import { toast } from '../../stores/toastStore'
import { cn } from '../../utils/cn'
import { BrandMark } from './BrandMark'

interface NavItem {
  view: AppView
  label: string
  icon: LucideIcon
}

const navItems: NavItem[] = [
  { view: 'home', label: 'Home', icon: Home },
  { view: 'documents', label: 'My Documents', icon: LibraryBig },
  { view: 'vocabulary', label: 'Vocabulary', icon: BookMarked },
  { view: 'history', label: 'Reading History', icon: History }
]

export function Sidebar(): JSX.Element {
  const view = useAppStore((state) => state.view)
  const navigate = useAppStore((state) => state.navigate)
  const appInfo = useAppStore((state) => state.appInfo)
  const settings = useSettingsStore((state) => state.settings)
  const ai = useSettingsStore((state) => state.ai)
  const updateSettings = useSettingsStore((state) => state.update)
  const opening = useLibraryStore((state) => state.opening)
  const openPdf = useOpenPdf()
  const collapsed = settings.sidebarCollapsed
  const activeView = view === 'reader' ? 'documents' : view

  const toggleCollapsed = async (): Promise<void> => {
    try {
      await updateSettings({ sidebarCollapsed: !collapsed })
    } catch (error) {
      toast({ title: 'Could not update the sidebar', description: errorMessage(error), variant: 'error' })
    }
  }

  return (
    <aside
      className={cn(
        'app-drag-region flex h-full shrink-0 flex-col border-r border-line/70 bg-sidebar transition-[width] duration-200 ease-smooth',
        collapsed ? 'w-[74px]' : 'w-[252px]'
      )}
      data-testid="app-sidebar"
    >
      <div className={cn('app-drag-region flex items-center gap-2.5 px-4 pb-4', collapsed ? 'justify-center pt-10' : 'pt-10')}>
        <div className={cn('flex min-w-0 items-center gap-2.5', collapsed && 'justify-center')}>
          <BrandMark size={30} />
          {!collapsed ? (
            <div className="min-w-0">
              <p className="truncate font-serif text-[17px] font-semibold tracking-[-0.01em] text-ink">
                Contextual
              </p>
              <p className="text-[9.5px] font-medium uppercase tracking-[0.14em] text-faint">
                Read · Hover · Understand
              </p>
            </div>
          ) : null}
        </div>
        {!collapsed ? (
          <button
            type="button"
            onClick={() => void toggleCollapsed()}
            className="ml-auto rounded-md p-1.5 text-faint transition-colors hover:bg-ink/5 hover:text-ink"
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
          >
            <ChevronsLeft size={16} />
          </button>
        ) : null}
      </div>

      <div className={cn('px-3 pt-1 pb-2', collapsed && 'px-2')}>
        <button
          type="button"
          onClick={() => void openPdf()}
          disabled={opening}
          className={cn(
            'flex w-full items-center justify-center gap-2 rounded-xl bg-accent font-medium text-white shadow-sm transition-all hover:bg-accent/90 active:scale-[0.98] disabled:opacity-60',
            collapsed ? 'h-9 w-9 mx-auto p-0' : 'h-9 px-3 text-[12.5px]'
          )}
          title="Belge Aç (PDF, Word)"
        >
          <Plus size={16} aria-hidden />
          {!collapsed ? <span>Belge Aç (PDF, Word)</span> : null}
        </button>
      </div>

      <nav className={cn('mt-1 flex flex-1 flex-col gap-0.5', collapsed ? 'px-2.5' : 'px-3')}>
        {navItems.map((item) => {
          const Icon = item.icon
          const active = activeView === item.view
          return (
            <button
              key={item.view}
              type="button"
              onClick={() => navigate(item.view)}
              title={collapsed ? item.label : undefined}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'group flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-left text-[12.5px] font-medium transition-colors',
                active
                  ? 'bg-accent-soft text-accent-strong'
                  : 'text-muted hover:bg-ink/[0.045] hover:text-ink',
                collapsed && 'justify-center px-0'
              )}
              data-testid={`nav-${item.view}`}
            >
              <Icon
                size={17}
                strokeWidth={active ? 2.1 : 1.8}
                className={cn('shrink-0', active ? 'text-accent-strong' : 'text-muted group-hover:text-ink')}
                aria-hidden
              />
              {!collapsed ? <span className="truncate">{item.label}</span> : null}
              {active && !collapsed ? (
                <span className="ml-auto h-1.5 w-1.5 rounded-full bg-accent" aria-hidden />
              ) : null}
            </button>
          )
        })}

        <div className="mt-auto pb-2">
          <button
            type="button"
            onClick={() => navigate('settings')}
            title={collapsed ? 'Settings' : undefined}
            aria-current={view === 'settings' ? 'page' : undefined}
            className={cn(
              'group flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[12.5px] font-medium transition-colors',
              view === 'settings'
                ? 'bg-accent-soft text-accent-strong'
                : 'text-muted hover:bg-ink/[0.045] hover:text-ink',
              collapsed && 'justify-center px-0'
            )}
            data-testid="nav-settings"
          >
            <Settings size={17} strokeWidth={view === 'settings' ? 2.1 : 1.8} className="shrink-0" aria-hidden />
            {!collapsed ? <span>Settings</span> : null}
          </button>
        </div>
      </nav>

      <div className={cn('border-t border-line/70 p-3', collapsed && 'flex flex-col items-center px-2')}>
        {!collapsed ? (
          <button
            type="button"
            onClick={() => navigate('settings')}
            className="mb-3 w-full rounded-xl border border-line/80 bg-surface/60 px-3 py-2.5 text-left transition-colors hover:border-accent/30 hover:bg-surface"
          >
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  ai.hasApiKey ? 'bg-accent' : 'bg-warm'
                )}
              />
              <span className="text-[11px] font-semibold text-ink">
                {ai.hasApiKey ? 'AI ready' : 'AI needs setup'}
              </span>
              <Sparkles size={12} className="ml-auto text-faint" aria-hidden />
            </div>
            <p className="mt-1 truncate text-[10.5px] text-muted">
              {ai.hasApiKey ? ai.model : 'Add a provider key to translate'}
            </p>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => navigate('settings')}
            title={ai.hasApiKey ? `AI ready · ${ai.model}` : 'AI needs setup'}
            className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg hover:bg-ink/5"
            aria-label="AI settings"
          >
            <span className={cn('h-2 w-2 rounded-full', ai.hasApiKey ? 'bg-accent' : 'bg-warm')} />
          </button>
        )}
        <div className={cn('flex items-center', collapsed ? 'flex-col gap-1' : 'justify-between px-1')}>
          {!collapsed ? (
            <span className="text-[10px] text-faint" title={appInfo?.dataPath}>
              Contextual {appInfo?.version ?? '1.0.0'}
            </span>
          ) : null}
          <button
            type="button"
            onClick={() => void toggleCollapsed()}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="rounded-md p-1 text-faint transition-colors hover:bg-ink/5 hover:text-ink"
          >
            {collapsed ? <ChevronsRight size={15} /> : <span className="text-[10px]">v1.0</span>}
          </button>
        </div>
      </div>
    </aside>
  )
}
