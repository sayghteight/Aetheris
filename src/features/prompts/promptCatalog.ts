/**
 * Catalogo del generador de prompts.
 *
 * Aqui vive todo lo que el generador sabe: los tipos de trabajo narrativo, los
 * generos, los tonos, los puntos de vista, las extensiones y los idiomas.
 *
 * El prompt que se entrega esta siempre en ingles, asi que el texto de cada
 * opcion esta escrito en ingles. La etiqueta que ve el escritor si se
 * traduce, y por eso cada entrada lleva la clave de su traduccion.
 *
 * El catalogo es lo unico que hay que tocar para ampliar el generador: no hay
 * ninguna logica de composicion repartida por los componentes.
 */

// ─── Tipos ─────────────────────────────────────────────────────────────────────

/**
 * De que tipo de encargo va el prompt.
 *
 * Las dos primeras estan listas: el manuscrito y el universo. Las demas todavia
 * no se pueden generar, asi que el panel las enseña como "proximamente".
 */
export type CategoriaPromptId = 'manuscrito' | 'universo' | 'linea-tiempo' | 'calendario';

/** Una categoria de prompt. */
export interface CategoriaPrompt {
  id: CategoriaPromptId;
  /** Clave de la traduccion de la etiqueta. */
  labelKey: string;
  /** Si la categoria se puede generar todavia. */
  disponible: boolean;
}

export const CATEGORIAS: CategoriaPrompt[] = [
  { id: 'manuscrito', labelKey: 'prompts.categories.manuscript', disponible: true },
  { id: 'universo', labelKey: 'prompts.categories.universe', disponible: true },
  { id: 'linea-tiempo', labelKey: 'prompts.categories.timeline', disponible: false },
  { id: 'calendario', labelKey: 'prompts.categories.calendar', disponible: false },
];

export type WorkTypeId =
  | 'continue-manuscript'
  | 'continue-scene'
  | 'develop-chapter'
  | 'create-scene'
  | 'develop-character'
  | 'create-dialogue'
  | 'develop-plot'
  | 'improve-scene'
  | 'rewrite-fragment'
  | 'scene-transition'
  | 'develop-description'
  | 'create-entity'
  | 'develop-entity'
  | 'expand-world'
  | 'entity-relations';

export type GenreId =
  | 'fantasy'
  | 'science-fiction'
  | 'romance'
  | 'thriller'
  | 'mystery'
  | 'horror'
  | 'drama'
  | 'adventure'
  | 'historical'
  | 'young-adult'
  | 'contemporary'
  | 'erotic'
  | 'other';

export type ToneId =
  | 'dark'
  | 'emotional'
  | 'cinematic'
  | 'poetic'
  | 'realistic'
  | 'elegant'
  | 'intense'
  | 'melancholic'
  | 'mysterious'
  | 'epic'
  | 'intimate'
  | 'sober';

export type PointOfViewId =
  | 'first-person'
  | 'third-limited'
  | 'third-omniscient'
  | 'second-person'
  | 'keep';

export type LengthId = 'short' | 'medium' | 'long' | 'very-long';

export type LanguageId =
  | 'es'
  | 'en'
  | 'fr'
  | 'it'
  | 'de'
  | 'pt'
  | 'ca'
  | 'other';

// ─── Tipos de trabajo narrativo ────────────────────────────────────────────────

/**
 * Un tipo de trabajo narrativo.
 *
 * Cada tipo trae las instrucciones que lo hacen distinto de los demas: como
 * se presenta la premisa, que hay que hacer exactamente, que reglas son
 * propias de ese trabajo, como se llama el resultado y como se cierra el
 * prompt. Asi el motor no tiene que decidir nada: solo monta lo que el tipo
 * dice.
 */
export interface WorkType {
  id: WorkTypeId;
  /** Clave de la traduccion de la etiqueta. */
  labelKey: string;
  /** Como se presenta la premisa, en ingles. */
  premise: string;
  /** La instruccion principal, en ingles. */
  task: string;
  /** Reglas propias de este trabajo, en ingles. */
  rules: string[];
  /** Como se llama el texto que se pide: "continuation", "scene"... */
  output: string;
  /** La ultima linea del prompt, en ingles. */
  closing: string;
}

