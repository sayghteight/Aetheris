import {
  GENRES,
  LANGUAGES,
  LENGTHS,
  PANELES_POR_DEFECTO,
  POINTS_OF_VIEW,
  TONES,
  WORK_TYPES,
  WORK_TYPES_UNIVERSO,
  type CategoriaPromptId,
  type GenreId,
  type LanguageId,
  type LengthId,
  type PointOfViewId,
  type ToneId,
  type WorkTypeId,
} from './promptCatalog';
import {
  capituloPorId,
  escenaPorId,
  type ContextoAetheria,
} from './aetheriaContext';
import {
  opcionesPorDefecto,
  seccionCapitulo,
  seccionEntradaBase,
  seccionEscena,
  seccionGuiaPaneles,
  seccionesDeContexto,
  type OpcionesContexto,
} from './aetheriaSections';
import { PANELES_UNIVERSO, type PanelUniverso } from './promptCatalog';

/**
 * El motor que construye el prompt.
 *
 * No hay ninguna inteligencia artificial por medio: el prompt se monta con
 * plantillas. Cada opcion del formulario aporta su propio texto en ingles y
 * el motor se limita a colocarlo en su sitio, omitiendo lo que este vacio.
 *
 * Ademas de las plantillas, el prompt se arma con los datos reales del
 * proyecto abierto: la escena que se continua, con como esta escrita y como
 * termina, y las entidades del mundo que el escritor ha elegido.
 */

// ─── Lo que elige el escritor ─────────────────────────────────────────────────

/** De que tipo de encargo va el prompt. */
export type ModoPrompt = 'existente' | 'nuevo';

export interface PromptFormData {
  /** Que tipo de encargo es: el manuscrito o el universo. */
  categoria: CategoriaPromptId;
  /**
   * Si el encargo trabaja sobre algo que ya existe o crea algo nuevo.
   *
   * En el manuscrito: continuar un texto ya escrito o escribir uno nuevo. En
   * el universo: ampliar una ficha que ya esta o crear una ficha nueva.
   */
  modo: ModoPrompt;
  /** Que tiene que pasar: la informacion del escritor. */
  idea: string;
  /**
   * El punto de partida.
   *
   * Puede ser una escena (`escena:<id>`) o un capitulo entero
   * (`capitulo:<id>`). En el modo nuevo es opcional: sirve para que lo nuevo
   * nazca de algo que ya esta escrito.
   */
  puntoPartida: string;
  /**
   * La ficha del universo que se va a ampliar.
   *
   * Solo se usa en la categoria universo y en el modo existente: es el
   * identificador de una entrada del universo.
   */
  entidadBase: string;
  /** El tipo de entidad que se va a escribir, en la categoria universo. */
  tipoEntidad: string;
  /** La categoria del universo donde va la ficha. */
  categoriaEntidad: string;
  /** Los paneles del worldbuilding que se rellenan, en la categoria universo. */
  paneles: string[];
  /** Los identificadores de las entidades del universo que ha elegido. */
  items: string[];
  workType: WorkTypeId | '';
  genre: GenreId | '';
  /** El genero escrito a mano, cuando se elige "otros". */
  customGenre: string;
  tone: ToneId | '';
  pointOfView: PointOfViewId | '';
  length: LengthId | '';
  language: LanguageId | '';
  /** El idioma escrito a mano, cuando se elige "otros idiomas". */
  customLanguage: string;
  /** Requisitos que anaden el escritor. */
  extraInstructions: string;
}

// ─── Partes fijas del prompt ─────────────────────────────────────────────────

/** Quien escribe. */
const ROL = 'You are an experienced literary fiction writer.';

/** Lo que no puede cambiarse: la continuidad del manuscrito. */
const CONTINUIDAD = [
  'Preserve the established facts, character relationships, character voices and events.',
  'Maintain temporal and spatial coherence with what has already been written.',
  'Do not introduce arbitrary changes to the story, and do not invent information, characters or events that have not been provided.',
].join(' ');

/** Como se escribe. */
const CALIDAD =
  'Use immersive description, natural dialogue, emotional depth and coherent scene development. Avoid clichés, unnecessary repetition, abrupt transitions and predictable solutions.';

