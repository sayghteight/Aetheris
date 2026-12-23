import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';

/**
 * Informe de estilo del manuscrito.
 *
 * El backend lee el texto plano de las escenas y devuelve lo que se repite:
 * frases enteras, muletillas y palabras que se repiten dentro de la misma
 * escena. Aqui solo vive el estado de lo que se muestra.
 */

/** Una escena donde aparece algo que se repite. */
export interface SceneHit {
  /** Id de la escena, para poder abrirla. */
  id: string;
  /** Titulo de la escena. */
  title: string;
  /** Cuantas veces sale en esa escena. */
  count: number;
  /** Un trozo de texto con la aparicion. */
  sample: string;
}

/** Una frase del manuscrito que se repite. */
export interface RepeatedPhrase {
  phrase: string;
  count: number;
  /** Las escenas en las que sale. */
  scenes: SceneHit[];
}

/** Una muletilla: una palabra o expresión que se usa de mas. */
export interface FillerWord {
  word: string;
  count: number;
  /** Las escenas en las que sale, con las veces en cada una. */
  scenes: SceneHit[];
  /** Expresiones que podrian ocuparle el lugar, cuando las hay. */
  suggestions: string[];
}

/** Una palabra que se repite dentro de la misma escena. */
export interface RepeatedWord {
  word: string;
  count: number;
  sceneId: string;
  sceneTitle: string;
  /** Un trozo de texto con la aparicion. */
  sample: string;
  /** Palabras que podrian ocupar su lugar, cuando las hay. */
  suggestions: string[];
}

/** Un verbo de narracion que se repite en todo el manuscrito. */
export interface NarrationVerb {
  verb: string;
  count: number;
  /** Verbos que podrian ocuparle el lugar. */
  suggestions: string[];
}

/** Una palabra y cuantas veces sale en el manuscrito. */
export interface WordFrequency {
  word: string;
  count: number;
}

/** Todo lo que muestra la seccion de estilo. */
export interface StyleReport {
  totalWords: number;
  totalSentences: number;
  averageSentenceLength: number;
  dialogueShare: number;
  adverbCount: number;
  sceneCount: number;
  repeatedPhrases: RepeatedPhrase[];
  fillerWords: FillerWord[];
  repeatedWords: RepeatedWord[];
  narrationVerbs: NarrationVerb[];
  topWords: WordFrequency[];
}

interface StyleState {
  report: StyleReport | null;
  isLoading: boolean;
  error: string | null;

  fetchReport: () => Promise<void>;
}

export const useStyleStore = create<StyleState>((set) => ({
  report: null,
  isLoading: false,
  error: null,

  fetchReport: async () => {
    set({ isLoading: true, error: null });
    try {
      const report = await invoke<StyleReport>('get_style_report');
      set({ report, isLoading: false });
    } catch (e: any) {
      set({ error: e?.message || 'Error al analizar el manuscrito', isLoading: false });
    }
  },
}));