export const WORK_TYPES: WorkType[] = [
  {
    id: 'continue-manuscript',
    labelKey: 'prompts.workTypes.continueManuscript',
    premise: 'Continue the manuscript based on the following narrative premise:',
    task: 'Continue the manuscript from the point where it currently stops, writing the next passage with the same narrative ambition and density as the existing text.',
    rules: [
      'Do not summarize what has already been written and do not recap the previous chapters.',
      'Move the story forward through concrete events rather than through explanation.',
    ],
    output: 'continuation',
    closing: 'Begin directly with the continuation of the manuscript. Do not explain your writing process.',
  },
  {
    id: 'continue-scene',
    labelKey: 'prompts.workTypes.continueScene',
    premise: 'Continue the existing scene based on the following narrative premise:',
    task: 'Continue the existing scene from the exact point where it stops, developing what happens next and its immediate narrative consequences.',
    rules: [
      'Do not summarize the scene and do not recap what has just happened.',
      'Stay inside the same scene: continue the action instead of jumping to another place or time.',
    ],
    output: 'continuation',
    closing: 'Begin directly with the continuation of the manuscript. Do not explain your writing process.',
  },
  {
    id: 'develop-chapter',
    labelKey: 'prompts.workTypes.developChapter',
    premise: 'Write the next chapter of the manuscript based on the following narrative premise:',
    task: 'Write the chapter that follows what has been established so far, opening on the natural consequence of the events described and carrying the story through its own progression.',
    rules: [
      'The chapter has to advance the plot: something has to change by the end of it.',
      'Do not repeat the events of the previous chapters.',
    ],
    output: 'continuation',
    closing: 'Begin directly with the continuation of the manuscript. Do not explain your writing process.',
  },
  {
    id: 'create-scene',
    labelKey: 'prompts.workTypes.createScene',
    premise: 'Write a new scene based on the following narrative premise:',
    task: 'Write a complete scene that takes place in the world already established and moves the story forward.',
    rules: [
      'Give the scene a beginning, a turn and an ending: do not leave it in the middle.',
      'Bring in only the characters and the elements that the premise supports.',
    ],
    output: 'scene',
    closing: 'Begin directly with the scene. Do not explain your writing process.',
  },
  {
    id: 'develop-character',
    labelKey: 'prompts.workTypes.developCharacter',
    premise: 'Develop the following character based on the narrative premise:',
    task: 'Develop the character through action, dialogue and physical detail, revealing who they are without stopping the narration to list their traits.',
    rules: [
      'Stay consistent with what has already been established about the character.',
      'Reveal the character through what they do and say, not through an inventory of qualities.',
    ],
    output: 'character development',
    closing: 'Begin directly with the character development. Do not explain your writing process.',
  },
  {
    id: 'create-dialogue',
    labelKey: 'prompts.workTypes.createDialogue',
    premise: 'Write the following dialogue based on the narrative premise:',
    task: 'Write the exchange between the characters of the premise, letting the conversation carry the tension forward.',
    rules: [
      'Every line belongs to a speaker and has to say something that speaker would say.',
      'Do not write stage directions unless they are needed to follow the exchange.',
    ],
    output: 'dialogue',
    closing: 'Begin directly with the dialogue. Do not explain your writing process.',
  },
  {
    id: 'develop-plot',
    labelKey: 'prompts.workTypes.developPlot',
    premise: 'Develop the following plot line based on the narrative premise:',
    task: 'Develop the plot described in the premise, showing the chain of events that leads to it and the obstacles that make it difficult.',
    rules: [
      'Keep the events consistent with the chronology already established.',
      'Do not resolve the conflict before the premise asks for it.',
    ],
    output: 'plot development',
    closing: 'Begin directly with the plot development. Do not explain your writing process.',
  },
  {
    id: 'improve-scene',
    labelKey: 'prompts.workTypes.improveScene',
    premise: 'Improve the following scene based on the narrative premise:',
    task: 'Rewrite the scene with the same events, the same characters and the same outcome, improving the prose, the pacing and the dialogue.',
    rules: [
      'Do not change what happens in the scene, and do not add or remove events.',
      'Improve the writing without turning the scene into a different scene.',
    ],
    output: 'improved scene',
    closing: 'Begin directly with the improved scene. Do not explain your writing process.',
  },
  {
    id: 'rewrite-fragment',
    labelKey: 'prompts.workTypes.rewriteFragment',
    premise: 'Rewrite the following fragment based on the narrative premise:',
    task: 'Rewrite the fragment keeping its meaning, its facts and its voice, and changing only what the premise asks for.',
    rules: [
      'Preserve the names, the facts and the outcome of the original fragment.',
      'Do not introduce events that the fragment does not contain.',
    ],
    output: 'rewritten text',
    closing: 'Begin directly with the rewritten text. Do not explain your writing process.',
  },
  {
    id: 'scene-transition',
    labelKey: 'prompts.workTypes.sceneTransition',
    premise: 'Write a transition between scenes based on the following narrative premise:',
    task: 'Write the passage that carries the story from one scene to the next, making the change of place or time felt instead of simply announced.',
    rules: [
      'Do not summarize either scene: bridge them.',
      'Keep the narrative voice and the tense of the surrounding text.',
    ],
    output: 'transition',
    closing: 'Begin directly with the transition. Do not explain your writing process.',
  },
  {
    id: 'develop-description',
    labelKey: 'prompts.workTypes.developDescription',
    premise: 'Write the following description based on the narrative premise:',
    task: 'Write the descriptive passage, making the place, the object or the atmosphere concrete through sensory detail.',
    rules: [
      'Describe what can be perceived: do not explain what the description is meant to mean.',
      'Prefer a concrete detail over an abstract judgement.',
    ],
    output: 'description',
    closing: 'Begin directly with the description. Do not explain your writing process.',
  },
];

