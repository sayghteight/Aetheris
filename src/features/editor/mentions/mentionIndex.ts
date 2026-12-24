import type {
  UniverseBlock,
  UniverseCategory,
  UniverseEntry,
  UniverseEntryType,
} from '../../universe/types';

/**
 * De donde sale el texto que se puede mencionar.
 *
 * - `name`: el nombre de la entrada del universo.
 * - `alias`: otra forma de escribir ese nombre.
 * - `key-info`: el valor de un campo de un bloque de informacion clave.
 * - `list`: el texto de un elemento de un bloque de lista.
 * - `arc`: el titulo de un hito de un arco de tramas.
 */
export type MentionSource = 'name' | 'alias' | 'key-info' | 'list' | 'arc';

/** Una cosa concreta del universo que se puede enlazar desde el texto. */
export interface MentionTarget {
  /** La entrada a la que pertenece: la ficha que se abre en el Lore Master. */
  entryId: string;
  /** Nombre canonico de la entrada. */
  entryName: string;
  /** Tipo de la entrada: character, location, item... */
  entryType: string;
  /** Categoria de la entrada, para distinguirlas en las listas. */
  categoryName?: string;
  /** El texto tal y como se escribe: el alias, el valor del dato, el item... */
  text: string;
  /** De donde sale el texto. */
  source: MentionSource;
  /** La columna del dato o el titulo del hito, cuando el texto viene de un bloque. */
  label?: string;
  /** Descripcion breve de la entrada, para la ficha que sale al pasar el raton. */
  briefDescription?: string | null;
}

/** El indice completo: lo que se puede buscar y lo que se puede enlazar. */
export interface MentionIndex {
  targets: MentionTarget[];
  /** Texto normalizado -> los objetivos que se escriben asi. */
  byText: Map<string, MentionTarget[]>;
  /** La expresion regular con todos los nombres, para detectarlos en el texto. */
  pattern: RegExp | null;
}

/**
 * Una entidad del universo con todo lo que el proyecto sabe de ella.
 *
 * Es lo que se muestra en el desplegable de "@": la entidad con su
 * descripcion y, debajo, cada dato concreto que se puede insertar.
 */
export interface MentionEntityGroup {
  entryId: string;
  entryName: string;
  entryType: string;
  categoryName?: string;
  briefDescription?: string | null;
  /** Otra forma de escribir el nombre. */
  aliases: MentionTarget[];
  /** Los datos: valores de informacion clave, elementos de lista, hitos. */
  dataTargets: MentionTarget[];
}

/** Longitud minima de un texto para que se considere una mencion. */
export const MIN_MENTION_LENGTH = 3;

/**
 * Pasa un texto a minusculas y sin acentos, sin cambiar su longitud.
 *
 * La longitud se conserva a proposito: los indices de las posiciones del
 * texto tienen que seguir valiendo despues de normalizar, y por eso la
 * normalizacion se hace letra a letra y no con NFD sobre la cadena entera
 * (que separaria la tilde de la vocal y moveria todas las posiciones).
 */
export function foldText(value: string): string {
  let out = '';
  for (const char of value) {
    const base = char
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    out += base.length === char.length ? base : char.toLowerCase();
  }
  return out;
}

/** Escapa los caracteres que tienen un significado en una expresion regular. */
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Que origen tiene prioridad cuando dos cosas se escriben igual.
 *
 * El nombre de la entrada manda sobre un alias, y un alias sobre un dato de
 * un bloque: lo que el escritor nombro es lo que cuenta.
 */
const PRIORIDAD: Record<MentionSource, number> = {
  name: 0,
  alias: 1,
  'key-info': 2,
  list: 3,
  arc: 4,
};

/** Un texto sirve como mencion si tiene letras o numeros y es bastante largo. */
function esMensionValida(text: string): boolean {
  const limpio = text.trim();
  if (limpio.length < MIN_MENTION_LENGTH) return false;
  return /[\p{L}\p{N}]/u.test(limpio);
}

/**
 * Construye el indice de menciones a partir del universo.
 *
 * Se recogen los nombres de todas las entradas —no solo de los personajes—,
 * sus alias y los textos concretos de sus bloques: los valores de los datos
 * de informacion clave, los elementos de las listas y los titulos de los
 * hitos de los arcos de tramas.
 */
