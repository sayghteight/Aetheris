import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';

/**
 * Una novela que pertenece a una saga.
 *
 * No es el proyecto en si: es la ficha que guarda la saga. El manuscrito, el
 * universo y el resto de herramientas siguen viviendo en el archivo `.aer`
 * que la novela apunta con `path`.
 */
export interface SagaNovel {
  id: string;
  title: string;
  path: string;
  author: string | null;
  genre: string | null;
  synopsis: string | null;
  sortOrder: number;
  createdAt: string | null;
  updatedAt: string | null;
}

/** Una saga con las novelas que la componen. */
export interface Saga {
  id: string;
  title: string;
  author: string | null;
  description: string | null;
  genre: string | null;
  synopsis: string | null;
  path: string;
  createdAt: string | null;
  updatedAt: string | null;
  novels: SagaNovel[];
}

/** Extension de las carpetas que guardan una saga. */
export const SAGA_EXTENSION = '.aersaga';

/**
 * Una categoría del universo que comparte la saga.
 *
 * El universo no es de una novela: es de la saga entera. Por eso todas sus
 * novelas ven las mismas entradas, la misma línea temporal y los mismos
 * calendarios.
 */
export interface SagaSharedCategory {
  id: string;
  name: string;
  icon: string | null;
  color: string | null;
  /** Cuántas entradas tiene la categoría. */
  entriesCount: number;
  /** Los nombres de las entradas de la categoría. */
  entries: string[];
}

/** Un calendario compartido por la saga. */
export interface SagaSharedCalendar {
  id: string;
  name: string;
  months_json: string;
  days_per_week: number;
  era_name: string | null;
}

/** Un evento de la línea temporal compartida por la saga. */
export interface SagaSharedEvent {
  id: string;
  scene_id: string | null;
  calendar_id: string | null;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  title: string;
  description: string | null;
}

/** Lo que comparten todas las novelas de la saga. */
export interface SagaSharedData {
  entriesCount: number;
  categoriesCount: number;
  relationsCount: number;
  eventsCount: number;
  calendarsCount: number;
  categories: SagaSharedCategory[];
  calendars: SagaSharedCalendar[];
  events: SagaSharedEvent[];
}

/**
 * Dice si una ruta es un URI del selector de archivos de Android.
 *
 * Un URI `content://` no es un camino del disco: no se puede partir en
 * carpetas ni comparar con otra ruta.
 */
export function esUri(ruta: string): boolean {
  return /^content:\/\//i.test(ruta);
}

/**
 * Dice si un archivo `.aer` vive dentro de una saga.
 *
 * Las novelas de una saga se guardan en `<saga>/novels/`, asi que hay que
 * mirar toda la ruta: no basta con la carpeta que las contiene.
 *
 * En Android la ruta puede ser un URI `content://` del selector de archivos,
 * que no dice nada de donde esta la novela. Por eso quien llama puede pasar
 * el `kind` que ya sabe: si lo dice, se fia de el; si no, se deduce de la
 * ruta.
 */
