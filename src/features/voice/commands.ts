/**
 * Los comandos de voz: las palabras que no se escriben, sino que mandan.
 *
 * Una frase solo cuenta como comando cuando ocupa ella sola un segmento
 * (lo que va entre dos signos de puntuacion). «Punto» asi, al final de una
 * frase, pone un punto; «El punto de la reunion» se escribe como texto
 * normal. Es la misma regla que usan los sistemas de dictado del sistema:
 * la palabra suelta manda, la palabra dentro de la frase no.
 *
 * Las frases se reconocen en espanol y en ingles, con o sin tildes.
 */

/** Lo que se hace con lo que se ha dicho. */
export type VoiceAction =
  /** Texto que se escribe tal cual. */
  | { kind: 'text'; text: string }
  /** Un parrafo nuevo. */
  | { kind: 'paragraph' }
  /** Un salto de linea dentro del el mismo parrafo. */
  | { kind: 'lineBreak' }
  /** Un signo de puntuacion. */
  | { kind: 'punctuation'; text: string }
  /** Borrar el ultimo caracter. */
  | { kind: 'deleteChar' }
  /** Borrar la ultima palabra. */
  | { kind: 'deleteWord' }
  /** Borrar todo. */
  | { kind: 'clear' };

/**
 * Las palabras que mandan, con lo que hacen.
 *
 * La clave es la frase normalizada (minusculas, sin tildes, sin signos de
 * puntuacion y con un solo espacio entre palabras).
 */
const COMMANDS: Record<string, VoiceAction> = {
  // ── Parrafos y saltos de linea ────────────────────────────────────────────
  'nuevo parrafo': { kind: 'paragraph' },
  'parrafo nuevo': { kind: 'paragraph' },
  'nueva linea': { kind: 'lineBreak' },
  'salto de linea': { kind: 'lineBreak' },
  'new paragraph': { kind: 'paragraph' },
  'new line': { kind: 'lineBreak' },

  // ── Puntuacion ────────────────────────────────────────────────────────────
  coma: { kind: 'punctuation', text: ', ' },
  punto: { kind: 'punctuation', text: '. ' },
  'punto y coma': { kind: 'punctuation', text: '; ' },
  'dos puntos': { kind: 'punctuation', text: ': ' },
  interrogacion: { kind: 'punctuation', text: '¿ ' },
  exclamacion: { kind: 'punctuation', text: '¡ ' },
  comilla: { kind: 'punctuation', text: '"' },
  comillas: { kind: 'punctuation', text: '"' },
  'apertura de parentesis': { kind: 'punctuation', text: '(' },
  'cierre de parentesis': { kind: 'punctuation', text: ')' },
  guion: { kind: 'punctuation', text: ' — ' },
  raya: { kind: 'punctuation', text: ' — ' },
  comma: { kind: 'punctuation', text: ', ' },
  period: { kind: 'punctuation', text: '. ' },
  'full stop': { kind: 'punctuation', text: '. ' },
  semicolon: { kind: 'punctuation', text: '; ' },
  colon: { kind: 'punctuation', text: ': ' },
  'question mark': { kind: 'punctuation', text: '? ' },
  'exclamation mark': { kind: 'punctuation', text: '! ' },
  quote: { kind: 'punctuation', text: '"' },
  dash: { kind: 'punctuation', text: ' — ' },
  hyphen: { kind: 'punctuation', text: ' - ' },
  'open parenthesis': { kind: 'punctuation', text: '(' },
  'close parenthesis': { kind: 'punctuation', text: ')' },

  // ── Borrar ────────────────────────────────────────────────────────────────
  borrar: { kind: 'deleteChar' },
  borra: { kind: 'deleteChar' },
  'borrar palabra': { kind: 'deleteWord' },
  'borra palabra': { kind: 'deleteWord' },
  'borrar todo': { kind: 'clear' },
  'borra todo': { kind: 'clear' },
  delete: { kind: 'deleteChar' },
  'delete word': { kind: 'deleteWord' },
  'delete all': { kind: 'clear' },
  'clear all': { kind: 'clear' },
};

/**
 * Las frases que se muestran en la ayuda del microfono.
 *
 * Se guardan aparte del diccionario porque el diccionario esta en minusculas
 * y sin tildes, y la ayuda se escribe como se dice.
 */
const HINTS: Record<'es' | 'en', string[]> = {
  es: [
    'nuevo párrafo',
    'nueva línea',
    'coma',
    'punto',
    'punto y coma',
    'interrogación',
    'exclamación',
    'comilla',
    'guion',
    'borrar',
    'borrar palabra',
    'borrar todo',
  ],
  en: [
    'new paragraph',
    'new line',
    'comma',
    'period',
    'semicolon',
    'question mark',
    'exclamation mark',
    'quote',
    'dash',
    'delete',
    'delete word',
    'delete all',
  ],
};

/** Las frases que se pueden decir, en el idioma de la interfaz. */
export function voiceCommandHints(language: 'es' | 'en'): string[] {
  return HINTS[language] ?? HINTS.es;
}

/**
 * Deja la frase en la forma en que se busca en el diccionario.
 *
 * Minusculas, sin tildes, sin signos de puntuacion y con un solo espacio
 * entre palabras: «Punto y Coma.» y «punto y coma» son la misma frase.
 */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.,;:!?¡¿"'()«»…]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Los signos que cierran una frase. */
const PUNCTUATION = /^[.,;:!?¡¿…]+$/;

/**
 * Parte un fragmento en frases.
 *
 * Cada frase es lo que va entre dos signos de puntuacion, con su signo
 * final incluido. Los signos que abren frase (la interrogacion, la
 * exclamacion) se quedan con el texto que viene despues, que es donde
 * tienen su sitio.
 */
function splitIntoSegments(text: string): string[] {
  const tokens = text.match(/[.,;:!?¡¿…]+|[^.,;:!?¡¿…]+/g) ?? [];
  const segments: string[] = [];

  let pending = '';
  let current = '';

  for (const token of tokens) {
    if (PUNCTUATION.test(token)) {
      if (current === '') {
        // Un signo suelto todavia no cierra nada: espera a lo que viene.
        pending += token;
      } else {
        segments.push(current + token);
        current = '';
        pending = '';
      }
    } else {
      current = pending + token;
      pending = '';
    }
  }

  if (current !== '') segments.push(current + pending);
  else if (pending !== '') segments.push(pending);

  return segments;
}

/**
 * Lee un fragmento de voz y devuelve lo que hay que hacer con el.
 *
 * Los trozos de texto y los comandos van en el orden en que se han dicho,
 * para que «Hola. Nuevo párrafo. Adios.» escriba la frase, abra el parrafo
 * y siga con la siguiente frase.
 */
export function parseSpeech(text: string): VoiceAction[] {
  const actions: VoiceAction[] = [];

  for (const segment of splitIntoSegments(text)) {
    const trimmed = segment.trim();
    if (!trimmed) continue;

    // Se busca el comando sin el signo que cierra la frase: «Punto.» y
    // «Punto» son la misma orden.
    const words = trimmed.replace(/[.,;:!?¡¿…]+$/, '').trim();
    const command = COMMANDS[normalize(words)];

    if (command) {
      actions.push(command);
      continue;
    }

    actions.push({ kind: 'text', text: trimmed });
  }

  return actions;
}