export function buildMentionIndex(params: {
  entries: UniverseEntry[];
  blocks: Map<string, UniverseBlock[]>;
  categories: UniverseCategory[];
  entryTypes?: UniverseEntryType[];
}): MentionIndex {
  const { entries, blocks, categories, entryTypes } = params;
  const targets: MentionTarget[] = [];

  const nombreCategoria = (id: string): string | undefined =>
    categories.find((c) => c.id === id)?.name;

  // Los tipos que la autora ha apartado no se buscan en el texto: a que
  // trama pertenece una escena lo decide ella, no lo que se nombra en ella.
  const seBusca = (tipo: string): boolean => {
    const definicion = entryTypes?.find((t) => t.id === tipo);
    return definicion ? definicion.detectMentions !== false : true;
  };

  for (const entry of entries) {
    if (!seBusca(entry.entryType)) continue;

    const base = {
      entryId: entry.id,
      entryName: entry.name,
      entryType: entry.entryType,
      categoryName: nombreCategoria(entry.categoryId),
      briefDescription: entry.briefDescription ?? null,
    };

    if (esMensionValida(entry.name)) {
      targets.push({ ...base, text: entry.name.trim(), source: 'name' });
    }

    for (const alias of entry.aliases || []) {
      if (esMensionValida(alias)) {
        targets.push({ ...base, text: alias.trim(), source: 'alias' });
      }
    }

    for (const block of blocks.get(entry.id) || []) {
      const contenido = block.content as unknown as Record<string, unknown>;

      if (block.blockType === 'key-info') {
        const campos = (contenido.fields || []) as Array<{
          label?: string;
          value?: string;
        }>;
        for (const campo of campos) {
          const valor = (campo.value || '').trim();
          if (!esMensionValida(valor)) continue;
          targets.push({
            ...base,
            text: valor,
            source: 'key-info',
            label: (campo.label || '').trim() || undefined,
          });
        }
      }

      if (block.blockType === 'list') {
        const items = (contenido.items || []) as Array<{ text?: string }>;
        for (const item of items) {
          const texto = (item.text || '').trim();
          if (!esMensionValida(texto)) continue;
          targets.push({ ...base, text: texto, source: 'list' });
        }
      }

      if (block.blockType === 'arc') {
        const beats = (contenido.beats || []) as Array<{ title?: string }>;
        for (const beat of beats) {
          const titulo = (beat.title || '').trim();
          if (!esMensionValida(titulo)) continue;
          targets.push({ ...base, text: titulo, source: 'arc' });
        }
      }
    }
  }

  // Indice por texto normalizado: lo mismo escrito de varias maneras —con o
  // sin tilde, en mayusculas o en minusculas— es la misma cosa.
  const byText = new Map<string, MentionTarget[]>();
  for (const target of targets) {
    const clave = foldText(target.text);
    const lista = byText.get(clave);
    if (lista) {
      lista.push(target);
    } else {
      byText.set(clave, [target]);
    }
  }

  for (const lista of byText.values()) {
    lista.sort(
      (a, b) => PRIORIDAD[a.source] - PRIORIDAD[b.source] || a.text.length - b.text.length
    );
  }

  return { targets, byText, pattern: buildPattern(targets) };
}

/**
 * La expresion regular que encuentra los nombres dentro de un texto.
 *
 * Los nombres van del mas largo al mas corto para que "Ciudad de Bronce" gane
 * a "Bronce", y los limites de palabra evitan que un nombre se enlace dentro
 * de otro mas largo.
 */
