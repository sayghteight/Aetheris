/**
 * Las secciones del prompt de Aetheria.
 *
 * El prompt generico de antes decia "preserva la continuidad" sin mas. Estas
 * secciones dicen exactamente que hay que preservar: la escena que se
 * continua, con como esta escrita y como termina, y las entidades del mundo
 * que el escritor ha elegido.
 *
 * Todo lo que sale de aqui sale de los datos del proyecto y de reglas fijas.
 * No hay inteligencia artificial por medio en ningun paso.
 */

import type {
  CapituloAetheria,
  ContextoAetheria,
  EntidadAetheria,
  EscenaAetheria,
} from './aetheriaContext';
import type { PanelUniverso } from './promptCatalog';

/** Que secciones del contexto se meten en el prompt. */
export interface OpcionesContexto {
  /** El analisis de estilo medido del manuscrito. */
  estilo: boolean;
  /**
   * Cuantos caracteres del final de la escena se meten.
   *
   * Sirve para que la IA sepa como termina el texto exacto, sin llevar la
   * escena entera delante.
   */
  caracteresDelFinal: number;
  /** Tope de caracteres por seccion. */
  maximoPorSeccion: number;
  /**
   * El nombre de cada panel del worldbuilding en el idioma del escritor.
   *
   * La guia de paneles los nombra en ingles, que es como va escrito el
   * prompt, y añade el nombre que ve el escritor para que las dos cosas se
   * reconozcan.
   */
  etiquetaPaneles: Record<string, string>;
}

/** Las opciones por defecto: todo incluido, con un contenido medido. */
export function opcionesPorDefecto(): OpcionesContexto {
  return {
    estilo: true,
    caracteresDelFinal: 1400,
    maximoPorSeccion: 30000,
    etiquetaPaneles: {},
  };
}

/** Una seccion del prompt: el titulo y su contenido. */
export interface SeccionPrompt {
  titulo: string;
  cuerpo: string;
}

/**
 * Recorta un texto largo.
 *
 * Un prompt sin limite no sirve de nada: se corta por el final de una linea,
 * para que no queden frases a medias, y se avisa de lo que se ha quitado.
 */
export function recortar(texto: string, maximo: number): string {
  if (texto.length <= maximo) return texto;

  const cortado = texto.slice(0, maximo);
  const ultimoSalto = cortado.lastIndexOf('\n');
  const base = ultimoSalto > maximo * 0.5 ? cortado.slice(0, ultimoSalto) : cortado;

  return `${base.trimEnd()}\n[truncated: ${texto.length - base.length} more characters were left out]`;
}

/**
 * El final de un texto.
 *
 * Se corta por lineas, no por caracteres: asi el prompt acaba donde acaba
 * el texto, que es justo lo que necesita la otra IA para continuar. Si la
 * ultima linea no cabe entera, se recorta.
 */
export function finalPorLineas(texto: string, maximo: number): string {
  if (texto.length <= maximo) return texto.trim();

  const lineas = texto.split('\n').filter((linea) => linea.trim().length > 0);
  const elegidas: string[] = [];
  let total = 0;

  for (let indice = lineas.length - 1; indice >= 0; indice--) {
    const linea = lineas[indice];
    const coste = linea.length + 1;

    if (total + coste > maximo) {
      // La linea no cabe. Si no se ha cogido ninguna, se recorta esa linea.
      if (!elegidas.length) return linea.slice(-maximo).trim();
      break;
    }

    elegidas.unshift(linea);
    total += coste;
  }

  return elegidas.join('\n').trim();
}

// ─── El proyecto ─────────────────────────────────────────────────────────────

/** Los datos del proyecto: de que novela estamos hablando. */
export function seccionProyecto(contexto: ContextoAetheria): SeccionPrompt | null {
  const proyecto = contexto.project;
  if (!proyecto) return null;

  const lineas: string[] = [];
  lineas.push(`Title: ${proyecto.title}`);
  if (proyecto.author?.trim()) lineas.push(`Author: ${proyecto.author.trim()}`);
  if (proyecto.genre?.trim()) lineas.push(`Genre: ${proyecto.genre.trim()}`);
  if (proyecto.synopsis?.trim()) {
    lineas.push(`Synopsis: ${proyecto.synopsis.trim()}`);
  }

  return {
    titulo: 'PROJECT',
    cuerpo: lineas.join('\n'),
  };
}

