/**
 * La lectura del proyecto abierto.
 *
 * Aqui se pregunta al backend por lo que hay en la novela: el universo, los
 * nodos del manuscrito, el texto de las escenas, las entidades que se nombran
 * en cada escena y el informe de estilo. Solo se leen cosas: ningun comando
 * de este fichero escribe nada.
 *
 * Los datos se devuelven con la forma de las tablas del proyecto, que es la
 * misma que usa el volcado de un `.aer`. Asi el motor de los prompts no
 * depende de donde vengan los datos.
 */

import { invoke } from '@tauri-apps/api/core';
import { useProjectStore } from '../../store/projectStore';
import type {
  DatosCrudos,
  FilaBloque,
  FilaCategoria,
  FilaEntrada,
  FilaEscena,
  FilaMetadatos,
  FilaRelacion,
  FilaTipoEntrada,
} from './aetheriaContext';

// ─── Las formas que devuelve el backend ──────────────────────────────────────

/** Una categoria del universo, tal y como la devuelve el backend. */
interface BackendCategoria {
  id: string;
  name: string;
  description?: string | null;
  sortOrder: number;
}

/** Un tipo de entidad, tal y como lo devuelve el backend. */
interface BackendTipoEntrada {
  id: string;
  nameEs: string;
  nameEn: string;
  detectMentions: boolean;
}

/** Una entrada del universo, tal y como la devuelve el backend. */
interface BackendEntrada {
  id: string;
  categoryId: string;
  entryType: string;
  name: string;
  briefDescription?: string | null;
  isFeatured: boolean;
  tags: string[];
  aliases: string[];
}

/** Un bloque del universo, tal y como lo devuelve el backend. */
interface BackendBloque {
  id: string;
  entryId: string;
  blockOrder: number;
  blockType: string;
  content: unknown;
  title?: string | null;
}

/** Una relacion del universo, tal y como la devuelve el backend. */
interface BackendRelacion {
  id: string;
  sourceEntryId: string;
  targetEntryId: string;
  relationType: string;
  description?: string | null;
}

/** Un nodo del manuscrito, tal y como lo devuelve el backend. */
interface BackendNodo {
  id: string;
  parent_id: string | null;
  title: string;
  type: string;
  sort_order: number;
  status: string;
  tags: string | null;
  synopsis: string | null;
  writing_goals: string | null;
  author_notes: string | null;
}

/** Una entidad nombrada dentro de una escena. */
interface BackendEntidadEscena {
  id: string;
  name: string;
  entryType: string;
}

/** Las apariciones de las entidades, tal y como las devuelve el backend. */
interface BackendApariciones {
  byScene: Record<string, BackendEntidadEscena[]>;
}

/** El informe de estilo, tal y como lo devuelve el backend. */
interface BackendEstilo {
  totalWords: number;
  totalSentences: number;
  averageSentenceLength: number;
  dialogueShare: number;
  adverbCount: number;
  sceneCount: number;
  repeatedPhrases: { phrase: string; count: number }[];
  fillerWords: { word: string; count: number; suggestions: string[] }[];
  narrationVerbs: { verb: string; count: number; suggestions: string[] }[];
  topWords: { word: string; count: number }[];
}

/** El universo entero, tal y como lo devuelve el backend. */
interface BackendUniverso {
  categories: BackendCategoria[];
  entryTypes: BackendTipoEntrada[];
  entries: BackendEntrada[];
  blocks: BackendBloque[];
  relations: BackendRelacion[];
}

// ─── La carga ────────────────────────────────────────────────────────────────

/**
 * Lee los datos del proyecto abierto.
 *
 * Cada parte se lee por separado y se ignoran los fallos: que no haya linea
 * temporal no puede impedir que el prompt incluya el universo. Solo si no hay
 * ningun proyecto abierto se devuelve un error, porque entonces no hay nada
 * que leer.
 */
