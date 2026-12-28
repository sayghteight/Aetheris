import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import { isSagaNovelPath, useSagaStore, esUri, type Saga } from './sagaStore';
import { isMobile } from '../utils/platform';

export interface ProjectMetadata {
  id: string;
  title: string;
  author: string | null;
  description: string | null;
  genre: string | null;
  synopsis: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface RecentProject {
  path: string;
  title: string;
  author: string | null;
  genre: string | null;
  last_opened: string;
  /**
   * Que es esta entrada: `novel` para una novela y `saga` para una saga.
   *
   * Las entradas guardadas antes de que existieran las sagas no lo tienen y
   * cuentan como novelas.
   */
  kind: string;
}

/**
 * Lo que hay que actualizar en un proyecto con la base de datos antigua.
 *
 * La lee el backend antes de abrir la novela: el modal explica lo que va a
 * cambiar y cuantos datos hay en juego.
 */
export interface MigrationInfo {
  needed: boolean;
  fromVersion: number;
  toVersion: number;
  entries: number;
  scenes: number;
  appearances: number;
  characters: number;
  locations: number;
  plotlines: number;
}

/** Una novela a la espera de que se acepte su migracion. */
export interface PendingMigration {
  path: string;
  info: MigrationInfo;
  /**
   * Que se sabe de la novela: `saga` si es una de las novelas de una saga.
   *
   * En Android la ruta puede ser un URI del selector de archivos, que no
   * dice nada de donde esta la novela, asi que el tipo se guarda aparte.
   */
  kind?: string;
}

/**
 * Clave con la ruta del proyecto que hay que reabrir tras restaurar un
 * snapshot. La restauracion sustituye el archivo del proyecto entero, asi que
 * la interfaz se recarga y necesita volver a abrirlo.
 */
export const RESTORE_REOPEN_KEY = 'aetheria:restore-reopen';

/**
 * Mezcla la lista de proyectos recientes con la biblioteca local.
 *
 * En movil las dos listas cuentan la misma historia: la de recientes trae la
 * fecha real de la ultima apertura y la local trae lo que hay en la carpeta de
 * la aplicacion. Una misma obra puede estar en las dos, asi que se deja una
 * sola entrada: la del reciente, que sabe cuando se abrio, y si le falta
 * algun dato se toma del local.
 */
export function mergeProjects(
  recientes: RecentProject[],
  locales: RecentProject[]
): RecentProject[] {
  const porRuta = new Map(locales.map((p) => [p.path, p]));
  const vistas = new Set<string>();
  const resultado: RecentProject[] = [];

  for (const reciente of recientes) {
    if (vistas.has(reciente.path)) continue;
    vistas.add(reciente.path);

    const local = porRuta.get(reciente.path);
    resultado.push({
      ...reciente,
      title: reciente.title || local?.title || reciente.path,
      author: reciente.author ?? local?.author ?? null,
      genre: reciente.genre ?? local?.genre ?? null,
      last_opened: reciente.last_opened || local?.last_opened || '',
      kind: reciente.kind || local?.kind || 'novel',
    });
  }

  // Lo que solo esta en la carpeta de la aplicacion: las novelas y sagas que
  // todavia no se han abierto en esta sesion. Van de la mas tocada a la mas
  // vieja, que es como se ordenan los recientes.
  const soloLocales = locales
    .filter((local) => !vistas.has(local.path))
    .sort((a, b) => (a.last_opened < b.last_opened ? 1 : a.last_opened > b.last_opened ? -1 : 0));

  return [...resultado, ...soloLocales];
}

/**
 * Lo que hay en la carpeta de la aplicacion: novelas y sagas.
 *
 * Solo se usa en movil. En el escritorio cada persona elige donde guarda sus
 * novelas, asi que la biblioteca la forman los proyectos recientes.
 */
async function leerBibliotecaLocal(): Promise<RecentProject[]> {
  try {
    return await invoke<RecentProject[]>('get_local_library');
  } catch (e) {
    console.error('No se pudo leer la biblioteca local:', e);
    return [];
  }
}

/**
 * Busca la novela recien creada en la biblioteca local.
 *
 * En movil el backend elige el nombre del archivo y lo pone en la carpeta de
 * la aplicacion, asi que la ruta no se sabe de antemano: se compara con lo
 * que habia antes de crearla.
 */
async function buscarRutaDeLaNueva(
  antes: RecentProject[],
  titulo: string
): Promise<string | null> {
  const locales = await leerBibliotecaLocal();
  const previas = new Set(antes.map((p) => p.path));
  const nuevas = locales.filter((p) => p.kind === 'novel' && !previas.has(p.path));

  // Si hay mas de una novela nueva se busca la que tenga el titulo pedido.
  const elegida =
    nuevas.find((p) => p.title.trim().toLowerCase() === titulo.trim().toLowerCase()) ??
    nuevas[0];

  return elegida?.path ?? null;
}

interface ProjectState {
  currentProject: ProjectMetadata | null;
  activePath: string | null;
  isOpen: boolean;
  isLoading: boolean;
  error: string | null;
  recentProjects: RecentProject[];
  /** Novela que espera a que se acepte su migracion. */
  pendingMigration: PendingMigration | null;

