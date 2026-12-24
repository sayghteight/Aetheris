// ─── Core Domain Types ─────────────────────────────────────────────────────────

export type EntryType =
  | 'character'
  | 'location'
  | 'faction'
  | 'kingdom'
  | 'creature'
  | 'item'
  | 'event'
  | 'concept'
  | 'plotline'
  | 'other';

/**
 * Ancho que ocupa un bloque dentro de la ficha.
 *
 * Los bloques de una entrada forman una sola lista: cada uno ocupa el ancho
 * que se le elija y la lista se reparte en filas.
 */
export type BlockWidth = 'full' | 'half' | 'third';

/**
 * El ancho de cada bloque, en CSS.
 *
 * Se descuenta la separacion entre bloques para que dos mitades o tres
 * terceros llenen la fila entera.
 */
export const BLOCK_WIDTH: Record<BlockWidth, string> = {
  full: '100%',
  half: 'calc(50% - 0.375rem)',
  third: 'calc(33.3333% - 0.5rem)',
};

export type BlockType =
  | 'rich-text'
  | 'image'
  | 'gallery'
  | 'list'
  | 'quote'
  | 'key-info'
  | 'table'
  | 'divider'
  | 'related-links'
  | 'entry-reference'
  | 'arc';

// ─── Category ─────────────────────────────────────────────────────────────────

