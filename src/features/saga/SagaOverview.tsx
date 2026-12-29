import React, { useEffect, useMemo, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  BookOpen,
  Calendar,
  Clock,
  Feather,
  Globe,
  Layers,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { useProjectStore } from '../../store/projectStore';
import { useSagaStore, SagaNovel } from '../../store/sagaStore';
import { BookCover, SagaCover } from '../project/BookCover';
import { genreLabel } from '../project/genres';

/** Progreso de escritura de una novela de la saga. */
interface NovelProgress {
  last_scene_title: string | null;
  scenes_total: number;
  scenes_written: number;
}

/** Ventana modal de la vista de la saga. */
const Modal: React.FC<{
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ title, onClose, children }) => {
  const { t } = useI18n();

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-6">
      <div className="lib-ring max-h-[92dvh] w-full min-w-0 max-w-full overflow-y-auto rounded-t-2xl border border-[var(--color-border)] bg-[var(--color-bg-primary)] p-4 shadow-2xl sm:max-w-lg sm:rounded-2xl sm:p-6">
        <div className="mb-5 flex items-center justify-between gap-4">
          <h3 className="lib-serif text-xl font-semibold">{title}</h3>
          <button
            onClick={onClose}
            className="lib-ring flex h-8 w-8 items-center justify-center rounded-lg text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-text-primary)]"
            aria-label={t('common.close')}
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

/** Campos de una novela que se rellenan al crearla o al renombrarla. */
const NovelForm: React.FC<{
  initialTitle?: string;
  /** Cuando esta marcada, solo se pide el titulo: es un renombrado. */
  soloTitulo?: boolean;
  submitLabel: string;
  onSubmit: (title: string, author: string, genre: string, synopsis: string) => void;
  onCancel: () => void;
  busy?: boolean;
}> = ({ initialTitle = '', soloTitulo = false, submitLabel, onSubmit, onCancel, busy }) => {
  const { t } = useI18n();
  const [title, setTitle] = useState(initialTitle);
  const [author, setAuthor] = useState('');
  const [genre, setGenre] = useState('');
  const [synopsis, setSynopsis] = useState('');

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        onSubmit(title.trim(), author.trim(), genre, synopsis.trim());
      }}
      className="space-y-4"
    >
      <div className="space-y-2">
        <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
          {t('setup.novelTitle')} *
        </label>
        <input
          type="text"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t('setup.novelTitlePlaceholder')}
          className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-4 py-3 text-[var(--color-text-primary)] outline-none transition-all placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-accent)] focus:ring-1 focus:ring-[var(--color-accent)]"
        />
      </div>

      {!soloTitulo && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
                {t('setup.author')}
              </label>
              <input
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder={t('setup.authorPlaceholder')}
                className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-4 py-3 text-[var(--color-text-primary)] outline-none transition-all placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-accent)] focus:ring-1 focus:ring-[var(--color-accent)]"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
                {t('setup.genre')}
              </label>
              <input
                type="text"
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                placeholder={t('setup.genreOptional')}
                className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-4 py-3 text-[var(--color-text-primary)] outline-none transition-all placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-accent)] focus:ring-1 focus:ring-[var(--color-accent)]"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
              {t('setup.synopsis')} <span className="text-[var(--color-text-muted)]">{t('setup.synopsisOptional')}</span>
            </label>
            <textarea
              value={synopsis}
              onChange={(e) => setSynopsis(e.target.value)}
              placeholder={t('setup.synopsisPlaceholder')}
              rows={3}
              className="w-full resize-none rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-4 py-3 text-[var(--color-text-primary)] outline-none transition-all placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-accent)] focus:ring-1 focus:ring-[var(--color-accent)]"
            />
          </div>
        </>
      )}

      <div className="flex gap-4 pt-2">
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 rounded-full border border-[var(--color-border)] bg-[var(--color-bg-secondary)] py-3 font-medium text-[var(--color-text-secondary)] transition-all hover:bg-[var(--color-bg-tertiary)]"
        >
          {t('setup.cancel')}
        </button>
        <button
          type="submit"
          disabled={busy || !title.trim()}
          className="flex-1 rounded-full bg-[var(--color-accent)] py-3 font-semibold text-[var(--color-bg-primary)] transition-all hover:opacity-90 disabled:opacity-50"
        >
          {submitLabel}
        </button>
      </div>
    </form>
  );
};