  createProject: (path: string, title: string, author: string, genre?: string, synopsis?: string) => Promise<ProjectMetadata>;
  /**
   * Abre una novela.
   *
   * El `kind` es lo que se sabe de ella (`saga` si es una de las novelas de
   * una saga). En Android la ruta puede ser un URI del selector de archivos,
   * que no dice nada de donde esta la novela, asi que el tipo se usa para no
   * tener que deducirlo de la ruta.
   */
  openProject: (path: string, kind?: string) => Promise<ProjectMetadata | null>;
  closeProject: () => Promise<void>;
  deleteProject: () => Promise<void>;
  clearError: () => void;
  loadRecentProjects: () => Promise<void>;
  /** Acepta la migracion y abre la novela. */
  confirmMigration: () => Promise<void>;
  /** Cancela la migracion: la novela se queda cerrada. */
  cancelMigration: () => void;
}

export const useProjectStore = create<ProjectState>((set, get) => ({
  currentProject: null,
  activePath: null,
  isOpen: false,
  isLoading: false,
  error: null,
  recentProjects: [],
  pendingMigration: null,

  createProject: async (path: string, title: string, author: string, genre?: string, synopsis?: string) => {
    set({ isLoading: true, error: null });
    try {
      // En movil el backend decide donde guardar la novela, asi que antes de
      // crearla se apunta lo que hay en la carpeta de la aplicacion: al
      // terminar se ve cual es la nueva y se guarda su ruta de verdad.
      const antes = isMobile() ? await leerBibliotecaLocal() : [];

      const metadata = await invoke<ProjectMetadata>('create_project', { path, title, author, genre: genre || null, synopsis: synopsis || null });

      const ruta = (isMobile() ? await buscarRutaDeLaNueva(antes, metadata.title) : null) ?? path;

      await invoke('add_recent_project', { path: ruta, title, author: author || null, genre: genre || null, kind: 'novel' });
      set({ currentProject: metadata, activePath: ruta, isOpen: true, isLoading: false });
      get().loadRecentProjects();
      return metadata;
    } catch (e: any) {
      const errMsg = typeof e === 'string' ? e : e.message || 'Error al crear el proyecto';
      set({ error: errMsg, isLoading: false });
      throw new Error(errMsg);
    }
  },

  openProject: async (path: string, kind?: string) => {
    set({ isLoading: true, error: null });
    try {
      // En movil el backend copia la novela elegida dentro de la carpeta de la
      // aplicacion y abre la copia: lo que llega es un URI, no un camino. Se
      // apunta lo que hay en la carpeta antes de abrir para saber despues
      // cual es la copia y que ruta de verdad tiene la novela.
      const copia = isMobile() && esUri(path);
      const antes = copia ? await leerBibliotecaLocal() : [];

      // Antes de tocar nada se mira si la novela necesita una migracion: si la
      // necesita, se avisa y se espera a que la acepte. Abrirla sin mas seria
      // cambiarle el proyecto a escondidas.
      const info = await invoke<MigrationInfo>('get_project_migration_info', { path });
      if (info?.needed) {
        set({ pendingMigration: { path, info, kind }, isLoading: false });
        return null;
      }

      const metadata = await invoke<ProjectMetadata>('open_project', { path });

      // La copia que ha dejado el backend es la que esta abierta de verdad.
      const ruta = (copia ? await buscarRutaDeLaNueva(antes, metadata.title) : null) ?? path;

      // Las novelas de una saga se manejan desde la vista de la saga: no
      // aparecen sueltas en la biblioteca.
      if (!isSagaNovelPath(path, kind)) {
        await invoke('add_recent_project', {
          path: ruta,
          title: metadata.title,
          author: metadata.author,
          genre: metadata.genre,
          kind: 'novel',
        });
      }

      set({ currentProject: metadata, activePath: ruta, isOpen: true, isLoading: false });

      // Si la novela es de una saga, el backend lo sabe: se recoge la saga para
      // poder volver a ella desde la novela y marcar que sus datos son
      // compartidos.
      try {
        const saga = await invoke<Saga | null>('get_open_saga');
        if (saga) {
          useSagaStore.getState().adoptSaga(saga);
        }
      } catch (e) {
        console.error('No se pudo saber a que saga pertenece la novela:', e);
      }

      get().loadRecentProjects();
      return metadata;
    } catch (e: any) {
      const errMsg = typeof e === 'string' ? e : e.message || 'Error al abrir el proyecto';
      set({ error: errMsg, isLoading: false });
      throw new Error(errMsg);
    }
  },

  confirmMigration: async () => {
    const pendiente = get().pendingMigration;
    if (!pendiente) return;

    // La migracion se deja pendiente hasta que la novela este abierta: si
    // falla, el modal sigue en pantalla y se puede reintentar.
    set({ isLoading: true, error: null });
    try {
      const metadata = await invoke<ProjectMetadata>('open_project', { path: pendiente.path });
      if (!isSagaNovelPath(pendiente.path, pendiente.kind)) {
        await invoke('add_recent_project', {
          path: pendiente.path,
          title: metadata.title,
          author: metadata.author,
          genre: metadata.genre,
          kind: 'novel',
        });
      }
      set({
        currentProject: metadata,
        activePath: pendiente.path,
        isOpen: true,
        isLoading: false,
        pendingMigration: null,
      });

      // La novela migrada tambien puede ser de una saga.
      try {
        const saga = await invoke<Saga | null>('get_open_saga');
        if (saga) {
          useSagaStore.getState().adoptSaga(saga);
        }
      } catch (e) {
        console.error('No se pudo saber a que saga pertenece la novela:', e);
      }

      get().loadRecentProjects();
    } catch (e: any) {
      const errMsg = typeof e === 'string' ? e : e.message || 'Error al abrir el proyecto';
      set({ error: errMsg, isLoading: false });
      throw new Error(errMsg);
    }
  },

  cancelMigration: () => set({ pendingMigration: null, isLoading: false }),

  closeProject: async () => {
    set({ isLoading: true, error: null });
    try {
      // Save workspace state before closing
      await import('./workspaceStore').then(m => m.useWorkspaceStore.getState().saveWorkspaceState());
      await invoke('close_project');
      set({ currentProject: null, activePath: null, isOpen: false, isLoading: false });
    } catch (e: any) {
      const errMsg = typeof e === 'string' ? e : e.message || 'Error al cerrar el proyecto';
      set({ error: errMsg, isLoading: false });
      throw new Error(errMsg);
    }
  },

  deleteProject: async () => {
    set({ isLoading: true, error: null });
    try {
      // El backend borra el archivo, las copias de seguridad y los snapshots,
      // y cierra la base de datos: no hace falta cerrar el proyecto antes.
      await invoke('delete_project');
      set({ currentProject: null, activePath: null, isOpen: false, isLoading: false });
      get().loadRecentProjects();
    } catch (e: any) {
      const errMsg = typeof e === 'string' ? e : e.message || 'Error al borrar el proyecto';
      set({ error: errMsg, isLoading: false });
      throw new Error(errMsg);
    }
  },

  clearError: () => set({ error: null }),
  loadRecentProjects: async () => {
    try {
      const projects = await invoke<RecentProject[]>('get_recent_projects');

      // En movil no se puede elegir donde guardar las novelas: viven en la
      // carpeta de la aplicacion, asi que la biblioteca es todo lo que hay
      // ahi ademas de lo que se ha abierto.
      if (isMobile()) {
        const locales = await leerBibliotecaLocal();
        set({ recentProjects: mergeProjects(projects, locales) });
        return;
      }

      set({ recentProjects: projects });
    } catch (e) {
      console.error('Error loading recent projects:', e);
    }
  },
}));
