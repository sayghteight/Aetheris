import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import {
  MANUSCRIPT_STATUSES,
  MANUSCRIPT_STATUS_COLORS,
  useManuscriptStore,
} from './manuscriptStore';
import { useProjectStore } from './projectStore';

/** Una entidad del universo que aparece en una escena. */
export interface CorkboardEntity {
  id: string;
  name: string;
  color: string;
  /** Tipo de entidad: `character`, `location`, `plotline`... */
  entry_type: string;
  /** Como se ha establecido la aparicion: `mention` o `manual`. */
  kind: string;
}

/** Un tipo de entidad del universo: como se llama y de que color se pinta. */
export interface CorkboardEntityType {
  id: string;
  name_es: string;
  name_en: string;
  color: string;
}

/** Una etiqueta del manuscrito, con su color. */
export interface CorkboardTag {
  id: string;
  name: string;
  color: string;
}

/** Una escena del manuscrito, vista como tarjeta. */
export interface CorkboardCard {
  id: string;
  title: string;
  synopsis: string | null;
  status: string;
  words: number;
  number: string;
  chapter_id: string | null;
  chapter_title: string | null;
  part_id: string | null;
  part_title: string | null;
  /** Nodo al que cuelga la escena: donde cae si se arrastra otra sobre ella. */
  parent_id: string | null;
  order: number;
  tags: CorkboardTag[];
  /** Todas las entidades del universo que aparecen en la escena. */
  entities: CorkboardEntity[];
  warnings: string[];
}

/** Todo lo que el tablero necesita para pintarse. */
export interface CorkboardData {
  cards: CorkboardCard[];
  total_words: number;
  total_scenes: number;
  tags: CorkboardTag[];
  /** Todas las entidades del universo, para el filtro y para marcar una
   *  entidad en una escena a mano. */
  entities: CorkboardEntity[];
  /** Los tipos de entidad, con su nombre y su color. */
  entity_types: CorkboardEntityType[];
}

/** Ejes por los que se pueden agrupar las tarjetas. */
export type CorkboardGroupBy = 'part' | 'chapter' | 'tag' | 'status' | 'none';

/** Filtros que se pueden activar a la vez. */
export interface CorkboardFilters {
  entities: string[];
  tags: string[];
  statuses: string[];
}

export const EMPTY_FILTERS: CorkboardFilters = {
  entities: [],
  tags: [],
  statuses: [],
};

/** La posicion de un nodo en el arbol, tal y como estaba antes de un cambio. */
export interface NodeOrder {
  id: string;
  parent_id: string | null;
  sort_order: number;
}

/** Un grupo de tarjetas: un acto, un capitulo, una etiqueta o un estado. */
export interface CorkboardGroup {
  id: string;
  title: string;
  kind: string;
  color: string | null;
  cards: CorkboardCard[];
  words: number;
  percent: number;
}

/** Los estados de trabajo de un nodo, en el orden en que se recorren. */
export const STATUS_ORDER = MANUSCRIPT_STATUSES;

/** El color de cada estado. */
export const STATUS_COLORS = MANUSCRIPT_STATUS_COLORS;

interface CorkboardState {
  data: CorkboardData | null;
  isLoading: boolean;
  error: string | null;

  /** Texto del buscador: filtra por titulo y sinopsis. */
  search: string;
  /** Eje de agrupacion. */
  groupBy: CorkboardGroupBy;
  /** Filtros activos. */
  filters: CorkboardFilters;
  /** Como estaba el arbol antes de cada movimiento, para poder deshacer. */
  undoStack: NodeOrder[][];
  /** Proyecto al que pertenece el historial. */
  projectPath: string | null;
  /** Tarjeta que se esta arrastrando. */
  draggingId: string | null;

  load: () => Promise<void>;
  setSearch: (value: string) => void;
  setGroupBy: (value: CorkboardGroupBy) => void;
  toggleFilter: (kind: keyof CorkboardFilters, id: string) => void;
  clearFilters: () => void;

  /** Mueve una escena a otro nodo y a otra posicion. */
  moveCard: (cardId: string, parentId: string, index: number) => Promise<void>;
  /** Devuelve el arbol a como estaba antes del ultimo movimiento. */
  undoMove: () => Promise<void>;
  setDraggingId: (cardId: string | null) => void;