/** Un dato del mundo compartido: cuantos elementos hay de cada cosa. */
const Contador: React.FC<{
  icono: React.ReactNode;
  valor: number;
  etiqueta: string;
}> = ({ icono, valor, etiqueta }) => (
  <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-4 py-3">
    <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
      {icono}
      {etiqueta}
    </span>
    <span className="lib-serif mt-1 block text-2xl font-semibold tabular-nums">{valor}</span>
  </div>
);

/**
 * La vista general de una saga.
 *
 * Desde aqui se ven todas las novelas que la forman, se abre cada una, y se
 * pueden crear, renombrar, ordenar y quitar. La saga no tiene manuscrito
 * propio: cada novela es un proyecto completo e independiente.
 */
export const SagaOverview: React.FC = () => {
  const { t, language } = useI18n();
  const { currentSaga, sharedData, error, isLoading, createNovel, renameNovel, moveNovel, removeNovel, saveSaga, deleteSaga, closeSaga, clearError, loadSharedData } =
    useSagaStore();
  const { openProject } = useProjectStore();

  const [progress, setProgress] = useState<Record<string, NovelProgress>>({});
  const [showNewNovel, setShowNewNovel] = useState(false);
  const [editingSaga, setEditingSaga] = useState(false);
  const [renaming, setRenaming] = useState<SagaNovel | null>(null);
  const [removing, setRemoving] = useState<SagaNovel | null>(null);
  const [deletingSaga, setDeletingSaga] = useState(false);

  const saga = currentSaga;

  // El progreso de cada novela se lee de su propio archivo, asi que se pide
  // para todas cuando cambia la lista.
  useEffect(() => {
    if (!saga) return;

    let cancelled = false;
    const leer = async () => {
      const entradas: Record<string, NovelProgress> = {};
      for (const novela of saga.novels) {
        try {
          entradas[novela.id] = await invoke<NovelProgress>('get_project_progress', {
            path: novela.path,
          });
        } catch {
          // Una novela que no se puede leer no tiene progreso que mostrar.
        }
      }
      if (!cancelled) setProgress(entradas);
    };

    void leer();
    return () => {
      cancelled = true;
    };
  }, [saga?.id, saga?.novels.length]);

  // El mundo que comparten las novelas se relee al entrar: puede haber
  // cambiado desde la ultima vez, por ejemplo si se ha escrito en el universo
  // de una de las novelas.
  useEffect(() => {
    if (!saga) return;
    void loadSharedData(saga.path);
  }, [saga?.path, loadSharedData]);

  const totalWords = useMemo(() => {
    return Object.values(progress).reduce((suma, p) => suma + p.scenes_written, 0);
  }, [progress]);

  // El mundo que comparten todas las novelas: el universo, la linea temporal y
  // los calendarios de la saga.
  const compartido = sharedData;

  if (!saga) return null;

  const abrirNovela = async (novela: SagaNovel) => {
    try {
      clearError();
      await openProject(novela.path);
    } catch (e) {
      console.error(e);
    }
  };

  const quitarNovela = async (novela: SagaNovel, borrarArchivo: boolean) => {
    try {
      await removeNovel(novela.id, borrarArchivo);
      setRemoving(null);
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--color-bg-primary)] text-[var(--color-text-primary)]">
      {/* Cabecera: volver a la biblioteca, nombre de la saga y acciones */}
      <header className="sticky top-0 z-30 border-b border-[var(--color-border)] bg-[var(--color-bg-primary)]/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 sm:gap-4 px-4 py-3 sm:px-8 sm:py-4">
          <button
            onClick={closeSaga}
            className="lib-ring flex h-9 w-9 items-center justify-center rounded-full border border-[var(--color-border)] text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-text-primary)]"
            title={t('saga.backToLibrary')}
            aria-label={t('saga.backToLibrary')}
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-tr from-violet-600 to-fuchsia-600">
              <Layers className="h-4 w-4 text-white" />
            </div>
            <div className="min-w-0">
              <span className="block truncate text-sm font-semibold leading-tight">{saga.title}</span>
              <span className="block text-[11px] uppercase tracking-[0.18em] text-[var(--color-text-muted)]">
                {t('saga.badge')}
              </span>
            </div>
          </div>

          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={() => setEditingSaga(true)}
              className="lib-ring flex items-center gap-2 rounded-full border border-[var(--color-border)] px-4 py-2 text-sm text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-text-primary)]"
            >
              <Pencil className="h-3.5 w-3.5" />
              {t('saga.edit')}
            </button>
            <button
              onClick={() => setShowNewNovel(true)}
              className="lib-ring flex items-center gap-2 rounded-full bg-[var(--color-accent)] px-4 py-2 text-sm font-semibold text-[var(--color-bg-primary)] hover:opacity-90"
            >
              <Plus className="h-4 w-4" />
              {t('saga.newNovel')}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 pb-24 pt-8 sm:px-8 sm:pt-16">
        {/* Portada de la saga */}
        <section className="grid items-center gap-10 md:grid-cols-[minmax(0,1fr)_260px]">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-[var(--color-accent-border)] bg-[var(--color-accent-bg)] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--color-accent)]">
              <Layers className="h-3 w-3" />
              {t('saga.badge')}
            </span>

            <h1 className="lib-serif mt-4 text-5xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
              {saga.title}
            </h1>

            {(saga.author || saga.genre) && (
              <p className="mt-3 text-lg text-[var(--color-text-secondary)]">
                {[saga.author, genreLabel(saga.genre, language)].filter(Boolean).join(' · ')}
              </p>
            )}

            {saga.synopsis && (
              <p className="mt-4 max-w-md whitespace-pre-line text-[var(--color-text-secondary)]">
                {saga.synopsis}
              </p>
            )}

            <p className="mt-6 text-sm text-[var(--color-text-muted)]">
              {saga.novels.length === 1
                ? t('saga.oneNovel')
                : t('saga.novelsCount', { count: saga.novels.length })}
              {totalWords > 0 && ` · ${t('saga.scenesWritten', { count: totalWords })}`}
            </p>
          </div>

          <div className="mx-auto w-52 md:w-full">
            <SagaCover
              title={saga.title}
              author={saga.author}
              label={t('saga.badge')}
              count={saga.novels.length}
            />
          </div>
        </section>

        {/* El mundo que comparten todas las novelas de la saga */}
        <section className="mt-20">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--color-border)] pb-3">
            <h2 className="lib-serif text-2xl font-semibold">{t('saga.sharedTitle')}</h2>
            <p className="text-sm text-[var(--color-text-muted)]">{t('saga.sharedHint')}</p>
          </div>

          {compartido ? (
            <>
              <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Contador
                  icono={<Globe className="h-3.5 w-3.5" />}
                  valor={compartido.entriesCount}
                  etiqueta={t('saga.sharedEntries')}
                />
                <Contador
                  icono={<Clock className="h-3.5 w-3.5" />}
                  valor={compartido.eventsCount}
                  etiqueta={t('saga.sharedEvents')}
                />
                <Contador
                  icono={<Calendar className="h-3.5 w-3.5" />}
                  valor={compartido.calendarsCount}
                  etiqueta={t('saga.sharedCalendars')}
                />
              </div>

              {/* El universo compartido, por categorias */}
              {compartido.categories.length > 0 && (
                <div className="mt-10">
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
                    {t('saga.sharedUniverse')}
                  </h3>
                  <ul className="mt-4 grid grid-cols-1 gap-6 md:grid-cols-2">
                    {compartido.categories.map((categoria) => (
                      <li key={categoria.id}>
                        <p className="text-sm font-medium">
                          {categoria.name}
                          <span className="ml-2 text-xs text-[var(--color-text-muted)]">
                            {t('saga.sharedEntriesCount', { count: categoria.entriesCount })}
                          </span>
                        </p>
                        {categoria.entries.length > 0 ? (
                          <div className="mt-2 flex flex-wrap gap-2">
                            {categoria.entries.map((entrada) => (
                              <span
                                key={entrada}
                                className="rounded-full border border-[var(--color-border)] px-3 py-1 text-xs text-[var(--color-text-secondary)]"
                              >
                                {entrada}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <p className="mt-1 text-xs text-[var(--color-text-muted)]">
                            {t('saga.sharedNoEntries')}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Los calendarios de la saga */}
              {compartido.calendars.length > 0 && (
                <div className="mt-10">
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
                    {t('saga.sharedCalendars')}
                  </h3>
                  <ul className="mt-4 flex flex-wrap gap-2">
                    {compartido.calendars.map((calendario) => (
                      <li
                        key={calendario.id}
                        className="rounded-full border border-[var(--color-border)] px-3 py-1 text-xs text-[var(--color-text-secondary)]"
                      >
                        {calendario.name}
                        {calendario.era_name ? ` · ${calendario.era_name}` : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* La linea temporal de la saga */}
              {compartido.events.length > 0 && (
                <div className="mt-10">
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
                    {t('saga.sharedTimeline')}
                  </h3>
                  <ul className="mt-4 space-y-2">
                    {compartido.events.map((evento) => (
                      <li
                        key={evento.id}
                        className="flex items-baseline gap-3 text-sm"
                      >
                        <span className="shrink-0 font-mono text-xs tabular-nums text-[var(--color-text-muted)]">
                          {evento.year}/{evento.month}/{evento.day}
                        </span>
                        <span className="truncate text-[var(--color-text-secondary)]">
                          {evento.title}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          ) : (
            <p className="mt-8 text-sm text-[var(--color-text-muted)]">{t('saga.sharedEmpty')}</p>
          )}
        </section>

        {/* Las novelas de la saga */}
        <section className="mt-20">
          <div className="flex items-baseline justify-between border-b border-[var(--color-border)] pb-3">
            <h2 className="lib-serif text-2xl font-semibold">{t('saga.novels')}</h2>
            <p className="text-sm text-[var(--color-text-muted)]">
              {saga.novels.length === 1
                ? t('saga.oneNovel')
                : t('saga.novelsCount', { count: saga.novels.length })}
            </p>
          </div>

          {error && (
            <div className="mt-6 flex items-center justify-between rounded-xl border border-red-800 bg-red-950/50 p-4 text-sm text-red-200">
              <span>{error}</span>
              <button onClick={clearError} className="font-bold hover:text-white">
                &times;
              </button>
            </div>
          )}

          {saga.novels.length > 0 ? (
            <ul className="mt-10 grid grid-cols-2 gap-x-6 gap-y-12 sm:grid-cols-3 lg:grid-cols-4">
              {saga.novels.map((novela, indice) => {
                const avance = progress[novela.id];
                const porcentaje =
                  avance && avance.scenes_total > 0
                    ? Math.round((avance.scenes_written / avance.scenes_total) * 100)
                    : 0;

                return (
                  <li key={novela.id} className="lib-group">
                    <button
                      onClick={() => abrirNovela(novela)}
                      className="lib-ring block w-full text-left"
                    >
                      <BookCover title={novela.title} author={novela.author} />
                    </button>

                    <p className="mt-4 font-medium">{novela.title}</p>
                    <p className="text-sm text-[var(--color-text-muted)]">
                      {[novela.author, genreLabel(novela.genre, language)].filter(Boolean).join(' · ') ||
                        t('saga.independent')}
                    </p>

                    {avance && avance.scenes_total > 0 && (
                      <>
                        <div className="mt-3 flex items-center gap-3">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--color-border)]">
                            <div
                              className="h-full rounded-full bg-[var(--color-accent)] transition-[width] duration-500"
                              style={{ width: `${porcentaje}%` }}
                            />
                          </div>
                          <span className="text-xs font-medium tabular-nums">{porcentaje} %</span>
                        </div>
                        <p className="mt-1 text-xs text-[var(--color-text-muted)]">
                          {t('setup.scenesProgress', {
                            written: avance.scenes_written,
                            total: avance.scenes_total,
                          })}
                        </p>
                      </>
                    )}

                    {/* Acciones de la novela */}
                    <div className="mt-3 flex items-center gap-1">
                      <button
                        onClick={() => abrirNovela(novela)}
                        title={t('saga.openNovel')}
                        aria-label={t('saga.openNovel')}
                        className="lib-ring flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--color-border)] text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-text-primary)]"
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => setRenaming(novela)}
                        title={t('saga.renameNovel')}
                        aria-label={t('saga.renameNovel')}
                        className="lib-ring flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--color-border)] text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-text-primary)]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => moveNovel(novela.id, -1)}
                        disabled={indice === 0}
                        title={t('saga.moveUp')}
                        aria-label={t('saga.moveUp')}
                        className="lib-ring flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--color-border)] text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-text-primary)] disabled:opacity-30 disabled:hover:bg-transparent"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => moveNovel(novela.id, 1)}
                        disabled={indice === saga.novels.length - 1}
                        title={t('saga.moveDown')}
                        aria-label={t('saga.moveDown')}
                        className="lib-ring flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--color-border)] text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-bg-secondary)] hover:text-[var(--color-text-primary)] disabled:opacity-30 disabled:hover:bg-transparent"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => setRemoving(novela)}
                        title={t('saga.removeNovel')}
                        aria-label={t('saga.removeNovel')}
                        className="lib-ring flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--color-border)] text-[var(--color-text-muted)] transition-colors hover:border-red-800 hover:bg-red-950/40 hover:text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}

              <li className="lib-group">
                <button
                  onClick={() => setShowNewNovel(true)}
                  className="lib-ring flex aspect-[2/3] w-full flex-col items-center justify-center gap-3 rounded-[4px_10px_10px_4px] border-2 border-dashed border-[var(--color-border)] text-[var(--color-text-muted)] transition-colors hover:border-[var(--color-accent)] hover:text-[var(--color-text-primary)]"
                >
                  <Plus className="h-7 w-7" />
                  <span className="text-sm font-medium">{t('saga.newNovel')}</span>
                </button>
              </li>
            </ul>
          ) : (
            <div className="flex flex-col items-center py-20 text-center">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--color-bg-secondary)]">
                <Feather className="h-8 w-8 text-[var(--color-text-muted)]" />
              </div>
              <p className="text-sm text-[var(--color-text-secondary)]">{t('saga.empty')}</p>
              <p className="mt-1 text-xs text-[var(--color-text-muted)]">{t('saga.emptyHint')}</p>
              <button
                onClick={() => setShowNewNovel(true)}
                className="lib-ring mt-6 rounded-full bg-[var(--color-accent)] px-5 py-2.5 text-sm font-semibold text-[var(--color-bg-primary)] hover:opacity-90"
              >
                {t('saga.newNovel')}
              </button>
            </div>
          )}
        </section>
      </main>

      {/* Nueva novela en la saga */}
      {showNewNovel && (
        <Modal title={t('saga.newNovelTitle')} onClose={() => setShowNewNovel(false)}>
          <NovelForm
            submitLabel={t('saga.createNovel')}
            busy={isLoading}
            onCancel={() => setShowNewNovel(false)}
            onSubmit={async (title, author, genre, synopsis) => {
              try {
                await createNovel(title, author, genre, synopsis);
                setShowNewNovel(false);
              } catch (e) {
                console.error(e);
              }
            }}
          />
        </Modal>
      )}

      {/* Renombrar una novela */}
      {renaming && (
        <Modal title={t('saga.renameNovel')} onClose={() => setRenaming(null)}>
          <NovelForm
            initialTitle={renaming.title}
            soloTitulo
            submitLabel={t('saga.save')}
            onCancel={() => setRenaming(null)}
            onSubmit={async (title) => {
              try {
                await renameNovel(renaming.id, title);
                setRenaming(null);
              } catch (e) {
                console.error(e);
              }
            }}
          />
        </Modal>
      )}

      {/* Quitar una novela de la saga */}
      {removing && (
        <Modal title={t('saga.removeNovel')} onClose={() => setRemoving(null)}>
          <p className="mb-6 text-sm text-[var(--color-text-secondary)]">
            {t('saga.removeNovelHint', { title: removing.title })}
          </p>
          <div className="flex flex-col gap-3">
            <button
              onClick={() => quitarNovela(removing, false)}
              className="rounded-full border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-4 py-3 text-sm font-medium text-[var(--color-text-primary)] transition-all hover:bg-[var(--color-bg-tertiary)]"
            >
              {t('saga.removeKeepFile')}
            </button>
            <button
              onClick={() => quitarNovela(removing, true)}
              className="rounded-full border border-red-900 bg-red-950/40 px-4 py-3 text-sm font-medium text-red-300 transition-all hover:bg-red-950/70"
            >
              {t('saga.removeDeleteFile')}
            </button>
            <button
              onClick={() => setRemoving(null)}
              className="rounded-full border border-[var(--color-border)] px-4 py-3 text-sm text-[var(--color-text-secondary)] transition-all hover:bg-[var(--color-bg-secondary)]"
            >
              {t('setup.cancel')}
            </button>
          </div>
        </Modal>
      )}

      {/* Editar los datos de la saga */}
      {editingSaga && (
        <Modal
          title={deletingSaga ? t('saga.deleteSaga') : t('saga.edit')}
          onClose={() => {
            setEditingSaga(false);
            setDeletingSaga(false);
          }}
        >
          {deletingSaga ? (
            <div>
              <p className="mb-6 text-sm text-[var(--color-text-secondary)]">
                {t('saga.deleteSagaHint', { title: saga.title })}
              </p>
              <div className="flex flex-col gap-3">
                <button
                  onClick={async () => {
                    try {
                      await deleteSaga();
                    } catch (e) {
                      console.error(e);
                    }
                  }}
                  className="rounded-full border border-red-900 bg-red-950/40 px-4 py-3 text-sm font-medium text-red-300 transition-all hover:bg-red-950/70"
                >
                  {t('saga.deleteSagaConfirm')}
                </button>
                <button
                  onClick={() => setDeletingSaga(false)}
                  className="rounded-full border border-[var(--color-border)] px-4 py-3 text-sm text-[var(--color-text-secondary)] transition-all hover:bg-[var(--color-bg-secondary)]"
                >
                  {t('setup.cancel')}
                </button>
              </div>
            </div>
          ) : (
            <>
              <SagaForm
                saga={saga}
                busy={isLoading}
                onCancel={() => setEditingSaga(false)}
                onSubmit={async (title, author, genre, synopsis, description) => {
                  try {
                    await saveSaga(title, author, description, genre, synopsis);
                    setEditingSaga(false);
                  } catch (e) {
                    console.error(e);
                  }
                }}
              />
              <button
                onClick={() => setDeletingSaga(true)}
                className="mt-4 w-full rounded-full border border-[var(--color-border)] px-4 py-2.5 text-sm text-[var(--color-text-muted)] transition-all hover:border-red-900 hover:text-red-300"
              >
                {t('saga.deleteSaga')}
              </button>
            </>
          )}
        </Modal>
      )}
    </div>
  );
};

/** Formulario para cambiar los datos de la saga. */
const SagaForm: React.FC<{
  saga: { title: string; author: string | null; genre: string | null; synopsis: string | null; description: string | null };
  busy?: boolean;
  onCancel: () => void;
  onSubmit: (
    title: string,
    author: string,
    genre: string,
    synopsis: string,
    description: string
  ) => void;
}> = ({ saga, busy, onCancel, onSubmit }) => {
  const { t } = useI18n();
  const [title, setTitle] = useState(saga.title);
  const [author, setAuthor] = useState(saga.author ?? '');
  const [genre, setGenre] = useState(saga.genre ?? '');
  const [synopsis, setSynopsis] = useState(saga.synopsis ?? '');
  const [description, setDescription] = useState(saga.description ?? '');

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        onSubmit(title.trim(), author.trim(), genre, synopsis.trim(), description.trim());
      }}
      className="space-y-4"
    >
      <div className="space-y-2">
        <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
          {t('saga.title')} *
        </label>
        <input
          type="text"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-4 py-3 text-[var(--color-text-primary)] outline-none transition-all focus:border-[var(--color-accent)] focus:ring-1 focus:ring-[var(--color-accent)]"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
            {t('setup.author')}
          </label>
          <input
            type="text"
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
            className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-4 py-3 text-[var(--color-text-primary)] outline-none transition-all focus:border-[var(--color-accent)] focus:ring-1 focus:ring-[var(--color-accent)]"
          />
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
            {t('setup.genre')}
          </label>
          <input
            type="text"
            value={genre}
            onChange={(e) => setGenre(e.target.value)}
            className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-4 py-3 text-[var(--color-text-primary)] outline-none transition-all focus:border-[var(--color-accent)] focus:ring-1 focus:ring-[var(--color-accent)]"
          />
        </div>
      </div>

      <div className="space-y-2">
        <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
          {t('saga.description')}
        </label>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={2}
          className="w-full resize-none rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-4 py-3 text-[var(--color-text-primary)] outline-none transition-all focus:border-[var(--color-accent)] focus:ring-1 focus:ring-[var(--color-accent)]"
        />
      </div>

      <div className="space-y-2">
        <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
          {t('setup.synopsis')}
        </label>
        <textarea
          value={synopsis}
          onChange={(e) => setSynopsis(e.target.value)}
          rows={3}
          className="w-full resize-none rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-4 py-3 text-[var(--color-text-primary)] outline-none transition-all focus:border-[var(--color-accent)] focus:ring-1 focus:ring-[var(--color-accent)]"
        />
      </div>

      <div className="flex gap-4 pt-2">
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 rounded-full border border-[var(--color-border)] bg-[var(--color-bg-secondary)] py-3 font-medium text-[var(--color-text-secondary)] transition-all hover:bg-[var(--color-bg-tertiary)]"
        >
          {t('setup.cancel')}
        </button>
        <button
          type="submit"
          disabled={busy || !title.trim()}
          className="flex-1 rounded-full bg-[var(--color-accent)] py-3 font-semibold text-[var(--color-bg-primary)] transition-all hover:opacity-90 disabled:opacity-50"
        >
          {t('saga.save')}
        </button>
      </div>
    </form>
  );
};
