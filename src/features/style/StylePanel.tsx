import React, { useEffect, useMemo } from 'react';
import {
  BookOpen,
  Feather,
  Gauge,
  ListOrdered,
  MessageSquare,
  RefreshCw,
  Repeat,
  Type,
  Waves,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { useStyleStore } from '../../store/styleStore';

/**
 * Sección de estilo del manuscrito.
 *
 * Lee el texto de las escenas y enseña lo que se repite: frases enteras
 * copiadas de una escena a otra, muletillas que no dicen nada y palabras que
 * se repiten dentro de la misma escena.
 */
export const StylePanel: React.FC = () => {
  const { t, language } = useI18n();
  const { report, isLoading, error, fetchReport } = useStyleStore();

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

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-[1400px] mx-auto px-8 py-7 space-y-5">
        {/* Cabecera */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-violet-500/15 flex items-center justify-center shrink-0">
              <Feather className="w-5 h-5 text-violet-400" />
            </div>
            <div>
              <h1 className="text-xl font-semibold text-[var(--color-text-primary)]">{t('style.title')}</h1>
              <p className="text-xs text-[var(--color-text-muted)] mt-0.5">{t('style.subtitle')}</p>
            </div>
          </div>

          <button
            onClick={() => void fetchReport()}
            disabled={isLoading}
            className="flex items-center gap-2 bg-[var(--color-bg-secondary)] border border-[var(--color-border)] hover:border-[var(--color-brand)] rounded-xl px-3.5 py-2 text-xs text-[var(--color-text-secondary)] transition-colors disabled:opacity-50 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            {t('style.refresh')}
          </button>
        </div>

        {report.totalWords === 0 ? (
          <div className="bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-2xl p-8 text-center">
            <p className="text-sm text-[var(--color-text-muted)]">{t('style.empty')}</p>
          </div>
        ) : (
          <>
            {/* Resumen */}
            <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-4">
              {cards.map((card) => {
                const Icon = card.icon;
                const styles = colorStyles[card.color];

                return (
                  <div
                    key={card.key}
                    className="bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-2xl p-4"
                  >
                    <div className={`w-8 h-8 rounded-lg ${styles.chip} flex items-center justify-center`}>
                      <Icon className={styles.icon} style={{ width: 16, height: 16 }} />
                    </div>
                    <p className="text-[11px] text-[var(--color-text-secondary)] mt-3">{card.label}</p>
                    <p className="text-2xl font-semibold text-[var(--color-text-primary)] mt-0.5 tracking-tight">
                      {card.value}
                    </p>
                  </div>
                );
              })}
            </div>

            {/* Frases repetidas */}
            <section className="bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-2xl p-5">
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
                <p className="text-xs text-[var(--color-text-muted)] mt-4">{t('style.phrases.empty')}</p>
              ) : (
                <ul className="mt-4 space-y-2.5">
                  {report.repeatedPhrases.map((phrase) => (
                    <li
                      key={phrase.phrase}
                      className="flex items-start justify-between gap-4 bg-[var(--color-bg-primary)] border border-[var(--color-border)] rounded-xl px-3.5 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-[var(--color-text-primary)] italic break-words">
                          “{phrase.phrase}”
                        </p>
                        {phrase.scenes.length > 0 && (
                          <p className="text-[11px] text-[var(--color-text-muted)] mt-1 truncate">
                            {phrase.scenes.join(' · ')}
                          </p>
                        )}
                        <div className="h-1.5 bg-[var(--color-bg-tertiary)] rounded-full overflow-hidden mt-2">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-rose-500 to-orange-400"
                            style={{ width: `${(phrase.count / maxPhrase) * 100}%` }}
                          />
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-400">
                          {times(phrase.count)}
                        </span>
                        <p className="text-[10px] text-[var(--color-text-muted)] mt-1">
                          {scenes(phrase.scenes.length)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Muletillas */}
            <section className="bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-2xl p-5">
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
                <p className="text-xs text-[var(--color-text-muted)] mt-4">{t('style.fillers.empty')}</p>
              ) : (
                <ul className="mt-4 space-y-2">
                  {report.fillerWords.map((filler) => (
                    <li key={filler.word} className="flex items-center gap-3">
                      <span className="text-sm text-[var(--color-text-primary)] w-40 shrink-0 truncate">
                        {filler.word}
                      </span>
                      <div className="flex-1 h-2 bg-[var(--color-bg-tertiary)] rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-400"
                          style={{ width: `${(filler.count / maxFiller) * 100}%` }}
                        />
                      </div>
                      <span className="text-[11px] text-[var(--color-text-secondary)] w-24 text-right shrink-0">
                        {times(filler.count)}
                      </span>
                      <span className="text-[10px] text-[var(--color-text-muted)] w-28 text-right shrink-0 hidden sm:block">
                        {scenes(filler.scenes)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Palabras repetidas por escena */}
            <section className="bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-2xl p-5">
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
                <p className="text-xs text-[var(--color-text-muted)] mt-4">
                  {t('style.repeatedWords.empty')}
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {repeatedByScene.map((group) => (
                    <div
                      key={group.sceneId}
                      className="bg-[var(--color-bg-primary)] border border-[var(--color-border)] rounded-xl px-3.5 py-3"
                    >
                      <p className="text-xs font-semibold text-[var(--color-text-primary)] truncate">
                        {group.title || t('style.repeatedWords.untitled')}
                      </p>
                      <div className="flex flex-wrap gap-2 mt-2">
                        {group.words.map((item) => (
                          <span
                            key={item.word}
                            className="text-[11px] px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-400 font-medium"
                          >
                            {item.word} · {item.count}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Palabras más usadas */}
            <section className="bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-2xl p-5">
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
                <p className="text-xs text-[var(--color-text-muted)] mt-4">{t('style.topWords.empty')}</p>
              ) : (
                <div className="flex flex-wrap gap-2 mt-4">
                  {report.topWords.map((item) => (
                    <span
                      key={item.word}
                      className="text-[11px] px-2.5 py-1 rounded-lg bg-[var(--color-bg-tertiary)] text-[var(--color-text-secondary)]"
                    >
                      {item.word}
                      <span className="text-[var(--color-text-muted)] ml-1.5">{item.count}</span>
                    </span>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
};