// ─── El universo ─────────────────────────────────────────────────────────────

/** Como se llama en plural el tipo de una entidad. */
function pluralDe(tipo: string): string {
  const lower = tipo.toLowerCase();
  if (lower.endsWith('s')) return tipo;
  if (lower.endsWith('y')) return `${tipo.slice(0, -1)}ies`;
  return `${tipo}s`;
}

/** La linea de una entidad: su descripcion y sus hechos. */
function lineaDeEntidad(entidad: EntidadAetheria): string[] {
  const lineas: string[] = [];

  if (entidad.description) {
    lineas.push(`- ${entidad.name}: ${entidad.description}`);
  } else {
    lineas.push(`- ${entidad.name}`);
  }

  if (entidad.aliases.length) {
    lineas.push(`  Also known as: ${entidad.aliases.join(', ')}`);
  }
  if (entidad.tags.length) {
    lineas.push(`  Tags: ${entidad.tags.join(', ')}`);
  }
  for (const hecho of entidad.facts) {
    lineas.push(`  ${hecho}`);
  }
  for (const relacion of entidad.relations) {
    lineas.push(`  Relation: ${relacion}`);
  }

  return lineas;
}

/**
 * El universo: solo las entidades que el escritor ha elegido.
 *
 * Va agrupado por tipo y, dentro de cada tipo, en el orden del proyecto. Se
 * dice explicitamente que use los nombres tal cual, porque de ahi sale
 * justamente el peligro: que la IA se invente un personaje que ya existe con
 * otro nombre.
 */
export function seccionUniverso(
  contexto: ContextoAetheria,
  elegidos: string[]
): SeccionPrompt | null {
  const seleccionadas = contexto.entities.filter((entidad) => elegidos.includes(entidad.id));
  if (!seleccionadas.length) return null;

  const porTipo = new Map<string, EntidadAetheria[]>();
  for (const entidad of seleccionadas) {
    const lista = porTipo.get(entidad.typeLabel) ?? [];
    lista.push(entidad);
    porTipo.set(entidad.typeLabel, lista);
  }

  const lineas: string[] = [];
  lineas.push(
    'These entries exist in this world. Use their exact names and keep their established traits.'
  );
  lineas.push('Do not invent new entries that are not listed here.');
  lineas.push('');

  for (const [tipo, entidades] of porTipo) {
    lineas.push(`${pluralDe(tipo).toUpperCase()} (${entidades.length}):`);
    for (const entidad of entidades) {
      lineas.push(...lineaDeEntidad(entidad));
    }
    lineas.push('');
  }

  return {
    titulo: 'WORLD BIBLE (the entries selected for this prompt)',
    cuerpo: lineas.join('\n').trimEnd(),
  };
}

// ─── Los paneles del worldbuilding ─────────────────────────────────────────────

/**
 * La guia de paneles: que panel hay, como se llama y que se escribe en el.
 *
 * Es la parte que hace que lo que devuelve la otra IA se pueda copiar dentro
 * de la ficha sin reacondicionarlo: la IA sabe de antemano como se llama cada
 * panel, que campos tiene y que se escribe en el.
 *
 * El nombre del panel va en ingles, que es como va escrito el prompt, y
 * detras entre parentesis el nombre que ve el escritor en la app, para que
 * las dos cosas se reconozcan.
 */
export function seccionGuiaPaneles(
  paneles: PanelUniverso[],
  etiquetas: Record<string, string> = {}
): SeccionPrompt | null {
  if (!paneles.length) return null;

  const lineas: string[] = [];
  lineas.push(
    'The worldbuilding of this novel is made of panels. These are the panels to write, in this order. Write every part of the output under the panel it belongs to, and fill it with exactly the fields the panel has.'
  );
  lineas.push('');

  for (const panel of paneles) {
    const local = etiquetas[panel.id];
    const nombre = local && local !== panel.nombre ? `${panel.nombre} ("${local}")` : panel.nombre;
    lineas.push(nombre);
    lineas.push(`  What goes here: ${panel.que}`);
    if (panel.campos.length) {
      lineas.push(`  Fields: ${panel.campos.join(', ')}.`);
    }
    if (panel.ejemplo) {
      lineas.push(`  Example: ${panel.ejemplo}`);
    }
    lineas.push('');
  }

  lineas.push('Do not write any panel that is not listed here.');
  lineas.push(
    'When a panel has no content, leave it out instead of writing an empty one.'
  );

  return {
    titulo: 'WHERE TO PUT EACH PIECE',
    cuerpo: lineas.join('\n').trimEnd(),
  };
}

