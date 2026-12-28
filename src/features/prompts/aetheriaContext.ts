/**
 * El contexto real de Aetheria.
 *
 * Aqui se traduce lo que hay guardado en el proyecto a algo que un generador
 * de prompts pueda usar: que personajes existen, como esta escrita la novela
 * y que se ha escrito ya.
 *
 * No hay ninguna inteligencia artificial por medio. Todo lo que hay es
 * determinista: se leen las tablas, se ordenan por los campos que ya tienen
 * (tipo, orden) y se cuentan palabras y frases con las mismas reglas que usa
 * el backend. Lo unico que se decide con reglas es que datos merece la pena
 * scoopar para que aparezcan en el prompt.
 *
 * Los datos entran con la forma de las tablas del proyecto (`Fila*`), que es
 * la misma tanto si vienen de la base de datos como si vienen de un volcado.
 * Asi el motor se puede probar sin tener la aplicacion delante.
 */

// ─── La forma de las tablas ───────────────────────────────────────────────────

/** Una categoria del universo. */
export interface FilaCategoria {
  id: string;
  name: string;
  description: string | null;
  sort_order: number;
}

/** Un tipo de entidad: como se llama y si se busca en el texto. */
export interface FilaTipoEntrada {
  id: string;
  name_es: string;
  name_en: string;
  detect_mentions: boolean;
}

/** Una entrada del universo. */
export interface FilaEntrada {
  id: string;
  category_id: string;
  entry_type: string;
  name: string;
  brief_description: string | null;
  is_featured: number;
  /** Lista JSON de etiquetas. */
  tags: string | null;
  /** Lista JSON de otras formas de escribir el nombre. */
  aliases: string | null;
}

/** Un bloque de una ficha del universo. */
export interface FilaBloque {
  id: string;
  entry_id: string;
  block_order: number;
  block_type: string;
  /** El contenido del bloque, en JSON. */
  content: string;
  title: string | null;
}

/** Una relacion entre dos entradas del universo. */
export interface FilaRelacion {
  id: string;
  source_entry_id: string;
  target_entry_id: string;
  relation_type: string;
  description: string | null;
}

