import React, { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { useProjectStore, RESTORE_REOPEN_KEY } from './store/projectStore';
import { useSagaStore } from './store/sagaStore';
import { useSettingsStore } from './store/settingsStore';
import { useAppSettingsStore } from './store/appSettingsStore';
import { useWorkspaceStore } from './store/workspaceStore';
import { useTabStore } from './store/tabStore';
import { useI18n } from './i18n';
import { isMobile } from './utils/platform';
import { ProjectSetup } from './features/project/ProjectSetup';
import { ProjectMigrationDialog } from './features/project/ProjectMigrationDialog';
import { SagaOverview } from './features/saga/SagaOverview';
import { WorkspaceLayout } from './components/WorkspaceLayout';
import { TabBar } from './components/tab-bar';
import { TabContent } from './components/tab-bar/TabContent';
import { UpdateDialog } from './components/UpdateDialog';
import { CloseGuard } from './features/settings/CloseGuard';
import { EulaDialog } from './features/eula/EulaDialog';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { useSpellCheckSettings } from './features/editor/spell/useSpellCheckSettings';
import { saveActiveScene } from './utils/sceneSaver';

const App: React.FC = () => {
  const { isOpen, openProject, activePath, currentProject } = useProjectStore();
  const { currentSaga, syncSagaWithProject } = useSagaStore();
  const { settings, loadSettings, isLoaded } = useSettingsStore();
  const {
    settings: appSettings,
    loadSettings: loadAppSettings,
    isLoaded: appSettingsLoaded,
  } = useAppSettingsStore();
  const { language, setLanguage } = useI18n();
  const [wordCount, setWordCount] = useState(0);
  const [readTime, setReadTime] = useState(0);

  // Atajo de guardado: guarda la escena activa aunque el autoguardado este
  // desactivado en los ajustes de la aplicacion.
  useKeyboardShortcuts({
    onSave: () => {
      void saveActiveScene();
    },
  });

  // Ajustes de la aplicacion: se cargan siempre, haya proyecto abierto o no.
  useEffect(() => {
    loadAppSettings();
  }, [loadAppSettings]);

  // El idioma es un ajuste de la aplicacion, no de la novela.
  useEffect(() => {
    if (appSettingsLoaded && appSettings.language && appSettings.language !== language) {
      setLanguage(appSettings.language);
    }
  }, [appSettingsLoaded, appSettings.language, language, setLanguage]);

  useEffect(() => {
    if (isOpen && !isLoaded) {
      loadSettings();
    }
  }, [isOpen, isLoaded, loadSettings]);

  // Tema de la interfaz. El atributo `data-theme` es lo que selecciona la
  // paleta en index.css: hay que asignarlo siempre con el nombre del tema
  // (los temas oscuros no tienen bloque propio y usan la paleta base).
  useEffect(() => {
    const theme = appSettings.theme;
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.classList.toggle('dark', theme !== 'light');
  }, [appSettings.theme]);

  // Zoom de la interfaz y comportamiento de la ventana.
  useEffect(() => {
    if (!appSettingsLoaded) return;

    // Las llamadas a la ventana pueden lanzar si el runtime no esta disponible:
    // un fallo aqui no debe derribar la aplicacion.
    try {
      // En Android no hay ventana que dimensionar ni zoom que aplicar: el
      // WebView ocupa la pantalla y el sistema pone el tamaño.
      if (!isMobile()) {
        getCurrentWebview().setZoom(appSettings.interfaceZoom).catch(() => {});
        getCurrentWindow().setAlwaysOnTop(appSettings.alwaysOnTop).catch(() => {});
        getCurrentWindow().setResizable(appSettings.resizable).catch(() => {});
      }
    } catch (error) {
      console.error(error);
    }
  }, [
    appSettingsLoaded,
    appSettings.interfaceZoom,
    appSettings.alwaysOnTop,
    appSettings.resizable,
  ]);

  // Corrector ortografico: los ajustes son de la aplicacion, no de la novela.
  useSpellCheckSettings();

  // Tras restaurar un snapshot el proyecto se sustituye entero y la interfaz
  // se recarga: hay que volver a abrirlo para no dejar al usuario en la
  // biblioteca con el trabajo a medias.
  useEffect(() => {
    if (isOpen) return;
    const path = sessionStorage.getItem(RESTORE_REOPEN_KEY);
    if (!path) return;
    sessionStorage.removeItem(RESTORE_REOPEN_KEY);
    void openProject(path);
  }, [isOpen, openProject]);

  // Abrir automaticamente el ultimo proyecto, si el usuario lo pidio.
  useEffect(() => {
    if (!appSettingsLoaded || !appSettings.openLastProjectOnStart || isOpen) return;

    let cancelled = false;
    invoke<{ path: string; kind: string }[]>('get_recent_projects')
      .then((projects) => {
        if (cancelled || !projects.length) return;
        const ultimo = projects[0];
        // Lo ultimo puede ser una saga: se abre su vista general.
        if (ultimo.kind === 'saga') {
          useSagaStore.getState().openSaga(ultimo.path);
          return;
        }
        openProject(ultimo.path);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [appSettingsLoaded, appSettings.openLastProjectOnStart, isOpen, openProject]);

  // Load workspace state when project opens
  const { loadWorkspaceState } = useWorkspaceStore();
  useEffect(() => {
    if (isOpen) {
      loadWorkspaceState();
    }
  }, [isOpen, loadWorkspaceState]);

  // Load tabs when project opens
  const { loadTabs, tabs } = useTabStore();
  useEffect(() => {
    if (isOpen) {
      loadTabs();
    }
  }, [isOpen, loadTabs]);

  // If no tabs are open, initialize with the metrics view: the section that
  // opens when you enter a novel.
  useEffect(() => {
    if (isOpen && tabs.length === 0) {
      const { openTab } = useTabStore.getState();
      openTab({ type: 'metrics', title: 'Metrics' });
    }
  }, [isOpen, tabs.length]);

  // Si la novela abierta no es de la saga que estaba viendo, la saga se deja
  // en el aire: la biblioteca manda, no la saga.
  useEffect(() => {
    if (!isOpen) return;
    syncSagaWithProject(activePath);
  }, [isOpen, activePath, currentProject?.id, syncSagaWithProject]);

  if (!isOpen) {
    return (
      <>
        {/* Una saga abierta muestra su vista general; si no, la biblioteca. */}
        {currentSaga ? <SagaOverview /> : <ProjectSetup />}
        <CloseGuard />
        {/* Mientras no se acepte la licencia, este dialogo bloquea la aplicacion. */}
        <EulaDialog />
        {/* Aviso de migracion: aparece en la biblioteca, antes de abrir la novela. */}
        <ProjectMigrationDialog />
      </>
    );
  }

  // Theme-specific gradient overlays (only for dark themes)
  const themeOverlayClass = appSettings.theme === 'light'
    ? 'bg-[var(--color-bg-primary)]'
    : appSettings.theme === 'aurora'
      ? 'bg-gradient-to-b from-amber-500/5 via-[var(--color-bg-primary)] to-[var(--color-bg-primary)]'
      : appSettings.theme === 'noir'
        ? 'bg-gradient-to-b from-slate-900 via-[var(--color-bg-primary)] to-black'
        : 'bg-gradient-to-b from-amber-900/10 via-[var(--color-bg-primary)] to-[var(--color-bg-primary)]';

  const appShellClass = settings.focus_mode === 'focus'
    ? 'bg-[var(--color-bg-primary)] text-[var(--color-text-primary)]'
    : settings.focus_mode === 'distraction-free'
      ? 'bg-black text-slate-100'
      : 'bg-[var(--color-bg-primary)] text-[var(--color-text-secondary)]';

  return (
    <div className={`min-h-[100dvh] ${appShellClass}`}>
      <div className={`absolute inset-0 pointer-events-none ${themeOverlayClass}`} />
      <div className="relative z-10 h-[100dvh]">
        <WorkspaceLayout wordCount={wordCount} readTime={readTime} tabBar={<TabBar />}>
          <TabContent
            onStatsUpdate={(words, read) => {
              setWordCount(words);
              setReadTime(read);
            }}
          />
        </WorkspaceLayout>
        {/* En Android las actualizaciones las instala la tienda o se
            reinstala el APK a mano: el autoactualizador no aplica. */}
        {!isMobile() && <UpdateDialog />}
      </div>

      <CloseGuard />

      {/* Mientras no se acepte la licencia, este dialogo bloquea la aplicacion. */}
      <EulaDialog />

      {/* Puede quedar una migracion pendiente si se pide abrir otra novela. */}
      <ProjectMigrationDialog />
    </div>
  );
};

export default App;
