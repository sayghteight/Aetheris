import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CorkboardCard as Card,
  CorkboardEntity,
  CorkboardEntityType,
  STATUS_COLORS,
  STATUS_ORDER,
  useCorkboardStore,
} from '../../store/corkboardStore';
import { useI18n } from '../../i18n';
import { useNavigationStore } from '../../store/navigationStore';
import { useTabStore } from '../../store/tabStore';
import { esPantallaTactil } from '../../utils/platform';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Popover } from './Popover';
import { TagDialog } from './TagDialog';
import {
  AlertTriangle,
  Calendar,
  Check,
  Crown,
  FileText,
  Gem,
  GitBranch,
  GripVertical,
  Info,
  Lightbulb,
  MapPin,
  PawPrint,
  ScrollText,
  StickyNote,
  User,
  Users,
} from 'lucide-react';

/** Milisegundos que se espera antes de guardar la sinopsis. */
const AUTOSAVE_DELAY = 600;

/** Icono de cada tipo de entidad, para los chips de la tarjeta. */
const TYPE_ICONS: Record<
  string,
  React.ComponentType<{ className?: string; color?: string; style?: React.CSSProperties }>
> = {
  character: User,
  location: MapPin,
  kingdom: Crown,
  faction: Users,
  creature: PawPrint,
  item: Gem,
  event: Calendar,
  concept: Lightbulb,
  plotline: GitBranch,
  other: FileText,
};

/** Cuantas entidades se muestran en la tarjeta antes de resumir el resto. */
const MAX_CHIPS = 4;

interface CorkboardCardProps {
  card: Card;
  /** Si la tarjeta se puede arrastrar. */
  draggable?: boolean;
  /** Si la pantalla es estrecha: los controles se agrandan para el dedo. */
  estrecha?: boolean;
}

/**
 * Una escena del manuscrito vista como tarjeta.
 *
 * La sinopsis se edita aqui mismo y se guarda sola: es el mismo campo que
 * edita la vista del manuscrito, no una copia.
 */
