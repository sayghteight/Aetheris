import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  PencilLine,
  Trash2,
  Star,
  Clock,
  ArrowLeft,
  User,
  MapPin,
  Users,
  Crown,
  PawPrint,
  Gem,
  Calendar,
  Lightbulb,
  FileText,
  GitBranch,
  ExternalLink,
  Loader2,
  BookOpen,
  ArrowUp,
  ArrowDown,
  Circle,
  Table as TableIcon,
} from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { useUniverseStore } from '../../store/universeStore';
import { useManuscriptStore } from '../../../../store/manuscriptStore';
import { useI18n } from '../../../../i18n';
import { BlockEditor } from '../editor/BlockEditor';
import { VoiceControl, createFieldTarget } from '../../../voice';
import type { UniverseEntry, EntryType, UniverseBlock, ArcBeat } from '../../types';
import { getEntryTypeColor, normalizarCitas, normalizarReferencias, BLOCK_WIDTH } from '../../types';
import { sanitizeHtml } from '../../../../utils/sanitize';

interface ProjectAsset {
  id: string;
  filename: string;
  mime_type: string;
  data: number[];
  created_at: string;
}

// ─── Type Icons Mapping ────────────────────────────────────────────────────────

const typeIcons: Record<EntryType, React.ComponentType<{ className?: string; color?: string }>> = {
  character: User,
  location: MapPin,
  faction: Users,
  kingdom: Crown,
  creature: PawPrint,
  item: Gem,
  event: Calendar,
  concept: Lightbulb,
  plotline: GitBranch,
  other: FileText,
};

// ─── Entry Header ──────────────────────────────────────────────────────────────

interface EntryHeaderProps {
  entry: UniverseEntry;
  onBack: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onToggleFeatured: () => void;
  isEditing: boolean;
  editedBriefDescription: string;
  onBriefDescriptionChange: (value: string) => void;
  editedAliases: string;
  onAliasesChange: (value: string) => void;
}

