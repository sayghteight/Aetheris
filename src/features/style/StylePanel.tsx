import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronRight,
  Feather,
  Gauge,
  ListOrdered,
  MapPin,
  MessageSquare,
  PenLine,
  RefreshCw,
  Repeat,
  Type,
  Waves,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { useStyleStore, SceneHit } from '../../store/styleStore';
import { useNavigationStore } from '../../store/navigationStore';
import { useManuscriptStore } from '../../store/manuscriptStore';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { openManuscriptNodeTab } from '../../store/tabStore';

/** Las tres cosas en las que se puede mirar el estilo del manuscrito. */
type StyleTab = 'summary' | 'repetitions' | 'fillers';

/**
 * Abre una escena del manuscrito.
 *
 * Selecciona la escena y deja abiertos en el arbol sus antepasados, para que
 * el escritor vea donde ha caido sin tener que buscarla entre las ramas.
 */
const ir_a_la_escena = async (sceneId: string, title: string) => {
  useNavigationStore.getState().setSelectedNodeId(sceneId);
  useNavigationStore.getState().setActiveSceneId(sceneId);

  const { nodes, fetchNodes } = useManuscriptStore.getState();
  if (nodes.length === 0) {
    await fetchNodes();
  }

  const arbol = useManuscriptStore.getState().nodes;
  const { expandedNodeIds, setExpandedNodeIds } = useWorkspaceStore.getState();
  const expandidos = new Set(expandedNodeIds);

  let actual = arbol.find((nodo) => nodo.id === sceneId);
  while (actual && actual.parent_id) {
    expandidos.add(actual.parent_id);
    const padre = actual.parent_id;
    actual = arbol.find((nodo) => nodo.id === padre);
  }

  if (expandidos.size !== expandedNodeIds.length) {
    setExpandedNodeIds(Array.from(expandidos));
  }

  openManuscriptNodeTab(sceneId, title, 'scene');
};

/**
 * Las alternativas que propone el backend para una palabra o una muletilla.
 *
 * No son certezas: dependen del registro y de la frase donde caen, asi que
 * son candidatas para que el escritor elija.
 */
const Alternativas: React.FC<{ items: string[] }> = ({ items }) => {
  const { t } = useI18n();

  if (items.length === 0) return null;

  return (
    <span className="text-[11px] break-words text-[var(--color-text-muted)]">
      {t('style.suggestions')}: {items.join(' · ')}
    </span>
  );
};

/**
 * Las escenas donde se repite algo.
 *
 * El resumen enseña de un vistazo en que escenas sale y, al abrirlo, cada
 * escena con las veces que aparece, un trozo de texto para reconocerla y un
 * boton para saltar a ella.
 */