/** Un nodo del manuscrito: un capitulo o una escena. */
export interface FilaNodo {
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

/** El texto plano de una escena. */
export interface FilaEscena {
  node_id: string;
  plain_text: string;
}

/** Los datos del proyecto: titulo, autor, genero y sinopsis. */
export interface FilaMetadatos {
  title: string;
  author: string | null;
  genre: string | null;
  synopsis: string | null;
}

/** El informe de estilo, tal y como lo calcula el backend. */
export interface InformeEstilo {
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

// ─── Los datos, tal y como llegan ────────────────────────────────────────────

/** Todo lo que se lee del proyecto para construir el prompt. */
export interface DatosCrudos {
  metadatos: FilaMetadatos | null;
  categorias: FilaCategoria[];
  tiposEntrada: FilaTipoEntrada[];
  entradas: FilaEntrada[];
  bloques: FilaBloque[];
  relaciones: FilaRelacion[];
  nodos: FilaNodo[];
  escenas: FilaEscena[];
  /**
   * Las entidades que se nombran en cada escena.
   *
   * La clave es el identificador de la escena y el valor, los nombres de las
   * entidades que aparecen en ella.
   */
  apariciones: Record<string, string[]>;
  estilo: InformeEstilo | null;
}

/** Un contexto vacio: el que se usa cuando no hay proyecto abierto. */
export function datosVacios(): DatosCrudos {
  return {
    metadatos: null,
    categorias: [],
    tiposEntrada: [],
    entradas: [],
    bloques: [],
    relaciones: [],
    nodos: [],
    escenas: [],
    apariciones: {},
    estilo: null,
  };
}

// ─── El contexto ya ordenado ─────────────────────────────────────────────────

/** Una entidad del universo, con lo que se sabe de ella. */
export interface EntidadAetheria {
  id: string;
  name: string;
  /** El identificador del tipo: 'character', 'location'... */
  type: string;
  /** El nombre del tipo, en ingles, para el prompt. */
  typeLabel: string;
  /** La categoria a la que pertenece. */
  category: string;
  /** La descripcion corta de la ficha. */
  description: string;
  /** Otras formas de escribir el nombre. */
  aliases: string[];
  /** Las etiquetas de la ficha. */
  tags: string[];
  /** Los detalles sacados de los bloques de la ficha. */
  facts: string[];
  /** Las relaciones con otras entidades, en texto. */
  relations: string[];
}

/**
 * Como esta escrita una escena, en numeros.
 *
 * Se cuenta con las mismas reglas que usa el backend en su analisis de
 * estilo: una frase termina en punto, exclamacion, interrogacion o puntos
 * suspensivos.
 *
 * Aqui no va el porcentaje de dialogo: el backend lo calcula por rayos (una
 * linea que empieza por comillas o por raya), pero el texto plano de una
 * escena no siempre conserva los saltos de parrafo. Cuando no los conserva, el
 * numero sale o a cero o a cien por cien y no dice nada. El porcentaje del
 * manuscrito entero, ese si, viene del informe de estilo del backend.
 */
export interface ResumenEscena {
  /** Numero de frases. */
  sentences: number;
  /** Palabras por frase, de media. */
  averageSentenceLength: number;
  /** Los nombres de las entidades que se nombran en la escena. */
  characters: string[];
}

/** Una escena del manuscrito. */
export interface EscenaAetheria {
  id: string;
  title: string;
  /** El capitulo al que pertenece. */
  chapter: string;
  status: string;
  synopsis: string;
  writingGoals: string;
  authorNotes: string;
  /** Numero de palabras del texto. */
  words: number;
  /** El texto plano de la escena. */
  text: string;
  /** Como esta escrita, en numeros. */
  summary: ResumenEscena;
}

/** Un capitulo del manuscrito. */
export interface CapituloAetheria {
  id: string;
  title: string;
  status: string;
  synopsis: string;
  writingGoals: string;
  authorNotes: string;
  scenes: EscenaAetheria[];
}

/** Una categoria del universo, tal y como la usa el editor. */
export interface CategoriaUniverso {
  id: string;
  name: string;
}

/** Un tipo de entidad, con su nombre en los dos idiomas. */
export interface TipoEntradaUniverso {
  id: string;
  /** El nombre en el idioma del escritor. */
  nameEs: string;
  /** El nombre en ingles, que es el que va en el prompt. */
  nameEn: string;
}

/** Todo el contexto de un proyecto, ya ordenado y limpio. */
export interface ContextoAetheria {
  project: FilaMetadatos | null;
  entities: EntidadAetheria[];
  chapters: CapituloAetheria[];
  style: InformeEstilo | null;
  /** Las categorias del universo: donde se mete una ficha. */
  categories: CategoriaUniverso[];
  /** Los tipos de entidad: que clase de cosa es una ficha. */
  entryTypes: TipoEntradaUniverso[];
  /** Cuantas escenas tienen texto. */
  writtenScenes: number;
  /** Cuantas palabras tiene el manuscrito, contadas aqui. */
  totalWords: number;
}

// ─── Utilidades de texto ─────────────────────────────────────────────────────

/**
 * Quita las etiquetas del HTML y deja solo el texto.
 *
 * Es una simplificacion a proposito: para el prompt solo hace falta el
 * texto legible, y asi no hace falta un DOM en el motor.
 */
export function textoDeHtml(html: string): string {
  if (!html) return '';
  return html
    .replace(/<\s*br\s*\/?\s*>/gi, ' ')
    .replace(/<\/\s*(p|div|h[1-6]|li|blockquote|pre|tr|td|th)\s*>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Cuenta palabras de un texto. */
export function contarPalabras(texto: string): number {
  const limpio = texto.trim();
  if (!limpio) return 0;
  return limpio.split(/\s+/).length;
}

/**
 * Cuenta las frases de un texto.
 *
 * Una frase termina en punto, exclamacion, interrogacion o puntos
 * suspensivos, y solo cuenta si lo que viene despues es un espacio o se
 * acaba el texto. Es la misma regla que usa el backend en su analisis de
 * estilo.
 */
export function contarFrases(texto: string): number {
  let total = 0;
  const caracteres = [...texto];

  for (let i = 0; i < caracteres.length; i++) {
    if (!'.!?…'.includes(caracteres[i])) continue;

    const siguiente = caracteres[i + 1];
    if (siguiente === undefined || /\s/.test(siguiente)) total += 1;
  }

  return total;
}

/**
 * Un texto reducido a lo comparable.
 *
 * Sirve para saber si dos textos dicen lo mismo: sin tildes, en minusculas y
 * sin espacios de mas. Es como se comparan las palabras en el analisis de
 * estilo del backend.
 */
export function normalizarTexto(texto: string): string {
  return texto
    .toLowerCase()
    .replace(/[áàäâ]/g, 'a')
    .replace(/[éèëê]/g, 'e')
    .replace(/[íìïî]/g, 'i')
    .replace(/[óòöô]/g, 'o')
    .replace(/[úùüû]/g, 'u')
    .replace(/ñ/g, 'n')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Lee una lista guardada como JSON. Si no es una lista, devuelve vacio. */
function leerLista(crudo: string | null): string[] {
  if (!crudo) return [];
  try {
    const datos = JSON.parse(crudo);
    if (Array.isArray(datos)) {
      return datos.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
    }
  } catch {
    // Los proyectos antiguos guardaban las etiquetas separadas por comas.
    return crudo
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
  }
  return [];
}

/** El contenido de un bloque, ya parseado. */
function contenidoDelBloque(bloque: FilaBloque): Record<string, unknown> {
  try {
    const datos = JSON.parse(bloque.content);
    return (datos ?? {}) as Record<string, unknown>;
  } catch {
    return {};
  }
}

// ─── Los hechos de una ficha ─────────────────────────────────────────────────

/**
 * Los detalles de una ficha, en texto.
 *
 * Cada tipo de bloque guarda la informacion de una manera distinta, asi que
 * se lee segun el tipo y se convierte en lineas de texto. Los bloques que no
 * aportan informacion para escribir (imagenes, galerias, separadores) se
 * dejan fuera: en el prompt no Zaburren.
 */
export function hechosDeBloque(bloque: FilaBloque): string[] {
  const contenido = contenidoDelBloque(bloque);
  const lineas: string[] = [];

  switch (bloque.block_type) {
    case 'rich-text': {
      const texto = textoDeHtml(String(contenido.html ?? ''));
      if (texto) lineas.push(texto);
      break;
    }
    case 'key-info': {
      const campos = Array.isArray(contenido.fields) ? contenido.fields : [];
      for (const campo of campos) {
        const datos = campo as { label?: unknown; value?: unknown };
        const etiqueta = String(datos.label ?? '').trim();
        const valor = String(datos.value ?? '').trim();
        if (etiqueta && valor) lineas.push(`${etiqueta}: ${valor}`);
        else if (valor) lineas.push(valor);
      }
      break;
    }
    case 'quote': {
      const citas = Array.isArray(contenido.items) ? contenido.items : [];
      for (const cita of citas) {
        const datos = cita as { text?: unknown; attribution?: unknown; source?: unknown };
        const texto = String(datos.text ?? '').trim();
        if (!texto) continue;
        const autor = String(datos.attribution ?? '').trim();
        const origen = String(datos.source ?? '').trim();
        const referencia = [autor, origen].filter(Boolean).join(', ');
        lineas.push(referencia ? `"${texto}" - ${referencia}` : `"${texto}"`);
      }
      break;
    }
    case 'list': {
      const items = Array.isArray(contenido.items) ? contenido.items : [];
      for (const item of items) {
        const datos = item as { text?: unknown };
        const texto = String(datos.text ?? '').trim();
        if (texto) lineas.push(texto);
      }
      break;
    }
    case 'table': {
      const cabeceras = Array.isArray(contenido.headers) ? contenido.headers : [];
      const filas = Array.isArray(contenido.rows) ? contenido.rows : [];
      for (const fila of filas) {
        if (!Array.isArray(fila)) continue;
        const celdas = fila.map((celda, indice) => {
          const texto = String(celda ?? '').trim();
          const cabecera = String(cabeceras[indice] ?? '').trim();
          return cabecera ? `${cabecera}: ${texto}` : texto;
        });
        const linea = celdas.filter(Boolean).join(' | ');
        if (linea) lineas.push(linea);
      }
      break;
    }
    case 'arc': {
      const beats = Array.isArray(contenido.beats) ? contenido.beats : [];
      for (const beat of beats) {
        const datos = beat as { title?: unknown; note?: unknown; direction?: unknown };
        const titulo = String(datos.title ?? '').trim();
        if (!titulo) continue;
        const nota = String(datos.note ?? '').trim();
        const direccion = String(datos.direction ?? '').trim();
        const flecha = direccion === 'up' ? 'rising' : direccion === 'down' ? 'falling' : 'flat';
        lineas.push(nota ? `${titulo} (${flecha}): ${nota}` : `${titulo} (${flecha})`);
      }
      break;
    }
    case 'related-links': {
      const enlaces = Array.isArray(contenido.links) ? contenido.links : [];
      for (const enlace of enlaces) {
        const datos = enlace as { label?: unknown; url?: unknown };
        const etiqueta = String(datos.label ?? '').trim();
        const url = String(datos.url ?? '').trim();
        if (etiqueta) lineas.push(url ? `${etiqueta} (${url})` : etiqueta);
      }
      break;
    }
    default:
      break;
  }

  return lineas;
}

// ─── La construccion del contexto ────────────────────────────────────────────

/**
 * Construye el contexto a partir de las filas del proyecto.
 *
 * El orden de las cosas es el del propio proyecto: los nodos por su
 * `sort_order`, las entradas por su tipo. Asi el prompt sale siempre igual
 * para los mismos datos.
 */
export function construirContexto(datos: DatosCrudos): ContextoAetheria {
  const nombreCategoria = new Map(datos.categorias.map((c) => [c.id, c.name]));
  const nombreTipo = new Map(datos.tiposEntrada.map((t) => [t.id, t.name_en || t.name_es]));
  const nombreEntrada = new Map(datos.entradas.map((e) => [e.id, e.name]));

  // ─── El universo ───────────────────────────────────────────────────────────

  const bloquesPorEntrada = new Map<string, FilaBloque[]>();
  for (const bloque of datos.bloques) {
    const lista = bloquesPorEntrada.get(bloque.entry_id) ?? [];
    lista.push(bloque);
    bloquesPorEntrada.set(bloque.entry_id, lista);
  }

  const relacionesPorEntrada = new Map<string, string[]>();
  for (const relacion of datos.relaciones) {
    const origen = nombreEntrada.get(relacion.source_entry_id) ?? relacion.source_entry_id;
    const destino = nombreEntrada.get(relacion.target_entry_id) ?? relacion.target_entry_id;
    const detalle = relacion.description?.trim();
    const texto = detalle
      ? `${origen} --${relacion.relation_type}--> ${destino}: ${detalle}`
      : `${origen} --${relacion.relation_type}--> ${destino}`;

    const listaOrigen = relacionesPorEntrada.get(relacion.source_entry_id) ?? [];
    listaOrigen.push(texto);
    relacionesPorEntrada.set(relacion.source_entry_id, listaOrigen);
  }

  const entidades: EntidadAetheria[] = datos.entradas.map((entrada) => {
    const bloques = (bloquesPorEntrada.get(entrada.id) ?? []).sort(
      (a, b) => a.block_order - b.block_order
    );

    let descripcion = textoDeHtml(entrada.brief_description ?? '');
    const descripcionNormalizada = normalizarTexto(descripcion);

    const facts: string[] = [];
    for (const bloque of bloques) {
      const titulo = bloque.title?.trim();
      const lineas = hechosDeBloque(bloque);
      if (!lineas.length) continue;

      const texto = lineas.join(' ');
      const normalizado = normalizarTexto(texto);

      // Muchos autores pegan la descripcion corta en el primer bloque de la
      // ficha. Si el bloque dice lo mismo, se dice una sola vez: en el prompt
      // no hace falta repetir el mismo parrafo dos veces.
      if (descripcionNormalizada && normalizado === descripcionNormalizada) {
        continue;
      }
      // Y si el bloque empieza por la descripcion y sigue con mas cosas, se
      // queda el bloque entero y se retira la descripcion.
      if (descripcionNormalizada && normalizado.startsWith(descripcionNormalizada)) {
        descripcion = '';
      }

      facts.push(titulo ? `${titulo}: ${texto}` : texto);
    }

    return {
      id: entrada.id,
      name: entrada.name,
      type: entrada.entry_type,
      typeLabel: nombreTipo.get(entrada.entry_type) ?? entrada.entry_type,
      category: nombreCategoria.get(entrada.category_id) ?? '',
      description: descripcion,
      aliases: leerLista(entrada.aliases),
      tags: leerLista(entrada.tags),
      facts,
      relations: relacionesPorEntrada.get(entrada.id) ?? [],
    };
  });

  // ─── El manuscrito ─────────────────────────────────────────────────────────

  const textoPorEscena = new Map(datos.escenas.map((e) => [e.node_id, e.plain_text ?? '']));

  const nodosPorId = new Map(datos.nodos.map((n) => [n.id, n]));
  const capitulos: CapituloAetheria[] = [];
  const escenasSueltas: EscenaAetheria[] = [];

  const construirEscena = (nodo: FilaNodo, capitulo: string): EscenaAetheria => {
    const texto = textoPorEscena.get(nodo.id) ?? '';
    const palabras = contarPalabras(texto);
    const frases = contarFrases(texto);

    return {
      id: nodo.id,
      title: nodo.title,
      chapter: capitulo,
      status: nodo.status,
      synopsis: textoDeHtml(nodo.synopsis ?? ''),
      writingGoals: textoDeHtml(nodo.writing_goals ?? ''),
      authorNotes: textoDeHtml(nodo.author_notes ?? ''),
      words: palabras,
      text: texto,
      summary: {
        sentences: frases,
        averageSentenceLength: frases > 0 ? palabras / frases : 0,
        characters: datos.apariciones[nodo.id] ?? [],
      },
    };
  };

  const nodosOrdenados = [...datos.nodos].sort((a, b) => {
    if (a.type !== b.type) return a.type === 'chapter' ? -1 : 1;
    return a.sort_order - b.sort_order;
  });

  for (const nodo of nodosOrdenados) {
    if (nodo.type === 'chapter') {
      capitulos.push({
        id: nodo.id,
        title: nodo.title,
        status: nodo.status,
        synopsis: textoDeHtml(nodo.synopsis ?? ''),
        writingGoals: textoDeHtml(nodo.writing_goals ?? ''),
        authorNotes: textoDeHtml(nodo.author_notes ?? ''),
        scenes: [],
      });
    } else if (nodo.type === 'scene') {
      const padre = nodo.parent_id ? nodosPorId.get(nodo.parent_id) : undefined;
      const capituloPadre = capitulos.find((c) => c.id === nodo.parent_id);
      const nombreCapitulo = capituloPadre?.title ?? padre?.title ?? '';
      const escena = construirEscena(nodo, nombreCapitulo);

      if (capituloPadre) {
        capituloPadre.scenes.push(escena);
      } else {
        // Una escena sin capitulo: en los proyectos antiguos todavia hay
        // escenas colgadas de una parte o de una carpeta.
        escenasSueltas.push(escena);
      }
    }
  }

  // Las escenas sueltas se meten en un capitulo propio, para que no se pierdan.
  if (escenasSueltas.length) {
    capitulos.push({
      id: '__sueltas__',
      title: '',
      status: 'draft',
      synopsis: '',
      writingGoals: '',
      authorNotes: '',
      scenes: escenasSueltas,
    });
  }

  const writtenScenes = capitulos.reduce(
    (total, capitulo) => total + capitulo.scenes.filter((e) => e.words > 0).length,
    0
  );
  const totalWords = capitulos.reduce(
    (total, capitulo) => total + capitulo.scenes.reduce((suma, e) => suma + e.words, 0),
    0
  );

  return {
    project: datos.metadatos,
    entities: entidades,
    chapters: capitulos,
    style: datos.estilo,
    categories: datos.categorias.map((categoria) => ({
      id: categoria.id,
      name: categoria.name,
    })),
    entryTypes: datos.tiposEntrada.map((tipo) => ({
      id: tipo.id,
      nameEs: tipo.name_es,
      nameEn: tipo.name_en || tipo.name_es,
    })),
    writtenScenes,
    totalWords,
  };
}

// ─── Buscar cosas ────────────────────────────────────────────────────────────

/** Todas las escenas del manuscrito, en orden. */
export function todasLasEscenas(contexto: ContextoAetheria): EscenaAetheria[] {
  return contexto.chapters.flatMap((capitulo) => capitulo.scenes);
}

/** Una escena por su identificador. */
export function escenaPorId(
  contexto: ContextoAetheria,
  id: string
): EscenaAetheria | undefined {
  return todasLasEscenas(contexto).find((escena) => escena.id === id);
}

/** Un capitulo por su identificador. */
export function capituloPorId(
  contexto: ContextoAetheria,
  id: string
): CapituloAetheria | undefined {
  return contexto.chapters.find((capitulo) => capitulo.id === id);
}