const EntryHeader: React.FC<EntryHeaderProps> = ({
  entry,
  onBack,
  onEdit,
  onDelete,
  onToggleFeatured,
  isEditing,
  editedBriefDescription,
  onBriefDescriptionChange,
  editedAliases,
  onAliasesChange,
}) => {
  const { t } = useI18n();
  const Icon = typeIcons[entry.entryType] || FileText;
  const color = getEntryTypeColor(entry.entryType);

  // ─── Dictado por voz ───────────────────────────────────────────────────────
  //
  // La descripcion breve y los alias de la entrada se pueden dictar. Los
  // cambios se guardan con los mismos ejecutores que usa el resto de la
  // ficha, de modo que el texto dictado se guarda igual que el tecleado.
  const descripcionRef = useRef<HTMLTextAreaElement>(null);
  const aliasRef = useRef<HTMLInputElement>(null);

  const cambioDescripcionRef = useRef(onBriefDescriptionChange);
  useEffect(() => {
    cambioDescripcionRef.current = onBriefDescriptionChange;
  }, [onBriefDescriptionChange]);

  const cambioAliasRef = useRef(onAliasesChange);
  useEffect(() => {
    cambioAliasRef.current = onAliasesChange;
  }, [onAliasesChange]);

  const destinoDescripcion = useMemo(
    () =>
      createFieldTarget(
        () => descripcionRef.current,
        (valor) => cambioDescripcionRef.current(valor)
      ),
    []
  );

  const destinoAlias = useMemo(
    () =>
      createFieldTarget(
        () => aliasRef.current,
        (valor) => cambioAliasRef.current(valor)
      ),
    []
  );

  return (
    <div className="border-b border-slate-800/60 bg-slate-900/50 px-6 py-4">
      <div className="flex items-center gap-4">
        {/* Back Button */}
        <button
          onClick={onBack}
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700/50 bg-slate-800/30 text-slate-400 transition hover:border-slate-600 hover:text-slate-200"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>

        {/* Type Icon */}
        <div
          className="flex h-12 w-12 items-center justify-center rounded-xl border"
          style={{
            borderColor: `${color}40`,
            backgroundColor: `${color}10`,
          }}
        >
          <Icon className="h-6 w-6" color={color} />
        </div>

        {/* Title & Meta */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold text-white truncate">{entry.name}</h1>
            {entry.isFeatured && (
              <Star className="h-5 w-5 shrink-0 fill-amber-500 text-amber-500" />
            )}
          </div>
          <div className="flex items-center gap-3 mt-1">
            <span
              className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium"
              style={{ backgroundColor: `${color}20`, color }}
            >
              {entry.entryType}
            </span>
            <span className="flex items-center gap-1 text-xs text-slate-500">
              <Clock className="h-3 w-3" />
              {new Date(entry.updatedAt).toLocaleDateString('es-ES', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              })}
            </span>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2">
          <button
            onClick={onToggleFeatured}
            className={`flex h-9 w-9 items-center justify-center rounded-lg border transition ${
              entry.isFeatured
                ? 'border-amber-500/50 bg-amber-500/20 text-amber-400'
                : 'border-slate-700/50 bg-slate-800/30 text-slate-400 hover:border-slate-600 hover:text-slate-200'
            }`}
            title={entry.isFeatured ? t('universe.entryView.removeFromFavorites') : t('universe.entryView.addToFavorites')}
          >
            <Star className={`h-4 w-4 ${entry.isFeatured ? 'fill-amber-500' : ''}`} />
          </button>
          <button
            onClick={onDelete}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700/50 bg-slate-800/30 text-slate-400 transition hover:border-red-500/50 hover:bg-red-500/10 hover:text-red-400"
            title={t('universe.entryView.deleteEntry')}
          >
            <Trash2 className="h-4 w-4" />
          </button>
          {!isEditing && (
            <button
              onClick={onEdit}
              className="flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-violet-500"
            >
              <PencilLine className="h-4 w-4" />
              {t('universe.entryView.edit')}
            </button>
          )}
        </div>
      </div>

      {/* Brief Description */}
      {isEditing ? (
        <div className="mt-4 flex items-start gap-2">
          <textarea
            ref={descripcionRef}
            value={editedBriefDescription}
            onChange={(e) => onBriefDescriptionChange(e.target.value)}
            placeholder={t('universe.wizard.descriptionPlaceholder')}
            rows={2}
            className="flex-1 min-w-0 rounded-lg border border-slate-700/50 bg-slate-800/50 px-3 py-2 text-sm text-slate-300 placeholder-slate-600 outline-none transition focus:border-violet-500/50 focus:ring-1 focus:ring-violet-500/30 resize-none"
          />
          <VoiceControl target={destinoDescripcion} />
        </div>
      ) : editedBriefDescription ? (
        <div
          className="mt-4 text-sm text-slate-400 prose prose-invert prose-sm max-w-none"
          dangerouslySetInnerHTML={{ __html: sanitizeHtml(editedBriefDescription) }}
        />
      ) : null}

      {/* Alias: otras formas de escribir el nombre */}
      {isEditing ? (
        <div className="mt-4">
          <label className="block text-xs text-slate-400 mb-2">
            {t('universe.wizard.aliases')}
          </label>
          <input
            ref={aliasRef}
            type="text"
            value={editedAliases}
            onChange={(e) => onAliasesChange(e.target.value)}
            placeholder={t('universe.wizard.aliasesPlaceholder')}
            className="w-full rounded-lg border border-slate-700/50 bg-slate-800/50 px-3 py-2 text-sm text-slate-300 placeholder-slate-600 outline-none transition focus:border-violet-500/50 focus:ring-1 focus:ring-violet-500/30"
          />
          <div className="mt-1.5 flex items-start justify-between gap-2">
            <p className="text-xs text-slate-500">
              {t('universe.wizard.aliasesHint')}
            </p>
            <VoiceControl target={destinoAlias} />
          </div>
        </div>
      ) : (
        entry.aliases &&
        entry.aliases.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500">
              {t('universe.wizard.aliases')}
            </span>
            {entry.aliases.map((alias) => (
              <span
                key={alias}
                className="rounded bg-slate-800/60 px-2 py-0.5 text-xs text-slate-400"
              >
                {alias}
              </span>
            ))}
          </div>
        )
      )}

      {/* Tags */}
      {entry.tags && entry.tags.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {entry.tags.map((tag) => (
            <span
              key={tag}
              className="rounded bg-slate-800/60 px-2 py-0.5 text-xs text-slate-400"
            >
              {tag}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

// ─── UniverseEntryView ─────────────────────────────────────────────────────────

interface UniverseEntryViewProps {
  entryId: string;
  onBack: () => void;
}

export const UniverseEntryView: React.FC<UniverseEntryViewProps> = ({
  entryId,
  onBack,
}) => {
  const { t, language } = useI18n();
  const {
    entries,
    blocks,
    relations,
    entryTypes,
    updateEntry,
    deleteEntry,
  } = useUniverseStore();
  const isSpanish = language === 'es';

  const entry = entries.find((e) => e.id === entryId);
  const entryBlocks = blocks.get(entryId) || [];

  const [isEditing, setIsEditing] = React.useState(false);
  const [editedBriefDescription, setEditedBriefDescription] = React.useState('');
  const [editedAliases, setEditedAliases] = React.useState('');

  React.useEffect(() => {
    if (entry) {
      setEditedBriefDescription(entry.briefDescription || '');
      setEditedAliases((entry.aliases || []).join(', '));
    }
  }, [entry?.id]);

  if (!entry) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="text-center">
          <FileText className="mx-auto h-12 w-12 text-slate-700" />
          <p className="mt-4 text-slate-400">{t('universe.entryView.entryNotFound')}</p>
          <button
            onClick={onBack}
            className="mt-4 text-sm text-violet-400 hover:text-violet-300"
          >
            {t('universe.entryView.backToIndex')}
          </button>
        </div>
      </div>
    );
  }

  const handleEdit = () => {
    setEditedBriefDescription(entry.briefDescription || '');
    setIsEditing(true);
  };

  const handleBackToView = () => setIsEditing(false);

  const handleDelete = async () => {
    if (window.confirm(`${t('universe.entryView.areYouSureDelete')} "${entry.name}"?`)) {
      await deleteEntry(entry.id);
      onBack();
    }
  };

  const handleToggleFeatured = async () => {
    await updateEntry(entry, entryBlocks);
  };

  const handleSave = async (updatedBlocks: typeof entryBlocks) => {
    await updateEntry(
      {
        ...entry,
        briefDescription: editedBriefDescription,
        aliases: editedAliases
          .split(',')
          .map((alias) => alias.trim())
          .filter(Boolean),
        updatedAt: new Date().toISOString(),
      },
      updatedBlocks
    );
    setIsEditing(false);
  };

  // Get related entries
  const relatedEntries = relations
    .filter((r) => r.sourceEntryId === entryId || r.targetEntryId === entryId)
    .map((r) => {
      const relatedId = r.sourceEntryId === entryId ? r.targetEntryId : r.sourceEntryId;
      return entries.find((e) => e.id === relatedId);
    })
    .filter(Boolean) as UniverseEntry[];

  return (
    <div className="flex h-full min-h-0 flex-col">
      <EntryHeader
        entry={entry}
        onBack={onBack}
        onEdit={handleEdit}
        onDelete={handleDelete}
        onToggleFeatured={handleToggleFeatured}
        isEditing={isEditing}
        editedBriefDescription={editedBriefDescription}
        onBriefDescriptionChange={setEditedBriefDescription}
        editedAliases={editedAliases}
        onAliasesChange={setEditedAliases}
      />

      {/* Character Status Selector */}
      {isEditing && entry.entryType === 'character' && (
        <div className="px-6 py-3 border-b border-slate-800/60 bg-slate-900/30">
          <label className="block text-xs text-slate-400 mb-2">{t('characterTracking.status')}</label>
          <div className="flex gap-2">
            {(['alive', 'dead', 'missing'] as const).map((status) => {
              const isSelected = (entry.metadata?.status as string) === status;
              const statusColors = {
                alive: { bg: 'bg-emerald-500/20', text: 'text-emerald-400', border: 'border-emerald-500/50' },
                dead: { bg: 'bg-red-500/20', text: 'text-red-400', border: 'border-red-500/50' },
                missing: { bg: 'bg-amber-500/20', text: 'text-amber-400', border: 'border-amber-500/50' },
              };
              const labels = {
                alive: t('characterTracking.statusAlive'),
                dead: t('characterTracking.statusDead'),
                missing: t('characterTracking.statusMissing'),
              };
              return (
                <button
                  key={status}
                  type="button"
                  onClick={() => {
                    const newMetadata = { ...entry.metadata, status };
                    updateEntry({ ...entry, metadata: newMetadata }, entryBlocks);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    isSelected
                      ? `${statusColors[status].bg} ${statusColors[status].text} ${statusColors[status].border}`
                      : 'bg-slate-800/30 text-slate-400 border-slate-700/50 hover:border-slate-600'
                  }`}
                >
                  {labels[status]}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Block Editor / Viewer */}
      <div className="flex-1 overflow-y-auto scrollbar-thin scrollbar-thumb-slate-700 scrollbar-track-slate-950">
        {isEditing ? (
          <BlockEditor entryId={entryId} isEditing={true} />
        ) : (
          <div className="mx-auto w-full max-w-6xl px-4 py-6">
            {/* Read Mode: Render blocks */}
            <div className="flex flex-wrap items-start gap-3">
              {[...entryBlocks]
                .sort((a, b) => a.blockOrder - b.blockOrder)
                .map((block) => (
                  <div
                    key={block.id}
                    style={{
                      flexBasis: BLOCK_WIDTH[block.width],
                      maxWidth: BLOCK_WIDTH[block.width],
                    }}
                  >
                    <ReadModeBlock block={block} />
                  </div>
                ))}
            </div>

            {/* Related Entries */}
            {relatedEntries.length > 0 && (
              <div className="mt-8 border-t border-slate-800/60 pt-6">
                <h3 className="mb-4 text-sm font-medium text-slate-400">
                  {t('universe.entryView.relatedEntries')}
                </h3>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {relatedEntries.map((related) => {
                    const Icon = typeIcons[related.entryType] || FileText;
                    const color = getEntryTypeColor(related.entryType);
                    return (
                      <div
                        key={related.id}
                        className="flex items-center gap-3 rounded-xl border border-slate-800/60 bg-slate-900/40 p-3 transition hover:border-slate-700"
                      >
                        <div
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border"
                          style={{
                            borderColor: `${color}40`,
                            backgroundColor: `${color}10`,
                          }}
                        >
                          <Icon className="h-4 w-4" color={color} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-slate-200">
                            {related.name}
                          </p>
                          <p className="truncate text-xs text-slate-500">
                            {entryTypes.find((t) => t.id === related.entryType)?.[isSpanish ? 'nameEs' : 'nameEn']}
                          </p>
                        </div>
                        <ExternalLink className="h-4 w-4 text-slate-600" />
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Edit Mode Footer */}
      {isEditing && (
        <div className="flex items-center justify-between border-t border-slate-800/60 bg-slate-900/50 px-6 py-3">
          <button
            onClick={handleBackToView}
            className="text-sm text-slate-400 hover:text-slate-200"
          >
            {t('universe.entryView.cancel')}
          </button>
          <button
            onClick={() => handleSave(entryBlocks)}
            className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-violet-500"
          >
            {t('universe.entryView.saveChanges')}
          </button>
        </div>
      )}
    </div>
  );
};

// ─── Gallery View (loads assets from DB) ───────────────────────────────────────

const GalleryView: React.FC<{ assetIds: string[]; layout: 'grid' | 'masonry' | 'carousel' }> = ({ assetIds, layout }) => {
  const [imageUrls, setImageUrls] = useState<Map<string, string>>(new Map());
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const loadAssets = async () => {
      setIsLoading(true);
      const newUrls = new Map<string, string>();

      for (const assetId of assetIds) {
        try {
          const asset = await invoke<ProjectAsset | null>('get_asset', { id: assetId });
          if (asset && asset.data) {
            const uint8Array = new Uint8Array(asset.data);
            const blob = new Blob([uint8Array], { type: asset.mime_type });
            newUrls.set(assetId, URL.createObjectURL(blob));
          }
        } catch (e) {
          console.error('Error loading asset:', assetId, e);
        }
      }

      setImageUrls(newUrls);
      setIsLoading(false);
    };

    loadAssets();
  }, [assetIds.join(',')]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center rounded-lg border border-slate-700/50 bg-slate-800/30 py-8">
        <Loader2 className="h-6 w-6 animate-spin text-slate-500" />
      </div>
    );
  }

  if (layout === 'carousel') {
    return (
      <div className="mb-4">
        <div className="flex overflow-x-auto gap-2 pb-2">
          {assetIds.map((id, idx) => (
            imageUrls.has(id) && (
              <img
                key={idx}
                src={imageUrls.get(id)}
                alt={`Imagen ${idx + 1}`}
                className="h-32 w-auto rounded-lg shrink-0 object-cover"
              />
            )
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className={`mb-4 grid gap-2 ${layout === 'masonry' ? 'columns-2' : 'grid-cols-2 sm:grid-cols-3'}`}>
      {assetIds.map((id, idx) => (
        imageUrls.has(id) && (
          <img
            key={idx}
            src={imageUrls.get(id)}
            alt={`Imagen ${idx + 1}`}
            className="rounded-lg w-full"
          />
        )
      ))}
    </div>
  );
};

// ─── Read Mode Block ───────────────────────────────────────────────────────────

/**
 * Un bloque de la ficha, tal y como se lee.
 *
 * El titulo va encima del contenido: es lo que permite recorrer una ficha
 * larga por apartados.
 */
const ReadModeBlock: React.FC<{ block: UniverseBlock }> = ({ block }) => (
  <>
    {block.title && (
      <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-slate-400">
        {block.title}
      </h3>
    )}
    <ReadModeContent block={block} />
  </>
);

const ReadModeContent: React.FC<{ block: UniverseBlock }> = ({ block }) => {
  const { t } = useI18n();
  const { entries } = useUniverseStore();
  const { nodes: manuscriptNodes } = useManuscriptStore();
  const content = block.content;

  switch (block.blockType) {
    case 'rich-text':
      return (
        <div
          className="prose prose-invert prose-sm max-w-none mb-4"
          dangerouslySetInnerHTML={{
            __html: sanitizeHtml((content as { type: 'rich-text'; html: string }).html || ''),
          }}
        />
      );

    case 'divider':
      return (
        <div className="flex items-center justify-center py-4 mb-4">
          <div className="h-px w-full bg-gradient-to-r from-transparent via-slate-600 to-transparent" />
        </div>
      );

    case 'key-info': {
      const { fields } = content as { type: 'key-info'; fields: Array<{ label: string; value: string; icon?: string }> };
      if (!fields || fields.length === 0) return null;
      return (
        <div className="mb-4 rounded-xl border border-slate-800/60 bg-slate-900/40 p-4">
          <div className="grid gap-3">
            {fields.map((field, idx) => (
              <div key={idx} className="flex items-center gap-3">
                {field.icon && <span className="text-sm">{field.icon}</span>}
                <span className="text-xs font-medium text-slate-500">{field.label}</span>
                <span className="text-sm text-slate-300">{field.value}</span>
              </div>
            ))}
          </div>
        </div>
      );
    }

    case 'quote': {
      // Un bloque de citas puede traer varias: se muestran todas.
      const { items } = normalizarCitas(content);
      if (items.length === 0) return null;

      return (
        <div className="mb-4 space-y-4">
          {items.map((cita) => (
            <blockquote key={cita.id} className="border-l-2 border-violet-500/50 pl-4 italic text-slate-400">
              <p>{cita.text}</p>
              {cita.attribution && (
                <footer className="mt-2 text-xs text-slate-500">
                  — {cita.attribution}
                  {cita.source && <span className="text-slate-600"> ({cita.source})</span>}
                </footer>
              )}
            </blockquote>
          ))}
        </div>
      );
    }

    case 'list': {
      const { style, items } = content as { type: 'list'; style: 'bullet' | 'numbered' | 'checklist'; items: Array<{ id: string; text: string; checked?: boolean }> };
      if (!items || items.length === 0) return null;
      return (
        <ul
          className={`mb-4 space-y-1 ${
            style === 'numbered' ? 'list-decimal pl-5' : style === 'checklist' ? 'list-none' : 'list-disc pl-5'
          }`}
        >
          {items.map((item) => (
            <li
              key={item.id}
              className={`text-sm ${style === 'checklist' ? 'flex items-center gap-2' : ''} ${
                item.checked ? 'text-slate-500 line-through' : 'text-slate-300'
              }`}
            >
              {style === 'checklist' && (
                <span
                  className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border text-[10px] ${
                    item.checked ? 'border-violet-500/60 bg-violet-500/30 text-violet-300' : 'border-slate-600'
                  }`}
                >
                  {item.checked && '✓'}
                </span>
              )}
              <span>{item.text}</span>
            </li>
          ))}
        </ul>
      );
    }

    case 'table': {
      // El bloque de tabla no estaba en el modo lectura: caia en el "bloque
      // desconocido" y no se veia nada.
      const { headers, rows } = content as { type: 'table'; headers: string[]; rows: string[][] };
      const columnas = headers || [];
      const filas = rows || [];

      if (columnas.length === 0 && filas.length === 0) {
        return (
          <div className="mb-4 flex items-center justify-center rounded-lg border border-slate-700/50 bg-slate-800/30 py-8 text-center">
            <div className="text-slate-500">
              <TableIcon className="mx-auto mb-2 h-8 w-8 opacity-50" />
              <p className="text-sm">{t('universe.blocks.noData')}</p>
            </div>
          </div>
        );
      }

      // Una fila puede traer mas celdas que la cabecera: se pinta el ancho
      // maximo para no perder celdas al leer.
      const numColumnas = Math.max(columnas.length, ...filas.map((f) => f.length), 0);

      return (
        <div className="mb-4 overflow-x-auto rounded-lg border border-slate-800/60 bg-slate-900/40">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-700/50">
                {Array.from({ length: numColumnas }).map((_, idx) => (
                  <th key={idx} className="px-3 py-2 text-left font-medium text-slate-400">
                    {columnas[idx] ?? ''}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filas.map((row, rowIdx) => (
                <tr key={rowIdx} className="border-b border-slate-800/50 last:border-0">
                  {Array.from({ length: numColumnas }).map((_, cellIdx) => (
                    <td key={cellIdx} className="px-3 py-2 text-slate-300">
                      {row[cellIdx] ?? ''}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    case 'arc': {
      const { beats } = content as { type: 'arc'; beats: ArcBeat[] };
      if (!beats || beats.length === 0) return null;

      return (
        <ol className="mb-4 space-y-2">
          {beats.map((beat, idx) => {
            const DirectionIcon =
              beat.direction === 'up' ? ArrowUp : beat.direction === 'down' ? ArrowDown : Circle;
            return (
              <li key={beat.id} className="flex items-start gap-3">
                <span className="mt-0.5 w-4 shrink-0 text-right text-xs text-slate-500">{idx + 1}</span>
                <DirectionIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-violet-400" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-200">{beat.title}</p>
                  {beat.note && <p className="text-xs text-slate-500">{beat.note}</p>}
                </div>
              </li>
            );
          })}
        </ol>
      );
    }

    case 'entry-reference': {
      // Un bloque de referencias puede traer varias: se muestran todas.
      const { references } = normalizarReferencias(content);
      // Las que estan a medio hacer —sin elegir nada todavia— no se teach.
      const lasQueSi = references.filter((referencia) => referencia.referenceId);

      if (lasQueSi.length === 0) {
        return (
          <div className="mb-4 rounded-lg border border-slate-700/50 bg-slate-800/30 p-4 text-center text-sm text-slate-500">
            {t('universe.blocks.noReference')}
          </div>
        );
      }

      return (
        <div className="mb-4 space-y-3">
          {lasQueSi.map((referencia) => {
            const isChapter = referencia.referenceType === 'chapter';
            const referencedEntry = !isChapter
              ? entries.find((e) => e.id === referencia.referenceId)
              : null;
            const referencedChapter = isChapter
              ? manuscriptNodes.find((n) => n.id === referencia.referenceId)
              : null;

            if (!referencedEntry && !referencedChapter) {
              return (
                <div
                  key={referencia.id}
                  className="rounded-lg border border-red-500/50 bg-red-500/10 p-4 text-center text-sm text-red-400"
                >
                  {t('universe.entryView.referenceNotFound')}
                </div>
              );
            }

            const displayName = isChapter ? referencedChapter?.title : referencedEntry?.name;
            const Icon = isChapter ? BookOpen : typeIcons[referencedEntry!.entryType] || FileText;
            const color = isChapter ? '#f59e0b' : getEntryTypeColor(referencedEntry!.entryType);
            const displaySubtype = isChapter
              ? referencedChapter?.type === 'chapter'
                ? t('universe.blocks.chapter')
                : t('universe.blocks.scene')
              : referencedEntry?.entryType;

            return (
              <div key={referencia.id}>
                <div
                  className="flex items-center gap-3 rounded-lg border p-4"
                  style={{ borderColor: `${color}40`, backgroundColor: `${color}10` }}
                >
                  <div
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border"
                    style={{ borderColor: `${color}40`, backgroundColor: `${color}15` }}
                  >
                    <Icon className="h-4 w-4" color={color} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium" style={{ color }}>
                      {displayName}
                    </p>
                    <p className="truncate text-xs text-slate-500">{displaySubtype}</p>
                  </div>
                </div>
                {referencia.note && (
                  <p className="mt-1 pl-1 text-xs italic text-slate-500">{referencia.note}</p>
                )}
              </div>
            );
          })}
        </div>
      );
    }

    case 'gallery': {
      const { assetIds, layout } = content as { type: 'gallery'; assetIds: string[]; layout?: 'grid' | 'masonry' | 'carousel' };
      if (!assetIds || assetIds.length === 0) return null;

      return (
        <GalleryView assetIds={assetIds} layout={layout || 'grid'} />
      );
    }

    case 'image': {
      const { assetId } = content as { type: 'image'; assetId: string; caption?: string; alt?: string; size?: 'small' | 'medium' | 'large' };
      if (!assetId) return null;

      return (
        <GalleryView assetIds={[assetId]} layout="grid" />
      );
    }

    case 'related-links': {
      const { links } = content as { type: 'related-links'; links: Array<{ id: string; label: string; url: string }> };
      if (!links || links.length === 0) return null;

      
      return (
        <div className="mb-4 rounded-lg border border-slate-700/50 bg-slate-800/30 p-4">
          <h4 className="mb-2 text-sm font-medium text-slate-400">{t('universe.blocks.relatedLinks')}</h4>
          <ul className="space-y-1">
            {links.map((link) => (
              <li key={link.id}>
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-violet-400 hover:text-violet-300"
                >
                  {link.label || link.url}
                </a>
              </li>
            ))}
          </ul>
        </div>
      );
    }
    
    default:
      return (
        <div className="mb-4 rounded-lg border border-slate-700/50 bg-slate-800/30 p-4 text-center text-sm text-slate-500">
          {t('universe.entryView.blockType')} {block.blockType}
        </div>
      );
  }
};

export default UniverseEntryView;