/**
 * La ficha que se va a ampliar: lo que hay escrito de ella ahora mismo.
 *
 * Solo se usa cuando el encargo es desarrollar una entrada que ya existe: la
 * otra IA tiene que ver lo que ya hay para no contradecirlo ni reescribirlo.
 */
export function seccionEntradaBase(entidad: EntidadAetheria): SeccionPrompt {
  const lineas: string[] = [];
  lineas.push('This is the entry as it stands now. Keep what is written and add what the premise asks for.');
  lineas.push('');

  lineas.push(`Name: ${entidad.name}`);
  lineas.push(`Type: ${entidad.typeLabel}`);
  if (entidad.category) lineas.push(`Category: ${entidad.category}`);
  if (entidad.description) lineas.push(`Short description: ${entidad.description}`);
  if (entidad.aliases.length) lineas.push(`Also known as: ${entidad.aliases.join(', ')}`);
  if (entidad.tags.length) lineas.push(`Tags: ${entidad.tags.join(', ')}`);
  for (const hecho of entidad.facts) {
    lineas.push(hecho);
  }
  for (const relacion of entidad.relations) {
    lineas.push(`Relation: ${relacion}`);
  }

  return {
    titulo: 'THE ENTRY AS IT IS NOW',
    cuerpo: lineas.join('\n'),
  };
}

// ─── La escena ───────────────────────────────────────────────────────────────

/** Las lineas de medida de una escena. */
function lineasDeMedida(escena: EscenaAetheria): string[] {
  const lineas: string[] = [];
  const medidas: string[] = [`${escena.words} words`];

  if (escena.summary.sentences > 0) {
    medidas.push(`${escena.summary.sentences} sentences`);
    medidas.push(`${escena.summary.averageSentenceLength.toFixed(1)} words per sentence`);
  }

  lineas.push(`  Measured: ${medidas.join(', ')}.`);

  if (escena.summary.characters.length) {
    lineas.push(`  Named in this scene: ${escena.summary.characters.join(', ')}`);
  }

  return lineas;
}

/**
 * La escena: lo que hay escrito y como termina.
 *
 * No se lleva el texto entero: se lleva como esta escrita (en numeros) y las
 * ultimas lineas, que es lo que la otra IA necesita para continuar sin pisar
 * lo que ya esta ahi.
 */
export function seccionEscena(
  escena: EscenaAetheria,
  opciones: OpcionesContexto
): SeccionPrompt | null {
  if (!escena.text.trim()) return null;

  const lineas: string[] = [];

  if (escena.chapter) {
    lineas.push(`  Chapter: "${escena.chapter}"`);
  }
  lineas.push(`  Scene: "${escena.title}" (status: ${escena.status})`);
  if (escena.synopsis) lineas.push(`  Synopsis: ${escena.synopsis}`);
  if (escena.writingGoals) lineas.push(`  Writing goals: ${escena.writingGoals}`);
  if (escena.authorNotes) lineas.push(`  Author notes: ${escena.authorNotes}`);
  lineas.push(...lineasDeMedida(escena));

  const cola = finalPorLineas(escena.text, opciones.caracteresDelFinal);
  if (cola) {
    lineas.push('  The text ends like this:');
    lineas.push('  """');
    for (const linea of cola.split('\n')) {
      lineas.push(`  ${linea}`);
    }
    lineas.push('  """');
  }

  return {
    titulo: 'THE SCENE',
    cuerpo: lineas.join('\n'),
  };
}

/**
 * El capitulo: las escenas que lo componen, sin sus textos.
 *
 * Se usa cuando el escritor elige un capitulo entero como punto de partida:
 * la IA necesita saber que escenas hay y en que estado estan.
 */
export function seccionCapitulo(capitulo: CapituloAetheria): SeccionPrompt | null {
  if (!capitulo.scenes.length) return null;

  const lineas: string[] = [];
  lineas.push(`  Chapter: "${capitulo.title}" (status: ${capitulo.status})`);
  if (capitulo.synopsis) lineas.push(`  Synopsis: ${capitulo.synopsis}`);
  if (capitulo.writingGoals) lineas.push(`  Writing goals: ${capitulo.writingGoals}`);
  if (capitulo.authorNotes) lineas.push(`  Author notes: ${capitulo.authorNotes}`);
  lineas.push('  Scenes in this chapter:');
  for (const escena of capitulo.scenes) {
    lineas.push(
      `    - "${escena.title}" (status: ${escena.status}${escena.words ? `, ${escena.words} words` : ''})`
    );
  }

  return {
    titulo: 'THE CHAPTER',
    cuerpo: lineas.join('\n'),
  };
}

