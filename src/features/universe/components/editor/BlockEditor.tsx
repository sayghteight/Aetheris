import React, { useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  GripVertical,
} from 'lucide-react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useI18n } from '../../../../i18n';
import { useUniverseStore } from '../../store/universeStore';
import { esPantallaTactil } from '../../../../utils/platform';
import type { UniverseBlock, BlockType, BlockContent, BlockWidth } from '../../types';
import { BLOCK_WIDTH } from '../../types';
import {
  RichTextBlock,
  DividerBlock,
  KeyInfoBlock,
  QuoteBlock,
  ListBlock,
  ImageBlock,
  GalleryBlock,
  TableBlock,
  RelatedLinksBlock,
  EntryReferenceBlock,
  ArcBlock,
} from '../blocks';

// ─── Anchos ───────────────────────────────────────────────────────────────────

/** Los tres anchos que puede ocupar un bloque. */
const ANCHOS: BlockWidth[] = ['full', 'half', 'third'];

/**
 * El ancho del boton que cambia el ancho del bloque.
 */
const ANCHO_ICONO: Record<BlockWidth, string> = {
  full: 'w-3.5',
  half: 'w-2',
  third: 'w-1.5',
};

// ─── Add Block Menu ─────────────────────────────────────────────────────────────

interface AddBlockMenuProps {
  onAdd: (blockType: BlockType) => void;
  onClose: () => void;
}

const AddBlockMenu: React.FC<AddBlockMenuProps> = ({ onAdd, onClose }) => {
  const { t } = useI18n();

  const blockTypes: Array<{ type: BlockType; label: string; icon: string }> = [
    { type: 'rich-text', label: t('ui.richText'), icon: 'T' },
    { type: 'image', label: t('universe.blocks.imageBlock'), icon: '🖼' },
    { type: 'gallery', label: t('universe.blocks.gallery'), icon: '▦' },
    { type: 'list', label: t('universe.blocks.list'), icon: '☰' },
    { type: 'quote', label: t('editor.quote'), icon: '"' },
    { type: 'key-info', label: t('universe.blocks.keyInfo'), icon: 'ⓘ' },
    { type: 'table', label: t('universe.blocks.table'), icon: '⊞' },
    { type: 'divider', label: t('universe.blocks.divider'), icon: '―' },
    { type: 'related-links', label: t('ui.relatedLinksLabel'), icon: '🔗' },
    { type: 'entry-reference', label: t('universe.blocks.entryReference'), icon: '↗' },
    { type: 'arc', label: t('universe.blocks.arcBlock'), icon: '〰' },
  ];

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm">
      <div className="w-64 rounded-xl border border-slate-700/80 bg-slate-900/95 p-2 shadow-xl max-h-80 overflow-y-auto">
        <div className="mb-1 px-2 py-1 text-xs font-medium text-slate-500 sticky top-0 bg-slate-900/95">
          {t('universe.blocks.addBlock')}
        </div>
        <div className="space-y-0.5">
          {blockTypes.map((bt) => (
            <button
              key={bt.type}
              onClick={() => {
                onAdd(bt.type);
                onClose();
              }}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-slate-300 transition hover:bg-slate-800 hover:text-white"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded bg-slate-800 text-xs">
                {bt.icon}
              </span>
              {bt.label}
            </button>
          ))}
        </div>
        <button
          onClick={onClose}
          className="mt-2 w-full rounded-lg px-3 py-2 text-center text-xs text-slate-500 transition hover:bg-slate-800 hover:text-slate-400"
        >
          {t('common.cancel')}
        </button>
      </div>
    </div>
  );
};

// ─── Block Content Renderer ────────────────────────────────────────────────────

interface BlockContentProps {
  block: UniverseBlock;
  onUpdate: (content: BlockContent) => void;
  isEditing: boolean;
}

const BlockContent: React.FC<BlockContentProps> = ({ block, onUpdate, isEditing }) => {
  const { t } = useI18n();

  switch (block.blockType) {
    case 'rich-text':
      return <RichTextBlock block={block} onUpdate={onUpdate} isEditing={isEditing} />;
    case 'divider':
      return <DividerBlock />;
    case 'key-info':
      return <KeyInfoBlock block={block} onUpdate={onUpdate} isEditing={isEditing} />;
    case 'quote':
      return <QuoteBlock block={block} onUpdate={onUpdate} isEditing={isEditing} />;
    case 'list':
      return <ListBlock block={block} onUpdate={onUpdate} isEditing={isEditing} />;
    case 'image':
      return <ImageBlock block={block} onUpdate={onUpdate} isEditing={isEditing} />;
    case 'gallery':
      return <GalleryBlock block={block} onUpdate={onUpdate} isEditing={isEditing} />;
    case 'table':
      return <TableBlock block={block} onUpdate={onUpdate} isEditing={isEditing} />;
    case 'related-links':
      return <RelatedLinksBlock block={block} onUpdate={onUpdate} isEditing={isEditing} />;
    case 'entry-reference':
      return <EntryReferenceBlock block={block} onUpdate={onUpdate} isEditing={isEditing} />;
    case 'arc':
      return <ArcBlock block={block} onUpdate={onUpdate} isEditing={isEditing} />;
    default:
      return (
        <div className="rounded-lg border border-slate-700/50 bg-slate-800/30 p-4 text-center text-sm text-slate-500">
          {t('universe.entryView.blockType')}: {block.blockType}
        </div>
      );
  }
};