function buildPattern(targets: MentionTarget[]): RegExp | null {
  const nombres = new Set<string>();

  for (const target of targets) {
    const plegado = foldText(target.text).trim();
    if (!esMensionValida(plegado)) continue;
    nombres.add(plegado);
  }

  if (nombres.size === 0) return null;

  const ordenados = [...nombres].sort((a, b) => b.length - a.length);
  const alternativas = ordenados.map(escapeRegExp).join('|');

  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternativas})(?![\\p{L}\\p{N}])`, 'gu');
}

/** El objetivo que corresponde a un texto exacto, si lo hay. */
export function lookupMention(index: MentionIndex, text: string): MentionTarget | null {
  const lista = index.byText.get(foldText(text).trim());
  return lista && lista.length > 0 ? lista[0] : null;
}

/**
 * Busca cosas del universo por texto.
 *
 * Se usa en el desplegable de "@" y en el panel de insercion de menciones:
 * primero lo que empieza por lo escrito, luego lo que lo contiene.
 */
export function searchMentions(
  index: MentionIndex,
  query: string,
  limit = 12
): MentionTarget[] {
  const plegada = foldText(query).trim();

  if (!plegada) {
    return index.targets
      .slice()
      .sort(
        (a, b) =>
          PRIORIDAD[a.source] - PRIORIDAD[b.source] || a.text.length - b.text.length
      )
      .slice(0, limit);
  }

  const coincidencias: MentionTarget[] = [];

  for (const target of index.targets) {
    const texto = foldText(target.text).trim();
    if (!texto.includes(plegada)) continue;
    coincidencias.push(target);
  }

  coincidencias.sort((a, b) => {
    const textoA = foldText(a.text).trim();
    const textoB = foldText(b.text).trim();

    const empiezaA = textoA.startsWith(plegada) ? 0 : 1;
    const empiezaB = textoB.startsWith(plegada) ? 0 : 1;
    if (empiezaA !== empiezaB) return empiezaA - empiezaB;

    if (textoA.length !== textoB.length) return textoA.length - textoB.length;

    return PRIORIDAD[a.source] - PRIORIDAD[b.source];
  });

  return coincidencias.slice(0, limit);
}

/**
 * Busca entidades y devuelve todo lo que se sabe de cada una.
 *
 * La busqueda mira el nombre, los alias y los datos: si escribes "Sombra"
 * aparece "La Sombra" con su descripcion y con sus datos, aunque el dato se
 * llame "Acero Oscuro".
 */
export function searchMentionGroups(
  index: MentionIndex,
  query: string,
  limit = 12
): MentionEntityGroup[] {
  const plegada = foldText(query).trim();

  const grupos = new Map<string, MentionEntityGroup>();

  for (const target of index.targets) {
    let grupo = grupos.get(target.entryId);
    if (!grupo) {
      grupo = {
        entryId: target.entryId,
        entryName: target.entryName,
        entryType: target.entryType,
        categoryName: target.categoryName,
        briefDescription: target.briefDescription,
        aliases: [],
        dataTargets: [],
      };
      grupos.set(target.entryId, grupo);
    }

    if (target.source === 'name') continue;
    if (target.source === 'alias') {
      grupo.aliases.push(target);
    } else {
      grupo.dataTargets.push(target);
    }
  }

  for (const grupo of grupos.values()) {
    grupo.aliases.sort((a, b) => a.text.length - b.text.length);
    grupo.dataTargets.sort((a, b) => {
      // Los datos que casan con lo escrito van primero: si se busca "Ceniza",
      // ese es el dato que se busca, no el resto de la ficha. Se comparan con
      // "contiene" porque el valor puede ser una frase ("La Traición").
      const coincideA = plegada && foldText(a.text).includes(plegada) ? 0 : 1;
      const coincideB = plegada && foldText(b.text).includes(plegada) ? 0 : 1;
      if (coincideA !== coincideB) return coincideA - coincideB;
      return PRIORIDAD[a.source] - PRIORIDAD[b.source] || a.text.length - b.text.length;
    });
  }

  const filtrados = [...grupos.values()].filter((grupo) => {
    if (!plegada) return true;
    if (foldText(grupo.entryName).includes(plegada)) return true;
    if (grupo.categoryName && foldText(grupo.categoryName).includes(plegada)) return true;
    if (grupo.aliases.some((t) => foldText(t.text).includes(plegada))) return true;
    return grupo.dataTargets.some((t) => foldText(t.text).includes(plegada));
  });

  filtrados.sort((a, b) => {
    const empiezaA = foldText(a.entryName).trim().startsWith(plegada) ? 0 : 1;
    const empiezaB = foldText(b.entryName).trim().startsWith(plegada) ? 0 : 1;
    if (empiezaA !== empiezaB) return empiezaA - empiezaB;

    const datosA = a.dataTargets.some((t) =>
      foldText(t.text).trim().startsWith(plegada)
    )
      ? 0
      : 1;
    const datosB = b.dataTargets.some((t) =>
      foldText(t.text).trim().startsWith(plegada)
    )
      ? 0
      : 1;
    if (datosA !== datosB) return datosA - datosB;

    return a.entryName.length - b.entryName.length;
  });

  return filtrados.slice(0, limit);
}
