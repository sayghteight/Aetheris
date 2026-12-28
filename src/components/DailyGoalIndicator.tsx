import React, { useEffect } from 'react';
import { useI18n } from '../i18n';
import { useMetricsStore } from '../store/metricsStore';
import { useProjectStore } from '../store/projectStore';

/** Cada cuanto se refresca la meta diaria. */
const REFRESCO_MS = 30_000;

/**
 * La meta diaria de la barra de abajo.
 *
 * Muestra las palabras escritas hoy y el objetivo de la novela: el mismo que
 * se puede cambiar en la seccion de metricas, de donde se lee, asi que las dos
 * cifras nunca se contradicen.
 */
export const DailyGoalIndicator: React.FC = () => {
  const { t } = useI18n();
  const activePath = useProjectStore((state) => state.activePath);
  const dailyProgress = useMetricsStore((state) => state.dailyProgress);
  const fetchDailyProgress = useMetricsStore((state) => state.fetchDailyProgress);

  // Se pregunta al abrir la novela y se refresca cada medio minuto, para que
  // la barra siga el ritmo de lo que se escribe.
  useEffect(() => {
    if (!activePath) return;

    void fetchDailyProgress();

    const timer = window.setInterval(() => {
      void fetchDailyProgress();
    }, REFRESCO_MS);

    return () => window.clearInterval(timer);
  }, [activePath, fetchDailyProgress]);

  // Las cifras tienen que ser de la novela abierta: si no, no se enseña nada
  // en vez de un numero de otra.
  if (!dailyProgress || dailyProgress.project !== activePath) return null;

  const porcentaje = Math.max(0, Math.min(100, dailyProgress.goalProgress * 100));

  return (
    <div className="flex shrink-0 items-center gap-3">
      <span className="whitespace-nowrap">
        {t('common.dailyGoal')}:{' '}
        <strong className="text-[var(--color-accent)]">
          {Math.max(0, dailyProgress.wordsToday)} / {dailyProgress.dailyGoal}
        </strong>
      </span>
      {/* En movil la barra no cabe: se queda solo con las cifras. */}
      <div className="hidden w-24 bg-[var(--color-bg-tertiary)] rounded-full h-1.5 overflow-hidden sm:block">
        <div
          className="bg-gradient-to-r from-amber-600 to-orange-500 h-full"
          style={{ width: `${porcentaje}%` }}
        />
      </div>
    </div>
  );
};