// ─── Tipos de trabajo del universo ─────────────────────────────────────────────

/**
 * Los tipos de trabajo de la categoria Universo.
 *
 * Son distintos de los del manuscrito porque el encargo no es escribir una
 * escena: es escribir una ficha del worldbuilding, con sus bloques, de forma
 * que se pueda copiar dentro de la app tal cual.
 */
export const WORK_TYPES_UNIVERSO: WorkType[] = [
  {
    id: 'create-entity',
    labelKey: 'prompts.workTypes.createEntity',
    premise: 'Create the following lore entry based on the premise:',
    task: 'Write the complete lore entry: the header fields and then the content of each requested panel, ready to be pasted into the worldbuilding of this novel.',
    rules: [
      'Write the entry the way the manuscript writes: in prose, with concrete details, not as a list of attributes.',
      'Every panel has to earn its place: no empty fields and no information repeated from another panel.',
    ],
    output: 'lore entry',
    closing: 'Begin directly with the entry. Do not explain your writing process.',
  },
  {
    id: 'develop-entity',
    labelKey: 'prompts.workTypes.developEntity',
    premise: 'Develop the following lore entry based on the premise:',
    task: 'Extend the entry that is given, keeping everything that is already written and adding what the premise asks for.',
    rules: [
      'Do not contradict what the entry already says.',
      'Keep the names, the tone and the level of detail that the entry already uses.',
      'Say what you are adding instead of rewriting what is already there.',
    ],
    output: 'lore entry',
    closing: 'Begin directly with the entry. Do not explain your writing process.',
  },
  {
    id: 'expand-world',
    labelKey: 'prompts.workTypes.expandWorld',
    premise: 'Expand the world of this novel with new elements, based on the premise:',
    task: 'Write several new entries of the same kind, each one complete and independent, with its own header and its own panels.',
    rules: [
      'Give each element its own name, its own key information and its own prose.',
      'Make the elements complement each other instead of repeating each other.',
      'Split the output into separate entries, one after another, with the same headers for each of them.',
    ],
    output: 'lore entries',
    closing: 'Begin directly with the entries. Do not explain your writing process.',
  },
  {
    id: 'entity-relations',
    labelKey: 'prompts.workTypes.entityRelations',
    premise: 'Map the relations between the following entries, based on the premise:',
    task: 'Write the links that connect these entries: what each one is to the other and how they touch.',
    rules: [
      'Every relation has to be between two of the entries that are given.',
      'Do not invent a third entry to connect them.',
      'Say how they relate in one line each, in the same way the worldbuilding writes its relations.',
    ],
    output: 'relation list',
    closing: 'Begin directly with the relations. Do not explain your writing process.',
  },
];

// ─── Los paneles del worldbuilding ─────────────────────────────────────────────

/**
 * Un panel del worldbuilding.
 *
 * Son los bloques que ofrece el editor del universo, los que salen en el menu
 * de "Anadir bloque". Cada panel tiene su forma: unos tienen campos, otros
 * son texto libre. El generador le dice a la otra IA que panel usar y con que
 * campos, para que lo que devuelve se pueda copiar dentro de la ficha tal
 * cual, sin tener que traducirlo ni reacondicionarlo.
 */