/** Como se cierra un prompt sin tipo de trabajo elegido. */
const CIERRE_GENERICO =
  'Begin directly with the text. Do not explain your writing process.';

/** La premisa que se usa cuando no hay tipo de trabajo. */
const PREMISA_GENERICA = 'Work on the following narrative premise:';

/** La premisa de cada modo, cuando el escritor no cambia el tipo de trabajo. */
const PREMISA_POR_MODO: Record<ModoPrompt, string> = {
  existente:
    'Continue the manuscript based on the following narrative premise:',
  nuevo: 'Write the following text based on the following narrative premise:',
};

/** La premisa del universo, cuando el escritor no cambia el tipo de trabajo. */
const PREMISA_UNIVERSO_POR_MODO: Record<ModoPrompt, string> = {
  existente: 'Develop the following lore entry based on the premise:',
  nuevo: 'Create the following lore entry based on the premise:',
};

/** Lo que no puede cambiarse: que el mundo siga siendo el mismo. */
const CONSISTENCIA_MUNDO = [
  'Use the exact names of the entries that are given. Do not rename them, do not merge them and do not split them.',
  'Do not contradict what the world already establishes: the same person, place or object has to behave the same way everywhere.',
  'Leave out any detail that would break a fact that is already written.',
].join(' ');

/** Como se escribe una ficha del mundo. */
const CALIDAD_MUNDO = [
  'Write in prose, the way the manuscript does: concrete details, no list of adjectives and no summary of a character sheet.',
  'Every panel has to say something new: no empty fields, no repeated information and nothing that repeats the short description.',
  'Keep the level of detail of a worldbuilding entry: this is a reference card, not an essay about the entity.',
].join(' ');

/** Como se devuelve la ficha, para que se pueda copiar tal cual. */
const FORMATO_SALIDA = [
  'Write the entry with these headers, in this order, and nothing else:',
  '',
  'NAME: <the name of the entry>',
  'TYPE: <the type of the entry>',
  'CATEGORY: <the category of the entry>',
  'SHORT DESCRIPTION: <one sentence, the one that appears on the card>',
  'ALIASES: <other ways of writing the name, separated by commas, or "none">',
  '',
  'PANEL: <the name of the panel, exactly as it appears in the guide>',
  '<the content of that panel, using exactly the fields the panel has>',
].join('\n');

// ─── Utilidades ──────────────────────────────────────────────────────────────

/** Una seccion del prompt: el titulo en mayusculas y su contenido. */
function seccion(titulo: string, cuerpo: string): string {
  return `${titulo}:\n${cuerpo}`;
}

/** Busca una opcion del catalogo por su identificador. */
function buscar<T extends { id: string }>(
  catalogo: T[],
  id: string | ''
): T | undefined {
  if (!id) return undefined;
  return catalogo.find((opcion) => opcion.id === id);
}

/** El genero, ya sea del catalogo o el que ha escrito el escritor. */
function textoDelGenero(data: PromptFormData): string {
  if (data.genre === 'other') return data.customGenre.trim();
  return buscar(GENRES, data.genre)?.prompt.trim() ?? '';
}

/** El tono, o nada si no se ha elegido. */
function textoDelTono(data: PromptFormData): string {
  return buscar(TONES, data.tone)?.prompt.trim() ?? '';
}

/** El punto de vista, o nada si no se ha elegido. */
function textoDelPuntoDeVista(data: PromptFormData): string {
  return buscar(POINTS_OF_VIEW, data.pointOfView)?.prompt.trim() ?? '';
}

/** La extension, o nada si no se ha elegido. */
function textoDeLaExtension(data: PromptFormData): string {
  return buscar(LENGTHS, data.length)?.prompt.trim() ?? '';
}

/**
 * El idioma de respuesta.
 *
 * El prompt esta en ingles, pero el manuscrito que se pide tiene que estar
 * en el idioma que el escritor ha elegido: por eso la frase se construye en
 * ingles con el nombre del idioma dentro.
 *
 * En una ficha del mundo no hay dialogo: por eso la segunda frase cambia.
 */