  updateSynopsis: (cardId: string, synopsis: string) => Promise<void>;
  updateStatus: (cardId: string, status: string) => Promise<void>;
  setCardTags: (cardId: string, tagIds: string[]) => Promise<void>;
  /** Marca o quita una entidad en una escena a mano. */
  setSceneEntity: (cardId: string, entityId: string, present: boolean) => Promise<void>;
  createTag: (name: string, color: string) => Promise<CorkboardTag | null>;
  updateTag: (tagId: string, name: string, color: string) => Promise<void>;
  deleteTag: (tagId: string) => Promise<void>;
  /** Vuelve a buscar las entidades en el texto de las escenas. */
  rebuildAppearances: () => Promise<void>;
}

export const useCorkboardStore = create<CorkboardState>((set, get) => ({
  data: null,
  isLoading: false,
  error: null,
  search: '',
  groupBy: 'part',
  filters: EMPTY_FILTERS,
  undoStack: [],
  projectPath: null,
  draggingId: null,

  load: async () => {
    set({ isLoading: true, error: null });
    try {
      const data = await invoke<CorkboardData>('get_corkboard_data');
      const path = useProjectStore.getState().activePath;
      set((state) => ({
        data,
        isLoading: false,
        // El historial es del proyecto abierto: si se abre otro, no vale.
        undoStack: state.projectPath === path ? state.undoStack : [],
        projectPath: path,
      }));
    } catch (e: any) {
      set({ error: e.message || 'Error al cargar el corkboard', isLoading: false });
    }
  },

  setSearch: (value) => set({ search: value }),
  setGroupBy: (value) => set({ groupBy: value }),

  toggleFilter: (kind, id) =>
    set((state) => {
      const current = state.filters[kind];
      const next = current.includes(id)
        ? current.filter((f) => f !== id)
        : [...current, id];
      return { filters: { ...state.filters, [kind]: next } };
    }),

  clearFilters: () => set({ filters: EMPTY_FILTERS }),

  setDraggingId: (cardId) => set({ draggingId: cardId }),

  moveCard: async (cardId, parentId, index) => {
    try {
      const antes = await invoke<NodeOrder[]>('move_manuscript_node', {
        nodeId: cardId,
        newParentId: parentId,
        newIndex: index,
      });

      // El historial guarda como estaba el arbol, que es lo que devuelve el
      // backend: deshacer es devolver cada nodo a su sitio.
      set((state) => ({
        undoStack: [...state.undoStack, antes].slice(-30),
      }));

      await get().load();
      // El arbol del manuscrito tambien cambia: hay que recargarlo.
      await useManuscriptStore.getState().fetchNodes();
    } catch (e: any) {
      set({ error: e.message || 'No se pudo mover la escena' });
    }
  },

  undoMove: async () => {
    const { undoStack } = get();
    if (undoStack.length === 0) return;

    const antes = undoStack[undoStack.length - 1];
    try {
      await invoke('restore_node_order', { nodes: antes });
      set({ undoStack: undoStack.slice(0, -1) });
      await get().load();
      await useManuscriptStore.getState().fetchNodes();
    } catch (e: any) {
      set({ error: e.message || 'No se pudo deshacer el movimiento' });
    }
  },

  updateSynopsis: async (cardId, synopsis) => {
    // La tarjeta cambia al momento: el backend va por detras.
    set((state) => {
      if (!state.data) return state;
      return {
        data: {
          ...state.data,
          cards: state.data.cards.map((card) =>
            card.id === cardId
              ? { ...card, synopsis: synopsis.trim() || null }
              : card
          ),
        },
      };
    });

    try {
      await invoke('set_node_synopsis', { nodeId: cardId, synopsis });
    } catch (e: any) {
      set({ error: e.message || 'No se pudo guardar la sinopsis' });
    }
  },

  updateStatus: async (cardId, status) => {
    set((state) => {
      if (!state.data) return state;
      return {
        data: {
          ...state.data,
          cards: state.data.cards.map((card) =>
            card.id === cardId ? { ...card, status } : card
          ),
        },
      };
    });

    try {
      await invoke('set_node_status', { nodeId: cardId, status });
    } catch (e: any) {
      set({ error: e.message || 'No se pudo guardar el estado' });
    }
  },

  setCardTags: async (cardId, tagIds) => {
    try {
      await invoke('set_node_tags', { nodeId: cardId, tagIds });
      await get().load();
    } catch (e: any) {
      set({ error: e.message || 'No se pudieron guardar las etiquetas' });
    }
  },

  setSceneEntity: async (cardId, entityId, present) => {
    try {
      await invoke('set_scene_entity', { sceneId: cardId, entityId, present });
      await get().load();
    } catch (e: any) {
      set({ error: e.message || 'No se pudo guardar la entidad en la escena' });
    }
  },

  createTag: async (name, color) => {
    try {
      const tag = await invoke<CorkboardTag>('create_tag', { name, color });
      await get().load();
      return tag;
    } catch (e: any) {
      set({ error: e.message || 'No se pudo crear la etiqueta' });
      return null;
    }
  },

  updateTag: async (tagId, name, color) => {
    try {
      await invoke('update_tag', { tagId, name, color });
      await get().load();
    } catch (e: any) {
      set({ error: e.message || 'No se pudo actualizar la etiqueta' });
    }
  },

  deleteTag: async (tagId) => {
    try {
      await invoke('delete_tag', { tagId });
      await get().load();
    } catch (e: any) {
      set({ error: e.message || 'No se pudo borrar la etiqueta' });
    }
  },

  rebuildAppearances: async () => {
    try {
      await invoke('rebuild_appearances');
      await get().load();
    } catch (e: any) {
      set({ error: e.message || 'No se pudieron buscar las entidades en el texto' });
    }
  },
}));

