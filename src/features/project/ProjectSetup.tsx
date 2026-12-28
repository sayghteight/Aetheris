import React, { useEffect, useState } from 'react';
import { useProjectStore } from '../../store/projectStore';
import { useSagaStore } from '../../store/sagaStore';
import { useI18n } from '../../i18n';
import { open, save } from '@tauri-apps/plugin-dialog';
import { Feather, Search, X, Sparkles, Settings, Layers } from 'lucide-react';
import { AppSettingsDialog } from '../settings/AppSettingsDialog';
import { LibraryView } from './LibraryView';
import { GENRES } from './genres';
import './library.css';

export const ProjectSetup: React.FC = () => {
  const { t, language } = useI18n();
  const { createProject, openProject, error, isLoading, clearError, loadRecentProjects, isOpen } = useProjectStore();
  const { createSaga, openSaga, error: sagaError, clearError: clearSagaError } = useSagaStore();
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [genre, setGenre] = useState('');
  const [synopsis, setSynopsis] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [createdPath, setCreatedPath] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [appSettingsOpen, setAppSettingsOpen] = useState(false);
  /** Cuando esta marcada, lo que se crea es una saga y no una novela suelta. */
  const [isSaga, setIsSaga] = useState(false);

  useEffect(() => {
    loadRecentProjects();
  }, [loadRecentProjects]);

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

  const handleCreateProject = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!title.trim()) return;

    try {
      clearError();
      clearSagaError();

      if (isSaga) {
        // Una saga es una carpeta: se elige donde vive y dentro se crea con
        // el nombre de la saga.
        const parent = await open({
          directory: true,
          multiple: false,
          title: t('saga.chooseFolder'),
        });
        if (!parent || typeof parent !== 'string') return;

        const saga = await createSaga(parent, title.trim(), author.trim(), genre, synopsis.trim());
        setCreatedPath(saga.path);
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

  const startCreating = () => {
    setShowForm(true);
    setCreatedPath(null);
  };

  /** Crear una saga: el mismo formulario, pero con el interruptor de saga. */
  const startCreatingSaga = () => {
    setIsSaga(true);
    setShowForm(true);
    setCreatedPath(null);
  };

  const goBack = () => {
    setShowForm(false);
    setCreatedPath(null);
    setTitle('');
    setAuthor('');
    setGenre('');
    setSynopsis('');
    setIsSaga(false);
  };

  const genres = GENRES;

  return (
    <div className="min-h-screen bg-[var(--color-bg-primary)] text-[var(--color-text-primary)]">
      {/* Cabecera: marca, busqueda y acciones */}
      <header className="sticky top-0 z-30 border-b border-[var(--color-border)] bg-[var(--color-bg-primary)]/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-5 py-4 sm:px-8">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-violet-600 to-fuchsia-600 flex items-center justify-center">
              <Feather className="w-4 h-4 text-white" />
            </div>
            <span className="lib-serif text-xl font-semibold tracking-tight">{t('app.name')}</span>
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
            className="lib-ring flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--color-border)] text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-text-primary)]"
          >
            <Settings className="w-4 h-4" />
          </button>

          {isOpen ? (
            <button
              onClick={() => useProjectStore.getState().closeProject()}
              className="lib-ring rounded-full border border-[var(--color-border)] px-4 py-2 text-xs text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-secondary)]"
            >
              {t('setup.closeProject')}
            </button>
          ) : (
            <>
              <button
                onClick={handleOpenProject}
                className="lib-ring rounded-full border border-[var(--color-border)] px-4 py-2 text-sm font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-bg-secondary)]"
              >
                {t('setup.openProject')}
              </button>

              <button
                onClick={handleOpenSaga}
                className="lib-ring flex items-center gap-2 rounded-full border border-[var(--color-border)] px-4 py-2 text-sm font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-bg-secondary)]"
              >
                <Layers className="h-3.5 w-3.5" />
                {t('saga.openSaga')}
              </button>
            </>
          )}

          <button
            onClick={startCreating}
            className="lib-ring rounded-full bg-[var(--color-accent)] px-4 py-2 text-sm font-semibold text-[var(--color-bg-primary)] hover:opacity-90"
          >
            {t('setup.newNovel')}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl w-full px-5 pb-24 pt-12 sm:px-8 sm:pt-16">
        {!showForm ? (
          <LibraryView
            query={query}
            onCreateNovel={startCreating}
            onCreateSaga={startCreatingSaga}
          />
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

            {createdPath && (
              <div className="bg-emerald-950/30 border border-emerald-800/50 text-emerald-200 text-sm rounded-xl p-4 mb-6">
                <p className="font-medium flex items-center gap-2">
                  <Sparkles className="w-4 h-4" />
                  {t('setup.created')}
                </p>
                <p className="text-xs text-emerald-400/70 mt-1 truncate">{createdPath}</p>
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

              <div className="grid grid-cols-2 gap-4">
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

              <div className="flex gap-4 pt-4">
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
    </div>
  );
};