export interface PanelUniverso {
  /** El identificador del bloque, tal y como esta en la base de datos. */
  id: string;
  /** El nombre del panel, en ingles: es el que va escrito en el prompt. */
  nombre: string;
  /** Clave de la traduccion del nombre que ve el escritor. */
  labelKey: string;
  /** Que se escribe en el panel, en ingles. */
  que: string;
  /** Los campos que tiene el panel, en ingles. */
  campos: string[];
  /** Como se escribe un ejemplo, en ingles. */
  ejemplo: string;
}

/**
 * Los paneles del worldbuilding, con su forma.
 *
 * El orden es el del menu de "Anadir bloque" de la app, para que el escritor
 * los reconozca.
 */
export const PANELES_UNIVERSO: PanelUniverso[] = [
  {
    id: 'rich-text',
    nombre: 'Rich text',
    labelKey: 'ui.richText',
    que: 'The prose: the description of the entity, written the way the manuscript writes.',
    campos: ['Text'],
    ejemplo: 'Two or three paragraphs, with no bullet points.',
  },
  {
    id: 'key-info',
    nombre: 'Key information',
    labelKey: 'universe.blocks.keyInfo',
    que: 'The short facts that identify the entity at a glance, one per line.',
    campos: ['Label', 'Value'],
    ejemplo: 'Age: 27 / Rank: Scout of the fourth watch / Status: missing since the sixth night',
  },
  {
    id: 'list',
    nombre: 'List',
    labelKey: 'universe.blocks.list',
    que: 'A group of short items of the same kind.',
    campos: ['Item'],
    ejemplo: 'The three people he still trusts',
  },
  {
    id: 'quote',
    nombre: 'Quote',
    labelKey: 'editor.quote',
    que: 'The lines the entity says, or the ones said about them.',
    campos: ['Text', 'Attribution', 'Source'],
    ejemplo: 'Text: "I do not sleep in shifts." / Attribution: Iven Marsh / Source: Chapter 3',
  },
  {
    id: 'table',
    nombre: 'Table',
    labelKey: 'universe.blocks.table',
    que: 'A comparison of several things that share the same properties.',
    campos: ['Column headers', 'Rows'],
    ejemplo: 'The four watches of the night: who takes them and what happens on each one',
  },
  {
    id: 'arc',
    nombre: 'Character arc',
    labelKey: 'universe.blocks.arcBlock',
    que: 'The trajectory of the entity, as a sequence of beats.',
    campos: ['Title', 'Note', 'Direction (Rises, Falls, Plateau)'],
    ejemplo: 'Title: The first night / Note: he believes any duty is a way to hide / Direction: Rises',
  },
  {
    id: 'related-links',
    nombre: 'Related links',
    labelKey: 'ui.relatedLinksLabel',
    que: 'The links to other entries of the universe.',
    campos: ['Label', 'Link'],
    ejemplo: 'Label: Kaelen Voss, the commander who sent him back',
  },
  {
    id: 'entry-reference',
    nombre: 'Reference',
    labelKey: 'universe.blocks.entryReference',
    que: 'The links to entries, chapters or scenes, shown as cards.',
    campos: ['Entry, chapter or scene', 'Note'],
    ejemplo: 'Entry: Ossian / Note: the man whose death he cannot stop thinking about',
  },
  {
    id: 'divider',
    nombre: 'Divider',
    labelKey: 'universe.blocks.divider',
    que: 'A separator between two sections of the entry. It has no content.',
    campos: [],
    ejemplo: '',
  },
  {
    id: 'image',
    nombre: 'Image',
    labelKey: 'universe.blocks.imageBlock',
    que: 'An image with its caption. You cannot provide the image: write only the caption and the alternative text.',
    campos: ['Caption', 'Alternative text'],
    ejemplo: 'Caption: The gate of Vhar-Kor at dawn',
  },
  {
    id: 'gallery',
    nombre: 'Gallery',
    labelKey: 'universe.blocks.gallery',
    que: 'A set of images shown together. You cannot provide the images: write only the caption.',
    campos: ['Caption'],
    ejemplo: 'Caption: The three faces of the old fortress',
  },
];

/**
 * Los paneles que se proponen de entrada segun el tipo de entidad.
 *
 * No son una imposicion: el escritor puede marcarlos y desmarcarlos. Solo
 * sirven para que el formulario no le pida decidir desde cero.
 */