/**
 * Las tarjetas que pasan los filtros y la busqueda.
 */
export function selectVisibleCards(
  data: CorkboardData | null,
  search: string,
  filters: CorkboardFilters
): CorkboardCard[] {
  if (!data) return [];

  const query = search.trim().toLowerCase();

  return data.cards.filter((card) => {
    if (query) {
      const haystack = `${card.title} ${card.synopsis ?? ''}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }

    if (filters.entities.length > 0) {
      const ids = card.entities.map((e) => e.id);
      if (!filters.entities.some((id) => ids.includes(id))) return false;
    }

    if (filters.tags.length > 0) {
      const ids = card.tags.map((t) => t.id);
      if (!filters.tags.some((id) => ids.includes(id))) return false;
    }

    if (filters.statuses.length > 0 && !filters.statuses.includes(card.status)) {
      return false;
    }

    return true;
  });
}

/**
 * Los grupos que se pintan, en el eje que se ha elegido.
 *
 * Al agrupar por etiqueta, una escena va al grupo de su primera etiqueta: si
 * no, apareceria repetida en varias columnas.
 */
export function selectGroups(
  cards: CorkboardCard[],
  groupBy: CorkboardGroupBy,
  totalWords: number
): CorkboardGroup[] {
  const groups = new Map<string, CorkboardGroup>();

  const ensure = (id: string, title: string, kind: string, color: string | null) => {
    let group = groups.get(id);
    if (!group) {
      group = { id, title, kind, color, cards: [], words: 0, percent: 0 };
      groups.set(id, group);
    }
    return group;
  };

  for (const card of cards) {
    let group: CorkboardGroup;

    switch (groupBy) {
      case 'part':
        group = card.part_id
          ? ensure(card.part_id, card.part_title ?? '', 'part', null)
          : ensure('sin-parte', '', 'part', null);
        break;
      case 'chapter':
        group = card.chapter_id
          ? ensure(card.chapter_id, card.chapter_title ?? '', 'chapter', null)
          : ensure('sin-capitulo', '', 'chapter', null);
        break;
      case 'tag': {
        const first = card.tags[0];
        group = first
          ? ensure(first.id, first.name, 'tag', first.color)
          : ensure('sin-etiqueta', '', 'tag', null);
        break;
      }
      case 'status':
        group = ensure(card.status, card.status, 'status', STATUS_COLORS[card.status] ?? null);
        break;
      case 'none':
      default:
        group = ensure('todas', '', 'none', null);
        break;
    }

    group.cards.push(card);
    group.words += card.words;
  }

  const list = Array.from(groups.values());

  // Agrupado por estado, los grupos salen en el orden del trabajo: borrador,
  // revision y finalizado.
  if (groupBy === 'status') {
    list.sort(
      (a, b) =>
        STATUS_ORDER.indexOf(a.id as typeof STATUS_ORDER[number]) -
        STATUS_ORDER.indexOf(b.id as typeof STATUS_ORDER[number])
    );
  }

  // El porcentaje se calcula sobre el manuscrito entero, no sobre lo que ha
  // pasado los filtros: asi se ve el peso real de cada parte.
  for (const group of list) {
    group.percent = totalWords > 0 ? (group.words / totalWords) * 100 : 0;
  }

  return list;
}
