import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';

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
  isLoading: boolean;
  error: string | null;

  fetchMetrics: () => Promise<void>;
  setDailyGoal: (goal: number) => Promise<void>;
}

export const useMetricsStore = create<MetricsState>((set, get) => ({
  metrics: null,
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

  setDailyGoal: async (goal: number) => {
    try {
      await invoke('set_daily_goal', { goal });
      await get().fetchMetrics();
    } catch (e: any) {
      set({ error: e?.message || 'Error al guardar el objetivo diario' });
      throw e;
    }
  },
}));
