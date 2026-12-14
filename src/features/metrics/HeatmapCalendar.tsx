import React, { useMemo, useState } from 'react';
import { DailyStat } from '../../store/metricsStore';
import { useI18n } from '../../i18n';

interface HeatmapCalendarProps {
  /** Histórico diario que devuelve el backend. */
  days: DailyStat[];
  /** Número de semanas que se pintan. */
  weeks?: number;
  /** Objetivo diario de palabras, para marcar los días que lo raggiungono. */
  goal?: number;
}

/** Etiquetas de los días de la semana, en orden de lunes a domingo. */
const WEEKDAYS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];

/**
 * Calendario de actividad al estilo de GitHub: una columna por semana, una
 * fila por día de la semana y el color indica cuántas palabras se escribieron
 * ese día. Los días que alcanzan el objetivo diario llevan un borde para que
 * se vean de un vistazo.
 */
export const HeatmapCalendar: React.FC<HeatmapCalendarProps> = ({ days, weeks = 5, goal = 0 }) => {
  const { t, language } = useI18n();
  const [hovered, setHovered] = useState<{ x: number; y: number; day: string; words: number; estimated: boolean } | null>(null);

  const { columns, labels } = useMemo(() => {
    const byDay = new Map(days.map((day) => [day.day, day]));

    // Los umbrales salen de la distribución de los días con palabras: cuatro
    // niveles, como en GitHub, en vez de un máximo absoluto.
    const values = days
      .filter((day) => day.wordsAdded > 0)
      .map((day) => day.wordsAdded)
      .sort((a, b) => a - b);

    const quantile = (q: number): number =>
      values.length === 0 ? 0 : values[Math.min(values.length - 1, Math.floor(values.length * q))];

    const t1 = quantile(0.25);
    const t2 = quantile(0.5);
    const t3 = quantile(0.75);

    const levelOf = (day: string): number => {
      const stat = byDay.get(day);
      const words = stat?.wordsAdded ?? 0;
      if (!stat || words <= 0) return 0;
      if (values.length > 0 && values[values.length - 1] === values[0]) return 3;
      if (words >= t3) return 4;
      if (words >= t2) return 3;
      if (words >= t1) return 2;
      return 1;
    };

    // La última columna es la semana actual: se empieza por un lunes.
    const end = new Date();
    end.setHours(0, 0, 0, 0);
    const start = new Date(end);
    start.setDate(start.getDate() - (weeks - 1) * 7 - ((end.getDay() + 6) % 7));

    const columns: { key: string; days: { key: string; level: number }[] }[] = [];
    const labels: { index: number; text: string }[] = [];

    const cursor = new Date(start);
    let lastMonth = -1;

    for (let week = 0; week < weeks; week += 1) {
      const columnDays: { key: string; level: number }[] = [];

      for (let weekday = 0; weekday < 7; weekday += 1) {
        const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
        columnDays.push({ key, level: levelOf(key) });

        if (weekday === 0) {
          // Con muchas semanas se etiqueta el mes; con pocas, el eje
          // inferior numera las semanas y no hace falta una etiqueta por
          // columna.
          if (weeks > 6 && cursor.getMonth() !== lastMonth) {
            lastMonth = cursor.getMonth();
            labels.push({
              index: week,
              text: cursor.toLocaleDateString(language === 'en' ? 'en-US' : 'es-ES', { month: 'short' }),
            });
          }
        }

        cursor.setDate(cursor.getDate() + 1);
      }

      columns.push({ key: `w${week}`, days: columnDays });
    }

    return { columns, labels };
  }, [days, weeks, language]);

  const formatDate = (key: string) =>
    new Date(`${key}T00:00:00`).toLocaleDateString(language === 'en' ? 'en-US' : 'es-ES', {
      weekday: 'short',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });

  const opacity = [1, 0.22, 0.45, 0.7, 1];

  return (
    <div className="relative">
      <div className="flex gap-2 overflow-x-auto pb-1">
        {/* Etiquetas de los días de la semana */}
        <div className="flex flex-col gap-[3px] shrink-0">
          {WEEKDAYS.map((label) => (
            <div key={label} className="h-[14px] flex items-center">
              <span className="text-[10px] text-[var(--color-text-muted)] pr-1.5 capitalize">{label}</span>
            </div>
          ))}

          {/* Rótulo del eje: con pocas semanas se numeran las semanas */}
          <div className="h-5 mt-1">
            {weeks <= 6 && (
              <span className="text-[9px] text-[var(--color-text-muted)] whitespace-nowrap">
                {t('metrics.calendar.weekAxis')}
              </span>
            )}
          </div>
        </div>

        <div className="shrink-0">
          {/* Cuadrícula */}
          <div className="flex">
            {columns.map((column) => (
              <div key={column.key} className="flex flex-col gap-[3px] mr-[3px]">
                {column.days.map((day) => {
                  const stat = days.find((entry) => entry.day === day.key);
                  const words = stat?.wordsAdded ?? 0;
                  const cumple = goal > 0 && words >= goal;

                  return (
                    <div
                      key={day.key}
                      className={`rounded-[3px] transition-transform duration-100 hover:scale-125 cursor-default ${
                        cumple ? 'ring-1 ring-emerald-300/80' : ''
                      }`}
                      style={{
                        width: '14px',
                        height: '14px',
                        backgroundColor: day.level === 0 ? 'var(--color-bg-tertiary)' : 'var(--color-brand)',
                        opacity: opacity[day.level],
                      }}
                      onMouseEnter={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const parent = e.currentTarget.offsetParent as HTMLElement | null;
                        const parentRect = parent?.getBoundingClientRect();
                        setHovered({
                          x: rect.left - (parentRect?.left ?? 0),
                          y: rect.top - (parentRect?.top ?? 0),
                          day: day.key,
                          words,
                          estimated: stat?.isEstimated ?? false,
                        });
                      }}
                      onMouseLeave={() => setHovered(null)}
                    />
                  );
                })}
              </div>
            ))}
          </div>

          {/* Eje inferior */}
          {weeks <= 6 ? (
            // Con pocas semanas cabe el numero de cada una: la palabra
            // "Semana" va en el rotulo de la izquierda, asi no se pisan.
            <div className="flex h-5 mt-1">
              {columns.map((column, index) => (
                <div key={column.key} className="mr-[3px] text-center" style={{ width: '17px' }}>
                  <span className="text-[9px] text-[var(--color-text-muted)]">{index + 1}</span>
                </div>
              ))}
            </div>
          ) : (
            // Con muchas semanas se etiqueta el mes, y cada etiqueta se
            // ancla en su columna para que no se solapen.
            <div className="relative h-5 mt-1">
              {labels.map((label) => (
                <span
                  key={label.index}
                  className="absolute text-[9px] text-[var(--color-text-muted)] whitespace-nowrap"
                  style={{ left: `${label.index * 17}px` }}
                >
                  {label.text}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Tooltip */}
      {hovered && (
        <div
          className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-full mb-2 px-2.5 py-1.5 rounded-lg bg-[var(--color-bg-elevated)] border border-[var(--color-border)] shadow-xl whitespace-nowrap"
          style={{ left: hovered.x + 7, top: hovered.y - 4 }}
        >
          <p className="text-[11px] font-semibold text-[var(--color-text-primary)]">{formatDate(hovered.day)}</p>
          <p className="text-[10px] text-[var(--color-text-secondary)]">
            {hovered.words > 0
              ? t('metrics.calendar.wordsWritten', { count: hovered.words })
              : t('metrics.calendar.noWords')}
            {hovered.estimated ? ` · ${t('metrics.calendar.estimated')}` : ''}
          </p>
        </div>
      )}
    </div>
  );
};

/**
 * Leyenda del calendario: el color con el que se pinta cada día y la marca de
 * los días que alcanzan el objetivo diario.
 */
export const CalendarLegend: React.FC = () => {
  const { t } = useI18n();

  return (
    <div className="flex items-center gap-4 text-[11px] text-[var(--color-text-secondary)]">
      <span className="flex items-center gap-1.5">
        <span className="w-2.5 h-2.5 rounded-[3px] bg-[var(--color-brand)]" />
        {t('metrics.calendar.legendWords')}
      </span>
      <span className="flex items-center gap-1.5">
        <span className="w-2.5 h-2.5 rounded-[3px] bg-[var(--color-brand)] ring-1 ring-emerald-300/80" />
        {t('metrics.calendar.legendGoal')}
      </span>
    </div>
  );
};