export const PANELES_POR_TIPO: Record<string, string[]> = {
  character: ['key-info', 'rich-text', 'arc', 'quote'],
  location: ['key-info', 'rich-text', 'list'],
  faction: ['key-info', 'rich-text', 'list'],
  kingdom: ['key-info', 'rich-text', 'list'],
  creature: ['key-info', 'rich-text'],
  item: ['key-info', 'rich-text'],
  event: ['key-info', 'rich-text'],
  concept: ['key-info', 'rich-text'],
  plotline: ['rich-text', 'list'],
  other: ['key-info', 'rich-text'],
};

/** Los paneles que se proponen cuando no se sabe el tipo de entidad. */
export const PANELES_POR_DEFECTO = ['key-info', 'rich-text'];

// ─── Genero ────────────────────────────────────────────────────────────────────

export interface CatalogOption<T extends string> {
  id: T;
  /** Clave de la traduccion de la etiqueta. */
  labelKey: string;
  /** El texto que va en el prompt, en ingles. */
  prompt: string;
}

export const GENRES: CatalogOption<GenreId>[] = [
  {
    id: 'fantasy',
    labelKey: 'prompts.genres.fantasy',
    prompt: 'Fantasy. The world follows its own internal rules, and the supernatural is written as something real inside it.',
  },
  {
    id: 'science-fiction',
    labelKey: 'prompts.genres.scienceFiction',
    prompt: 'Science fiction. The technology and its consequences are coherent with the world that has been described.',
  },
  {
    id: 'romance',
    labelKey: 'prompts.genres.romance',
    prompt: 'Romance. The emotional arc between the characters is the engine of the scene.',
  },
  {
    id: 'thriller',
    labelKey: 'prompts.genres.thriller',
    prompt: 'Thriller. The tension rises steadily, and the information is revealed in a controlled way.',
  },
  {
    id: 'mystery',
    labelKey: 'prompts.genres.mystery',
    prompt: 'Mystery. Clues are planted in the text and the answer is earned, never announced.',
  },
  {
    id: 'horror',
    labelKey: 'prompts.genres.horror',
    prompt: 'Horror. The fear comes from what the reader senses without ever being explained to them.',
  },
  {
    id: 'drama',
    labelKey: 'prompts.genres.drama',
    prompt: 'Drama. The conflict is carried by the characters, and the consequences are emotional rather than spectacular.',
  },
  {
    id: 'adventure',
    labelKey: 'prompts.genres.adventure',
    prompt: 'Adventure. The action moves the characters forward through obstacles that have to be overcome.',
  },
  {
    id: 'historical',
    labelKey: 'prompts.genres.historical',
    prompt: 'Historical fiction. The period is respected in its details, its customs and its language.',
  },
  {
    id: 'young-adult',
    labelKey: 'prompts.genres.youngAdult',
    prompt: 'Young adult. The pace is brisk and the emotions are direct and accessible.',
  },
  {
    id: 'contemporary',
    labelKey: 'prompts.genres.contemporary',
    prompt: 'Contemporary. The world is ordinary and recognisable, and the stakes are personal.',
  },
  {
    id: 'erotic',
    labelKey: 'prompts.genres.erotic',
    prompt: 'Erotic. The intimacy is explicit and developed with literary intention.',
  },
  {
    id: 'other',
    labelKey: 'prompts.genres.other',
    // El genero "otro" lo escribe el escritor: aqui solo se marca el hueco.
    prompt: '',
  },
];

// ─── Tono ──────────────────────────────────────────────────────────────────────