export const CorkboardSceneCard: React.FC<CorkboardCardProps> = ({
  card,
  draggable = false,
  estrecha = false,
}) => {
  const { t, language } = useI18n();
  const { updateSynopsis, updateStatus, setCardTags, setSceneEntity, data } = useCorkboardStore();
  const setActiveSceneId = useNavigationStore((s) => s.setActiveSceneId);
  const openTab = useTabStore((s) => s.openTab);

  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: card.id, disabled: !draggable });

  // En una pantalla tactil el asa necesita un area de pulsacion grande: el
  // dedo es mas gordo que el puntero del raton. En una ventana estrecha pasa
  // lo mismo, aunque se maneje con el raton. En el escritorio se queda como
  // estaba.
  const esTactil = useMemo(() => esPantallaTactil(), []);
  const asaGrande = esTactil || estrecha;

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

  const toggleEntity = (entityId: string) => {
    const presente = card.entities.some((e) => e.id === entityId);
    void setSceneEntity(card.id, entityId, !presente);
  };

  /** Las entidades del universo agrupadas por tipo, para el menu. */
  const entidadesPorTipo = useMemo(() => {
    const catalogo = data?.entities ?? [];
    const porTipo = new Map<string, CorkboardEntity[]>();
    for (const entidad of catalogo) {
      const lista = porTipo.get(entidad.entry_type) ?? [];
      lista.push(entidad);
      porTipo.set(entidad.entry_type, lista);
    }

    return (data?.entity_types ?? [])
      .filter((tipo: CorkboardEntityType) => porTipo.has(tipo.id))
      .map((tipo: CorkboardEntityType) => ({
        tipo,
        entidades: porTipo.get(tipo.id) ?? [],
      }));
  }, [data]);

  const nombreDelTipo = (tipo: CorkboardEntityType) =>
    language === 'en' ? tipo.name_en : tipo.name_es;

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
      className="flex min-w-0 flex-col gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-3 transition-colors hover:border-[var(--color-brand)]/50"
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
            className={`shrink-0 rounded transition-colors ${
              draggable
                ? 'cursor-grab text-[var(--color-text-muted)] hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-secondary)] active:cursor-grabbing'
                : 'cursor-default text-[var(--color-text-muted)]/40'
            } ${
              // Sin esto el navegador se lleva el dedo como si fuera un
              // desplazamiento y el arrastre nunca empieza.
              asaGrande
                ? 'flex h-11 w-11 items-center justify-center [touch-action:none]'
                : 'p-0.5 [touch-action:none]'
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

          {/* El punto de estado es pequeño, pero el dedo necesita sitio:
              el envoltorio le da el area de pulsacion sin agrandarlo. */}
          <span className="flex h-11 w-11 shrink-0 items-center justify-center sm:h-auto sm:w-auto">
            <button
              onClick={cycleStatus}
              title={`${t('corkboard.status')}: ${t(`corkboard.statuses.${card.status}`)}`}
              className="h-2.5 w-2.5 rounded-full transition-transform hover:scale-125"
              style={{ backgroundColor: STATUS_COLORS[card.status] ?? '#64748b' }}
            />
          </span>

          <Popover
            align="right"
            trigger={<span className="text-sm leading-none text-[var(--color-text-muted)]">···</span>}
            buttonClassName="flex min-h-[44px] min-w-[44px] items-center justify-center rounded px-1 hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-primary)] sm:inline-block sm:min-h-0 sm:min-w-0"
          >
            {(close) => (
              // El alto maximo va en unidades de ventana: en un movil el menu
              // no puede ser mas alto que la pantalla.
              <div className="max-h-[50dvh] overflow-y-auto sm:max-h-[320px]">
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
                    className="flex min-h-[44px] w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-hover)] sm:min-h-0"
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
                      className="flex min-h-[44px] w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-hover)] sm:min-h-0"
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
                  className="flex min-h-[44px] w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-[var(--color-brand)] hover:bg-[var(--color-bg-hover)] sm:min-h-0"
                >
                  <StickyNote className="h-3 w-3" />
                  {t('corkboard.newTag')}
                </button>

                {/* Entidades del universo */}
                <p className="mt-2 border-t border-[var(--color-border-subtle)] px-2 pt-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
                  {t('corkboard.entities')}
                </p>
                {entidadesPorTipo.length === 0 && (
                  <p className="px-2 py-1.5 text-[10px] text-[var(--color-text-muted)]">
                    {t('corkboard.noEntities')}
                  </p>
                )}
                {entidadesPorTipo.map(({ tipo, entidades }) => (
                  <div key={tipo.id}>
                    <p className="px-2 pt-1.5 text-[10px] font-medium text-[var(--color-text-muted)]">
                      {nombreDelTipo(tipo)}
                    </p>
                    {entidades.map((entidad) => {
                      const marcada = card.entities.some((e) => e.id === entidad.id);
                      return (
                        <button
                          key={entidad.id}
                          onClick={() => toggleEntity(entidad.id)}
                          className="flex min-h-[44px] w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-hover)] sm:min-h-0"
                        >
                          <span
                            className="h-2 w-2 rounded-sm"
                            style={{ backgroundColor: entidad.color }}
                          />
                          <span className="flex-1 truncate">{entidad.name}</span>
                          {marcada && <Check className="w-3 h-3" />}
                        </button>
                      );
                    })}
                  </div>
                ))}

                <button
                  onClick={() => {
                    openScene();
                    close();
                  }}
                  className="mt-2 flex min-h-[44px] w-full items-center gap-2 border-t border-[var(--color-border-subtle)] px-2 pt-2 text-left text-xs text-[var(--color-brand)] hover:bg-[var(--color-bg-hover)] sm:min-h-0"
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
        className="min-h-[44px] text-left text-sm font-semibold text-[var(--color-text-primary)] hover:text-[var(--color-brand)] sm:min-h-0"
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

      {/* Entidades que aparecen en la escena */}
      {card.entities.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {card.entities.slice(0, MAX_CHIPS).map((entidad) => {
            const Icon = TYPE_ICONS[entidad.entry_type] || ScrollText;
            return (
              <span
                key={entidad.id}
                className="flex items-center gap-1 text-[10px] text-[var(--color-text-muted)]"
                title={entidad.name}
              >
                <Icon className="h-2.5 w-2.5" style={{ color: entidad.color }} />
                <span className="max-w-[70px] truncate">{entidad.name}</span>
              </span>
            );
          })}
          {card.entities.length > MAX_CHIPS && (
            <span className="text-[10px] text-[var(--color-text-muted)]">
              +{card.entities.length - MAX_CHIPS}
            </span>
          )}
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
      className="w-64 max-w-[calc(100vw-2rem)] rotate-2 rounded-xl border border-[var(--color-brand)] bg-[var(--color-bg-secondary)] p-3 shadow-xl"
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
