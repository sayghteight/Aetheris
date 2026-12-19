import React, { useEffect, useRef, useState } from 'react';
import {
  CorkboardCard as Card,
  STATUS_COLORS,
  STATUS_ORDER,
  useCorkboardStore,
} from '../../store/corkboardStore';
import { useI18n } from '../../i18n';
import { useNavigationStore } from '../../store/navigationStore';
import { useTabStore } from '../../store/tabStore';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Popover } from './Popover';
import { TagDialog } from './TagDialog';
import {
  AlertTriangle,
  Check,
  FileText,
  GitBranch,
  GripVertical,
  Info,
  MapPin,
  StickyNote,
  User,
} from 'lucide-react';

/** Milisegundos que se espera antes de guardar la sinopsis. */
const AUTOSAVE_DELAY = 600;

interface CorkboardCardProps {
  card: Card;
  /** Si la tarjeta se puede arrastrar. */
  draggable?: boolean;
}

/**
 * Una escena del manuscrito vista como tarjeta.
 *
 * La sinopsis se edita aqui mismo y se guarda sola: es el mismo campo que
 * edita la vista del manuscrito, no una copia.
 */
export const CorkboardSceneCard: React.FC<CorkboardCardProps> = ({ card, draggable = false }) => {
  const { t } = useI18n();
  const { updateSynopsis, updateStatus, setCardTags, setCardPlotlines, data } = useCorkboardStore();
  const setActiveSceneId = useNavigationStore((s) => s.setActiveSceneId);
  const openTab = useTabStore((s) => s.openTab);

  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: card.id, disabled: !draggable });

  const [draft, setDraft] = useState(card.synopsis ?? '');
  const [tagDialogOpen, setTagDialogOpen] = useState(false);
  const savedRef = useRef(card.synopsis ?? '');

  // Si la sinopsis cambia desde fuera (otra vista), el texto de la tarjeta se
  // actualiza, salvo que se este escribiendo en ese momento.
  useEffect(() => {
    if ((card.synopsis ?? '') !== savedRef.current) {
      savedRef.current = card.synopsis ?? '';
      setDraft(card.synopsis ?? '');
    }
  }, [card.synopsis]);

  // Guardado automatico: se escribe en el almacen y se manda al backend.
  useEffect(() => {
    if (draft === savedRef.current) return;

    const timer = setTimeout(() => {
      savedRef.current = draft;
      void updateSynopsis(card.id, draft);
    }, AUTOSAVE_DELAY);

    return () => clearTimeout(timer);
  }, [draft, card.id, updateSynopsis]);

  const openScene = () => {
    setActiveSceneId(card.id);
    openTab({ type: 'scene', title: card.title, resourceId: card.id });
  };

  const cycleStatus = () => {
    const index = STATUS_ORDER.indexOf(card.status as typeof STATUS_ORDER[number]);
    const next = STATUS_ORDER[(index + 1) % STATUS_ORDER.length];
    void updateStatus(card.id, next);
  };

  const toggleTag = (tagId: string) => {
    const ids = card.tags.map((tag) => tag.id);
    const next = ids.includes(tagId) ? ids.filter((id) => id !== tagId) : [...ids, tagId];
    void setCardTags(card.id, next);
  };

  const togglePlotline = (plotlineId: string) => {
    const ids = card.plotlines.map((plotline) => plotline.id);
    const next = ids.includes(plotlineId)
      ? ids.filter((id) => id !== plotlineId)
      : [...ids, plotlineId];
    void setCardPlotlines(card.id, next);
  };

  const accent = card.tags[0]?.color;

  return (
    <div
      ref={setNodeRef}
      style={{
        borderLeftColor: accent,
        borderLeftWidth: accent ? 3 : undefined,
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.4 : 1,
      }}
      className="flex flex-col gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-3 transition-colors hover:border-[var(--color-brand)]/50"
    >
      {/* Etiquetas y numero de escena */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1">
          {/* El asa de arrastre: es lo unico que se arrastra, para no
              estorbar a la edicion de la sinopsis. */}
          <button
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            disabled={!draggable}
            title={draggable ? t('corkboard.dragHandle') : t('corkboard.dragDisabled')}
            className={`shrink-0 rounded p-0.5 transition-colors ${
              draggable
                ? 'cursor-grab text-[var(--color-text-muted)] hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-secondary)] active:cursor-grabbing'
                : 'cursor-default text-[var(--color-text-muted)]/40'
            }`}
          >
            <GripVertical className="h-3.5 w-3.5" />
          </button>

          <div className="flex flex-wrap items-center gap-1 min-w-0">
            {card.tags.map((tag) => (
              <span
                key={tag.id}
                className="max-w-[120px] truncate rounded-md border px-1.5 py-0.5 text-[10px] font-medium"
                style={{
                  backgroundColor: `${tag.color}22`,
                  borderColor: `${tag.color}55`,
                  color: tag.color,
                }}
              >
                {tag.name}
              </span>
            ))}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <span className="font-mono text-[10px] text-[var(--color-text-muted)]">
            {card.number}
          </span>

          <button
            onClick={cycleStatus}
            title={`${t('corkboard.status')}: ${t(`corkboard.statuses.${card.status}`)}`}
            className="h-2.5 w-2.5 rounded-full transition-transform hover:scale-125"
            style={{ backgroundColor: STATUS_COLORS[card.status] ?? '#64748b' }}
          />

          <Popover
            align="right"
            trigger={<span className="text-sm leading-none text-[var(--color-text-muted)]">···</span>}
            buttonClassName="px-1 rounded hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-primary)]"
          >
            {(close) => (
              <div className="max-h-[320px] overflow-y-auto">
                {/* Estado */}
                <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
                  {t('corkboard.status')}
                </p>
                {STATUS_ORDER.map((status) => (
                  <button
                    key={status}
                    onClick={() => {
                      void updateStatus(card.id, status);
                      close();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-hover)]"
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: STATUS_COLORS[status] }}
                    />
                    <span className="flex-1">{t(`corkboard.statuses.${status}`)}</span>
                    {card.status === status && <Check className="h-3 w-3" />}
                  </button>
                ))}

                {/* Etiquetas */}
                <p className="mt-2 border-t border-[var(--color-border-subtle)] px-2 pt-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
                  {t('corkboard.tags')}
                </p>
                {(data?.tags ?? []).map((tag) => {
                  const checked = card.tags.some((c) => c.id === tag.id);
                  return (
                    <button
                      key={tag.id}
                      onClick={() => toggleTag(tag.id)}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-hover)]"
                    >
                      <span
                        className="h-2 w-2 rounded-sm"
                        style={{ backgroundColor: tag.color }}
                      />
                      <span className="flex-1 truncate">{tag.name}</span>
                      {checked && <Check className="h-3 w-3" />}
                    </button>
                  );
                })}
                <button
                  onClick={() => setTagDialogOpen(true)}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-[var(--color-brand)] hover:bg-[var(--color-bg-hover)]"
                >
                  <StickyNote className="h-3 w-3" />
                  {t('corkboard.newTag')}
                </button>

                {/* Lineas narrativas */}
                <p className="mt-2 border-t border-[var(--color-border-subtle)] px-2 pt-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
                  {t('corkboard.plotlines')}
                </p>
                {(data?.plotlines ?? []).length === 0 && (
                  <p className="px-2 py-1.5 text-[10px] text-[var(--color-text-muted)]">
                    {t('corkboard.noPlotlines')}
                  </p>
                )}
                {(data?.plotlines ?? []).map((plotline) => {
                  const checked = card.plotlines.some((p) => p.id === plotline.id);
                  return (
                    <button
                      key={plotline.id}
                      onClick={() => togglePlotline(plotline.id)}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-hover)]"
                    >
                      <span
                        className="h-2 w-2 rounded-sm"
                        style={{ backgroundColor: plotline.color }}
                      />
                      <span className="flex-1 truncate">{plotline.name}</span>
                      {checked && <Check className="h-3 w-3" />}
                    </button>
                  );
                })}

                <button
                  onClick={() => {
                    openScene();
                    close();
                  }}
                  className="mt-2 flex w-full items-center gap-2 border-t border-[var(--color-border-subtle)] px-2 pt-2 text-left text-xs text-[var(--color-brand)] hover:bg-[var(--color-bg-hover)]"
                >
                  <FileText className="h-3 w-3" />
                  {t('corkboard.openScene')}
                </button>
              </div>
            )}
          </Popover>
        </div>
      </div>

      {/* Titulo */}
      <button
        onClick={openScene}
        className="text-left text-sm font-semibold text-[var(--color-text-primary)] hover:text-[var(--color-brand)]"
      >
        {card.title}
      </button>

      {/* Sinopsis */}
      <textarea
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (draft !== savedRef.current) {
            savedRef.current = draft;
            void updateSynopsis(card.id, draft);
          }
        }}
        rows={3}
        placeholder={t('corkboard.synopsisPlaceholder')}
        className="w-full resize-none rounded-lg border border-[var(--color-border)] bg-[var(--color-input-bg)] px-2 py-1.5 text-xs leading-relaxed text-[var(--color-text-secondary)] outline-none transition-colors placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-brand)]"
      />

      {/* Personajes, lugares y lineas */}
      {(card.characters.length > 0 || card.locations.length > 0 || card.plotlines.length > 0) && (
        <div className="flex flex-wrap gap-1">
          {card.characters.slice(0, 3).map((character) => (
            <span
              key={character.id}
              className="flex items-center gap-1 text-[10px] text-[var(--color-text-muted)]"
              title={character.name}
            >
              <User className="h-2.5 w-2.5" style={{ color: character.color }} />
              <span className="max-w-[70px] truncate">{character.name}</span>
            </span>
          ))}
          {card.characters.length > 3 && (
            <span className="text-[10px] text-[var(--color-text-muted)]">
              +{card.characters.length - 3}
            </span>
          )}

          {card.locations.slice(0, 2).map((location) => (
            <span
              key={location.id}
              className="flex items-center gap-1 text-[10px] text-[var(--color-text-muted)]"
              title={location.name}
            >
              <MapPin className="h-2.5 w-2.5" style={{ color: location.color }} />
              <span className="max-w-[70px] truncate">{location.name}</span>
            </span>
          ))}

          {card.plotlines.map((plotline) => (
            <span
              key={plotline.id}
              className="flex items-center gap-1 text-[10px] text-[var(--color-text-muted)]"
              title={plotline.name}
            >
              <GitBranch className="h-2.5 w-2.5" style={{ color: plotline.color }} />
              <span className="max-w-[70px] truncate">{plotline.name}</span>
            </span>
          ))}
        </div>
      )}

      {/* Pie: avisos y tamano */}
      <div className="flex items-center justify-between gap-2 border-t border-[var(--color-border-subtle)] pt-2">
        <div className="flex items-center gap-2">
          {card.warnings.includes('no_synopsis') && (
            <span title={t('corkboard.warningNoSynopsis')} className="text-[var(--color-accent)]">
              <AlertTriangle className="h-3 w-3" />
            </span>
          )}
          {card.warnings.includes('no_content') && (
            <span title={t('corkboard.warningNoContent')} className="text-[var(--color-danger)]">
              <FileText className="h-3 w-3" />
            </span>
          )}
          {card.warnings.includes('short') && (
            <span title={t('corkboard.warningShort')} className="text-[var(--color-text-muted)]">
              <Info className="h-3 w-3" />
            </span>
          )}
          {card.warnings.includes('no_characters') && (
            <span title={t('corkboard.warningNoCharacters')} className="text-[var(--color-text-muted)]">
              <User className="h-3 w-3" />
            </span>
          )}
        </div>

        <span className="text-[10px] text-[var(--color-text-muted)]">
          {card.words} {t('corkboard.words')}
        </span>
      </div>

      {tagDialogOpen && (
        <TagDialog
          tag={null}
          onClose={() => setTagDialogOpen(false)}
          onSaved={(tag) => {
            setTagDialogOpen(false);
            void setCardTags(card.id, [...card.tags.map((t) => t.id), tag.id]);
          }}
        />
      )}
    </div>
  );
};