// ─── El estilo ───────────────────────────────────────────────────────────────

/**
 * El estilo: como esta escrita la novela, medido.
 *
 * El backend ya analiza el manuscrito (frases repetidas, muletillas, verbos
 * de narracion que se repiten). Aqui solo se traducen esos numeros en
 * instrucciones: el promedio de longitud de frase, cuanto hay de dialogo y
 * que palabras se estan usando de mas.
 */
export function seccionEstilo(contexto: ContextoAetheria): SeccionPrompt | null {
  const estilo = contexto.style;
  if (!estilo) return null;

  const lineas: string[] = [];

  lineas.push(
    `The manuscript currently has ${estilo.totalWords} words in ${estilo.totalSentences} sentences, with an average sentence length of ${estilo.averageSentenceLength.toFixed(1)} words.`
  );
  lineas.push(
    `${estilo.dialogueShare.toFixed(1)}% of the words are inside dialogue, and ${estilo.adverbCount} adverbs have been found.`
  );

  if (estilo.narrationVerbs.length) {
    const verbos = estilo.narrationVerbs
      .slice(0, 6)
      .map((verbo) => {
        const alternativas = verbo.suggestions.slice(0, 3).join(', ');
        return alternativas
          ? `"${verbo.verb}" (${verbo.count} times) — prefer ${alternativas}`
          : `"${verbo.verb}" (${verbo.count} times)`;
      });
    lineas.push('');
    lineas.push(`Narration verbs that are already overused, avoid them and use their alternatives instead: ${verbos.join('; ')}.`);
  }

  if (estilo.fillerWords.length) {
    const muletillas = estilo.fillerWords
      .slice(0, 8)
      .map((muletilla) => {
        const alternativas = muletilla.suggestions.slice(0, 3).join(', ');
        return alternativas
          ? `"${muletilla.word}" (${muletilla.count} times) — prefer ${alternativas}`
          : `"${muletilla.word}" (${muletilla.count} times)`;
      });
    lineas.push('');
    lineas.push(`Filler words that are already overused, avoid them: ${muletillas.join('; ')}.`);
  }

  if (estilo.repeatedPhrases.length) {
    const frases = estilo.repeatedPhrases
      .slice(0, 5)
      .map((frase) => `"${frase.phrase}" (${frase.count} times)`);
    lineas.push('');
    lineas.push(`Phrases already repeated in the manuscript, do not reuse them: ${frases.join('; ')}.`);
  }

  if (estilo.topWords.length) {
    const palabras = estilo.topWords
      .slice(0, 15)
      .map((palabra) => `"${palabra.word}" (${palabra.count})`)
      .join(', ');
    lineas.push('');
    lineas.push(`Most used words, keep the same vocabulary: ${palabras}.`);
  }

  return {
    titulo: 'STYLE AND VOICE (measured on the current manuscript)',
    cuerpo: lineas.join('\n').trimEnd(),
  };
}

// ─── El conjunto ─────────────────────────────────────────────────────────────

/**
 * Todas las secciones de contexto, en el orden en que van en el prompt.
 *
 * El orden importa: primero el proyecto, despues el mundo que el escritor
 * ha elegido, despues la escena que se continua y por ultimo como se
 * escribe. Es el orden en el que una IA necesita la informacion.
 */
export function seccionesDeContexto(
  contexto: ContextoAetheria,
  elegidos: string[],
  opciones: OpcionesContexto
): SeccionPrompt[] {
  const secciones: SeccionPrompt[] = [];

  const proyecto = seccionProyecto(contexto);
  if (proyecto) secciones.push(proyecto);

  const universo = seccionUniverso(contexto, elegidos);
  if (universo) secciones.push(universo);

  if (opciones.estilo) {
    const estilo = seccionEstilo(contexto);
    if (estilo) secciones.push(estilo);
  }

  return secciones.map((seccion) => ({
    titulo: seccion.titulo,
    cuerpo: recortar(seccion.cuerpo, opciones.maximoPorSeccion),
  }));
}
