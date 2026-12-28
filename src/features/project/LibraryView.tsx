import React, { useEffect, useMemo, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { BookOpen, Calendar, Clock, Globe, Layers, Plus, Sparkles } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useProjectStore, type RecentProject } from '../../store/projectStore';
import { useSagaStore, type Saga, type SagaSharedData } from '../../store/sagaStore';
import { BookCover, SagaCover } from './BookCover';
import { genreLabel } from './genres';
import './library.css';

/** Progreso de escritura de una novela. */
interface ProjectProgress {
  last_scene_title: string | null;
  scenes_total: number;
  scenes_written: number;
}

/** Lo que se sabe de una saga sin abrirla. */
interface SagaSummary {
  /** Cuantas novelas tiene. */
  novelsCount: number;
  /** Cuantas escenas se han escrito en todas ellas. */
  scenesWritten: number;
  synopsis: string | null;
}

/** Que seccion de la biblioteca se esta viendo. */
type LibraryTab = 'novels' | 'sagas';

/**
 * La biblioteca de la aplicacion.
 *
 * Novelas y sagas son cosas distintas: una novela es un proyecto con su
 * manuscrito y su universo, y una saga es una carpeta que agrupa varias
 * novelas bajo un mundo compartido. Por eso no se mezclan en un mismo
 * estante: hay un conmutador y cada vista enseña solo lo suyo.
 */
