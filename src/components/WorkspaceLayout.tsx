import React, { useState, useEffect } from 'react';
import { useProjectStore } from '../store/projectStore';
import { useSagaStore } from '../store/sagaStore';
import { useSettingsStore } from '../store/settingsStore';
import { useAppSettingsStore } from '../store/appSettingsStore';
import { openMainViewTab } from '../store/tabStore';
import { APP_VERSION } from '../utils/version';
import { useI18n } from '../i18n';
import { SearchPanel } from '../features/search/SearchPanel';
import { AppSettingsDialog } from '../features/settings/AppSettingsDialog';
import { DailyGoalIndicator } from './DailyGoalIndicator';
import {
  BookOpen,
  Sparkles,
  BarChart3,
  Calendar,
  Feather,
  Settings,
  Compass,
  FileUp,
  FileDown,
  Globe,
  Search,
  Maximize2,
  Minimize2,
  LogOut,
  Users,
  ScrollText,
  Layers,
  Wand2,
} from 'lucide-react';

// Type for navigation views that can be opened as tabs
type MainViewTabType = 'metrics' | 'style' | 'corkboard' | 'manuscript' | 'universe' | 'timeline' | 'calendars' | 'settings' | 'about' | 'versioning' | 'import' | 'export' | 'character-tracking' | 'prompts';

interface WorkspaceLayoutProps {
  children: React.ReactNode;
  wordCount?: number;
  readTime?: number;
  tabBar?: React.ReactNode;
}