export function isSagaNovelPath(filePath: string, kind?: string): boolean {
  // Cuando se sabe si es una saga o no, no hace falta adivinar.
  if (kind === 'saga') return true;
  if (kind === 'novel') return false;

  // Un URI `content://` no es una ruta: no hay manera de saber por donde va.
  if (esUri(filePath)) return false;

  // Un URI `file://` es una ruta con otra forma: se le quita el prefijo.
  const ruta = filePath.replace(/^file:\/\//i, '');
  const parts = ruta.replace(/\\/g, '/').split('/');
  // La ultima parte es el nombre del archivo: se miran solo las carpetas.
  return parts
    .slice(0, -1)
    .some((parte) => parte.toLowerCase().endsWith(SAGA_EXTENSION));
}

/**
 * Dice si dos rutas apuntan al mismo archivo.
 *
 * Se comparan sin distincion de mayusculas porque el mismo archivo se puede
 * escribir de otra forma en Windows y en el disco. Un URI `content://` no se
 * puede comparar: no es un camino del disco.
 */
function sonLaMismaRuta(a: string, b: string): boolean {
  if (esUri(a) || esUri(b)) return false;
  const normalizar = (ruta: string) =>
    ruta.replace(/^file:\/\//i, '').replace(/\\/g, '/').toLowerCase();
  return normalizar(a) === normalizar(b);
}

interface SagaState {
  /** La saga que se esta viendo ahora mismo. */
  currentSaga: Saga | null;
  /** Lo que comparten las novelas de la saga: universo, linea temporal y calendarios. */
  sharedData: SagaSharedData | null;
  isLoading: boolean;
  error: string | null;

  createSaga: (
    parentPath: string,
    title: string,
    author?: string,
    genre?: string,
    synopsis?: string
  ) => Promise<Saga>;
  openSaga: (path: string) => Promise<Saga>;
  closeSaga: () => void;
  /**
   * Adopta la saga a la que pertenece la novela abierta.
   *
   * Se usa cuando la novela se abre desde fuera de la vista de la saga: el
   * backend sabe de que saga se trata y el frontend la recoge para poder
   * volver a ella desde la novela.
   */
  adoptSaga: (saga: Saga) => void;
  /** Lee los datos compartidos de la saga: su universo, su linea temporal y sus calendarios. */
  loadSharedData: (path: string) => Promise<SagaSharedData | null>;
  saveSaga: (
    title: string,
    author?: string,
    description?: string,
    genre?: string,
    synopsis?: string
  ) => Promise<Saga>;
  createNovel: (
    title: string,
    author?: string,
    genre?: string,
    synopsis?: string
  ) => Promise<Saga>;
  renameNovel: (novelId: string, title: string) => Promise<Saga>;
  moveNovel: (novelId: string, direction: -1 | 1) => Promise<Saga>;
  removeNovel: (novelId: string, deleteFiles: boolean) => Promise<Saga>;
  attachNovel: (novelPath: string) => Promise<Saga>;
  deleteSaga: () => Promise<void>;
  clearError: () => void;
  /**
   * olvida la saga actual si la novela abierta no es de esa saga.
   *
   * Se llama al abrir un proyecto: una novela suelta de la biblioteca deja a la
   * saga en el aire, y sin esto la aplicacion volveria a la saga al cerrarla.
   */
  syncSagaWithProject: (projectPath: string | null) => void;
}

/** Anade la saga a la lista de la biblioteca, para poder volver a ella. */
async function rememberSaga(saga: Saga): Promise<void> {
  try {
    await invoke('add_recent_project', {
      path: saga.path,
      title: saga.title,
      author: saga.author,
      genre: saga.genre,
      kind: 'saga',
    });
  } catch (e) {
    console.error('No se pudo guardar la saga en la lista de recientes:', e);
  }
}

export const useSagaStore = create<SagaState>((set, get) => ({
  currentSaga: null,
  sharedData: null,
  isLoading: false,
  error: null,

  createSaga: async (parentPath, title, author, genre, synopsis) => {
    set({ isLoading: true, error: null });
    try {
      const saga = await invoke<Saga>('create_saga', {
        parentPath,
        title,
        author: author || null,
        genre: genre || null,
        synopsis: synopsis || null,
      });
      await rememberSaga(saga);
      set({ currentSaga: saga, isLoading: false });
      void get().loadSharedData(saga.path);
      return saga;
    } catch (e: any) {
      const msg = typeof e === 'string' ? e : e?.message || 'Error al crear la saga';
      set({ error: msg, isLoading: false });
      throw new Error(msg);
    }
  },

  openSaga: async (path) => {
    set({ isLoading: true, error: null });
    try {
      const saga = await invoke<Saga>('open_saga', { path });
      await rememberSaga(saga);
      set({ currentSaga: saga, isLoading: false });
      void get().loadSharedData(saga.path);
      return saga;
    } catch (e: any) {
      const msg = typeof e === 'string' ? e : e?.message || 'Error al abrir la saga';
      set({ error: msg, isLoading: false });
      throw new Error(msg);
    }
  },

  closeSaga: () => set({ currentSaga: null, sharedData: null, error: null }),

  adoptSaga: (saga) => {
    set({ currentSaga: saga });
    void rememberSaga(saga);
    void get().loadSharedData(saga.path);
  },

  loadSharedData: async (path) => {
    try {
      const datos = await invoke<SagaSharedData>('get_saga_shared_data', { path });
      set({ sharedData: datos });
      return datos;
    } catch (e) {
      // Una saga sin datos compartidos todavia no los tiene: no es un error.
      console.error('No se pudieron leer los datos compartidos de la saga:', e);
      set({ sharedData: null });
      return null;
    }
  },

  saveSaga: async (title, author, description, genre, synopsis) => {
    const saga = get().currentSaga;
    if (!saga) throw new Error('No hay ninguna saga abierta');

    set({ isLoading: true, error: null });
    try {
      const actualizada = await invoke<Saga>('update_saga', {
        path: saga.path,
        title,
        author: author || null,
        description: description || null,
        genre: genre || null,
        synopsis: synopsis || null,
      });
      await rememberSaga(actualizada);
      set({ currentSaga: actualizada, isLoading: false });
      return actualizada;
    } catch (e: any) {
      const msg = typeof e === 'string' ? e : e?.message || 'Error al guardar la saga';
      set({ error: msg, isLoading: false });
      throw new Error(msg);
    }
  },

  createNovel: async (title, author, genre, synopsis) => {
    const saga = get().currentSaga;
    if (!saga) throw new Error('No hay ninguna saga abierta');

    set({ isLoading: true, error: null });
    try {
      const actualizada = await invoke<Saga>('create_saga_novel', {
        sagaPath: saga.path,
        title,
        author: author || null,
        genre: genre || null,
        synopsis: synopsis || null,
      });
      set({ currentSaga: actualizada, isLoading: false });
      return actualizada;
    } catch (e: any) {
      const msg = typeof e === 'string' ? e : e?.message || 'Error al crear la novela';
      set({ error: msg, isLoading: false });
      throw new Error(msg);
    }
  },

  renameNovel: async (novelId, title) => {
    const saga = get().currentSaga;
    if (!saga) throw new Error('No hay ninguna saga abierta');

    try {
      const actualizada = await invoke<Saga>('rename_saga_novel', {
        sagaPath: saga.path,
        novelId,
        title,
      });
      set({ currentSaga: actualizada });
      return actualizada;
    } catch (e: any) {
      const msg = typeof e === 'string' ? e : e?.message || 'Error al renombrar la novela';
      set({ error: msg });
      throw new Error(msg);
    }
  },

  moveNovel: async (novelId, direction) => {
    const saga = get().currentSaga;
    if (!saga) throw new Error('No hay ninguna saga abierta');

    const ids = saga.novels.map((n) => n.id);
    const indice = ids.indexOf(novelId);
    const destino = indice + direction;
    if (indice < 0 || destino < 0 || destino >= ids.length) return saga;

    const reordenados = [...ids];
    reordenados.splice(indice, 1);
    reordenados.splice(destino, 0, novelId);

    try {
      const actualizada = await invoke<Saga>('reorder_saga_novels', {
        sagaPath: saga.path,
        novelIds: reordenados,
      });
      set({ currentSaga: actualizada });
      return actualizada;
    } catch (e: any) {
      const msg = typeof e === 'string' ? e : e?.message || 'Error al cambiar el orden';
      set({ error: msg });
      throw new Error(msg);
    }
  },

  removeNovel: async (novelId, deleteFiles) => {
    const saga = get().currentSaga;
    if (!saga) throw new Error('No hay ninguna saga abierta');

    try {
      const actualizada = await invoke<Saga>('remove_saga_novel', {
        sagaPath: saga.path,
        novelId,
        deleteFiles,
      });
      set({ currentSaga: actualizada });
      return actualizada;
    } catch (e: any) {
      const msg = typeof e === 'string' ? e : e?.message || 'Error al quitar la novela';
      set({ error: msg });
      throw new Error(msg);
    }
  },

  attachNovel: async (novelPath) => {
    const saga = get().currentSaga;
    if (!saga) throw new Error('No hay ninguna saga abierta');

    try {
      const actualizada = await invoke<Saga>('attach_saga_novel', {
        sagaPath: saga.path,
        novelPath,
      });
      set({ currentSaga: actualizada });
      return actualizada;
    } catch (e: any) {
      const msg = typeof e === 'string' ? e : e?.message || 'Error al anadir la novela';
      set({ error: msg });
      throw new Error(msg);
    }
  },

  deleteSaga: async () => {
    const saga = get().currentSaga;
    if (!saga) return;

    set({ isLoading: true, error: null });
    try {
      await invoke('delete_saga', { path: saga.path });
      set({ currentSaga: null, isLoading: false });
    } catch (e: any) {
      const msg = typeof e === 'string' ? e : e?.message || 'Error al eliminar la saga';
      set({ error: msg, isLoading: false });
      throw new Error(msg);
    }
  },

  clearError: () => set({ error: null }),

  syncSagaWithProject: (projectPath) => {
    const saga = get().currentSaga;
    if (!saga || !projectPath) return;

    // La saga se queda solo si la novela abierta es una de las suyas.
    const es_suya = saga.novels.some(
      (novela) => sonLaMismaRuta(novela.path, projectPath)
    );

    if (!es_suya) {
      set({ currentSaga: null, sharedData: null });
    }
  },
}));
