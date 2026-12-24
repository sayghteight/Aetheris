import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import type {
  UniverseCategory,
  UniverseEntryType,
  UniverseEntry,
  UniverseBlock,
  UniverseRelation,
  UniverseData,
  UniverseEntryWithBlocks,
  EntryWizardData,
  UniverseViewState,
  BlockType,
  BlockWidth,
  BlockContent,
} from '../types';
import { normalizarContenido } from '../types';

// ─── Store State ──────────────────────────────────────────────────────────────

interface UniverseState {
  // Data
  categories: UniverseCategory[];
  entryTypes: UniverseEntryType[];
  entries: UniverseEntry[];
  blocks: Map<string, UniverseBlock[]>;
  relations: UniverseRelation[];

  // UI State
  viewState: UniverseViewState;
  isLoading: boolean;
  isSaving: boolean;
  error: string | null;
  /**
   * La novela cuyo universo esta cargado ahora mismo.
   *
   * El universo es de la novela abierta —o de su saga, que lo comparte con las
   * demas—, asi que cuando cambia de novela lo que hay cargado era de otra y
   * hay que empezar de cero.
   */
  loadedPath: string | null;

  // Actions - Data fetching
  /**
   * Carga el universo de la novela abierta.
   *
   * Si se le pasa la ruta de la novela y es otra distinta a la que hay
   * cargada, se limpian los datos antes de leer: el universo es de la novela
   * abierta —o de su saga, que lo comparte con las demas— y lo que hay
   * cargado era de la anterior.
   */
  loadUniverse: (path?: string) => Promise<void>;

  // Actions - Entry CRUD
  createEntry: (data: EntryWizardData) => Promise<UniverseEntry>;
  updateEntry: (entry: UniverseEntry, blocks: UniverseBlock[]) => Promise<void>;
  deleteEntry: (id: string) => Promise<void>;

  // Actions - Block CRUD
  addBlock: (entryId: string, blockType: BlockType, width?: BlockWidth) => Promise<UniverseBlock>;
  updateBlock: (blockId: string, updates: Partial<UniverseBlock>) => Promise<void>;
  deleteBlock: (blockId: string) => Promise<void>;
  /** Mueve un bloque a otra posicion de la lista de su entrada. */
  moveBlock: (blockId: string, targetOrder: number) => Promise<void>;
  /** Deja los bloques de la entrada en el orden dado. */
  reorderBlocks: (entryId: string, blockIds: string[]) => Promise<void>;

  // Actions - Category CRUD
  createCategory: (name: string, description?: string, icon?: string, color?: string) => Promise<UniverseCategory>;
  updateCategory: (id: string, name: string, description?: string, icon?: string, color?: string) => Promise<void>;
  deleteCategory: (id: string) => Promise<void>;

  // Actions - Relations
  addRelation: (sourceId: string, targetId: string, type: string, description?: string) => Promise<void>;
  removeRelation: (id: string) => Promise<void>;

  // Actions - Navigation
  setView: (view: 'index' | 'category' | 'entry') => void;
  selectCategory: (categoryId: string | null) => void;
  selectEntry: (entryId: string | null) => void;
  setEditMode: (editMode: boolean) => void;
  setSearchQuery: (query: string) => void;
  setFilterType: (type: UniverseEntryType['id'] | 'all') => void;

  /** Quita el aviso de error que se esta mostrando. */
  clearError: () => void;

  // Actions - Helpers
  getEntryBlocks: (entryId: string) => UniverseBlock[];
  getEntryRelations: (entryId: string) => UniverseRelation[];
  searchEntries: (query: string) => UniverseEntry[];
  getRecentEntries: (limit?: number) => UniverseEntry[];
  getEntriesByType: (type: UniverseEntryType['id']) => UniverseEntry[];
  getEntriesByCategory: (categoryId: string) => UniverseEntry[];
}

// ─── Implementation ────────────────────────────────────────────────────────────