export const WorkspaceLayout: React.FC<WorkspaceLayoutProps> = ({
  children,
  wordCount = 0,
  readTime = 0,
  tabBar,
}) => {
  const { currentProject, closeProject, activePath } = useProjectStore();
  const { currentSaga, closeSaga } = useSagaStore();
  const { settings, saveSettings } = useSettingsStore();
  const { settings: appSettings } = useAppSettingsStore();
  const showWordCount = appSettings.showWordCount;
  const [searchOpen, setSearchOpen] = useState(false);
  const [appSettingsOpen, setAppSettingsOpen] = useState(false);
  const { t } = useI18n();

  // Si la novela abierta es de una saga, se puede volver a la vista de la saga
  // sin salir de la novela.
  const sagaDeLaNovela =
    currentSaga && activePath && currentSaga.novels.some((n) => n.path.toLowerCase() === activePath.toLowerCase())
      ? currentSaga
      : null;

  /** Salir de la novela. Si es de una saga, tambien sale de la saga. */
  const exitToLibrary = async () => {
    await closeProject();
    closeSaga();
  };

  // Keyboard shortcut: Ctrl+Shift+F to open search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'F') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
      if (e.key === 'Escape' && searchOpen) {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [searchOpen]);

  const toggleFocusMode = () => {
    const next = settings.focus_mode === 'standard' ? 'focus' : 'standard';
    saveSettings({ ...settings, focus_mode: next });
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-[var(--color-bg-primary)] text-[var(--color-text-primary)] overflow-hidden font-sans selection:bg-[var(--color-accent)] selection:text-[var(--color-text-inverse)]">
      {/* Top bar */}
      <header className="h-12 border-b border-[var(--color-border)] bg-[var(--color-bg-primary)]/80 backdrop-blur-sm flex items-center justify-between px-4 z-20 shrink-0">
        {/* Left — back + project info */}
        <div className="flex items-center gap-3 min-w-0">
          {/* Back button */}
          <button
            onClick={() => openMainViewTab('manuscript')}
            className="w-8 h-8 flex items-center justify-center rounded-md text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)] transition-colors duration-150 shrink-0"
            title="{t('common.backToManuscript')}"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>

          {/* Exit button */}
          <button
            onClick={exitToLibrary}
            className="w-8 h-8 flex items-center justify-center rounded-md text-[var(--color-text-muted)] hover:text-red-400 hover:bg-[var(--color-bg-hover)] transition-colors duration-150 shrink-0"
            title={t('common.exitToProjectSelector')}
          >
            <LogOut className="w-4 h-4" />
          </button>

          {/* Project info */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 bg-gradient-to-br from-amber-500/80 to-orange-600/80 rounded flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4 text-white/90" />
            </div>
            <div className="min-w-0 flex flex-col">
              <span className="text-sm text-[var(--color-text-primary)] font-semibold truncate leading-tight">{currentProject?.title}</span>
              {currentProject?.author && (
                <span className="text-[11px] text-[var(--color-text-muted)] truncate leading-tight">{currentProject.author}</span>
              )}
            </div>
          </div>
          {currentProject?.genre && (
            <span className="text-[10px] text-[var(--color-accent)] bg-[var(--color-accent-bg)] px-1.5 py-0.5 rounded border border-[var(--color-accent-border)] shrink-0">
              {currentProject.genre}
            </span>
          )}

          {/* La saga a la que pertenece la novela, si la hay */}
          {sagaDeLaNovela && (
            <>
              <button
                onClick={() => closeProject()}
                className="lib-ring flex items-center gap-1.5 rounded-full border border-[var(--color-accent-border)] bg-[var(--color-accent-bg)] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--color-accent)] transition-opacity hover:opacity-80 shrink-0"
                title={t('saga.backToSaga')}
              >
                <Layers className="w-3 h-3" />
                {sagaDeLaNovela.title}
              </button>

              {/* El universo, la linea temporal y los calendarios son los de la saga */}
              <span
                className="lib-ring flex items-center gap-1.5 rounded-full border border-[var(--color-border)] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--color-text-muted)] shrink-0"
                title={t('saga.sharedBadgeHint')}
              >
                <Globe className="w-3 h-3" />
                {t('saga.sharedBadge')}
              </span>
            </>
          )}
        </div>

        {/* Right — search + focus mode */}
        <div className="flex items-center gap-1">
          {/* Search */}
          <div className={`items-center gap-2 transition-all duration-200 ${searchOpen ? 'flex' : 'flex'}`}>
            {searchOpen ? (
              <div className="w-[420px] h-[500px] absolute top-14 right-4 z-50 shadow-2xl rounded-2xl overflow-hidden">
                <SearchPanel />
              </div>
            ) : (
              <button
                onClick={() => setSearchOpen(true)}
                className="w-8 h-8 flex items-center justify-center rounded text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)] transition-colors duration-150"
                title="Search (Ctrl+Shift+F)"
              >
                <Search className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Ajustes de la aplicacion */}
          <button
            onClick={() => setAppSettingsOpen(true)}
            className="w-8 h-8 flex items-center justify-center rounded text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)] transition-colors duration-150"
            title={t('appSettings.title')}
          >
            <Settings className="w-3.5 h-3.5" />
          </button>

          {/* Focus mode toggle */}
          <button
            onClick={toggleFocusMode}
            className={`w-8 h-8 flex items-center justify-center rounded transition-colors duration-150 ${
              settings.focus_mode !== 'standard'
                ? 'text-[var(--color-accent)] bg-[var(--color-accent-bg)] hover:bg-[var(--color-accent-bg)]'
                : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)]'
            }`}
            title={settings.focus_mode === 'standard' ? t('ui.enableFocusMode') : t('ui.disableFocusMode')}
          >
            {settings.focus_mode === 'standard' ? (
              <Maximize2 className="w-3.5 h-3.5" />
            ) : (
              <Minimize2 className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </header>

      {/* Main Workspace Area */}
      <div className="flex-1 flex overflow-hidden">
        {/* Navigation Bar (Slim Left Column) */}
        <nav className="w-48 border-r border-[var(--color-border)] bg-gradient-to-b from-[var(--color-bg-secondary)] to-[var(--color-bg-primary)] flex flex-col shrink-0">
          {/* Logo area */}
          <div className="px-4 pt-5 pb-4">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 bg-gradient-to-br from-amber-500 to-orange-600 rounded flex items-center justify-center">
                <Sparkles className="w-3.5 h-3.5 text-white" />
              </div>
              <span className="text-xs font-semibold tracking-widest text-[var(--color-text-secondary)] uppercase">Aetheria</span>
            </div>
          </div>

          {/* Section label */}
          <div className="px-4 mb-1">
            <span className="text-[10px] text-[var(--color-text-muted)] uppercase tracking-widest font-medium">Project</span>
          </div>

          {/* Navigation items */}
          <div className="flex flex-col gap-0.5 px-2">
            {([
              { view: 'metrics' as MainViewTabType, icon: BarChart3, labelKey: 'nav.metrics' },
              { view: 'style' as MainViewTabType, icon: Feather, labelKey: 'nav.style' },
              { view: 'corkboard' as MainViewTabType, icon: ScrollText, labelKey: 'nav.corkboard' },
              { view: 'manuscript' as MainViewTabType, icon: BookOpen, labelKey: 'nav.manuscript' },
              { view: 'universe' as MainViewTabType, icon: Compass, labelKey: 'nav.universe' },
              { view: 'character-tracking' as MainViewTabType, icon: Users, labelKey: 'nav.characterTracking' },
              { view: 'timeline' as MainViewTabType, icon: Calendar, labelKey: 'nav.timeline' },
              { view: 'calendars' as MainViewTabType, icon: Globe, labelKey: 'nav.calendars' },
            ] as { view: MainViewTabType; icon: React.ComponentType<{ className?: string }>; labelKey: string }[]).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.view}
                  onClick={() => openMainViewTab(item.view)}
                  className="group relative flex items-center gap-2.5 pl-3 pr-2 py-2 rounded text-left transition-all duration-150 text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]"
                >
                  <Icon className="w-4 h-4 shrink-0 transition-colors text-[var(--color-text-muted)] group-hover:text-[var(--color-text-secondary)]" />
                  <span className="text-xs font-medium flex-1 tracking-wide">{t(item.labelKey)}</span>
                </button>
              );
            })}
          </div>

          {/* Tools section */}
          <div className="px-4 mt-4 mb-1">
            <span className="text-[10px] text-[var(--color-text-muted)] uppercase tracking-widest font-medium">Tools</span>
          </div>
          <div className="flex flex-col gap-0.5 px-2">
            {([
              { view: 'import' as MainViewTabType, icon: FileUp, labelKey: 'nav.import' },
              { view: 'export' as MainViewTabType, icon: FileDown, labelKey: 'nav.export' },
              { view: 'prompts' as MainViewTabType, icon: Wand2, labelKey: 'nav.prompts' },
            ] as { view: MainViewTabType; icon: React.ComponentType<{ className?: string }>; labelKey: string }[]).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.view}
                  onClick={() => openMainViewTab(item.view)}
                  className="group relative flex items-center gap-2.5 pl-3 pr-2 py-2 rounded text-left transition-all duration-150 text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]"
                >
                  <Icon className="w-4 h-4 shrink-0 transition-colors text-[var(--color-text-muted)] group-hover:text-[var(--color-text-secondary)]" />
                  <span className="text-xs font-medium flex-1 tracking-wide">{t(item.labelKey)}</span>
                </button>
              );
            })}
          </div>

          {/* Config section */}
          <div className="px-4 mt-4 mb-1">
            <span className="text-[10px] text-[var(--color-text-muted)] uppercase tracking-widest font-medium">Settings</span>
          </div>

          <div className="flex flex-col gap-0.5 px-2">
            {([
              { view: 'settings' as MainViewTabType, icon: Settings, labelKey: 'nav.settings' },
              { view: 'about' as MainViewTabType, icon: FileUp, labelKey: 'nav.about' },
            ] as { view: MainViewTabType; icon: React.ComponentType<{ className?: string }>; labelKey: string }[]).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.view}
                  onClick={() => openMainViewTab(item.view)}
                  className="group relative flex items-center gap-2.5 pl-3 pr-2 py-2 rounded text-left transition-all duration-150 text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]"
                >
                  <Icon className="w-4 h-4 shrink-0 transition-colors text-[var(--color-text-muted)] group-hover:text-[var(--color-text-secondary)]" />
                  <span className="text-xs font-medium flex-1 tracking-wide">{t(item.labelKey)}</span>
                </button>
              );
            })}
          </div>

          {/* Spacer */}
          <div className="flex-1" />


          {/* Version */}
          <div className="pb-4 text-center">
            <button
              onClick={() => openMainViewTab('versioning')}
              className="text-xs text-[var(--color-text-muted)] font-mono hover:text-[var(--color-accent)] transition-colors cursor-pointer"
            >
              v{APP_VERSION}
            </button>
          </div>
        </nav>

        {/* Central Work Area */}
        <main className="flex-1 flex flex-col min-h-0 bg-[var(--color-bg-primary)] overflow-hidden">
          {tabBar}
          {/* El contenido de la pestana se recorta en su propia caja: si no,
              un panel alto (por ejemplo el editor de una entrada del universo)
              empuja a la barra de pestanas hasta dejarla con cero de alto. */}
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {children}
          </div>
        </main>
      </div>

      {/* Bottom Status Bar */}
      <footer className="h-10 border-t border-[var(--color-border)] bg-[var(--color-bg-primary)]/80 flex items-center justify-between px-4 text-xs text-[var(--color-text-muted)] shrink-0 select-none">
        <div className="flex items-center gap-4">
          {showWordCount && (
            <>
              <span>{t('common.words')}: <strong className="text-[var(--color-text-secondary)]">{wordCount}</strong></span>
              <span className="opacity-40">·</span>
            </>
          )}
          <span>{t('common.reading')}: <strong className="text-[var(--color-text-secondary)]">~{readTime} min</strong></span>
          <span className="opacity-40">·</span>
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
            <span className="text-emerald-500 font-semibold">{t('common.offline')}</span>
          </div>
        </div>

        {showWordCount && <DailyGoalIndicator />}
      </footer>

      <AppSettingsDialog open={appSettingsOpen} onClose={() => setAppSettingsOpen(false)} />
    </div>
  );
};
