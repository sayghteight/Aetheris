import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';

/** Escena en la que aparece una entidad. */
export interface EntityAppearance {
  chapterTitle: string;
  sceneTitle: string;
  sceneId: string;
}

/** Entidad del universo detectada en una escena. */
export interface SceneEntity {
  id: string;
  name: string;
  entryType: string;
}

export interface LoreAppearances {
  byEntity: Record<string, EntityAppearance[]>;
  byScene: Record<string, SceneEntity[]>;
}

interface LoreState {
  appearances: LoreAppearances | null;
  isLoading: boolean;
  error: string | null;
  /**
   * La entidad cuya ficha esta abierta en el Lore Master.
   *
   * Vive en el almacen y no en el panel para que se pueda abrir desde
   * cualquier sitio: al pulsar un enlace del texto, por ejemplo.
   */
  selectedEntityId: string | null;
  load: () => Promise<void>;
  /** Abre la ficha de una entidad en el Lore Master. */
  openEntity: (entityId: string) => void;
  /** Cierra la ficha y vuelve a la lista de entidades. */
  closeEntity: () => void;
}

/**
 * Apariciones de las entidades del universo en el manuscrito.
 *
 * Lo consumen el Lore Master (las escenas de cada entidad) y el arbol del
 * manuscrito (las entidades de cada escena), asi que la carga se comparte.
 */
export const useLoreStore = create<LoreState>((set) => ({
  appearances: null,
  isLoading: false,
  error: null,
  selectedEntityId: null,

  load: async () => {
    set({ isLoading: true, error: null });
    try {
      const data = await invoke<LoreAppearances>('get_lore_appearances');
      set({ appearances: data, isLoading: false });
    } catch (error) {
      console.error('Error cargando las apariciones del lore:', error);
      set({ isLoading: false, error: String(error) });
    }
  },

  openEntity: (entityId) => set({ selectedEntityId: entityId }),

  closeEntity: () => set({ selectedEntityId: null }),
}));
