import React, { useEffect, useMemo, useState } from 'react';
import { useProjectStore } from '../../store/projectStore';
import type { RecentProject } from '../../store/projectStore';
import { useSagaStore, esUri } from '../../store/sagaStore';
import { useI18n } from '../../i18n';
import { isMobile } from '../../utils/platform';
import { invoke } from '@tauri-apps/api/core';
import { open, save } from '@tauri-apps/plugin-dialog';
import { Plus, Feather, Search, X, Sparkles, Settings, Layers } from 'lucide-react';
import { AppSettingsDialog } from '../settings/AppSettingsDialog';
import { BookCover, SagaCover } from './BookCover';
import { GENRES, genreLabel } from './genres';
import './library.css';

interface ProjectProgress {
  last_scene_title: string | null;
  scenes_total: number;
  scenes_written: number;
}

export const ProjectSetup: React.FC = () => {
  const { t, language } = useI18n();
  const { createProject, openProject, error, isLoading, clearError, loadRecentProjects, recentProjects, isOpen } = useProjectStore();
  const { createSaga, openSaga, error: sagaError, clearError: clearSagaError } = useSagaStore();
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [genre, setGenre] = useState('');
  const [synopsis, setSynopsis] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [createdPath, setCreatedPath] = useState<string | null>(null);
  /** Lo que se acaba de crear: en el movil no hay ruta que enseñar, solo el titulo. */
  const [createdTitle, setCreatedTitle] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [progress, setProgress] = useState<ProjectProgress | null>(null);
  const [appSettingsOpen, setAppSettingsOpen] = useState(false);
  /** Cuando esta marcada, lo que se crea es una saga y no una novela suelta. */
  const [isSaga, setIsSaga] = useState(false);
  /** En movil las sagas se eligen de la biblioteca: no hay selector de carpetas. */
  const [showSagaPicker, setShowSagaPicker] = useState(false);

  useEffect(() => {
    loadRecentProjects();
  }, [loadRecentProjects]);

  // La novela más reciente es la que encabeza la biblioteca.
  const featured = recentProjects[0] ?? null;

  // Una saga no tiene escenas propias: su progreso no se cuenta.
  const featuredIsSaga = featured?.kind === 'saga';

  useEffect(() => {
    if (!featured || featured.kind === 'saga') {
      setProgress(null);
      return;
    }

    let cancelled = false;
    invoke<ProjectProgress>('get_project_progress', { path: featured.path })
      .then((data) => {
        if (!cancelled) setProgress(data);
      })
      .catch(() => {
        if (!cancelled) setProgress(null);
      });

    return () => {
      cancelled = true;
    };
  }, [featured?.path, featured?.kind]);

  const filteredProjects = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return recentProjects;

    return recentProjects.filter((project) => {
      const haystack = [project.title, project.author ?? '', project.genre ?? '']
        .join(' ')
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [recentProjects, query]);

  // Las sagas de la biblioteca: es lo que se puede abrir en el movil, donde
  // no existe el selector de carpetas.
  const sagas = useMemo(
    () => recentProjects.filter((project) => project.kind === 'saga'),
    [recentProjects]
  );

  /**
   * Nombre del archivo que se enseña bajo la portada.
   *
   * En movil la ruta puede ser un URI `content://` del selector de archivos,
   * que no es un camino del disco: de ahi no sale un nombre de archivo.
   */
  const nombreDeArchivo = (project: RecentProject): string => {
    if (esUri(project.path)) return '';
    return project.path.split(/[/\\]/).pop() ?? '';
  };

  const handleOpenProject = async () => {
    try {
      clearError();
      const selected = await open({
        multiple: false,
        filters: [{ name: 'Novela Aer', extensions: ['aer'] }]
      });
      if (selected && typeof selected === 'string') {
        await openProject(selected);
      }
    } catch (err) {
      console.error(err);
    }
  };

  /** Abre una saga que ya esta en el disco, eligiendo su carpeta. */
  const handleOpenSaga = async () => {
    // En movil el selector de carpetas no funciona: las sagas viven en la
    // carpeta de la aplicacion, asi que se eligen de la biblioteca.
    if (isMobile()) {
      setShowSagaPicker(true);
      return;
    }

    try {
      clearError();
      clearSagaError();
      const selected = await open({
        directory: true,
        multiple: false,
        title: t('saga.chooseFolder'),
      });
      if (selected && typeof selected === 'string') {
        await openSaga(selected);
      }
    } catch (err) {
      console.error(err);
    }
  };

  /** Abre una saga de la biblioteca, la que esta en la carpeta de la aplicacion. */
  const handleOpenSagaDeLaBiblioteca = async (saga: RecentProject) => {
    try {
      clearError();
      clearSagaError();
      setShowSagaPicker(false);
      await openSaga(saga.path);
    } catch (err) {
      console.error(err);
    }
  };

  const handleCreateProject = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!title.trim()) return;

    try {
      clearError();
      clearSagaError();

      if (isSaga) {
        // Una saga es una carpeta: se elige donde vive y dentro se crea con
        // el nombre de la saga. En movil no hay selector de carpetas: la saga
        // se crea dentro de la carpeta de la aplicacion.
        let parent = '';
        if (!isMobile()) {
          const elegido = await open({
            directory: true,
            multiple: false,
            title: t('saga.chooseFolder'),
          });
          if (!elegido || typeof elegido !== 'string') return;
          parent = elegido;
        }

        const saga = await createSaga(parent, title.trim(), author.trim(), genre, synopsis.trim());
        setCreatedPath(saga.path);
        setCreatedTitle(saga.title);

        // En movil la biblioteca se arma con lo que hay en la carpeta de la
        // aplicacion: hay que releerla para que la saga nueva aparezca.
        if (isMobile()) loadRecentProjects();
        return;
      }

      // En movil no hay dialogo de guardado: el backend crea la novela
      // dentro de la carpeta de la aplicacion y devuelve sus metadatos.
      if (isMobile()) {
        const metadata = await createProject('', title, author, genre, synopsis);
        setCreatedTitle(metadata.title);
        setCreatedPath(useProjectStore.getState().activePath);
        return;
      }

      const selectedPath = await save({
        filters: [{ name: 'Novela Aer', extensions: ['aer'] }],
        defaultPath: `${title.trim().toLowerCase().replace(/\s+/g, '-')}.aer`
      });

      if (selectedPath) {
        setCreatedPath(selectedPath);
        await createProject(selectedPath, title, author, genre, synopsis);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleRecentProject = async (project: RecentProject) => {
    try {
      clearError();
      if (project.kind === 'saga') {
        await openSaga(project.path);
        return;
      }
      await openProject(project.path, project.kind);
    } catch (err) {
      console.error(err);
    }
  };

  const startCreating = () => {
    setShowForm(true);
    setCreatedPath(null);
    setCreatedTitle(null);
  };

  const goBack = () => {
    setShowForm(false);
    setCreatedPath(null);
    setCreatedTitle(null);
    setTitle('');
    setAuthor('');
    setGenre('');
    setSynopsis('');
    setIsSaga(false);
  };

  const formatDate = (dateStr: string) => {
    try {
      const date = new Date(dateStr);
      return date.toLocaleDateString(language === 'en' ? 'en-US' : 'es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
    } catch {
      return '';
    }
  };

  /** Tiempo transcurrido desde la ultima apertura, en lenguaje natural. */
  const formatRelative = (dateStr: string) => {
    try {
      const elapsed = Date.now() - new Date(dateStr).getTime();
      const minutes = Math.floor(elapsed / 60_000);
      const hours = Math.floor(elapsed / 3_600_000);
      const days = Math.floor(elapsed / 86_400_000);

      if (minutes < 1) return t('setup.justNow');
      if (minutes < 60) return t('setup.minutesAgo', { count: minutes });
      if (hours < 24) return t('setup.hoursAgo', { count: hours });
      if (days === 1) return t('setup.dayAgo');
      if (days < 30) return t('setup.daysAgo', { count: days });
      return formatDate(dateStr);
    } catch {
      return '';
    }
  };

  const genres = GENRES;

  const getGenreLabel = (genreKey: string) => genreLabel(genreKey, language);

  const progressPercent =
    progress && progress.scenes_total > 0
      ? Math.round((progress.scenes_written / progress.scenes_total) * 100)
      : 0;

  const countLabel =
    filteredProjects.length === 1
      ? t('setup.workSingular')
      : t('setup.worksCount', { count: filteredProjects.length });

  return (
    <div className="min-h-[100dvh] bg-[var(--color-bg-primary)] text-[var(--color-text-primary)]">
      {/* Cabecera: marca, busqueda y acciones */}
      <header className="sticky top-0 z-30 border-b border-[var(--color-border)] bg-[var(--color-bg-primary)]/85 backdrop-blur">
        <div className="mx-auto max-w-6xl px-4 sm:px-8">
          {/* En movil los botones no caben en una linea: bajan a la siguiente
              en vez de salirse de la pantalla. */}
          <div className="flex flex-wrap items-center gap-2 py-3 sm:gap-4 sm:py-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-violet-600 to-fuchsia-600 flex items-center justify-center">
                <Feather className="w-4 h-4 text-white" />
              </div>
              <span className="lib-serif text-lg font-semibold tracking-tight sm:text-xl">{t('app.name')}</span>
            </div>

            <label className="relative ml-auto hidden w-72 sm:block">
              <span className="sr-only">{t('setup.searchPlaceholder')}</span>
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--color-text-muted)]" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('setup.searchPlaceholder')}
                className="w-full rounded-full border border-[var(--color-border)] bg-[var(--color-bg-secondary)] py-2 pl-9 pr-4 text-sm placeholder:text-[var(--color-text-muted)] outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
              />
            </label>

            <button
              onClick={() => setAppSettingsOpen(true)}
              title={t('appSettings.title')}
              aria-label={t('appSettings.title')}
              className="lib-ring ml-auto flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--color-border)] text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-text-primary)] sm:ml-0"
            >
              <Settings className="w-4 h-4" />
            </button>

            {isOpen ? (
              <button
                onClick={() => useProjectStore.getState().closeProject()}
                className="lib-ring min-h-[40px] rounded-full border border-[var(--color-border)] px-4 py-2 text-xs text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-secondary)]"
              >
                {t('setup.closeProject')}
              </button>
            ) : (
              <>
                <button
                  onClick={handleOpenProject}
                  className="lib-ring min-h-[40px] rounded-full border border-[var(--color-border)] px-4 py-2 text-sm font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-bg-secondary)]"
                >
                  {t('setup.openProject')}
                </button>

                <button
                  onClick={handleOpenSaga}
                  className="lib-ring flex min-h-[40px] items-center gap-2 rounded-full border border-[var(--color-border)] px-4 py-2 text-sm font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-bg-secondary)]"
                >
                  <Layers className="h-3.5 w-3.5" />
                  {t('saga.openSaga')}
                </button>
              </>
            )}

            <button
              onClick={startCreating}
              className="lib-ring min-h-[40px] rounded-full bg-[var(--color-accent)] px-4 py-2 text-sm font-semibold text-[var(--color-bg-primary)] hover:opacity-90"
            >
              {t('setup.newNovel')}
            </button>
          </div>

          {/* En movil la busqueda ocupa su propia fila: al lado de los botones
              no cabe. */}
          <label className="relative mb-3 block w-full sm:hidden">
            <span className="sr-only">{t('setup.searchPlaceholder')}</span>
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--color-text-muted)]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('setup.searchPlaceholder')}
              className="w-full rounded-full border border-[var(--color-border)] bg-[var(--color-bg-secondary)] py-2.5 pl-9 pr-4 text-sm placeholder:text-[var(--color-text-muted)] outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
            />
          </label>
        </div>
      </header>

      <main className="mx-auto max-w-6xl w-full px-4 pb-24 pt-8 sm:px-8 sm:pt-16">
        {!showForm ? (
          <>
            {/* Portada: seguir escribiendo + cubierta destacada */}
            <section className="grid items-center gap-10 md:grid-cols-[minmax(0,1fr)_260px]">
              <div>
                <h1 className="lib-serif text-3xl font-semibold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
                  {t('setup.title')}
                </h1>
                <p className="mt-4 max-w-md text-lg text-[var(--color-text-secondary)]">
                  {t('setup.subtitle')}
                </p>

                {featured && (
                  <div className="mt-9 max-w-lg rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-5">
                    <p className="text-sm text-[var(--color-text-muted)]">{t('setup.continueTitle')}</p>
                    <h2 className="mt-1 lib-serif text-2xl font-semibold">{featured.title}</h2>
                    <p className="mt-1 text-sm text-[var(--color-text-muted)]">
                      {featuredIsSaga
                        ? t('saga.featuredHint')
                        : progress?.last_scene_title
                          ? t('setup.lastScene', { title: progress.last_scene_title })
                          : t('setup.noSceneYet')}
                      {' · '}
                      {t('setup.lastEdited', { time: formatRelative(featured.last_opened) })}
                    </p>

                    {progress && progress.scenes_total > 0 && (
                      <>
                        <div className="mt-4 flex items-center gap-3">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--color-border)]">
                            <div
                              className="h-full rounded-full bg-[var(--color-accent)] transition-[width] duration-500"
                              style={{ width: `${progressPercent}%` }}
                            />
                          </div>
                          <span className="text-sm font-medium tabular-nums">{progressPercent} %</span>
                        </div>
                        <p className="mt-2 text-xs text-[var(--color-text-muted)]">
                          {t('setup.scenesProgress', {
                            written: progress.scenes_written,
                            total: progress.scenes_total,
                          })}
                        </p>
                      </>
                    )}

                    <button
                      onClick={() => handleRecentProject(featured)}
                      className="lib-ring mt-5 rounded-full bg-[var(--color-accent)] px-5 py-2.5 text-sm font-semibold text-[var(--color-bg-primary)] hover:opacity-90"
                    >
                      {featuredIsSaga ? t('saga.openSaga') : t('setup.continueWriting')}
                    </button>
                  </div>
                )}
              </div>

              {featured && (
                <button
                  onClick={() => handleRecentProject(featured)}
                  className="lib-group lib-ring mx-auto w-52 md:w-full"
                  aria-label={featuredIsSaga ? t('saga.openSaga') : t('setup.continueWriting')}
                >
                  {featuredIsSaga ? (
                    <SagaCover
                      title={featured.title}
                      author={featured.author}
                      label={t('saga.badge')}
                    />
                  ) : (
                    <BookCover title={featured.title} author={featured.author} />
                  )}
                </button>
              )}
            </section>

            {/* Estanteria */}
            <section className="mt-20">
              <div className="flex items-baseline justify-between border-b border-[var(--color-border)] pb-3">
                <h2 className="lib-serif text-2xl font-semibold">{t('setup.recent')}</h2>
                <p className="text-sm text-[var(--color-text-muted)]">{countLabel}</p>
              </div>

              {recentProjects.length > 0 ? (
                <>
                  <ul className="mt-10 grid grid-cols-2 gap-x-6 gap-y-12 sm:grid-cols-3 lg:grid-cols-4">
                    {filteredProjects.map((project) => (
                      <li key={project.path} className="lib-group">
                        <button
                          onClick={() => handleRecentProject(project)}
                          className="lib-ring block w-full text-left"
                        >
                          {project.kind === 'saga' ? (
                            <SagaCover
                              title={project.title}
                              author={project.author}
                              label={t('saga.badge')}
                            />
                          ) : (
                            <BookCover title={project.title} author={project.author} />
                          )}
                          <p className="mt-4 font-medium">{project.title}</p>
                          <p className="text-sm text-[var(--color-text-muted)]">
                            {[project.author, project.genre ? getGenreLabel(project.genre) : null]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                          <p className="mt-1 flex items-center gap-2 text-xs text-[var(--color-text-muted)]">
                            {project.kind === 'saga' && (
                              <span className="rounded-full border border-[var(--color-accent-border)] bg-[var(--color-accent-bg)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--color-accent)]">
                                {t('saga.badge')}
                              </span>
                            )}
                            <span>
                              {formatDate(project.last_opened)}
                              {nombreDeArchivo(project) && ` · ${nombreDeArchivo(project)}`}
                            </span>
                          </p>
                        </button>
                      </li>
                    ))}

                    <li className="lib-group">
                      <button
                        onClick={startCreating}
                        className="lib-ring flex aspect-[2/3] w-full flex-col items-center justify-center gap-3 rounded-[4px_10px_10px_4px] border-2 border-dashed border-[var(--color-border)] text-[var(--color-text-muted)] transition-colors hover:border-[var(--color-accent)] hover:text-[var(--color-text-primary)]"
                      >
                        <Plus className="w-7 h-7" />
                        <span className="text-sm font-medium">{t('setup.newNovel')}</span>
                      </button>
                    </li>
                  </ul>

                  {filteredProjects.length === 0 && (
                    <p className="mt-10 text-[var(--color-text-muted)]">{t('setup.noResults')}</p>
                  )}
                </>
              ) : (
                <div className="flex flex-col items-center py-20 text-center">
                  <div className="w-16 h-16 rounded-2xl bg-[var(--color-bg-secondary)] flex items-center justify-center mb-4">
                    <Sparkles className="w-8 h-8 text-[var(--color-text-muted)]" />
                  </div>
                  <p className="text-sm text-[var(--color-text-secondary)]">{t('setup.empty')}</p>
                  <p className="text-xs mt-1 text-[var(--color-text-muted)]">{t('setup.emptyHint')}</p>
                </div>
              )}
            </section>
          </>
        ) : (
          // Formulario de creacion
          <div className="max-w-2xl mx-auto">
            <div className="flex items-center justify-between mb-8">
              <h2 className="lib-serif text-3xl font-semibold">{t('setup.createTitle')}</h2>
              <button
                onClick={goBack}
                className="lib-ring w-8 h-8 flex items-center justify-center rounded-lg hover:bg-[var(--color-bg-secondary)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {(error || sagaError) && (
              <div className="bg-red-950/50 border border-red-800 text-red-200 text-sm rounded-xl p-4 mb-6 flex justify-between items-center">
                <span>{error || sagaError}</span>
                <button
                  onClick={() => {
                    clearError();
                    clearSagaError();
                  }}
                  className="hover:text-white font-bold"
                >
                  &times;
                </button>
              </div>
            )}

            {(createdPath || createdTitle) && (
              <div className="bg-emerald-950/30 border border-emerald-800/50 text-emerald-200 text-sm rounded-xl p-4 mb-6">
                <p className="font-medium flex items-center gap-2">
                  <Sparkles className="w-4 h-4" />
                  {t('setup.created')}
                </p>
                {/* En el escritorio se enseña donde quedo el archivo. En el movil
                    la ruta no le dice nada a la autora, asi que va el titulo. */}
                <p className="text-xs text-emerald-400/70 mt-1 truncate">{createdTitle ?? createdPath}</p>
              </div>
            )}

            <form onSubmit={handleCreateProject} className="space-y-6">
              {/* Elige si lo que se crea es una novela suelta o una saga */}
              <button
                type="button"
                onClick={() => setIsSaga((v) => !v)}
                aria-pressed={isSaga}
                className={`lib-ring flex w-full items-center gap-4 rounded-xl border p-4 text-left transition-colors ${
                  isSaga
                    ? 'border-[var(--color-accent)] bg-[var(--color-accent-bg)]'
                    : 'border-[var(--color-border)] bg-[var(--color-bg-secondary)] hover:border-[var(--color-accent)]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                    isSaga ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-border)]'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                      isSaga ? 'translate-x-[1.375rem]' : 'translate-x-0.5'
                    }`}
                  />
                </span>

                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    <Layers className="h-4 w-4 text-[var(--color-accent)]" />
                    {t('saga.isSaga')}
                  </span>
                  <span className="mt-1 block text-xs text-[var(--color-text-muted)]">
                    {t('saga.isSagaHint')}
                  </span>
                </span>
              </button>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[var(--color-text-secondary)] uppercase tracking-wider">
                  {isSaga ? t('saga.title') : t('setup.novelTitle')} *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={isSaga ? t('saga.titlePlaceholder') : t('setup.novelTitlePlaceholder')}
                  className="w-full bg-[var(--color-bg-secondary)] border border-[var(--color-border)] focus:border-[var(--color-accent)] focus:ring-1 focus:ring-[var(--color-accent)] rounded-xl px-4 py-3.5 text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] outline-none transition-all"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-[var(--color-text-secondary)] uppercase tracking-wider">
                    {t('setup.author')}
                  </label>
                  <input
                    type="text"
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    placeholder={t('setup.authorPlaceholder')}
                    className="w-full bg-[var(--color-bg-secondary)] border border-[var(--color-border)] focus:border-[var(--color-accent)] focus:ring-1 focus:ring-[var(--color-accent)] rounded-xl px-4 py-3.5 text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] outline-none transition-all"
                  />
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-[var(--color-text-secondary)] uppercase tracking-wider">
                    {t('setup.genre')} <span className="text-[var(--color-text-muted)]">{t('setup.genreOptional')}</span>
                  </label>
                  <select
                    value={genre}
                    onChange={(e) => setGenre(e.target.value)}
                    className="w-full bg-[var(--color-bg-secondary)] border border-[var(--color-border)] focus:border-[var(--color-accent)] focus:ring-1 focus:ring-[var(--color-accent)] rounded-xl px-4 py-3.5 text-[var(--color-text-primary)] outline-none transition-all appearance-none cursor-pointer"
                  >
                    <option value="">{t('setup.selectGenre')}</option>
                    {genres.map((g) => (
                      <option key={g.key} value={g.key}>{language === 'en' ? g.en : g.es}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[var(--color-text-secondary)] uppercase tracking-wider">
                  {t('setup.synopsis')} <span className="text-[var(--color-text-muted)]">{t('setup.synopsisOptional')}</span>
                </label>
                <textarea
                  value={synopsis}
                  onChange={(e) => setSynopsis(e.target.value)}
                  placeholder={t('setup.synopsisPlaceholder')}
                  rows={4}
                  className="w-full bg-[var(--color-bg-secondary)] border border-[var(--color-border)] focus:border-[var(--color-accent)] focus:ring-1 focus:ring-[var(--color-accent)] rounded-xl px-4 py-3.5 text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] outline-none transition-all resize-none"
                />
              </div>

              <div className="flex flex-col gap-3 pt-4 sm:flex-row sm:gap-4">
                <button
                  type="button"
                  onClick={goBack}
                  className="flex-1 bg-[var(--color-bg-secondary)] hover:bg-[var(--color-bg-tertiary)] border border-[var(--color-border)] text-[var(--color-text-secondary)] py-3.5 rounded-full font-medium transition-all"
                >
                  {t('setup.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isLoading || !title.trim()}
                  className="flex-1 bg-[var(--color-accent)] hover:opacity-90 disabled:opacity-50 text-[var(--color-bg-primary)] py-3.5 rounded-full font-semibold transition-all"
                >
                  {isLoading
                    ? t('setup.creating')
                    : isSaga
                      ? t('saga.createSaga')
                      : t('setup.createProject')}
                </button>
              </div>
            </form>
          </div>
        )}
      </main>

      <AppSettingsDialog open={appSettingsOpen} onClose={() => setAppSettingsOpen(false)} />

      {/* Picker de sagas: en movil no existe el selector de carpetas, asi que
          se eligen las sagas que hay en la carpeta de la aplicacion. */}
      {showSagaPicker && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 sm:items-center"
          onClick={() => setShowSagaPicker(false)}
        >
          <div
            className="lib-ring max-h-[85dvh] w-full max-w-full overflow-y-auto rounded-t-2xl border border-[var(--color-border)] bg-[var(--color-bg-primary)] p-4 sm:max-w-md sm:rounded-2xl sm:p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="lib-serif text-lg font-semibold">{t('saga.openSaga')}</h3>
              <button
                onClick={() => setShowSagaPicker(false)}
                aria-label={t('setup.cancel')}
                className="lib-ring flex h-8 w-8 items-center justify-center rounded-lg text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-secondary)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {sagas.length === 0 ? (
              <p className="mt-4 text-sm text-[var(--color-text-muted)]">{t('saga.noSagas')}</p>
            ) : (
              <ul className="mt-4 max-h-72 space-y-2 overflow-y-auto">
                {sagas.map((saga) => (
                  <li key={saga.path}>
                    <button
                      onClick={() => handleOpenSagaDeLaBiblioteca(saga)}
                      className="lib-ring flex w-full items-center gap-3 rounded-xl border border-[var(--color-border)] p-3 text-left transition-colors hover:border-[var(--color-accent)]"
                    >
                      <Layers className="h-5 w-5 shrink-0 text-[var(--color-accent)]" />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{saga.title}</span>
                        <span className="block truncate text-sm text-[var(--color-text-muted)]">
                          {[saga.author, saga.genre ? getGenreLabel(saga.genre) : null]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