export const useUniverseStore = create<UniverseState>((set, get) => ({
  // Initial state
  categories: [],
  entryTypes: [],
  entries: [],
  blocks: new Map(),
  relations: [],

  viewState: {
    mode: 'index',
    selectedCategoryId: null,
    selectedEntryId: null,
    editMode: false,
    searchQuery: '',
    filterType: 'all',
  },

  isLoading: false,
  isSaving: false,
  error: null,
  loadedPath: null,

  // ─── Data Fetching ─────────────────────────────────────────────────────────

  loadUniverse: async (path?: string) => {
    // Cambiar de novela cambia el universo: lo que habia cargado era de la
    // anterior, asi que se limpian los datos antes de leer el nuevo. La vista
    // se conserva: si la categoria y la entrada que estaban abiertas siguen
    // existiendo —las novelas de una saga comparten el universo—, se siguen
    // abiertas; si no, se vuelve al indice del universo.
    if (path !== undefined && path !== get().loadedPath) {
      set({
        categories: [],
        entryTypes: [],
        entries: [],
        blocks: new Map(),
        relations: [],
        loadedPath: path,
      });
    }

    set({ isLoading: true, error: null });
    try {
      const data = await invoke<UniverseData>('get_universe');

      // Build blocks map (entryId -> blocks[])
      const blocksMap = new Map<string, UniverseBlock[]>();
      for (const block of data.blocks) {
        const existing = blocksMap.get(block.entryId) || [];
        existing.push({
          ...block,
          // Las citas y las referencias pueden ser varias: si el bloque tiene
          // la forma antigua, con una sola, se convierte al leer.
          content: normalizarContenido(block.blockType, block.content),
          title: block.title ?? null,
        });
        blocksMap.set(block.entryId, existing);
      }

      // Sort blocks by order within each entry
      for (const [entryId, entryBlocks] of blocksMap) {
        entryBlocks.sort((a, b) => a.blockOrder - b.blockOrder);
        blocksMap.set(entryId, entryBlocks);
      }

      // Data already comes in camelCase from Rust due to #[serde(rename_all = "camelCase")]
      const categories: UniverseCategory[] = data.categories.map((c) => ({
        id: c.id,
        name: c.name,
        description: c.description,
        icon: c.icon,
        color: c.color,
        sortOrder: c.sortOrder,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      }));

      const entryTypes: UniverseEntryType[] = data.entryTypes.map((t) => ({
        id: t.id as UniverseEntryType['id'],
        nameEs: t.nameEs,
        nameEn: t.nameEn,
        icon: t.icon,
        color: t.color,
        // Si el backend no lo dice, se busca: es el comportamiento de siempre.
        detectMentions: t.detectMentions ?? true,
      }));

      const entries: UniverseEntry[] = data.entries.map((e) => ({
        id: e.id,
        categoryId: e.categoryId,
        entryType: e.entryType as UniverseEntry['entryType'],
        name: e.name,
        briefDescription: e.briefDescription,
        icon: e.icon,
        coverImageId: e.coverImageId,
        isFeatured: e.isFeatured || false,
        tags: e.tags || [],
        aliases: e.aliases || [],
        metadata: e.metadata || {},
        createdAt: e.createdAt,
        updatedAt: e.updatedAt,
      }));

      const relations: UniverseRelation[] = data.relations.map((r) => ({
        id: r.id,
        sourceEntryId: r.sourceEntryId,
        targetEntryId: r.targetEntryId,
        relationType: r.relationType,
        description: r.description,
        createdAt: r.createdAt,
      }));

      // La vista que estaba abierta puede apuntar a algo que ya no existe:
      // cada novela tiene su universo y el de la anterior no tiene por que
      // ser el mismo. En vez de dejar la pantalla de "no encontrada", se vuelve
      // al indice del universo.
      const viewState = ajustar_vista(get().viewState, categories, entries);

      set({
        categories,
        entryTypes,
        entries,
        blocks: blocksMap,
        relations,
        viewState,
        isLoading: false,
      });
    } catch (error) {
      console.error('Error loading universe:', error);
      set({ error: String(error), isLoading: false });
    }
  },

  // ─── Entry CRUD ────────────────────────────────────────────────────────────

  createEntry: async (data: EntryWizardData) => {
    const { entries, blocks } = get();

    const entry: UniverseEntry = {
      id: crypto.randomUUID(),
      categoryId: data.categoryId,
      entryType: data.type,
      name: data.name,
      briefDescription: data.description,
      icon: data.icon,
      coverImageId: data.coverImageId,
      isFeatured: false,
      tags: [],
      aliases: data.aliases || [],
      metadata: {},
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // El bloque de texto con el que arranca la ficha.
    const defaultBlock: UniverseBlock = {
      id: crypto.randomUUID(),
      entryId: entry.id,
      blockOrder: 0,
      blockType: 'rich-text',
      content: { type: 'rich-text', html: '' },
      width: 'full',
      title: null,
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt,
    };

    try {
      const now = new Date().toISOString();
      await invoke<UniverseEntryWithBlocks>('create_universe_entry', {
        entry: {
          id: entry.id,
          categoryId: entry.categoryId,
          entryType: entry.entryType,
          name: entry.name,
          briefDescription: entry.briefDescription,
          icon: entry.icon,
          coverImageId: entry.coverImageId,
          isFeatured: entry.isFeatured,
          tags: entry.tags,
          aliases: entry.aliases,
          metadata: entry.metadata,
          createdAt: now,
          updatedAt: now,
        },
        blocks: [
          {
            id: defaultBlock.id,
            entryId: defaultBlock.entryId,
            blockOrder: defaultBlock.blockOrder,
            blockType: defaultBlock.blockType,
            content: defaultBlock.content,
            width: defaultBlock.width,
            title: defaultBlock.title ?? null,
            createdAt: now,
            updatedAt: now,
          },
        ],
      });

      // Update local state
      set({ entries: [...entries, entry] });

      // Update blocks map
      const newBlocks = new Map(blocks);
      newBlocks.set(entry.id, [defaultBlock]);
      set({ blocks: newBlocks });

      return entry;
    } catch (error) {
      console.error('Error creating entry:', error);
      throw error;
    }
  },

  updateEntry: async (entry: UniverseEntry, entryBlocks: UniverseBlock[]) => {
    // El error anterior se limpia: si este guardado funciona, ya no hay nada
    // que avisar.
    set({ isSaving: true, error: null });
    try {
      const now = new Date().toISOString();
      const entryCreatedAt = entry.createdAt ?? now;
      await invoke<UniverseEntryWithBlocks>('update_universe_entry', {
        entry: {
          id: entry.id,
          categoryId: entry.categoryId,
          entryType: entry.entryType,
          name: entry.name,
          briefDescription: entry.briefDescription,
          icon: entry.icon,
          coverImageId: entry.coverImageId,
          isFeatured: entry.isFeatured,
          tags: entry.tags,
          aliases: entry.aliases,
          metadata: entry.metadata,
          createdAt: entryCreatedAt,
          updatedAt: now,
        },
        blocks: entryBlocks.map((b) => ({
          id: b.id,
          entryId: b.entryId,
          blockOrder: b.blockOrder,
          blockType: b.blockType,
          content: b.content,
          width: b.width,
          title: b.title ?? null,
          createdAt: b.createdAt ?? now,
          updatedAt: now,
        })),
      });

      // Update local state
      const { entries, blocks } = get();
      const updatedEntries = entries.map((e) => (e.id === entry.id ? entry : e));
      const updatedBlocks = new Map(blocks);
      updatedBlocks.set(entry.id, entryBlocks);
      set({ entries: updatedEntries, blocks: updatedBlocks, isSaving: false });
    } catch (error) {
      console.error('Error updating entry:', error);
      set({ isSaving: false, error: String(error) });
      throw error;
    }
  },

  deleteEntry: async (id: string) => {
    try {
      await invoke('delete_universe_entry', { id });

      // Update local state
      const { entries, blocks } = get();
      const newBlocks = new Map(blocks);
      newBlocks.delete(id);
      set({
        entries: entries.filter((e) => e.id !== id),
        blocks: newBlocks,
      });

      // Si la entrada que se estaba leyendo es la que se acaba de borrar, la
      // vista se queda sin destino: se vuelve al indice del universo.
      const { viewState } = get();
      if (viewState.selectedEntryId === id) {
        set({ viewState: { ...viewState, mode: 'index', selectedEntryId: null } });
      }
    } catch (error) {
      console.error('Error deleting entry:', error);
      throw error;
    }
  },

  // ─── Block CRUD ────────────────────────────────────────────────────────────

  addBlock: async (entryId: string, blockType: BlockType, width: BlockWidth = 'full') => {
    const { blocks } = get();
    const entryBlocks = blocks.get(entryId) || [];
    const order = entryBlocks.length;

    const newBlock: UniverseBlock = {
      id: crypto.randomUUID(),
      entryId,
      blockOrder: order,
      blockType,
      content: getDefaultContent(blockType),
      width,
      title: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // Update local state immediately (optimistic)
    const newBlocks = new Map(blocks);
    newBlocks.set(entryId, [...entryBlocks, newBlock]);
    set({ blocks: newBlocks });

    return newBlock;
  },

  updateBlock: async (blockId: string, updates: Partial<UniverseBlock>) => {
    const { blocks } = get();
    const newBlocks = new Map(blocks);

    for (const [entryId, entryBlocks] of newBlocks) {
      const idx = entryBlocks.findIndex((b) => b.id === blockId);
      if (idx !== -1) {
        const updated = { ...entryBlocks[idx], ...updates, updatedAt: new Date().toISOString() };
        entryBlocks[idx] = updated;
        newBlocks.set(entryId, [...entryBlocks]);
        set({ blocks: newBlocks });
        return;
      }
    }
  },

  deleteBlock: async (blockId: string) => {
    const { blocks } = get();
    const newBlocks = new Map(blocks);

    for (const [entryId, entryBlocks] of newBlocks) {
      const idx = entryBlocks.findIndex((b) => b.id === blockId);
      if (idx !== -1) {
        const filtered = entryBlocks.filter((b) => b.id !== blockId);
        // Reorder remaining blocks
        filtered.forEach((b, i) => (b.blockOrder = i));
        newBlocks.set(entryId, filtered);
        set({ blocks: newBlocks });
        return;
      }
    }
  },

  moveBlock: async (blockId: string, targetOrder: number) => {
    const { blocks } = get();
    const newBlocks = new Map(blocks);

    for (const [entryId, entryBlocks] of newBlocks) {
      const idx = entryBlocks.findIndex((b) => b.id === blockId);
      if (idx !== -1) {
        const block = entryBlocks[idx];

        // Se saca de su sitio y se mete en el nuevo.
        const filtered = entryBlocks.filter((b) => b.id !== blockId);
        filtered.splice(Math.max(0, Math.min(targetOrder, filtered.length)), 0, block);

        // El orden global se renumera para que no queden huecos.
        filtered.forEach((b, i) => {
          b.blockOrder = i;
          b.updatedAt = new Date().toISOString();
        });

        newBlocks.set(entryId, filtered);
        set({ blocks: newBlocks });
        return;
      }
    }
  },

  reorderBlocks: async (entryId: string, blockIds: string[]) => {
    const { blocks } = get();
    const newBlocks = new Map(blocks);
    const entryBlocks = newBlocks.get(entryId) || [];

    // Los bloques quedan en el orden dado y en el que se quedan, al final.
    const reordenados = blockIds
      .map((id) => entryBlocks.find((b) => b.id === id))
      .filter((b): b is UniverseBlock => b !== undefined);
    const sobrantes = entryBlocks.filter((b) => !blockIds.includes(b.id));

    reordenados.forEach((block, index) => {
      block.blockOrder = index;
      block.updatedAt = new Date().toISOString();
    });

    newBlocks.set(entryId, [...reordenados, ...sobrantes]);
    set({ blocks: newBlocks });
  },

  // ─── Category CRUD ─────────────────────────────────────────────────────────

  createCategory: async (name: string, description?: string, icon?: string, color?: string) => {
    try {
      const result = await invoke<{
        id: string;
        name: string;
        description?: string;
        icon?: string;
        color?: string;
        sort_order: number;
        created_at: string;
        updated_at: string;
      }>('create_universe_category', { name, description, icon, color });

      const category: UniverseCategory = {
        id: result.id,
        name: result.name,
        description: result.description,
        icon: result.icon,
        color: result.color,
        sortOrder: result.sort_order,
        createdAt: result.created_at,
        updatedAt: result.updated_at,
      };

      set({ categories: [...get().categories, category] });
      return category;
    } catch (error) {
      console.error('Error creating category:', error);
      throw error;
    }
  },

  updateCategory: async (id: string, name: string, description?: string, icon?: string, color?: string) => {
    try {
      await invoke('update_universe_category', { id, name, description, icon, color });

      set({
        categories: get().categories.map((c) =>
          c.id === id ? { ...c, name, description, icon, color, updatedAt: new Date().toISOString() } : c
        ),
      });
    } catch (error) {
      console.error('Error updating category:', error);
      throw error;
    }
  },

  deleteCategory: async (id: string) => {
    try {
      await invoke('delete_universe_category', { id });
      set({ categories: get().categories.filter((c) => c.id !== id) });

      // Las entradas de la categoria se van con ella, asi que la vista puede
      // quedar sin destino: se vuelve al indice del universo.
      const { viewState, entries, blocks } = get();
      const susEntradas = entries.filter((e) => e.categoryId === id);
      const newBlocks = new Map(blocks);
      susEntradas.forEach((e) => newBlocks.delete(e.id));

      set({
        entries: entries.filter((e) => e.categoryId !== id),
        blocks: newBlocks,
      });

      if (
        viewState.selectedCategoryId === id ||
        susEntradas.some((e) => e.id === viewState.selectedEntryId)
      ) {
        set({
          viewState: {
            ...viewState,
            mode: 'index',
            selectedCategoryId: null,
            selectedEntryId: null,
          },
        });
      }
    } catch (error) {
      console.error('Error deleting category:', error);
      throw error;
    }
  },

  // ─── Relations ─────────────────────────────────────────────────────────────

  addRelation: async (sourceId: string, targetId: string, type: string, description?: string) => {
    try {
      const result = await invoke<{
        id: string;
        source_entry_id: string;
        target_entry_id: string;
        relation_type: string;
        description?: string;
        created_at: string;
      }>('create_universe_relation', { sourceEntryId: sourceId, targetEntryId: targetId, relationType: type, description });

      const relation: UniverseRelation = {
        id: result.id,
        sourceEntryId: result.source_entry_id,
        targetEntryId: result.target_entry_id,
        relationType: result.relation_type,
        description: result.description,
        createdAt: result.created_at,
      };

      set({ relations: [...get().relations, relation] });
    } catch (error) {
      console.error('Error adding relation:', error);
      throw error;
    }
  },

  removeRelation: async (id: string) => {
    try {
      await invoke('delete_universe_relation', { id });
      set({ relations: get().relations.filter((r) => r.id !== id) });
    } catch (error) {
      console.error('Error removing relation:', error);
      throw error;
    }
  },

  // ─── Navigation ────────────────────────────────────────────────────────────

  setView: (view) => set({ viewState: { ...get().viewState, mode: view } }),
  selectCategory: (categoryId) => set({ viewState: { ...get().viewState, selectedCategoryId: categoryId } }),
  selectEntry: (entryId) => set({ viewState: { ...get().viewState, selectedEntryId: entryId } }),
  setEditMode: (editMode) => set({ viewState: { ...get().viewState, editMode } }),
  setSearchQuery: (searchQuery) => set({ viewState: { ...get().viewState, searchQuery } }),
  setFilterType: (filterType) => set({ viewState: { ...get().viewState, filterType } }),

  clearError: () => set({ error: null }),

  // ─── Helpers ───────────────────────────────────────────────────────────────

  getEntryBlocks: (entryId: string) => get().blocks.get(entryId) || [],

  getEntryRelations: (entryId: string) =>
    get().relations.filter((r) => r.sourceEntryId === entryId || r.targetEntryId === entryId),

  searchEntries: (query: string) => {
    const { entries, viewState } = get();
    const q = query.toLowerCase();

    return entries.filter((e) => {
      const desc = e.briefDescription || '';
      const matchesQuery = !q || e.name.toLowerCase().includes(q) || desc.toLowerCase().includes(q);
      const matchesType = viewState.filterType === 'all' || e.entryType === viewState.filterType;
      return matchesQuery && matchesType;
    });
  },

  getRecentEntries: (limit = 10) => {
    const { entries } = get();
    return [...entries]
      .filter((e) => e && e.id && e.updatedAt)
      .sort((a, b) => {
        const aTime = new Date(a.updatedAt).getTime() || 0;
        const bTime = new Date(b.updatedAt).getTime() || 0;
        return bTime - aTime;
      })
      .slice(0, limit);
  },

  getEntriesByType: (type) => get().entries.filter((e) => e.entryType === type),

  getEntriesByCategory: (categoryId) => get().entries.filter((e) => e.categoryId === categoryId),
}));

// ─── Helper Functions ─────────────────────────────────────────────────────────

/**
 * Corrige la vista del universo para que no apunte a nada que no exista.
 *
 * La vista guarda la categoria y la entrada que estaban abiertas. Cada novela
 * tiene su propio universo —las de una saga comparten el suyo— asi que al
 * abrir otra la vista puede quedar colgando: en ese caso se vuelve al indice
 * del universo en vez de mostrar que no se ha encontrado nada.
 */
function ajustar_vista(
  viewState: UniverseViewState,
  categories: UniverseCategory[],
  entries: UniverseEntry[]
): UniverseViewState {
  if (viewState.mode === 'entry') {
    const entrada = entries.find((e) => e.id === viewState.selectedEntryId);
    if (!entrada) {
      return {
        ...viewState,
        mode: 'index',
        selectedCategoryId: null,
        selectedEntryId: null,
      };
    }
  }

  if (viewState.mode === 'category') {
    const categoria = categories.find((c) => c.id === viewState.selectedCategoryId);
    if (!categoria) {
      return {
        ...viewState,
        mode: 'index',
        selectedCategoryId: null,
      };
    }
  }

  return viewState;
}

function getDefaultContent(blockType: BlockType): BlockContent {
  switch (blockType) {
    case 'rich-text':
      return { type: 'rich-text', html: '' };
    case 'image':
      return { type: 'image', assetId: '' };
    case 'gallery':
      return { type: 'gallery', assetIds: [], layout: 'grid' };
    case 'list':
      return { type: 'list', style: 'bullet', items: [] };
    case 'quote':
      // Una cita nueva empieza vacia: la lista admite varias.
      return {
        type: 'quote',
        items: [{ id: crypto.randomUUID(), text: '', attribution: '', source: '' }],
      };
    case 'key-info':
      return { type: 'key-info', fields: [] };
    case 'table':
      return { type: 'table', headers: [], rows: [] };
    case 'divider':
      return { type: 'divider', style: 'line' };
    case 'related-links':
      return { type: 'related-links', links: [] };
    case 'entry-reference':
      // Las referencias empiezan vacias: se anaden las que haga falta.
      return { type: 'entry-reference', references: [], displayMode: 'card' };
    case 'arc':
      return { type: 'arc', beats: [] };
    default:
      return { type: 'rich-text', html: '' };
  }
}