/**
 * La copia de la tarjeta que se ve mientras se arrastra.
 *
 * No es la tarjeta de verdad: si lo fuera, tendria dos veces el mismo id en el
 * arbol de arrastre y la deteccion de colisiones se liaria.
 */
export const CorkboardCardPreview: React.FC<{ card: Card }> = ({ card }) => {
  const accent = card.tags[0]?.color;

  return (
    <div
      className="w-64 rotate-2 rounded-xl border border-[var(--color-brand)] bg-[var(--color-bg-secondary)] p-3 shadow-xl"
      style={{
        borderLeftColor: accent,
        borderLeftWidth: accent ? 3 : undefined,
      }}
    >
      <div className="flex items-center gap-1">
        {card.tags.map((tag) => (
          <span
            key={tag.id}
            className="max-w-[100px] truncate rounded-md border px-1.5 py-0.5 text-[10px] font-medium"
            style={{
              backgroundColor: `${tag.color}22`,
              borderColor: `${tag.color}55`,
              color: tag.color,
            }}
          >
            {tag.name}
          </span>
        ))}
        <span className="ml-auto font-mono text-[10px] text-[var(--color-text-muted)]">
          {card.number}
        </span>
      </div>

      <p className="mt-1.5 text-sm font-semibold text-[var(--color-text-primary)]">
        {card.title}
      </p>

      {card.synopsis && (
        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--color-text-muted)]">
          {card.synopsis}
        </p>
      )}
    </div>
  );
};