export interface UniverseCategory {
  id: string;
  name: string;
  description?: string;
  icon?: string;
  color?: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

// ─── Entry Type ───────────────────────────────────────────────────────────────

export interface UniverseEntryType {
  id: EntryType;
  nameEs: string;
  nameEn: string;
  icon: string;
  color: string;
  /**
   * Si este tipo de entidad se busca en el texto.
   *
   * Las lineas narrativas no: a que trama pertenece una escena lo decide la
   * autora, no lo que se nombra en ella.
   */
  detectMentions?: boolean;
}

// ─── Entry ─────────────────────────────────────────────────────────────────────

export interface UniverseEntry {
  id: string;
  categoryId: string;
  entryType: EntryType;
  name: string;
  briefDescription?: string;
  icon?: string;
  coverImageId?: string;
  isFeatured: boolean;
  tags: string[];
  /** Otras formas de escribir el nombre: apodos, titulos, otras lenguas. */
  aliases: string[];
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

// ─── Block Content Types ───────────────────────────────────────────────────────

export interface RichTextBlockContent {
  type: 'rich-text';
  html: string;
}

export interface ImageBlockContent {
  type: 'image';
  assetId: string;
  caption?: string;
  alt?: string;
  size?: 'small' | 'medium' | 'large';
}

export interface GalleryBlockContent {
  type: 'gallery';
  assetIds: string[];
  layout: 'grid' | 'masonry' | 'carousel';
  caption?: string;
}

export interface ListBlockContent {
  type: 'list';
  style: 'bullet' | 'numbered' | 'checklist';
  items: ListItem[];
}

export interface ListItem {
  id: string;
  text: string;
  checked?: boolean;
}

export interface QuoteBlockContent {
  type: 'quote';
  /** Las citas del bloque: puede haber varias. */
  items: QuoteItem[];
}

/** Una cita: el texto y de quien es. */
export interface QuoteItem {
  id: string;
  text: string;
  attribution?: string;
  source?: string;
}

export interface KeyInfoBlockContent {
  type: 'key-info';
  fields: KeyInfoField[];
}

export interface KeyInfoField {
  label: string;
  value: string;
  icon?: string;
}

export interface TableBlockContent {
  type: 'table';
  headers: string[];
  rows: string[][];
}

export interface DividerBlockContent {
  type: 'divider';
  style?: 'line' | 'dots' | 'ornament';
}

export interface RelatedLinksBlockContent {
  type: 'related-links';
  links: RelatedLink[];
}

export interface RelatedLink {
  entryId?: string;
  url?: string;
  label: string;
}

export interface EntryReferenceBlockContent {
  type: 'entry-reference';
  /** Las referencias del bloque: puede haber varias. */
  references: EntryReferenceItem[];
  displayMode: 'card' | 'inline' | 'badge';
}

/** Una referencia: a una entrada del universo o a un capitulo o escena. */
export interface EntryReferenceItem {
  id: string;
  referenceType: 'entry' | 'chapter';
  referenceId: string;
  note?: string;
}

/** Direccion de un beat del arco: subida, bajada o plateau. */
export type ArcDirection = 'up' | 'down' | 'flat';

/** Un beat del arco de personaje: el titulo y la nota que lo explican. */
export interface ArcBeat {
  id: string;
  title: string;
  note?: string;
  direction: ArcDirection;
}

export interface ArcBlockContent {
  type: 'arc';
  beats: ArcBeat[];
}

export type BlockContent =
  | RichTextBlockContent
  | ImageBlockContent
  | GalleryBlockContent
  | ListBlockContent
  | QuoteBlockContent
  | KeyInfoBlockContent
  | TableBlockContent
  | DividerBlockContent
  | RelatedLinksBlockContent
  | EntryReferenceBlockContent
  | ArcBlockContent;

// ─── Block ─────────────────────────────────────────────────────────────────────

export interface UniverseBlock {
  id: string;
  entryId: string;
  /** Orden del bloque dentro de la entrada. */
  blockOrder: number;
  blockType: BlockType;
  content: BlockContent;
  /** Ancho que ocupa el bloque. */
  width: BlockWidth;
  /** Titulo del bloque: lo que aparece encima de su contenido. */
  title?: string | null;
  createdAt: string;
  updatedAt: string;
}

// ─── Relation ─────────────────────────────────────────────────────────────────

export interface UniverseRelation {
  id: string;
  sourceEntryId: string;
  targetEntryId: string;
  relationType: string;
  description?: string;
  createdAt: string;
}

// ─── Complete Universe Data ────────────────────────────────────────────────────

export interface UniverseData {
  categories: UniverseCategory[];
  entryTypes: UniverseEntryType[];
  entries: UniverseEntry[];
  blocks: UniverseBlock[];
  relations: UniverseRelation[];
}

export interface UniverseEntryWithBlocks {
  entry: UniverseEntry;
  blocks: UniverseBlock[];
  relations: UniverseRelation[];
}

// ─── UI State Types ───────────────────────────────────────────────────────────

export interface EntryWizardData {
  name: string;
  type: EntryType;
  description: string;
  icon?: string;
  coverImageId?: string;
  categoryId: string;
  /** Otras formas de escribir el nombre. */
  aliases?: string[];
}

export interface BlockEditorState {
  selectedBlockId: string | null;
  selectedColumn: 0 | 1 | 2;
  isDragging: boolean;
  draggedBlockId: string | null;
}

export interface UniverseViewState {
  mode: 'index' | 'category' | 'entry';
  selectedCategoryId: string | null;
  selectedEntryId: string | null;
  editMode: boolean;
  searchQuery: string;
  filterType: EntryType | 'all';
}

// ─── Normalización del contenido ──────────────────────────────────────────────

/**
 * Pasa el contenido de un bloque a la forma que entiende la aplicacion.
 *
 * Las citas y las referencias antes guardaban una sola: ahora guardan una
 * lista, asi que la forma antigua se convierte al leer. Lo demas se queda
 * como estaba.
 */
export function normalizarContenido(tipo: BlockType, contenido: unknown): BlockContent {
  if (tipo === 'quote') return normalizarCitas(contenido);
  if (tipo === 'entry-reference') return normalizarReferencias(contenido);
  return (contenido ?? {}) as BlockContent;
}

/**
 * Normaliza el contenido de un bloque de cita.
 *
 * Un bloque con una sola cita —la forma antigua— se convierte en un bloque con
 * una lista de una cita.
 */
export function normalizarCitas(contenido: unknown): QuoteBlockContent {
  const datos = (contenido ?? {}) as Record<string, unknown>;

  if (Array.isArray(datos.items)) {
    return {
      type: 'quote',
      items: datos.items.map((item, indice) => normalizarCita(item, `cita-${indice}`)),
    };
  }

  return {
    type: 'quote',
    items: [normalizarCita(datos, 'cita-0')],
  };
}

/** Normaliza una cita suelta. */
function normalizarCita(cita: unknown, idPorDefecto: string): QuoteItem {
  const datos = (cita ?? {}) as Record<string, unknown>;

  return {
    id: typeof datos.id === 'string' && datos.id ? datos.id : idPorDefecto,
    text: typeof datos.text === 'string' ? datos.text : '',
    attribution: typeof datos.attribution === 'string' ? datos.attribution : '',
    source: typeof datos.source === 'string' ? datos.source : '',
  };
}

/**
 * Normaliza el contenido de un bloque de referencias.
 *
 * Un bloque con una sola referencia —la forma antigua— se convierte en un
 * bloque con una lista de una referencia.
 */
export function normalizarReferencias(contenido: unknown): EntryReferenceBlockContent {
  const datos = (contenido ?? {}) as Record<string, unknown>;
  const displayMode =
    datos.displayMode === 'inline' || datos.displayMode === 'badge' ? datos.displayMode : 'card';

  if (Array.isArray(datos.references)) {
    return {
      type: 'entry-reference',
      references: datos.references.map((referencia, indice) =>
        normalizarReferencia(referencia, `ref-${indice}`)
      ),
      displayMode,
    };
  }

  // La forma antigua: una sola referencia, en la propia del bloque.
  const referencia = normalizarReferencia(datos, 'ref-0');
  return {
    type: 'entry-reference',
    references: referencia.referenceId ? [referencia] : [],
    displayMode,
  };
}

/** Normaliza una referencia suelta. */
function normalizarReferencia(referencia: unknown, idPorDefecto: string): EntryReferenceItem {
  const datos = (referencia ?? {}) as Record<string, unknown>;

  return {
    id: typeof datos.id === 'string' && datos.id ? datos.id : idPorDefecto,
    referenceType: datos.referenceType === 'chapter' ? 'chapter' : 'entry',
    referenceId: typeof datos.referenceId === 'string' ? datos.referenceId : '',
    note: typeof datos.note === 'string' ? datos.note : '',
  };
}

// ─── Helper Functions ───────────────────────────────────────────────────────────

export function createDefaultBlock(
  entryId: string,
  blockType: BlockType,
  width: BlockWidth,
  order: number
): UniverseBlock {
  const now = new Date().toISOString();
  let content: BlockContent;

  switch (blockType) {
    case 'rich-text':
      content = { type: 'rich-text', html: '' };
      break;
    case 'image':
      content = { type: 'image', assetId: '' };
      break;
    case 'gallery':
      content = { type: 'gallery', assetIds: [], layout: 'grid' };
      break;
    case 'list':
      content = { type: 'list', style: 'bullet', items: [] };
      break;
    case 'quote':
      content = { type: 'quote', items: [{ id: crypto.randomUUID(), text: '', attribution: '', source: '' }] };
      break;
    case 'key-info':
      content = { type: 'key-info', fields: [] };
      break;
    case 'table':
      content = { type: 'table', headers: [], rows: [] };
      break;
    case 'divider':
      content = { type: 'divider', style: 'line' };
      break;
    case 'related-links':
      content = { type: 'related-links', links: [] };
      break;
    case 'entry-reference':
      content = { type: 'entry-reference', references: [], displayMode: 'card' };
      break;
    case 'arc':
      content = { type: 'arc', beats: [] };
      break;
    default:
      content = { type: 'rich-text', html: '' };
  }

  return {
    id: crypto.randomUUID(),
    entryId,
    blockOrder: order,
    blockType,
    content,
    width,
    title: null,
    createdAt: now,
    updatedAt: now,
  };
}

export function getEntryTypeColor(type: EntryType): string {
  const colors: Record<EntryType, string> = {
    character: '#e879f9',
    location: '#4ade80',
    faction: '#f59e0b',
    kingdom: '#a78bfa',
    creature: '#f87171',
    item: '#38bdf8',
    event: '#fbbf24',
    concept: '#94a3b8',
    plotline: '#22d3ee',
    other: '#6ee7b7',
  };
  return colors[type];
}

/**
 * Color del tipo de entidad.
 *
 * Acepta cualquier tipo, tambien los personalizados que haya creado el
 * usuario: los que no estan en la lista caen en gris.
 */
export function getEntryTypeColorSafe(type: string): string {
  const colors: Record<string, string> = {
    character: '#e879f9',
    race: '#e879f9',
    location: '#4ade80',
    faction: '#f59e0b',
    organization: '#f59e0b',
    kingdom: '#a78bfa',
    creature: '#f87171',
    item: '#38bdf8',
    event: '#fbbf24',
    concept: '#94a3b8',
    plotline: '#22d3ee',
    other: '#6ee7b7',
  };
  return colors[type] ?? '#94a3b8';
}

export function getEntryTypeIcon(type: EntryType): string {
  const icons: Record<EntryType, string> = {
    character: 'user',
    location: 'map-pin',
    faction: 'users',
    kingdom: 'crown',
    creature: 'paw-print',
    item: 'gem',
    event: 'calendar',
    concept: 'lightbulb',
    plotline: 'git-branch',
    other: 'file-text',
  };
  return icons[type];
}