// ─── Sortable Block ────────────────────────────────────────────────────────────

interface SortableBlockProps {
  block: UniverseBlock;
  isEditing: boolean;
  isSelected: boolean;
  onSelect: () => void;
  onUpdate: (content: BlockContent) => void;
  onTitle: (title: string) => void;
  onDelete: () => void;
  onWidth: (width: BlockWidth) => void;
}

const SortableBlock: React.FC<SortableBlockProps> = ({
  block,
  isEditing,
  isSelected,
  onSelect,
  onUpdate,
  onTitle,
  onDelete,
  onWidth,
}) => {
  const { t } = useI18n();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: block.id,
  });

  // En una pantalla tactil el asa del arrastre necesita un area de pulsacion
  // grande y tiene que verse siempre: no hay raton que la revele al pasar
  // el puntero por encima. En el escritorio se queda como estaba.
  const esTactil = useMemo(() => esPantallaTactil(), []);

  const style: React.CSSProperties = {
    flexBasis: BLOCK_WIDTH[block.width],
    maxWidth: BLOCK_WIDTH[block.width],
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.6 : 1,
    zIndex: isDragging ? 20 : undefined,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group relative rounded-xl border bg-slate-900/60 transition ${
        isSelected
          ? 'border-violet-500/50 ring-1 ring-violet-500/20'
          : 'border-slate-800/60 hover:border-slate-700'
      }`}
      onClick={onSelect}
    >
      {/* Arrastrar y borrar */}
      {isEditing && (
        <div
          className={`absolute -left-1 top-1 z-10 flex gap-0.5 transition-opacity ${
            esTactil ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
          }`}
        >
          <button
            {...attributes}
            {...listeners}
            onClick={(e) => e.stopPropagation()}
            className={`flex cursor-grab items-center justify-center rounded-md bg-slate-800/90 text-slate-400 transition-colors hover:bg-slate-700 hover:text-slate-200 active:cursor-grabbing [touch-action:none] ${
              esTactil ? 'h-11 w-11' : 'h-6 w-6'
            }`}
            title={t('universe.blocks.dragBlock')}
          >
            <GripVertical className={esTactil ? 'h-4 w-4' : 'h-3.5 w-3.5'} />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md bg-red-600/80 text-white/80 transition-colors hover:bg-red-500"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Ancho del bloque */}
      {isEditing && (
        <div className="absolute -right-1 top-1 z-10 flex gap-0.5 transition-opacity opacity-0 group-hover:opacity-100">
          {ANCHOS.map((ancho) => (
            <button
              key={ancho}
              onClick={(e) => {
                e.stopPropagation();
                onWidth(ancho);
              }}
              className={`flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
                block.width === ancho
                  ? 'bg-violet-600/80 text-white'
                  : 'bg-slate-800/90 text-slate-400 hover:bg-slate-700 hover:text-slate-200'
              }`}
              title={t(
                ancho === 'full'
                  ? 'universe.blocks.widthFull'
                  : ancho === 'half'
                    ? 'universe.blocks.widthHalf'
                    : 'universe.blocks.widthThird',
              )}
            >
              <span className={`rounded-sm bg-current ${ANCHO_ICONO[ancho]} h-2`} />
            </button>
          ))}
        </div>
      )}

      {/* Contenido del bloque */}
      <div className={esTactil ? 'p-4 pl-10 pt-8' : 'p-4'}>
        {/* Titulo del bloque: lo que aparece encima de su contenido */}
        <div className={block.title || isEditing ? 'mb-3' : ''}>
          {isEditing ? (
            <input
              type="text"
              value={block.title ?? ''}
              onChange={(e) => onTitle(e.target.value)}
              onClick={(e) => e.stopPropagation()}
              placeholder={t('universe.blocks.blockTitlePlaceholder')}
              className="w-full rounded-lg border border-transparent bg-transparent px-1 py-0.5 text-sm font-semibold text-slate-300 outline-none transition-colors placeholder:font-normal placeholder:text-slate-600 hover:border-slate-700 focus:border-violet-500/50 focus:bg-slate-800/40"
            />
          ) : (
            block.title && (
              <h3 className="px-1 text-sm font-semibold uppercase tracking-wider text-slate-400">
                {block.title}
              </h3>
            )
          )}
        </div>

        <BlockContent
          block={block}
          onUpdate={(content) => onUpdate(content)}
          isEditing={isEditing}
        />
      </div>
    </div>
  );
};

// ─── BlockEditor (Main Component) ─────────────────────────────────────────────

interface BlockEditorProps {
  entryId: string;
  isEditing: boolean;
}

export const BlockEditor: React.FC<BlockEditorProps> = ({ entryId, isEditing }) => {
  const { t } = useI18n();
  const { blocks, addBlock, updateBlock, deleteBlock, reorderBlocks, updateEntry, entries } =
    useUniverseStore();

  const entryBlocks = [...(blocks.get(entryId) || [])].sort(
    (a, b) => a.blockOrder - b.blockOrder,
  );
  const entry = entries.find((e) => e.id === entryId);

  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [showAddMenu, setShowAddMenu] = useState(false);

  const sensors = useSensors(
    // Un poco de distancia: asi el arrastre no se confunde con el click.
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const ids = entryBlocks.map((b) => b.id);
    const desde = ids.indexOf(String(active.id));
    const hasta = ids.indexOf(String(over.id));
    if (desde === -1 || hasta === -1) return;

    await reorderBlocks(entryId, arrayMove(ids, desde, hasta));

    // El orden se guarda al soltar el bloque. Antes esperaba al boton de
    // guardar, y lo que se ordenaba se perdia al salir de la ficha sin
    // acordarse de pulsarlo.
    await guardarBloques();
  };

  /**
   * Guarda los bloques de la entrada tal como están ahora.
   *
   * El estado se lee del store y no de aqui: el cambio acaba de tocarlo y el
   * array que tiene este componente todavia es el anterior.
   */
  const guardarBloques = async () => {
    const estado = useUniverseStore.getState();
    const entrada = estado.entries.find((e) => e.id === entryId);
    const bloques = estado.blocks.get(entryId) || [];
    if (!entrada) return;

    try {
      await estado.updateEntry(entrada, bloques);
    } catch (error) {
      // El fallo queda en el store y el panel lo avisa: el cambio se ve en
      // pantalla, pero no ha llegado a la base de datos.
      console.error('No se pudieron guardar los bloques:', error);
    }
  };

  const handleAddBlock = async (blockType: BlockType) => {
    await addBlock(entryId, blockType);
  };

  const handleUpdateBlock = async (blockId: string, content: BlockContent) => {
    await updateBlock(blockId, { content });
  };

  const handleTitle = async (blockId: string, title: string) => {
    await updateBlock(blockId, { title });
  };

  const handleDeleteBlock = async (blockId: string) => {
    await deleteBlock(blockId);
    if (selectedBlockId === blockId) {
      setSelectedBlockId(null);
    }
  };

  const handleWidth = async (blockId: string, width: BlockWidth) => {
    await updateBlock(blockId, { width });
    // El ancho se guarda al momento, igual que el orden: si espera al boton
    // de guardar, se pierde al salir de la ficha.
    await guardarBloques();
  };

  const handleSave = async () => {
    if (entry) {
      await updateEntry(entry, entryBlocks);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Barra del editor */}
      {isEditing && (
        <div className="flex items-center justify-between border-b border-slate-800/60 bg-slate-900/50 px-4 py-3">
          <span className="text-xs text-slate-500">{entryBlocks.length} bloques</span>
          <button
            onClick={handleSave}
            className="rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-violet-500"
          >
            {t('common.save')}
          </button>
        </div>
      )}

      {/* Lista de bloques */}
      <div className="flex-1 overflow-y-auto p-4">
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext
            items={entryBlocks.map((b) => b.id)}
            strategy={rectSortingStrategy}
          >
            <div className="flex flex-wrap items-start gap-3">
              {entryBlocks.map((block) => (
                <SortableBlock
                  key={block.id}
                  block={block}
                  isEditing={isEditing}
                  isSelected={selectedBlockId === block.id}
                  onSelect={() => setSelectedBlockId(block.id)}
                  onUpdate={(content) => void handleUpdateBlock(block.id, content)}
                  onTitle={(title) => void handleTitle(block.id, title)}
                  onDelete={() => void handleDeleteBlock(block.id)}
                  onWidth={(width) => void handleWidth(block.id, width)}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>

        {/* Añadir un bloque */}
        {isEditing && (
          <button
            onClick={() => setShowAddMenu(true)}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-700/50 py-3 text-sm text-slate-500 transition hover:border-violet-500/50 hover:text-violet-400"
          >
            <Plus className="h-4 w-4" />
            {t('universe.blocks.addBlock')}
          </button>
        )}

        {showAddMenu && (
          <AddBlockMenu onAdd={handleAddBlock} onClose={() => setShowAddMenu(false)} />
        )}
      </div>
    </div>
  );
};

export default BlockEditor;