export const LibraryView: React.FC<{
  /** Lo que se ha escrito en el buscador de la cabecera. */
  query: string;
  onCreateNovel: () => void;
  onCreateSaga: () => void;
}> = ({ query, onCreateNovel, onCreateSaga }) => {
  const { t, language } = useI18n();
  const { recentProjects, openProject, clearError } = useProjectStore();
  const { openSaga, clearError: clearSagaError } = useSagaStore();

  const [tab, setTab] = useState<LibraryTab>('novels');
  /** Si el usuario ya eligio seccion: a partir de ahi no se cambia solo. */
  const [tabChosen, setTabChosen] = useState(false);
  const [progresses, setProgresses] = useState<Record<string, ProjectProgress>>({});
  const [sagas, setSagas] = useState<Record<string, SagaSummary>>({});
  const [shared, setShared] = useState<SagaSharedData | null>(null);

  // Las sagas y las novelas se separan: cada una tiene su propia estanteria.
  const novels = useMemo(
    () => recentProjects.filter((project) => project.kind !== 'saga'),
    [recentProjects]
  );
  const sagaList = useMemo(
    () => recentProjects.filter((project) => project.kind === 'saga'),
    [recentProjects]
  );

  // Si solo hay sagas, la biblioteca abre en ellas: una seccion vacia no es
  // un buen sitio donde aterrizar.
  useEffect(() => {
    if (tabChosen) return;
    if (novels.length === 0 && sagaList.length === 0) return;
    setTab(novels.length > 0 || sagaList.length === 0 ? 'novels' : 'sagas');
  }, [novels.length, sagaList.length, tabChosen]);

  // El progreso de cada novela se lee de su propio archivo. Es solo lectura:
  // mirar una novela cerrada no puede cambiar su contenido.
  useEffect(() => {
    let cancelled = false;

    const leer = async () => {
      const entradas: Record<string, ProjectProgress> = {};
      await Promise.all(
        novels.map(async (novela) => {
          try {
            entradas[novela.path] = await invoke<ProjectProgress>('get_project_progress', {
              path: novela.path,
            });
          } catch {
            // Una novela que no se puede leer no tiene progreso que mostrar.
          }
        })
      );
      if (!cancelled) setProgresses(entradas);
    };

    void leer();
    return () => {
      cancelled = true;
    };
  }, [novels]);

  // Lo mismo con las sagas: se lee su manifiesto para saber cuantas novelas
  // tienen y cuantas escenas se han escrito en ellas.
  useEffect(() => {
    let cancelled = false;

    const leer = async () => {
      const resumenes: Record<string, SagaSummary> = {};

      await Promise.all(
        sagaList.map(async (entrada) => {
          try {
            // Se lee el manifiesto con el comando del backend, no con la
            // tienda: abrir una saga desde aqui reordenaria la lista de
            // recientes sin que el usuario haya abierto nada.
            const saga = await invoke<Saga>('open_saga', { path: entrada.path });

            let escenas = 0;
            await Promise.all(
              saga.novels.map(async (novela) => {
                try {
                  const progreso = await invoke<ProjectProgress>('get_project_progress', {
                    path: novela.path,
                  });
                  escenas += progreso.scenes_written;
                } catch {
                  // Una novela ilegible no resta progreso al contador.
                }
              })
            );

            resumenes[entrada.path] = {
              novelsCount: saga.novels.length,
              scenesWritten: escenas,
              synopsis: saga.synopsis,
            };
          } catch {
            // Una saga que no se puede leer no tiene resumen que mostrar.
          }
        })
      );

      if (!cancelled) setSagas(resumenes);
    };

    void leer();
    return () => {
      cancelled = true;
    };
  }, [sagaList]);

  // El mundo compartido solo se lee para la saga que encabeza la seccion:
  // abrir la base de datos de cada saga seria trabajo de sobra.
  const featuredSaga = sagaList[0] ?? null;

  useEffect(() => {
    if (!featuredSaga) {
      setShared(null);
      return;
    }

    let cancelled = false;

    invoke<SagaSharedData>('get_saga_shared_data', { path: featuredSaga.path })
      .then((datos) => {
        if (!cancelled) setShared(datos);
      })
      .catch(() => {
        // Una saga sin mundo compartido todavia no lo tiene.
        if (!cancelled) setShared(null);
      });

    return () => {
      cancelled = true;
    };
  }, [featuredSaga?.path]);

  const needle = query.trim().toLowerCase();

  const matches = (project: RecentProject) => {
    if (!needle) return true;
    const haystack = [project.title, project.author ?? '', project.genre ?? '']
      .join(' ')
      .toLowerCase();
    return haystack.includes(needle);
  };

  const visibleNovels = useMemo(() => novels.filter(matches), [novels, needle]);
  const visibleSagas = useMemo(() => sagaList.filter(matches), [sagaList, needle]);

  const featuredNovel = novels[0] ?? null;
  const novelProgress = featuredNovel ? progresses[featuredNovel.path] : undefined;

  const handleOpenNovel = async (project: RecentProject) => {
    try {
      clearError();
      await openProject(project.path);
    } catch (err) {
      console.error(err);
    }
  };

  const handleOpenSaga = async (project: RecentProject) => {
    try {
      clearError();
      clearSagaError();
      await openSaga(project.path);
    } catch (err) {
      console.error(err);
    }
  };

  const formatDate = (dateStr: string) => {
    try {
      const date = new Date(dateStr);
      return date.toLocaleDateString(language === 'en' ? 'en-US' : 'es-ES', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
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

  const getGenreLabel = (genreKey: string) => genreLabel(genreKey, language);

  const progressPercent = (progress?: ProjectProgress) =>
    progress && progress.scenes_total > 0
      ? Math.round((progress.scenes_written / progress.scenes_total) * 100)
      : 0;

  // Los contadores siguen a la busqueda: si se esta filtrando, lo que se ve
  // son las coincidencias de cada seccion, no el total de obras.
  const novelCountLabel =
    visibleNovels.length === 1
      ? t('setup.novelSingular')
      : t('setup.novelsCount', { count: visibleNovels.length });
  const sagaCountLabel =
    visibleSagas.length === 1
      ? t('library.sagaSingular')
      : t('library.sagasCount', { count: visibleSagas.length });

  const selectTab = (next: LibraryTab) => {
    setTab(next);
    setTabChosen(true);
  };

  const featuredSagaSummary = featuredSaga ? sagas[featuredSaga.path] : undefined;

  /**
   * La linea de detalles de la saga que encabeza la seccion.
   *
   * El resumen llega del disco, asi que hasta que esta no hay nada que
   * contar: mejor no inventar un numero que se cambie un instante despues.
   */
  const featuredSagaDetails = featuredSaga
    ? [
        featuredSagaSummary
          ? featuredSagaSummary.novelsCount === 1
            ? t('saga.oneNovel')
            : t('saga.novelsCount', { count: featuredSagaSummary.novelsCount })
          : null,
        featuredSagaSummary && featuredSagaSummary.scenesWritten > 0
          ? t('saga.scenesWritten', { count: featuredSagaSummary.scenesWritten })
          : null,
        t('setup.lastEdited', { time: formatRelative(featuredSaga.last_opened) }),
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

  return (
    <>
      {/* Conmutador: cada obra va a su seccion y ninguna se mezcla con la otra. */}
      <div className="lib-switcher" role="tablist" aria-label={t('setup.title')}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'novels'}
          onClick={() => selectTab('novels')}
          className={tab === 'novels' ? 'lib-switcher-tab is-active' : 'lib-switcher-tab'}
        >
          <BookOpen className="h-3.5 w-3.5" />
          <span>{t('library.novelsTab')}</span>
          <span className="lib-switcher-count">{visibleNovels.length}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={tab === 'sagas'}
          onClick={() => selectTab('sagas')}
          className={tab === 'sagas' ? 'lib-switcher-tab is-active' : 'lib-switcher-tab'}
        >
          <Layers className="h-3.5 w-3.5" />
          <span>{t('library.sagasTab')}</span>
          <span className="lib-switcher-count">{visibleSagas.length}</span>
        </button>
      </div>

      {tab === 'novels' ? (
        <>
          {/* Portada de las novelas: donde se sigue escribiendo */}
          <section className="mt-12 grid items-center gap-10 md:grid-cols-[minmax(0,1fr)_260px]">
            <div>
              <h1 className="lib-serif text-5xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
                {t('library.novelsTitle')}
              </h1>
              <p className="mt-4 max-w-md text-lg text-[var(--color-text-secondary)]">
                {t('library.novelsSubtitle')}
              </p>

              {featuredNovel && (
                <div className="mt-9 max-w-lg rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-5">
                  <p className="text-sm text-[var(--color-text-muted)]">{t('setup.continueTitle')}</p>
                  <h2 className="lib-serif mt-1 text-2xl font-semibold">{featuredNovel.title}</h2>
                  <p className="mt-1 text-sm text-[var(--color-text-muted)]">
                    {novelProgress?.last_scene_title
                      ? t('setup.lastScene', { title: novelProgress.last_scene_title })
                      : t('setup.noSceneYet')}
                    {' · '}
                    {t('setup.lastEdited', { time: formatRelative(featuredNovel.last_opened) })}
                  </p>

                  {novelProgress && novelProgress.scenes_total > 0 && (
                    <>
                      <div className="mt-4 flex items-center gap-3">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--color-border)]">
                          <div
                            className="h-full rounded-full bg-[var(--color-accent)] transition-[width] duration-500"
                            style={{ width: `${progressPercent(novelProgress)}%` }}
                          />
                        </div>
                        <span className="text-sm font-medium tabular-nums">
                          {progressPercent(novelProgress)} %
                        </span>
                      </div>
                      <p className="mt-2 text-xs text-[var(--color-text-muted)]">
                        {t('setup.scenesProgress', {
                          written: novelProgress.scenes_written,
                          total: novelProgress.scenes_total,
                        })}
                      </p>
                    </>
                  )}

                  <button
                    onClick={() => handleOpenNovel(featuredNovel)}
                    className="lib-ring mt-5 rounded-full bg-[var(--color-accent)] px-5 py-2.5 text-sm font-semibold text-[var(--color-bg-primary)] hover:opacity-90"
                  >
                    {t('setup.continueWriting')}
                  </button>
                </div>
              )}
            </div>

            {featuredNovel && (
              <button
                onClick={() => handleOpenNovel(featuredNovel)}
                className="lib-group lib-ring mx-auto w-52 md:w-full"
                aria-label={t('setup.continueWriting')}
              >
                <BookCover title={featuredNovel.title} author={featuredNovel.author} />
              </button>
            )}
          </section>

          {/* Estanteria de novelas */}
          <section className="mt-20">
            <div className="flex items-baseline justify-between border-b border-[var(--color-border)] pb-3">
              <h2 className="lib-serif text-2xl font-semibold">{t('library.shelfNovels')}</h2>
              <p className="text-sm text-[var(--color-text-muted)]">{novelCountLabel}</p>
            </div>

            {novels.length > 0 ? (
              <>
                <ul className="mt-10 grid grid-cols-2 gap-x-6 gap-y-12 sm:grid-cols-3 lg:grid-cols-4">
                  {visibleNovels.map((novel) => {
                    const progreso = progresses[novel.path];
                    const percent = progressPercent(progreso);

                    return (
                      <li key={novel.path} className="lib-group">
                        <button
                          onClick={() => handleOpenNovel(novel)}
                          className="lib-ring block w-full text-left"
                        >
                          <BookCover title={novel.title} author={novel.author} />
                          <p className="mt-4 font-medium">{novel.title}</p>
                          <p className="text-sm text-[var(--color-text-muted)]">
                            {[novel.author, novel.genre ? getGenreLabel(novel.genre) : null]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>

                          {progreso && progreso.scenes_total > 0 && (
                            <>
                              <div className="mt-3 h-1 overflow-hidden rounded-full bg-[var(--color-border)]">
                                <div
                                  className="h-full rounded-full bg-[var(--color-accent)]"
                                  style={{ width: `${percent}%` }}
                                />
                              </div>
                              <p className="mt-2 text-xs text-[var(--color-text-muted)]">
                                {t('setup.scenesProgress', {
                                  written: progreso.scenes_written,
                                  total: progreso.scenes_total,
                                })}
                              </p>
                            </>
                          )}

                          <p className="mt-1 text-xs text-[var(--color-text-muted)]">
                            {formatDate(novel.last_opened)} · {novel.path.split(/[/\\]/).pop()}
                          </p>
                        </button>
                      </li>
                    );
                  })}

                  <li className="lib-group">
                    <button
                      onClick={onCreateNovel}
                      className="lib-ring flex aspect-[2/3] w-full flex-col items-center justify-center gap-3 rounded-[4px_10px_10px_4px] border-2 border-dashed border-[var(--color-border)] text-[var(--color-text-muted)] transition-colors hover:border-[var(--color-accent)] hover:text-[var(--color-text-primary)]"
                    >
                      <Plus className="w-7 h-7" />
                      <span className="text-sm font-medium">{t('setup.newNovel')}</span>
                    </button>
                  </li>
                </ul>

                {visibleNovels.length === 0 && (
                  <p className="mt-10 text-[var(--color-text-muted)]">{t('library.noResultsNovels')}</p>
                )}
              </>
            ) : (
              <div className="flex flex-col items-center py-20 text-center">
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--color-bg-secondary)]">
                  <Sparkles className="h-8 w-8 text-[var(--color-text-muted)]" />
                </div>
                <p className="text-sm text-[var(--color-text-secondary)]">{t('setup.empty')}</p>
                <p className="mt-1 text-xs text-[var(--color-text-muted)]">{t('setup.emptyHint')}</p>
                <button
                  onClick={onCreateNovel}
                  className="lib-ring mt-6 rounded-full bg-[var(--color-accent)] px-5 py-2.5 text-sm font-semibold text-[var(--color-bg-primary)] hover:opacity-90"
                >
                  {t('setup.newNovel')}
                </button>
              </div>
            )}
          </section>
        </>
      ) : (
        <>
          {/* Portada de las sagas: la saga que se abria ultimamente */}
          <section className="mt-12 grid items-center gap-10 md:grid-cols-[minmax(0,1fr)_260px]">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-[var(--color-accent-border)] bg-[var(--color-accent-bg)] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--color-accent)]">
                <Layers className="h-3 w-3" />
                {t('saga.badge')}
              </span>

              <h1 className="lib-serif mt-4 text-5xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
                {t('library.sagasTitle')}
              </h1>
              <p className="mt-4 max-w-md text-lg text-[var(--color-text-secondary)]">
                {t('library.sagasSubtitle')}
              </p>

              {featuredSaga && (
                <div className="mt-9 max-w-lg rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-5">
                  <p className="text-sm text-[var(--color-text-muted)]">{t('setup.continueTitle')}</p>
                  <h2 className="lib-serif mt-1 text-2xl font-semibold">{featuredSaga.title}</h2>
                  <p className="mt-1 text-sm text-[var(--color-text-muted)]">
                    {featuredSagaDetails}
                  </p>

                  {featuredSagaSummary?.synopsis && (
                    <p className="mt-3 line-clamp-3 text-sm text-[var(--color-text-secondary)]">
                      {featuredSagaSummary.synopsis}
                    </p>
                  )}

                  {/* El mundo que comparten todas las novelas de la saga */}
                  {shared && (
                    <div className="mt-4 grid grid-cols-3 gap-3">
                      <Contador
                        icono={<Globe className="h-3.5 w-3.5" />}
                        valor={shared.entriesCount}
                        etiqueta={t('saga.sharedEntries')}
                      />
                      <Contador
                        icono={<Clock className="h-3.5 w-3.5" />}
                        valor={shared.eventsCount}
                        etiqueta={t('saga.sharedEvents')}
                      />
                      <Contador
                        icono={<Calendar className="h-3.5 w-3.5" />}
                        valor={shared.calendarsCount}
                        etiqueta={t('saga.sharedCalendars')}
                      />
                    </div>
                  )}

                  <button
                    onClick={() => handleOpenSaga(featuredSaga)}
                    className="lib-ring mt-5 rounded-full bg-[var(--color-accent)] px-5 py-2.5 text-sm font-semibold text-[var(--color-bg-primary)] hover:opacity-90"
                  >
                    {t('saga.openSaga')}
                  </button>
                </div>
              )}
            </div>

            {featuredSaga && (
              <button
                onClick={() => handleOpenSaga(featuredSaga)}
                className="lib-group lib-ring mx-auto w-52 md:w-full"
                aria-label={t('saga.openSaga')}
              >
                <SagaCover
                  title={featuredSaga.title}
                  author={featuredSaga.author}
                  label={t('saga.badge')}
                  count={featuredSagaSummary?.novelsCount}
                />
              </button>
            )}
          </section>

          {/* Estanteria de sagas */}
          <section className="mt-20">
            <div className="flex items-baseline justify-between border-b border-[var(--color-border)] pb-3">
              <h2 className="lib-serif text-2xl font-semibold">{t('library.shelfSagas')}</h2>
              <p className="text-sm text-[var(--color-text-muted)]">{sagaCountLabel}</p>
            </div>

            {sagaList.length > 0 ? (
              <>
                <ul className="mt-10 grid grid-cols-2 gap-x-6 gap-y-12 sm:grid-cols-3 lg:grid-cols-4">
                  {visibleSagas.map((saga) => {
                    const resumen = sagas[saga.path];

                    return (
                      <li key={saga.path} className="lib-group">
                        <button
                          onClick={() => handleOpenSaga(saga)}
                          className="lib-ring block w-full text-left"
                        >
                          <SagaCover
                            title={saga.title}
                            author={saga.author}
                            label={t('saga.badge')}
                            count={resumen?.novelsCount}
                          />
                          <p className="mt-4 font-medium">{saga.title}</p>
                          <p className="text-sm text-[var(--color-text-muted)]">
                            {[saga.author, saga.genre ? getGenreLabel(saga.genre) : null]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>

                          {resumen && (
                            <p className="mt-2 text-xs text-[var(--color-text-muted)]">
                              {resumen.novelsCount === 1
                                ? t('saga.oneNovel')
                                : t('saga.novelsCount', { count: resumen.novelsCount })}
                              {resumen.scenesWritten > 0 &&
                                ` · ${t('saga.scenesWritten', { count: resumen.scenesWritten })}`}
                            </p>
                          )}

                          <p className="mt-1 text-xs text-[var(--color-text-muted)]">
                            {formatDate(saga.last_opened)}
                          </p>
                        </button>
                      </li>
                    );
                  })}

                  <li className="lib-group">
                    <button
                      onClick={onCreateSaga}
                      className="lib-ring flex aspect-[2/3] w-full flex-col items-center justify-center gap-3 rounded-[4px_10px_10px_4px] border-2 border-dashed border-[var(--color-border)] text-[var(--color-text-muted)] transition-colors hover:border-[var(--color-accent)] hover:text-[var(--color-text-primary)]"
                    >
                      <Plus className="w-7 h-7" />
                      <span className="text-sm font-medium">{t('library.newSaga')}</span>
                    </button>
                  </li>
                </ul>

                {visibleSagas.length === 0 && (
                  <p className="mt-10 text-[var(--color-text-muted)]">{t('library.noResultsSagas')}</p>
                )}
              </>
            ) : (
              <div className="flex flex-col items-center py-20 text-center">
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--color-bg-secondary)]">
                  <Layers className="h-8 w-8 text-[var(--color-text-muted)]" />
                </div>
                <p className="text-sm text-[var(--color-text-secondary)]">{t('library.emptySagas')}</p>
                <p className="mt-1 text-xs text-[var(--color-text-muted)]">{t('library.emptySagasHint')}</p>
                <button
                  onClick={onCreateSaga}
                  className="lib-ring mt-6 rounded-full bg-[var(--color-accent)] px-5 py-2.5 text-sm font-semibold text-[var(--color-bg-primary)] hover:opacity-90"
                >
                  {t('library.newSaga')}
                </button>
              </div>
            )}
          </section>
        </>
      )}
    </>
  );
};

/** Un dato del mundo compartido: cuantos elementos hay de cada cosa. */
const Contador: React.FC<{
  icono: React.ReactNode;
  valor: number;
  etiqueta: string;
}> = ({ icono, valor, etiqueta }) => (
  <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-primary)] px-3 py-2.5">
    <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
      {icono}
      {etiqueta}
    </span>
    <span className="lib-serif mt-0.5 block text-xl font-semibold tabular-nums">{valor}</span>
  </div>
);
