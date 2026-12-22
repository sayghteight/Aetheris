import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import { isSagaNovelPath, useSagaStore, type Saga } from './sagaStore';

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
}

/**
 * Clave con la ruta del proyecto que hay que reabrir tras restaurar un
 * snapshot. La restauracion sustituye el archivo del proyecto entero, asi que
 * la interfaz se recarga y necesita volver a abrirlo.
 */
export const RESTORE_REOPEN_KEY = 'aetheria:restore-reopen';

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
  openProject: (path: string) => Promise<ProjectMetadata | null>;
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
      const metadata = await invoke<ProjectMetadata>('create_project', { path, title, author, genre: genre || null, synopsis: synopsis || null });
      await invoke('add_recent_project', { path, title, author: author || null, genre: genre || null, kind: 'novel' });
      set({ currentProject: metadata, activePath: path, isOpen: true, isLoading: false });
      get().loadRecentProjects();
      return metadata;
    } catch (e: any) {
      const errMsg = typeof e === 'string' ? e : e.message || 'Error al crear el proyecto';
      set({ error: errMsg, isLoading: false });
      throw new Error(errMsg);
    }
  },

  openProject: async (path: string) => {
    set({ isLoading: true, error: null });
    try {
      // Antes de tocar nada se mira si la novela necesita una migracion: si la
      // necesita, se avisa y se espera a que la acepte. Abrirla sin mas seria
      // cambiarle el proyecto a escondidas.
      const info = await invoke<MigrationInfo>('get_project_migration_info', { path });
      if (info?.needed) {
        set({ pendingMigration: { path, info }, isLoading: false });
        return null;
      }

      const metadata = await invoke<ProjectMetadata>('open_project', { path });

      // Las novelas de una saga se manejan desde la vista de la saga: no
      // aparecen sueltas en la biblioteca.
      if (!isSagaNovelPath(path)) {
        await invoke('add_recent_project', {
          path,
          title: metadata.title,
          author: metadata.author,
          genre: metadata.genre,
          kind: 'novel',
        });
      }

      set({ currentProject: metadata, activePath: path, isOpen: true, isLoading: false });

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
      if (!isSagaNovelPath(pendiente.path)) {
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
      set({ recentProjects: projects });
    } catch (e) {
      console.error('Error loading recent projects:', e);
    }
  },
}));