const Escenas: React.FC<{ hits: SceneHit[] }> = ({ hits }) => {
  const { t } = useI18n();

  if (hits.length === 0) return null;

  const times = (count: number) =>
    count === 1 ? t('style.times.one') : t('style.times.many', { count });

  const titulos = hits
    .map((hit) => hit.title || t('style.repeatedWords.untitled'))
    .join(' · ');

  return (
    <details className="group mt-2.5">
      <summary
        title={t('style.whereItRepeats')}
        className="flex items-center gap-1.5 min-h-[44px] sm:min-h-0 cursor-pointer list-none text-[11px] text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)] select-none"
      >
        <ChevronRight className="w-3 h-3 shrink-0 transition-transform group-open:rotate-90" />
        <span className="truncate">{titulos}</span>
      </summary>

      <ul className="mt-2 space-y-1.5">
        {hits.map((hit) => (
          <li
            key={hit.id}
            className="flex items-start gap-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-2"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold text-[var(--color-text-primary)] truncate">
                  {hit.title || t('style.repeatedWords.untitled')}
                </span>
                <span className="text-[10px] text-[var(--color-text-muted)] shrink-0">
                  {times(hit.count)}
                </span>
              </div>
              {hit.sample && (
                <p className="text-[11px] italic text-[var(--color-text-muted)] mt-1 break-words">
                  “{hit.sample}”
                </p>
              )}
            </div>
            <button
              onClick={() =>
                void ir_a_la_escena(
                  hit.id,
                  hit.title || t('style.repeatedWords.untitled')
                )
              }
              className="shrink-0 min-h-[44px] sm:min-h-0 flex items-center gap-1 text-[10px] px-2 py-1 rounded-lg bg-[var(--color-bg-tertiary)] hover:bg-[var(--color-brand)] hover:text-white text-[var(--color-text-secondary)] transition-colors"
            >
              <MapPin className="w-3 h-3" />
              {t('style.goToScene')}
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
};

/**
 * Sección de estilo del manuscrito.
 *
 * Lee el texto de las escenas y enseña lo que se repite: frases enteras
 * copiadas de una escena a otra, muletillas que no dicen nada y palabras que
 * se repiten dentro de la misma escena. El contenido va repartido en tres
 * pestañas para que cada grupo se lea con calma, sin que todo compita en la
 * misma pantalla.
 */
export const StylePanel: React.FC<{ initialTab?: StyleTab }> = ({ initialTab = 'summary' }) => {
  const { t, language } = useI18n();
  const { report, isLoading, error, fetchReport } = useStyleStore();

  const [tab, setTab] = useState<StyleTab>(initialTab);

  useEffect(() => {
    void fetchReport();
  }, [fetchReport]);

  const format = useMemo(
    () => new Intl.NumberFormat(language === 'en' ? 'en-US' : 'es-ES'),
    [language]
  );

  /** «1 vez» y «3 veces»: el plural se decide en el idioma de la aplicacion. */
  const times = (count: number) =>
    count === 1 ? t('style.times.one') : t('style.times.many', { count });

  const scenes = (count: number) =>
    count === 1 ? t('style.scenes.one') : t('style.scenes.many', { count });

  // ─── Palabras repetidas, agrupadas por escena ─────────────────────────────
  const repeatedByScene = useMemo(() => {
    if (!report) return [];

    const porEscena = new Map<string, { sceneId: string; title: string; words: typeof report.repeatedWords }>();

    report.repeatedWords.forEach((item) => {
      const actual = porEscena.get(item.sceneId);
      if (actual) {
        actual.words.push(item);
      } else {
        porEscena.set(item.sceneId, {
          sceneId: item.sceneId,
          title: item.sceneTitle,
          words: [item],
        });
      }
    });

    return Array.from(porEscena.values());
  }, [report]);

  const maxFiller = Math.max(1, ...(report?.fillerWords ?? []).map((filler) => filler.count));
  const maxPhrase = Math.max(1, ...(report?.repeatedPhrases ?? []).map((phrase) => phrase.count));
  const maxNarration = Math.max(1, ...(report?.narrationVerbs ?? []).map((verb) => verb.count));

  if (isLoading && !report) {
    return (
      <div className="flex-1 flex items-center justify-center text-[var(--color-text-muted)]">
        <p className="text-sm">{t('common.loading')}</p>
      </div>
    );
  }

  if (error && !report) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="text-center">
          <p className="text-sm text-[var(--color-danger)] mb-3">{error}</p>
          <button
            onClick={() => void fetchReport()}
            className="text-xs bg-[var(--color-brand)] hover:bg-[var(--color-brand-hover)] text-white px-3 py-1.5 rounded-lg font-semibold"
          >
            {t('style.retry')}
          </button>
        </div>
      </div>
    );
  }

  if (!report) return null;

  const cards = [
    {
      key: 'words',
      label: t('style.kpi.words'),
      value: format.format(report.totalWords),
      icon: BookOpen,
      color: 'emerald',
    },
    {
      key: 'sentences',
      label: t('style.kpi.sentences'),
      value: format.format(report.totalSentences),
      icon: ListOrdered,
      color: 'violet',
    },
    {
      key: 'length',
      label: t('style.kpi.sentenceLength'),
      value: report.averageSentenceLength.toFixed(1),
      icon: Gauge,
      color: 'sky',
    },
    {
      key: 'dialogue',
      label: t('style.kpi.dialogue'),
      value: `${report.dialogueShare.toFixed(1)}%`,
      icon: MessageSquare,
      color: 'amber',
    },
    {
      key: 'adverbs',
      label: t('style.kpi.adverbs'),
      value: format.format(report.adverbCount),
      icon: Waves,
      color: 'rose',
    },
  ];

  const colorStyles: Record<string, { chip: string; icon: string }> = {
    emerald: { chip: 'bg-emerald-500/15', icon: 'text-emerald-400' },
    violet: { chip: 'bg-violet-500/15', icon: 'text-violet-400' },
    sky: { chip: 'bg-sky-500/15', icon: 'text-sky-400' },
    amber: { chip: 'bg-amber-500/15', icon: 'text-amber-400' },
    rose: { chip: 'bg-rose-500/15', icon: 'text-rose-400' },
  };

  const tabs: { key: StyleTab; label: string; count: number | null }[] = [
    { key: 'summary', label: t('style.tabs.summary'), count: null },
    {
      key: 'repetitions',
      label: t('style.tabs.repetitions'),
      count: report.repeatedPhrases.length + repeatedByScene.length,
    },
    { key: 'fillers', label: t('style.tabs.fillers'), count: report.fillerWords.length },
  ];

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-[1200px] mx-auto w-full min-w-0 px-4 sm:px-8 py-4 sm:py-7 space-y-6">
        {/* Cabecera */}
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 sm:gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-violet-500/15 flex items-center justify-center shrink-0">
              <Feather className="w-5 h-5 text-violet-400" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-semibold text-[var(--color-text-primary)]">{t('style.title')}</h1>
              <p className="text-xs text-[var(--color-text-muted)] mt-0.5">{t('style.subtitle')}</p>
            </div>
          </div>

          <button
            onClick={() => void fetchReport()}
            disabled={isLoading}
            className="flex items-center gap-2 self-end sm:self-auto bg-[var(--color-bg-secondary)] border border-[var(--color-border)] hover:border-[var(--color-brand)] rounded-xl px-3.5 py-2 min-h-[44px] sm:min-h-0 text-xs text-[var(--color-text-secondary)] transition-colors disabled:opacity-50 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            {t('style.refresh')}
          </button>
        </div>

        {report.totalWords === 0 ? (
          <div className="bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-2xl p-10 text-center">
            <p className="text-sm text-[var(--color-text-muted)]">{t('style.empty')}</p>
          </div>
        ) : (
          <>
            {/* Pestañas */}
            <div className="overflow-x-auto">
              <div className="flex items-center gap-1 bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-xl p-1 w-max">
                {tabs.map((item) => (
                  <button
                    key={item.key}
                    onClick={() => setTab(item.key)}
                    className={`flex items-center gap-2 px-3 sm:px-4 py-2 min-h-[44px] sm:min-h-0 rounded-lg text-xs font-semibold transition-colors ${
                      item.key === tab
                        ? 'bg-violet-500/20 text-violet-400'
                        : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]'
                    }`}
                  >
                  {item.label}
                  {item.count !== null && item.count > 0 && (
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                        item.key === tab
                          ? 'bg-violet-500/25 text-violet-300'
                          : 'bg-[var(--color-bg-tertiary)] text-[var(--color-text-muted)]'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              ))}
              </div>
            </div>

            {/* ─── Resumen ─────────────────────────────────────────────────── */}
            {tab === 'summary' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-4">
                  {cards.map((card) => {
                    const Icon = card.icon;
                    const styles = colorStyles[card.color];

                    return (
                      <div
                        key={card.key}
                        className="min-w-0 bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-2xl p-4 sm:p-5"
                      >
                        <div className={`w-9 h-9 rounded-xl ${styles.chip} flex items-center justify-center`}>
                          <Icon className={styles.icon} style={{ width: 17, height: 17 }} />
                        </div>
                        <p className="text-[11px] text-[var(--color-text-secondary)] mt-4">{card.label}</p>
                        <p className="text-3xl font-semibold text-[var(--color-text-primary)] mt-1 tracking-tight">
                          {card.value}
                        </p>
                      </div>
                    );
                  })}
                </div>

                <section className="min-w-0 bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-2xl p-4 sm:p-6">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl bg-emerald-500/15 flex items-center justify-center shrink-0">
                      <BookOpen className="w-4 h-4 text-emerald-400" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">
                        {t('style.topWords.title')}
                      </h2>
                      <p className="text-[11px] text-[var(--color-text-muted)] mt-0.5">
                        {t('style.topWords.subtitle')}
                      </p>
                    </div>
                  </div>

                  {report.topWords.length === 0 ? (
                    <p className="text-xs text-[var(--color-text-muted)] mt-5">{t('style.topWords.empty')}</p>
                  ) : (
                    <div className="flex flex-wrap gap-2 mt-5">
                      {report.topWords.map((item) => (
                        <span
                          key={item.word}
                          className="text-[11px] px-2.5 py-1 max-w-full break-words rounded-lg bg-[var(--color-bg-tertiary)] text-[var(--color-text-secondary)]"
                        >
                          {item.word}
                          <span className="text-[var(--color-text-muted)] ml-1.5">{item.count}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* ─── Repeticiones ────────────────────────────────────────────── */}
            {tab === 'repetitions' && (
              <div className="space-y-6">
                <section className="min-w-0 bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-2xl p-4 sm:p-6">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl bg-amber-500/15 flex items-center justify-center shrink-0">
                      <PenLine className="w-4 h-4 text-amber-400" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">
                        {t('style.narration.title')}
                      </h2>
                      <p className="text-[11px] text-[var(--color-text-muted)] mt-0.5">
                        {t('style.narration.subtitle')}
                      </p>
                    </div>
                  </div>

                  {report.narrationVerbs.length === 0 ? (
                    <p className="text-xs text-[var(--color-text-muted)] mt-5">
                      {t('style.narration.empty')}
                    </p>
                  ) : (
                    <ul className="mt-5 space-y-3">
                      {report.narrationVerbs.map((item) => (
                        <li
                          key={item.verb}
                          className="bg-[var(--color-bg-primary)] border border-[var(--color-border)] rounded-xl px-4 py-3.5"
                        >
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                            <span className="text-sm font-medium text-[var(--color-text-primary)] w-24 sm:w-28 shrink-0 truncate order-1 sm:order-none">
                              {item.verb}
                            </span>
                            <span className="text-[11px] text-[var(--color-text-secondary)] w-16 sm:w-24 text-right shrink-0 ml-auto sm:ml-0 order-2 sm:order-none">
                              {times(item.count)}
                            </span>
                            <div className="w-full sm:w-auto sm:flex-1 order-3 sm:order-none h-2 bg-[var(--color-bg-tertiary)] rounded-full overflow-hidden">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-400"
                                style={{ width: `${(item.count / maxNarration) * 100}%` }}
                              />
                            </div>
                          </div>
                          <div className="mt-2 pl-0 sm:pl-28">
                            <Alternativas items={item.suggestions} />
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="min-w-0 bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-2xl p-4 sm:p-6">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl bg-rose-500/15 flex items-center justify-center shrink-0">
                      <Repeat className="w-4 h-4 text-rose-400" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">
                        {t('style.phrases.title')}
                      </h2>
                      <p className="text-[11px] text-[var(--color-text-muted)] mt-0.5">
                        {t('style.phrases.subtitle')}
                      </p>
                    </div>
                  </div>

                  {report.repeatedPhrases.length === 0 ? (
                    <p className="text-xs text-[var(--color-text-muted)] mt-5">{t('style.phrases.empty')}</p>
                  ) : (
                    <ul className="mt-5 space-y-3">
                      {report.repeatedPhrases.map((phrase) => (
                        <li
                          key={phrase.phrase}
                          className="bg-[var(--color-bg-primary)] border border-[var(--color-border)] rounded-xl px-4 py-3.5"
                        >
                          <div className="flex items-start justify-between gap-4">
                            <div className="min-w-0 flex-1">
                              <p className="text-sm text-[var(--color-text-primary)] italic break-words leading-relaxed">
                                “{phrase.phrase}”
                              </p>
                              <div className="h-1.5 bg-[var(--color-bg-tertiary)] rounded-full overflow-hidden mt-3">
                                <div
                                  className="h-full rounded-full bg-gradient-to-r from-rose-500 to-orange-400"
                                  style={{ width: `${(phrase.count / maxPhrase) * 100}%` }}
                                />
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-rose-500/15 text-rose-400">
                                {times(phrase.count)}
                              </span>
                              <p className="text-[10px] text-[var(--color-text-muted)] mt-2">
                                {scenes(phrase.scenes.length)}
                              </p>
                            </div>
                          </div>
                          <Escenas hits={phrase.scenes} />
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="min-w-0 bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-2xl p-4 sm:p-6">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl bg-sky-500/15 flex items-center justify-center shrink-0">
                      <Type className="w-4 h-4 text-sky-400" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">
                        {t('style.repeatedWords.title')}
                      </h2>
                      <p className="text-[11px] text-[var(--color-text-muted)] mt-0.5">
                        {t('style.repeatedWords.subtitle')}
                      </p>
                    </div>
                  </div>

                  {repeatedByScene.length === 0 ? (
                    <p className="text-xs text-[var(--color-text-muted)] mt-5">
                      {t('style.repeatedWords.empty')}
                    </p>
                  ) : (
                    <div className="mt-5 space-y-3">
                      {repeatedByScene.map((group) => (
                        <div
                          key={group.sceneId}
                          className="bg-[var(--color-bg-primary)] border border-[var(--color-border)] rounded-xl px-4 py-3.5"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <p className="text-xs font-semibold text-[var(--color-text-primary)] truncate">
                              {group.title || t('style.repeatedWords.untitled')}
                            </p>
                            <button
                              onClick={() =>
                                void ir_a_la_escena(
                                  group.sceneId,
                                  group.title || t('style.repeatedWords.untitled')
                                )
                              }
                              className="shrink-0 min-h-[44px] sm:min-h-0 flex items-center gap-1 text-[10px] px-2 py-1 rounded-lg bg-[var(--color-bg-tertiary)] hover:bg-[var(--color-brand)] hover:text-white text-[var(--color-text-secondary)] transition-colors"
                            >
                              <MapPin className="w-3 h-3" />
                              {t('style.goToScene')}
                            </button>
                          </div>
                          <div className="flex flex-wrap gap-3 mt-3">
                            {group.words.map((item) => (
                              <div key={item.word} className="flex flex-col gap-1 max-w-full">
                                <span className="text-[11px] px-2.5 py-1 max-w-full break-words rounded-full bg-sky-500/15 text-sky-400 font-medium self-start">
                                  {item.word} · {item.count}
                                </span>
                                {item.sample && (
                                  <p className="text-[10px] italic text-[var(--color-text-muted)] break-words">
                                    “{item.sample}”
                                  </p>
                                )}
                                <Alternativas items={item.suggestions} />
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* ─── Muletillas ──────────────────────────────────────────────── */}
            {tab === 'fillers' && (
              <section className="min-w-0 bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-2xl p-4 sm:p-6">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-amber-500/15 flex items-center justify-center shrink-0">
                    <Waves className="w-4 h-4 text-amber-400" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">
                      {t('style.fillers.title')}
                    </h2>
                    <p className="text-[11px] text-[var(--color-text-muted)] mt-0.5">
                      {t('style.fillers.subtitle')}
                    </p>
                  </div>
                </div>

                {report.fillerWords.length === 0 ? (
                  <p className="text-xs text-[var(--color-text-muted)] mt-5">{t('style.fillers.empty')}</p>
                ) : (
                  <ul className="mt-5 space-y-3">
                    {report.fillerWords.map((filler) => (
                      <li key={filler.word}>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                          <span className="text-sm text-[var(--color-text-primary)] w-28 sm:w-40 shrink-0 truncate order-1 sm:order-none">
                            {filler.word}
                          </span>
                          <span className="text-[11px] text-[var(--color-text-secondary)] w-16 sm:w-24 text-right shrink-0 ml-auto sm:ml-0 order-2 sm:order-none">
                            {times(filler.count)}
                          </span>
                          <div className="w-full sm:w-auto sm:flex-1 order-3 sm:order-none h-2 bg-[var(--color-bg-tertiary)] rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-400"
                              style={{ width: `${(filler.count / maxFiller) * 100}%` }}
                            />
                          </div>
                          <span className="text-[10px] text-[var(--color-text-muted)] w-28 text-right shrink-0 hidden sm:block order-4 sm:order-none">
                            {scenes(filler.scenes.length)}
                          </span>
                        </div>
                        {filler.suggestions.length > 0 && (
                          <div className="mt-1.5 pl-0 sm:pl-44">
                            <Alternativas items={filler.suggestions} />
                          </div>
                        )}
                        <div className="pl-0 sm:pl-44">
                          <Escenas hits={filler.scenes} />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
};
