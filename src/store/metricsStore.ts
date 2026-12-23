import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import { useProjectStore } from './projectStore';

/**
 * Métricas de escritura de la novela.
 *
 * El backend guarda un registro por día con lo que se ha escrito (palabras
 * nuevas netas, sesiones, minutos estimados y escenas tocadas) y devuelve el
 * resumen junto con el histórico completo, que es lo que pinta el calendario.
 */

/** Un día del histórico de escritura. */
export interface DailyStat {
  /** Fecha local en formato `YYYY-MM-DD`. */
  day: string;
  /** Palabras nuevas netas de ese día. */
  wordsAdded: number;
  /** Total de palabras del manuscrito al terminar ese día. */
  totalWords: number;
  /** Sesiones de escritura de ese día. */
  sessions: number;
  /** Minutos estimados escribiendo ese día. */
  activeMinutes: number;
  /** Escenas distintas en las que se escribió ese día. */
  scenesTouched: number;
  /** El día se dedujo de las revisiones, no de la actividad real. */
  isEstimated: boolean;
}

/** Palabras y actividad de un capítulo. */
export interface ChapterStat {
  id: string;
  title: string;
  words: number;
  scenes: number;
  wordsLast30d: number;
}

/** Una escena con su tamaño y su capítulo. */
export interface SceneStat {
  id: string;
  title: string;
  words: number;
  chapterTitle: string | null;
}

/**
 * La meta diaria y lo escrito hoy.
 *
 * Es lo que muestra la barra del pie de la aplicación. Sale del mismo sitio
 * que la sección de métricas, pero con un comando más ligero que no recounta
 * el manuscrito entero, así que la barra se puede refrescar a menudo.
 */
export interface DailyGoalProgress {
  /** Novela a la que pertenecen las cifras: la ruta del proyecto abierto. */
  project: string | null;
  /** Objetivo diario de palabras. */
  dailyGoal: number;
  /** Palabras escritas hoy. */
  wordsToday: number;
  /** Progreso del objetivo de hoy, de 0 a 1. */
  goalProgress: number;
}

/** Todo lo que muestra la sección de métricas. */
export interface WritingMetrics {
  totalWords: number;
  totalChapters: number;
  totalScenes: number;
  wordsToday: number;
  words7d: number;
  words14d: number;
  words30d: number;
  currentStreak: number;
  bestStreak: number;
  daysWritten: number;
  averagePerDay: number;
  totalSessions: number;
  totalMinutes: number;
  dailyGoal: number;
  goalProgress: number;
  days: DailyStat[];
  chapters: ChapterStat[];
  topScenes: SceneStat[];
  hasEstimatedHistory: boolean;
}

interface MetricsState {
  metrics: WritingMetrics | null;
  /** La meta diaria de la barra del pie. */
  dailyProgress: DailyGoalProgress | null;
  isLoading: boolean;
  error: string | null;

  fetchMetrics: () => Promise<void>;
  /** Pregunta solo por la meta diaria y lo escrito hoy. */
  fetchDailyProgress: () => Promise<void>;
  setDailyGoal: (goal: number) => Promise<void>;
}

export const useMetricsStore = create<MetricsState>((set, get) => ({
  metrics: null,
  dailyProgress: null,
  isLoading: false,
  error: null,

  fetchMetrics: async () => {
    set({ isLoading: true, error: null });
    try {
      const metrics = await invoke<WritingMetrics>('get_writing_metrics');
      set({ metrics, isLoading: false });
    } catch (e: any) {
      set({ error: e?.message || 'Error al obtener las métricas', isLoading: false });
    }
  },

  fetchDailyProgress: async () => {
    try {
      const cifras = await invoke<Omit<DailyGoalProgress, 'project'>>('get_daily_goal_progress');
      // Las cifras son de la novela que hay abierta: se guardan con ella para
      // que la barra no enseñe las de otra al cambiar de proyecto.
      const project = useProjectStore.getState().activePath;
      set({ dailyProgress: { ...cifras, project } });
    } catch {
      // Es una consulta de fondo para la barra del pie: si falla se deja la
      // ultima cifra en su sitio en vez de marcar un error en toda la app.
    }
  },

  setDailyGoal: async (goal: number) => {
    try {
      await invoke('set_daily_goal', { goal });
      await get().fetchMetrics();
      // La barra del pie enseña la misma meta: se refresca con ella.
      await get().fetchDailyProgress();
    } catch (e: any) {
      set({ error: e?.message || 'Error al guardar el objetivo diario' });
      throw e;
    }
  },
}));