export async function leerProyectoAbierto(): Promise<DatosCrudos> {
  const proyecto = useProjectStore.getState().currentProject;
  if (!proyecto) {
    throw new Error('No hay ningun proyecto abierto');
  }

  const [universo, nodos, escenas, apariciones, estilo] = await Promise.all([
    invoke<BackendUniverso>('get_universe').catch(() => null),
    invoke<BackendNodo[]>('get_manuscript_nodes').catch(() => []),
    leerTextosDeEscenas(),
    invoke<BackendApariciones>('get_lore_appearances').catch(() => null),
    invoke<BackendEstilo>('get_style_report').catch(() => null),
  ]);

  const categorias: FilaCategoria[] = (universo?.categories ?? []).map((categoria) => ({
    id: categoria.id,
    name: categoria.name,
    description: categoria.description ?? null,
    sort_order: categoria.sortOrder ?? 0,
  }));

  const tiposEntrada: FilaTipoEntrada[] = (universo?.entryTypes ?? []).map((tipo) => ({
    id: tipo.id,
    name_es: tipo.nameEs,
    name_en: tipo.nameEn,
    detect_mentions: Boolean(tipo.detectMentions),
  }));

  const entradas: FilaEntrada[] = (universo?.entries ?? []).map((entrada) => ({
    id: entrada.id,
    category_id: entrada.categoryId,
    entry_type: entrada.entryType,
    name: entrada.name,
    brief_description: entrada.briefDescription ?? null,
    is_featured: entrada.isFeatured ? 1 : 0,
    tags: JSON.stringify(entrada.tags ?? []),
    aliases: JSON.stringify(entrada.aliases ?? []),
  }));

  const bloques: FilaBloque[] = (universo?.blocks ?? []).map((bloque) => ({
    id: bloque.id,
    entry_id: bloque.entryId,
    block_order: bloque.blockOrder ?? 0,
    block_type: bloque.blockType,
    content: JSON.stringify(bloque.content ?? {}),
    title: bloque.title ?? null,
  }));

  const relaciones: FilaRelacion[] = (universo?.relations ?? []).map((relacion) => ({
    id: relacion.id,
    source_entry_id: relacion.sourceEntryId,
    target_entry_id: relacion.targetEntryId,
    relation_type: relacion.relationType,
    description: relacion.description ?? null,
  }));

  const porEscena: Record<string, string[]> = {};
  for (const [escenaId, entidades] of Object.entries(apariciones?.byScene ?? {})) {
    porEscena[escenaId] = entidades.map((entidad) => entidad.name);
  }

  const metadatos: FilaMetadatos = {
    title: proyecto.title,
    author: proyecto.author,
    genre: proyecto.genre,
    synopsis: proyecto.synopsis,
  };

  return {
    metadatos,
    categorias,
    tiposEntrada,
    entradas,
    bloques,
    relaciones,
    nodos: (nodos ?? []).map((nodo) => ({
      id: nodo.id,
      parent_id: nodo.parent_id,
      title: nodo.title,
      type: nodo.type,
      sort_order: nodo.sort_order,
      status: nodo.status,
      tags: nodo.tags,
      synopsis: nodo.synopsis,
      writing_goals: nodo.writing_goals,
      author_notes: nodo.author_notes,
    })),
    escenas,
    apariciones: porEscena,
    estilo: estilo ?? null,
  };
}

/**
 * El texto plano de todas las escenas.
 *
 * El backend lee el texto de una escena cada vez, asi que se piden todas en
 * paralelo: son consultas locales a SQLite y tardan lo mismo unas que otras.
 */
async function leerTextosDeEscenas(): Promise<FilaEscena[]> {
  const nodos = await invoke<BackendNodo[]>('get_manuscript_nodes').catch(() => []);
  const escenas = nodos.filter((nodo) => nodo.type === 'scene');

  const textos = await Promise.all(
    escenas.map(async (nodo) => {
      const texto = await invoke<string | null>('get_scene_plain_text', {
        nodeId: nodo.id,
      }).catch(() => null);
      return { node_id: nodo.id, plain_text: texto ?? '' };
    })
  );

  return textos;
}