function textoDelIdioma(data: PromptFormData, salida: string, conDialogo = true): string {
  const idioma = buscar(LANGUAGES, data.language);
  const nombre =
    idioma?.id === 'other' ? data.customLanguage.trim() : idioma?.name ?? '';

  if (!nombre) return '';

  const cierre = conDialogo
    ? `All narrative prose and dialogue must be written in ${nombre}.`
    : `Everything in it must be written in ${nombre}.`;

  return `Write the ${salida} in ${nombre}. ${cierre}`;
}

/**
 * El punto de partida, partido en su tipo y su identificador.
 *
 * El formato es `escena:<id>` o `capitulo:<id>`: el prefijo dice que es, y el
 * identificador es el del nodo del manuscrito.
 */
export function partesDelPuntoPartida(
  puntoPartida: string
): { tipo: 'escena' | 'capitulo'; id: string } | null {
  const [tipo, ...resto] = puntoPartida.split(':');
  const id = resto.join(':');
  if (!id) return null;
  if (tipo === 'escena') return { tipo: 'escena', id };
  if (tipo === 'capitulo') return { tipo: 'capitulo', id };
  return null;
}

// ─── El motor ─────────────────────────────────────────────────────────────────

/**
 * Monta el prompt con lo que ha elegido el escritor.
 *
 * El texto de la idea se copia tal cual: ni se reescribe ni se resume. Las
 * secciones que no tienen dato no aparecen en el prompt.
 *
 * Cada categoria tiene su propio montage, porque el encargo es distinto: en
 * el manuscrito se escribe una escena y en el universo se escribe una ficha
 * del worldbuilding, con sus paneles.
 */
export function buildPrompt(
  data: PromptFormData,
  contexto?: ContextoAetheria | null,
  opciones?: Partial<OpcionesContexto>
): string {
  return data.categoria === 'universo'
    ? buildPromptUniverso(data, contexto, opciones)
    : buildPromptManuscrito(data, contexto, opciones);
}

/** El prompt del manuscrito: continuar un texto o escribir uno nuevo. */
function buildPromptManuscrito(
  data: PromptFormData,
  contexto?: ContextoAetheria | null,
  opciones?: Partial<OpcionesContexto>
): string {
  const tipo = buscar(WORK_TYPES, data.workType);
  const bloques: string[] = [];

  // La premisa: primero el encuadre y despues, tal cual, lo que ha escrito.
  const premisa = tipo?.premise ?? PREMISA_POR_MODO[data.modo] ?? PREMISA_GENERICA;
  bloques.push(`${ROL} ${premisa}`);

  const idea = data.idea.trim();
  if (idea) bloques.push(idea);

  // La tarea: que hay que hacer y las reglas propias de ese trabajo.
  if (tipo) {
    bloques.push(seccion('TASK', [tipo.task, ...tipo.rules].join(' ')));
  }

  // El contexto real del proyecto: el proyecto, las entidades que ha elegido
  // y el estilo medido del manuscrito.
  if (contexto) {
    const secciones = seccionesDeContexto(contexto, data.items, {
      ...opcionesPorDefecto(),
      ...opciones,
    });
    for (const bloque of secciones) {
      bloques.push(seccion(bloque.titulo, bloque.cuerpo));
    }
  }

  // El punto de partida: la escena que se continua o el capitulo entero.
  if (contexto) {
    const partes = partesDelPuntoPartida(data.puntoPartida);
    if (partes?.tipo === 'escena') {
      const escena = escenaPorId(contexto, partes.id);
      if (escena) {
        const bloque = seccionEscena(escena, {
          ...opcionesPorDefecto(),
          ...opciones,
        });
        if (bloque) {
          bloques.push(
            seccion(
              data.modo === 'existente'
                ? 'THE SCENE TO CONTINUE'
                : 'THE PREVIOUS SCENE (for continuity only)',
              bloque.cuerpo
            )
          );
        }
      }
    } else if (partes?.tipo === 'capitulo') {
      const capitulo = capituloPorId(contexto, partes.id);
      if (capitulo) {
        const bloque = seccionCapitulo(capitulo);
        if (bloque) {
          bloques.push(
            seccion(
              data.modo === 'existente'
                ? 'THE CHAPTER TO CONTINUE'
                : 'THE PREVIOUS CHAPTER (for continuity only)',
              bloque.cuerpo
            )
          );
        }
      }
    }
  }

  // El genero.
  const genero = textoDelGenero(data);
  if (genero) bloques.push(seccion('GENRE', genero));

  // El tono.
  const tono = textoDelTono(data);
  if (tono) bloques.push(seccion('TONE', tono));

  // El punto de vista.
  const puntoDeVista = textoDelPuntoDeVista(data);
  if (puntoDeVista) bloques.push(seccion('POINT OF VIEW', puntoDeVista));

  // La extension.
  const extension = textoDeLaExtension(data);
  if (extension) bloques.push(seccion('LENGTH', extension));

  // El idioma en el que se escribe el manuscrito.
  const idioma = textoDelIdioma(data, tipo?.output ?? 'text');
  if (idioma) bloques.push(seccion('LANGUAGE REQUIREMENT', idioma));

  // La continuidad y la calidad: siempre estan, porque son las reglas del
  // encargo y no dependen de lo que se haya elegido.
  bloques.push(seccion('NARRATIVE CONTINUITY', CONTINUIDAD));
  bloques.push(seccion('WRITING QUALITY', CALIDAD));

  // Lo que el escritor ha pedido de mas.
  const extra = data.extraInstructions.trim();
  if (extra) bloques.push(seccion('ADDITIONAL INSTRUCTIONS', extra));

  // La ultima linea: se dice con que se empieza y que no se explique nada.
  bloques.push(tipo?.closing ?? CIERRE_GENERICO);

  return bloques.join('\n\n');
}

