import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Clock,
  Download,
  Flame,
  PenLine,
  Star,
  Target,
  TrendingUp,
  Users,
  ChevronDown,
  Pencil,
  Check,
  Lightbulb,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { useMetricsStore } from '../../store/metricsStore';
import { HeatmapCalendar, CalendarLegend } from './HeatmapCalendar';
import { Sparkline } from './Sparkline';

/** Periodos que se pueden mirar, del más corto al más largo. */
const PERIODS = [
  { key: '7d', days: 7, weeks: 2 },
  { key: '30d', days: 30, weeks: 5 },
  { key: '90d', days: 90, weeks: 13 },
  { key: '1y', days: 365, weeks: 53 },
] as const;

type PeriodKey = (typeof PERIODS)[number]['key'];

interface Resumen {
  words: number;
  sessions: number;
  minutes: number;
  daysWritten: number;
  /** Serie diaria, para el mini gráfico. */
  series: { words: number; sessions: number; minutes: number }[];
}

/**
 * Sección de métricas de la novela.
 *
 * Es lo primero que se ve al entrar en un proyecto: un resumen de lo escrito,
 * el objetivo diario, el calendario de actividad al estilo de GitHub y el
 * desglose por capítulos y escenas.
 */
export const MetricsPanel: React.FC = () => {
  const { t, language } = useI18n();
  const { metrics, isLoading, error, fetchMetrics, setDailyGoal } = useMetricsStore();

  const [period, setPeriod] = useState<PeriodKey>('30d');
  const [periodMenuOpen, setPeriodMenuOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalDraft, setGoalDraft] = useState('');
  const [savingGoal, setSavingGoal] = useState(false);
  const [showAllChapters, setShowAllChapters] = useState(false);
  const [showAllScenes, setShowAllScenes] = useState(false);
  const [showAllInsights, setShowAllInsights] = useState(false);

  const format = useMemo(() => new Intl.NumberFormat(language === 'en' ? 'en-US' : 'es-ES'), [language]);

  useEffect(() => {
    void fetchMetrics();
  }, [fetchMetrics]);

  // Se refresca cada minuto: si se está escribiendo en otra pestaña, las cifras
  // se actualizan solas.
  useEffect(() => {
    const timer = window.setInterval(() => {
      void fetchMetrics();
    }, 60_000);

    return () => window.clearInterval(timer);
  }, [fetchMetrics]);

  useEffect(() => {
    if (metrics) {
      setGoalDraft(String(metrics.dailyGoal));
    }
  }, [metrics?.dailyGoal]);

  // ─── Cálculos del periodo ────────────────────────────────────────────────
  const { current, previous } = useMemo(() => {
    const days = metrics?.days ?? [];
    const diasPeriodo = PERIODS.find((item) => item.key === period)?.days ?? 30;

    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);

    const age = (key: string): number | null => {
      const fecha = new Date(`${key}T00:00:00`);
      if (Number.isNaN(fecha.getTime())) return null;
      return Math.round((hoy.getTime() - fecha.getTime()) / 86_400_000);
    };

    const resumen = (desde: number, hasta: number): Resumen => {
      let words = 0;
      let sessions = 0;
      let minutes = 0;
      let daysWritten = 0;
      const series: Resumen['series'] = [];

      for (const day of days) {
        const dias = age(day.day);
        if (dias === null || dias < desde || dias >= hasta) continue;

        words += day.wordsAdded;
        sessions += day.sessions;
        minutes += day.activeMinutes;
        if (day.scenesTouched > 0) daysWritten += 1;

        series.push({
          words: day.wordsAdded,
          sessions: day.sessions,
          minutes: day.activeMinutes,
        });
      }

      return { words, sessions, minutes, daysWritten, series };
    };

    return {
      current: resumen(0, diasPeriodo),
      previous: resumen(diasPeriodo, diasPeriodo * 2),
    };
  }, [metrics?.days, period]);

  const formatMinutes = (minutes: number) => {
    if (minutes < 60) return t('metrics.units.minutes', { count: minutes });
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return rest === 0
      ? t('metrics.units.hours', { count: hours })
      : t('metrics.units.hoursMinutes', { count: hours, minutes: rest });
  };

  /** Porcentaje de cambio respecto al periodo anterior. */
  const deltaOf = (valor: number, anterior: number): number | null => {
    if (anterior === 0) return valor === 0 ? 0 : null;
    return Math.round(((valor - anterior) / anterior) * 100);
  };

  const formatDelta = (value: number | null) => {
    if (value === null) return t('metrics.delta.new');
    if (value === 0) return t('metrics.delta.same');
    return `${value > 0 ? '+' : ''}${value}%`;
  };

  const saveGoal = async () => {
    const value = Number.parseInt(goalDraft, 10);
    if (Number.isNaN(value) || value < 0) return;

    setSavingGoal(true);
    try {
      await setDailyGoal(value);
      setEditingGoal(false);
    } catch {
      // El error ya está en el store.
    } finally {
      setSavingGoal(false);
    }
  };

  const exportCsv = () => {
    if (!metrics) return;

    const header = ['day', 'words_added', 'sessions', 'active_minutes', 'total_words'];
    const rows = metrics.days.map((day) =>
      [day.day, day.wordsAdded, day.sessions, day.activeMinutes, day.totalWords].join(',')
    );

    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.href = url;
    link.download = 'aetheria-metricas.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (isLoading && !metrics) {
    return (
      <div className="flex-1 flex items-center justify-center text-[var(--color-text-muted)]">
        <p className="text-sm">{t('common.loading')}</p>
      </div>
    );
  }

  if (error && !metrics) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="text-center">
          <p className="text-sm text-[var(--color-danger)] mb-3">{error}</p>
          <button
            onClick={() => void fetchMetrics()}
            className="text-xs bg-[var(--color-brand)] hover:bg-[var(--color-brand-hover)] text-white px-3 py-1.5 rounded-lg font-semibold"
          >
            {t('metrics.retry')}
          </button>
        </div>
      </div>
    );
  }

  if (!metrics) return null;

  const periodConfig = PERIODS.find((item) => item.key === period) ?? PERIODS[1];
  const avgPerDay = current.daysWritten > 0 ? Math.round(current.words / current.daysWritten) : 0;
  const prevAvgPerDay = previous.daysWritten > 0 ? Math.round(previous.words / previous.daysWritten) : 0;

  // Media acumulada por día, para el cuarto mini gráfico.
  const averageSeries: number[] = [];
  let acumulado = 0;
  current.series.forEach((day, index) => {
    acumulado += day.words;
    averageSeries.push(Math.round(acumulado / (index + 1)));
  });

  const kpis = [
    {
      key: 'words',
      label: t('metrics.kpi.words'),
      value: format.format(current.words),
      delta: deltaOf(current.words, previous.words),
      icon: BookOpen,
      color: 'emerald',
      series: current.series.map((day) => day.words),
    },
    {
      key: 'sessions',
      label: t('metrics.kpi.sessions'),
      value: format.format(current.sessions),
      delta: deltaOf(current.sessions, previous.sessions),
      icon: Users,
      color: 'violet',
      series: current.series.map((day) => day.sessions),
    },
    {
      key: 'time',
      label: t('metrics.kpi.time'),
      value: formatMinutes(current.minutes),
      delta: deltaOf(current.minutes, previous.minutes),
      icon: Clock,
      color: 'sky',
      series: current.series.map((day) => day.minutes),
    },
    {
      key: 'average',
      label: t('metrics.kpi.average'),
      value: format.format(avgPerDay),
      delta: deltaOf(avgPerDay, prevAvgPerDay),
      icon: TrendingUp,
      color: 'amber',
      series: averageSeries,
    },
  ];

  // ─── Insights ─────────────────────────────────────────────────────────────
  // Días seguidos Meeting the goal, computed from the end of the history.
  const goalStreak = (() => {
    let cuenta = 0;

    for (let i = 0; i < metrics.days.length; i += 1) {
      const day = metrics.days[metrics.days.length - 1 - i];
      const cumple = metrics.dailyGoal > 0 && day.wordsAdded >= metrics.dailyGoal;

      if (cumple) {
        cuenta += 1;
      } else if (i === 0) {
        continue;
      } else {
        break;
      }
    }

    return cuenta;
  })();

  // El mejor día del histórico. Es un cálculo simple sobre la lista de días:
  // no hace falta un `useMemo`, y además no puede quedar despues de los
  // `return` tempranos, porque React exige el mismo numero de hooks en cada
  // render (si no, la pantalla se queda en negro al llegar los datos).
  const bestDay = (() => {
    let best: (typeof metrics.days)[number] | undefined;
    for (const day of metrics.days) {
      if (!best || day.wordsAdded > best.wordsAdded) best = day;
    }
    return best;
  })();

  const wordDelta = deltaOf(current.words, previous.words);

  const insights = [
    {
      key: 'goal',
      icon: TrendingUp,
      color: 'emerald',
      title:
        goalStreak > 0
          ? t('metrics.insights.goalTitle', { count: goalStreak })
          : t('metrics.insights.goalTitleEmpty'),
      body:
        goalStreak > 0
          ? t('metrics.insights.goalBody', { count: goalStreak })
          : t('metrics.insights.goalBodyEmpty'),
    },
    {
      key: 'time',
      icon: Clock,
      color: 'violet',
      title:
        wordDelta === null
          ? t('metrics.insights.timeTitleNew')
          : wordDelta >= 0
            ? t('metrics.insights.timeTitleUp', { percent: Math.abs(wordDelta) })
            : t('metrics.insights.timeTitleDown', { percent: Math.abs(wordDelta) }),
      body: t('metrics.insights.timeBody'),
    },
    {
      key: 'streak',
      icon: Star,
      color: 'sky',
      title: t('metrics.insights.streakTitle', { count: metrics.currentStreak }),
      body: t('metrics.insights.streakBody', { count: metrics.bestStreak }),
    },
    {
      key: 'words',
      icon: BarChart3,
      color: 'emerald',
      title: t('metrics.insights.wordsTitle', { count: format.format(current.words) }),
      body: t('metrics.insights.wordsBody', { count: current.daysWritten }),
    },
    {
      key: 'best',
      icon: Flame,
      color: 'amber',
      title:
        bestDay && bestDay.wordsAdded > 0
          ? t('metrics.insights.bestTitle', { count: format.format(bestDay.wordsAdded) })
          : t('metrics.insights.bestTitleEmpty'),
      body: t('metrics.insights.bestBody'),
    },
  ];

  const shownInsights = showAllInsights ? insights : insights.slice(0, 3);

  const chapters = showAllChapters ? metrics.chapters : metrics.chapters.slice(0, 4);
  const scenes = (showAllScenes ? metrics.topScenes : metrics.topScenes.slice(0, 3)).filter(
    (scene) => scene.words > 0
  );
  const maxChapterWords = Math.max(1, ...metrics.chapters.map((chapter) => chapter.words));
  const maxSceneWords = Math.max(1, ...metrics.topScenes.map((scene) => scene.words));
  const goalPercent = Math.max(0, Math.min(100, metrics.goalProgress * 100));

  const colorStyles: Record<string, { chip: string; icon: string; spark: string }> = {
    emerald: { chip: 'bg-emerald-500/15', icon: 'text-emerald-400', spark: '#34d399' },
    violet: { chip: 'bg-violet-500/15', icon: 'text-violet-400', spark: '#a78bfa' },
    sky: { chip: 'bg-sky-500/15', icon: 'text-sky-400', spark: '#38bdf8' },
    amber: { chip: 'bg-amber-500/15', icon: 'text-amber-400', spark: '#fbbf24' },
  };

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-[1400px] mx-auto w-full min-w-0 px-4 sm:px-8 py-4 sm:py-7 space-y-5">
        {/* Cabecera */}
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 sm:gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 flex items-center justify-center shrink-0">
              <BarChart3 className="w-5 h-5 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-semibold text-[var(--color-text-primary)]">{t('metrics.title')}</h1>
              <p className="text-xs text-[var(--color-text-muted)] mt-0.5">{t('metrics.subtitle')}</p>
            </div>
          </div>

          {/* Selector de periodo */}
          <div className="relative shrink-0 self-end sm:self-auto">
            <button
              onClick={() => setPeriodMenuOpen((open) => !open)}
              className="flex items-center gap-2 bg-[var(--color-bg-secondary)] border border-[var(--color-border)] hover:border-[var(--color-brand)] rounded-xl px-3.5 py-2 min-h-[44px] sm:min-h-0 text-xs text-[var(--color-text-secondary)] transition-colors"
            >
              <Clock className="w-3.5 h-3.5" />
              {t(`metrics.period.${period}`)}
              <ChevronDown className="w-3.5 h-3.5" />
            </button>

            {periodMenuOpen && (
              <div className="absolute right-0 top-full mt-2 z-30 w-44 bg-[var(--color-bg-elevated)] border border-[var(--color-border)] rounded-xl shadow-xl overflow-hidden py-1">
                {PERIODS.map((item) => (
                  <button
                    key={item.key}
                    onClick={() => {
                      setPeriod(item.key);
                      setPeriodMenuOpen(false);
                    }}
                    className={`w-full text-left px-3.5 py-2 min-h-[44px] sm:min-h-0 text-xs hover:bg-[var(--color-bg-hover)] transition-colors ${
                      item.key === period
                        ? 'text-emerald-400 font-semibold'
                        : 'text-[var(--color-text-secondary)]'
                    }`}
                  >
                    {t(`metrics.period.${item.key}`)}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Tarjetas */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {kpis.map((kpi) => {
            const Icon = kpi.icon;
            const styles = colorStyles[kpi.color];
            const positive = (kpi.delta ?? 0) >= 0;

            return (
              <div
                key={kpi.key}
                className="bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-2xl p-4 sm:p-5 relative overflow-hidden min-w-0"
              >
                <div className={`w-9 h-9 rounded-xl ${styles.chip} flex items-center justify-center`}>
                  <Icon className={styles.icon} style={{ width: 18, height: 18 }} />
                </div>

                <p className="text-xs text-[var(--color-text-secondary)] mt-4">{kpi.label}</p>
                <p className="text-3xl font-semibold text-[var(--color-text-primary)] mt-1 tracking-tight">{kpi.value}</p>

                <div className="flex items-end justify-between gap-3 mt-3">
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                      positive ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400'
                    }`}
                  >
                    {kpi.delta === null ? formatDelta(null) : `${kpi.delta >= 0 ? '↑' : '↓'} ${formatDelta(kpi.delta)}`}
                  </span>
                  <Sparkline values={kpi.series} color={styles.spark} width={130} height={40} />
                </div>
              </div>
            );
          })}
        </div>

        {/* Objetivo diario + selector segmentado */}
        <div className="flex flex-col sm:flex-row sm:items-stretch gap-4 flex-wrap">
          <div className="w-full sm:w-auto sm:flex-1 min-w-0 sm:min-w-[320px] bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-2xl p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/15 flex items-center justify-center shrink-0">
                <Target className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">{t('metrics.goal.title')}</h2>
                  <button
                    onClick={() => setEditingGoal((editing) => !editing)}
                    className="p-1 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 flex items-center justify-center rounded text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)] transition-colors"
                    title={t('metrics.goal.edit')}
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                </div>
                <p className="text-[11px] text-[var(--color-text-muted)] mt-0.5">{t('metrics.goal.subtitle')}</p>
              </div>
            </div>

            <div className="flex items-center gap-4 mt-4">
              <div className="flex-1 h-2.5 bg-[var(--color-bg-tertiary)] rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-300"
                  style={{ width: `${goalPercent}%` }}
                />
              </div>

              {editingGoal ? (
                <div className="flex items-center gap-2 shrink-0">
                  <input
                    type="number"
                    min={0}
                    step={50}
                    autoFocus
                    value={goalDraft}
                    onChange={(e) => setGoalDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void saveGoal();
                      if (e.key === 'Escape') setEditingGoal(false);
                    }}
                    className="w-24 min-h-[44px] sm:min-h-0 bg-[var(--color-bg-primary)] border border-[var(--color-border)] rounded-lg px-2 py-1 text-xs text-[var(--color-text-primary)] outline-none focus:border-[var(--color-brand)]"
                  />
                  <button
                    onClick={() => void saveGoal()}
                    disabled={savingGoal}
                    className="p-1.5 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 flex items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30 disabled:opacity-50 transition-colors"
                    title={t('common.save')}
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs text-[var(--color-text-secondary)] whitespace-nowrap">
                    {format.format(Math.max(0, metrics.wordsToday))} / {format.format(metrics.dailyGoal)}{' '}
                    {t('metrics.words')}
                  </span>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400">
                    {Math.round(goalPercent)}%
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Periodo segmentado */}
          <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
            <div className="flex items-center gap-1 bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-xl p-1 w-full sm:w-auto">
              {PERIODS.map((item) => (
                <button
                  key={item.key}
                  onClick={() => setPeriod(item.key)}
                  className={`flex-1 sm:flex-none px-3 py-1.5 min-h-[44px] sm:min-h-0 rounded-lg text-xs font-semibold transition-colors ${
                    item.key === period
                      ? 'bg-emerald-500/20 text-emerald-400'
                      : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]'
                  }`}
                >
                  {t(`metrics.period.short.${item.key}`)}
                </button>
              ))}
            </div>

            <button
              onClick={exportCsv}
              className="p-2.5 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 flex items-center justify-center rounded-xl bg-[var(--color-bg-secondary)] border border-[var(--color-border)] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:border-[var(--color-brand)] transition-colors"
              title={t('metrics.export')}
            >
              <Download className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Calendario + insights */}
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          <div className="xl:col-span-2 min-w-0 bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-4 mb-4 flex-wrap">
              <div className="flex items-center gap-2.5">
                <TrendingUp className="w-4 h-4 text-emerald-400" />
                <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">{t('metrics.calendar.title')}</h2>
                {metrics.currentStreak > 0 && (
                  <span className="flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400">
                    <Flame className="w-3 h-3" />
                    {t('metrics.streakChip', { count: metrics.currentStreak })}
                  </span>
                )}
              </div>
              <CalendarLegend />
            </div>

            <HeatmapCalendar days={metrics.days} weeks={periodConfig.weeks} goal={metrics.dailyGoal} />

            {metrics.hasEstimatedHistory && (
              <p className="text-[10px] text-[var(--color-text-muted)] mt-3">{t('metrics.calendar.estimatedNote')}</p>
            )}
          </div>

          <div className="min-w-0 bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-4 mb-4">
              <div className="flex items-center gap-2.5">
                <Lightbulb className="w-4 h-4 text-emerald-400" />
                <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">{t('metrics.insights.title')}</h2>
              </div>
              <button
                onClick={() => setShowAllInsights((show) => !show)}
                className="text-[11px] min-h-[44px] sm:min-h-0 flex items-center text-emerald-400 hover:underline transition-colors"
              >
                {showAllInsights ? t('metrics.insights.less') : t('metrics.insights.more')}
              </button>
            </div>

            <div className="space-y-3.5">
              {shownInsights.map((insight) => {
                const Icon = insight.icon;
                const styles = colorStyles[insight.color];

                return (
                  <div key={insight.key} className="flex items-start gap-3">
                    <div className={`w-8 h-8 rounded-full ${styles.chip} flex items-center justify-center shrink-0`}>
                      <Icon className={`w-4 h-4 ${styles.icon}`} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--color-text-primary)]">{insight.title}</p>
                      <p className="text-[11px] text-[var(--color-text-muted)] mt-0.5 leading-relaxed">{insight.body}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Por capítulo + escenas más largas */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <div className="min-w-0 bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-4 mb-4">
              <div className="flex items-center gap-2.5">
                <BookOpen className="w-4 h-4 text-emerald-400" />
                <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">{t('metrics.chapters.title')}</h2>
              </div>
              {metrics.chapters.length > 4 && (
                <button
                  onClick={() => setShowAllChapters((show) => !show)}
                  className="text-[11px] min-h-[44px] sm:min-h-0 flex items-center text-emerald-400 hover:underline transition-colors"
                >
                  {showAllChapters ? t('metrics.insights.less') : t('metrics.chapters.details')}
                </button>
              )}
            </div>

            {metrics.chapters.length === 0 ? (
              <p className="text-xs text-[var(--color-text-muted)]">{t('metrics.chapters.empty')}</p>
            ) : (
              <div className="space-y-3.5">
                {chapters.map((chapter) => {
                  const share = metrics.totalWords > 0 ? (chapter.words / metrics.totalWords) * 100 : 0;

                  return (
                    <div key={chapter.id}>
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-xs text-[var(--color-text-primary)] truncate min-w-0">{chapter.title}</span>
                        <span className="text-[11px] text-[var(--color-text-muted)] whitespace-nowrap">
                          {format.format(chapter.words)} {t('metrics.words')} · {share.toFixed(1)}%
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 bg-[var(--color-bg-tertiary)] rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400"
                          style={{ width: `${Math.round((chapter.words / maxChapterWords) * 100)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="min-w-0 bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-4 mb-4">
              <div className="flex items-center gap-2.5">
                <PenLine className="w-4 h-4 text-violet-400" />
                <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">{t('metrics.scenes.title')}</h2>
              </div>
              {metrics.topScenes.filter((scene) => scene.words > 0).length > 3 && (
                <button
                  onClick={() => setShowAllScenes((show) => !show)}
                  className="text-[11px] min-h-[44px] sm:min-h-0 flex items-center text-emerald-400 hover:underline transition-colors"
                >
                  {showAllScenes ? t('metrics.insights.less') : t('metrics.scenes.all')}
                </button>
              )}
            </div>

            {scenes.length === 0 ? (
              <p className="text-xs text-[var(--color-text-muted)]">{t('metrics.scenes.empty')}</p>
            ) : (
              <div className="space-y-3.5">
                {scenes.map((scene, index) => (
                  <div key={scene.id} className="flex items-center gap-3">
                    <span className="w-6 h-6 rounded-full bg-[var(--color-bg-tertiary)] text-[var(--color-text-secondary)] text-[11px] font-semibold flex items-center justify-center shrink-0">
                      {index + 1}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-xs text-[var(--color-text-primary)] truncate">
                          {scene.title || t('metrics.scenes.untitled')}
                        </span>
                        <span className="text-[11px] text-[var(--color-text-muted)] whitespace-nowrap">
                          {format.format(scene.words)} {t('metrics.words')}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 bg-[var(--color-bg-tertiary)] rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-400"
                          style={{ width: `${Math.round((scene.words / maxSceneWords) * 100)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