export const TONES: CatalogOption<ToneId>[] = [
  {
    id: 'dark',
    labelKey: 'prompts.tones.dark',
    prompt: 'Dark. The shadows carry weight and the tone stays sombre throughout.',
  },
  {
    id: 'emotional',
    labelKey: 'prompts.tones.emotional',
    prompt: 'Emotional. The feelings are carried by what the characters do and by the weight of the moment.',
  },
  {
    id: 'cinematic',
    labelKey: 'prompts.tones.cinematic',
    prompt: 'Cinematic. The prose is visual: it frames, it cuts and it moves.',
  },
  {
    id: 'poetic',
    labelKey: 'prompts.tones.poetic',
    prompt: 'Poetic. The language works as verse, with images and rhythm rather than plain statement.',
  },
  {
    id: 'realistic',
    labelKey: 'prompts.tones.realistic',
    prompt: 'Realistic. Plain and precise language, with no effect the situation would not justify.',
  },
  {
    id: 'elegant',
    labelKey: 'prompts.tones.elegant',
    prompt: 'Elegant. The prose is polished and controlled, with an eye for the exact word.',
  },
  {
    id: 'intense',
    labelKey: 'prompts.tones.intense',
    prompt: 'Intense. The pressure on the characters is constant and the prose stays tight.',
  },
  {
    id: 'melancholic',
    labelKey: 'prompts.tones.melancholic',
    prompt: 'Melancholic. A quiet sadness runs through the passage without becoming sentimental.',
  },
  {
    id: 'mysterious',
    labelKey: 'prompts.tones.mysterious',
    prompt: 'Mysterious. What is hidden stays hidden, and the atmosphere is one of unresolved questions.',
  },
  {
    id: 'epic',
    labelKey: 'prompts.tones.epic',
    prompt: 'Epic. The scale is wide and the narration has the stature of the events it describes.',
  },
  {
    id: 'intimate',
    labelKey: 'prompts.tones.intimate',
    prompt: 'Intimate. The camera is close: small gestures and quiet details carry the scene.',
  },
  {
    id: 'sober',
    labelKey: 'prompts.tones.sober',
    prompt: 'Sober. Restrained and factual, without ornamentation.',
  },
];

// ─── Punto de vista ────────────────────────────────────────────────────────────

export const POINTS_OF_VIEW: CatalogOption<PointOfViewId>[] = [
  {
    id: 'first-person',
    labelKey: 'prompts.pointsOfView.firstPerson',
    prompt: 'First person. The narration uses "I" and stays inside what the narrator knows.',
  },
  {
    id: 'third-limited',
    labelKey: 'prompts.pointsOfView.thirdLimited',
    prompt: 'Third-person limited. The narration follows a single character and never reveals what that character cannot know.',
  },
  {
    id: 'third-omniscient',
    labelKey: 'prompts.pointsOfView.thirdOmniscient',
    prompt: 'Third-person omniscient. The narration may move between characters and disclose what each of them hides.',
  },
  {
    id: 'second-person',
    labelKey: 'prompts.pointsOfView.secondPerson',
    prompt: 'Second person. The narration addresses the reader as "you".',
  },
  {
    id: 'keep',
    labelKey: 'prompts.pointsOfView.keep',
    prompt: 'Maintain the point of view of the original fragment. Do not shift the narrative perspective.',
  },
];

// ─── Extension ─────────────────────────────────────────────────────────────────

export const LENGTHS: CatalogOption<LengthId>[] = [
  {
    id: 'short',
    labelKey: 'prompts.lengths.short',
    prompt: 'Keep it short: a few hundred words at most.',
  },
  {
    id: 'medium',
    labelKey: 'prompts.lengths.medium',
    prompt: 'Write a medium-length text, enough for a complete beat of the scene.',
  },
  {
    id: 'long',
    labelKey: 'prompts.lengths.long',
    prompt: 'Write a substantial text, with well-developed scenes, natural pacing and meaningful narrative progression.',
  },
  {
    id: 'very-long',
    labelKey: 'prompts.lengths.veryLong',
    prompt: 'Write an extended text, with several developed beats and enough room for the scene to breathe.',
  },
];

// ─── Idioma ────────────────────────────────────────────────────────────────────

/**
 * Un idioma de respuesta.
 *
 * El nombre va en ingles porque aparece dentro del prompt, que esta escrito en
 * ingles. La etiqueta de la interfaz si se traduce.
 */
export interface Language extends CatalogOption<LanguageId> {
  /** El nombre del idioma en ingles. */
  name: string;
}

export const LANGUAGES: Language[] = [
  { id: 'es', labelKey: 'prompts.languages.es', name: 'Spanish', prompt: '' },
  { id: 'en', labelKey: 'prompts.languages.en', name: 'English', prompt: '' },
  { id: 'fr', labelKey: 'prompts.languages.fr', name: 'French', prompt: '' },
  { id: 'it', labelKey: 'prompts.languages.it', name: 'Italian', prompt: '' },
  { id: 'de', labelKey: 'prompts.languages.de', name: 'German', prompt: '' },
  { id: 'pt', labelKey: 'prompts.languages.pt', name: 'Portuguese', prompt: '' },
  { id: 'ca', labelKey: 'prompts.languages.ca', name: 'Catalan', prompt: '' },
  { id: 'other', labelKey: 'prompts.languages.other', name: '', prompt: '' },
];