/**
 * El prompt del universo: escribir una ficha del worldbuilding.
 *
 * La diferencia con el del manuscrito es que aqui no basta con escribir
 * texto: hay que decir **que panel** se usa y **como se rellena**, para que lo
 * que devuelve la otra IA se pueda copiar dentro de la ficha tal cual.
 */
function buildPromptUniverso(
  data: PromptFormData,
  contexto?: ContextoAetheria | null,
  opciones?: Partial<OpcionesContexto>
): string {
  const tipo = buscar(WORK_TYPES_UNIVERSO, data.workType);
  const bloques: string[] = [];
  const ajustes = { ...opcionesPorDefecto(), ...opciones };

  // La premisa: primero el encuadre y despues, tal cual, lo que ha escrito.
  const premisa = tipo?.premise ?? PREMISA_UNIVERSO_POR_MODO[data.modo];
  bloques.push(`${ROL} ${premisa}`);

  const idea = data.idea.trim();
  if (idea) bloques.push(idea);

  // La tarea: que hay que hacer y las reglas propias de ese trabajo.
  if (tipo) {
    bloques.push(seccion('TASK', [tipo.task, ...tipo.rules].join(' ')));
  }

  // El contexto real del proyecto: el proyecto, las entidades que ha elegido
  // y el estilo medido del manuscrito.
  if (contexto) {
    const secciones = seccionesDeContexto(contexto, data.items, ajustes);
    for (const bloque of secciones) {
      bloques.push(seccion(bloque.titulo, bloque.cuerpo));
    }

    // La ficha que se va a ampliar: para que no la contradiga ni la repita.
    if (data.modo === 'existente' && data.entidadBase) {
      const entidad = contexto.entities.find((e) => e.id === data.entidadBase);
      if (entidad) {
        const bloque = seccionEntradaBase(entidad);
        bloques.push(seccion(bloque.titulo, bloque.cuerpo));
      }
    }
  }

  // El genero y el tono, si el escritor los ha elegido: son parte de como
  // tiene que sonar la ficha, asi que van antes de la guia.
  const genero = textoDelGenero(data);
  if (genero) bloques.push(seccion('GENRE', genero));
  const tono = textoDelTono(data);
  if (tono) bloques.push(seccion('TONE', tono));

  // La guia de paneles: que panel usar y con que campos.
  // Se respeta el orden en el que el escritor los ha marcado.
  const paneles = data.paneles
    .map((id) => PANELES_UNIVERSO.find((panel) => panel.id === id))
    .filter((panel): panel is PanelUniverso => Boolean(panel));
  const guia = seccionGuiaPaneles(paneles, ajustes.etiquetaPaneles);
  if (guia) bloques.push(seccion(guia.titulo, guia.cuerpo));

  // La cabecera de la ficha: que tipo tiene y donde va.
  const cabecera = seccionCabeceraEntrada(data, contexto);
  if (cabecera) bloques.push(seccion(cabecera.titulo, cabecera.cuerpo));

  // Como se devuelve: para que se pueda copiar dentro de la ficha.
  bloques.push(seccion('OUTPUT FORMAT', FORMATO_SALIDA));

  // El idioma en el que se escribe la ficha.
  const idioma = textoDelIdioma(data, tipo?.output ?? 'lore entry', false);
  if (idioma) bloques.push(seccion('LANGUAGE REQUIREMENT', idioma));

  // Las reglas del encargo: siempre estan, porque no dependen de lo elegido.
  bloques.push(seccion('WORLD CONSISTENCY', CONSISTENCIA_MUNDO));
  bloques.push(seccion('LORE QUALITY', CALIDAD_MUNDO));

  // Lo que el escritor ha pedido de mas.
  const extra = data.extraInstructions.trim();
  if (extra) bloques.push(seccion('ADDITIONAL INSTRUCTIONS', extra));

  // La ultima linea: se dice con que se empieza y que no se explique nada.
  bloques.push(tipo?.closing ?? CIERRE_GENERICO);

  return bloques.join('\n\n');
}

/**
 * La cabecera de la ficha: el tipo, la categoria y como se rellenan.
 *
 * Los nombres se dan tal y como estan en el proyecto, porque el escritor tiene
 * que elegir exactamente esos al crear la ficha. El tipo va en ingles, que es
 * como va escrito el prompt, y con el nombre del escritor entre parentesis.
 */
function seccionCabeceraEntrada(
  data: PromptFormData,
  contexto?: ContextoAetheria | null
): { titulo: string; cuerpo: string } | null {
  const tipo = contexto?.entryTypes.find((t) => t.id === data.tipoEntidad);
  const categoria = contexto?.categories.find((c) => c.id === data.categoriaEntidad);

  if (!tipo && !categoria) return null;

  const lineas: string[] = [];
  lineas.push('Fill the header of the entry with these values:');
  if (tipo) {
    const nombre =
      tipo.nameEs && tipo.nameEs !== tipo.nameEn
        ? `${tipo.nameEn} ("${tipo.nameEs}")`
        : tipo.nameEn;
    lineas.push(`Type: ${nombre}`);
  }
  if (categoria) lineas.push(`Category: ${categoria.name}`);
  lineas.push(
    'Short description: one sentence, no longer than 25 words, saying who or what this is and what makes it matter.'
  );
  lineas.push(
    'Aliases: other ways of writing the name, separated by commas. Write "none" if there are none.'
  );

  return { titulo: 'THE ENTRY HEADER', cuerpo: lineas.join('\n') };
}

/**
 * El formulario vacio, con los valores por defecto.
 *
 * El tipo de trabajo que se pone por defecto es el del modo: en el modo
 * existente se continua una escena y en el nuevo se escribe una. En el
 * universo se crea una ficha, y los paneles que se proponen son los basicos.
 */
export function emptyForm(
  language: string,
  categoria: CategoriaPromptId = 'manuscrito',
  modo?: ModoPrompt
): PromptFormData {
  // El universo empieza por crear una ficha; el manuscrito, por continuarla.
  const modoElegido: ModoPrompt =
    modo ?? (categoria === 'universo' ? 'nuevo' : 'existente');

  const workType: WorkTypeId =
    categoria === 'universo'
      ? modoElegido === 'existente'
        ? 'develop-entity'
        : 'create-entity'
      : modoElegido === 'existente'
        ? 'continue-scene'
        : 'create-scene';

  return {
    categoria,
    modo: modoElegido,
    idea: '',
    puntoPartida: '',
    entidadBase: '',
    tipoEntidad: '',
    categoriaEntidad: '',
    paneles: [...PANELES_POR_DEFECTO],
    items: [],
    workType,
    genre: '',
    customGenre: '',
    tone: '',
    pointOfView: '',
    length: 'medium',
    language: language === 'en' ? 'en' : 'es',
    customLanguage: '',
    extraInstructions: '',
  };
}

/**
 * Si el formulario tiene lo minimo para construir un prompt.
 *
 * La idea es lo unico imprescindible: sin ella no hay nada que escribir.
 */
export function canBuild(form: PromptFormData): boolean {
  return form.idea.trim().length > 0;
}
