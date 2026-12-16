import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ExternalLink,
  ChevronDown,
  ChevronRight,
  ArrowUp,
  ArrowDown,
  Circle,
  User,
  MapPin,
  Users,
  Crown,
  PawPrint,
  Gem,
  Calendar,
  Lightbulb,
  FileText,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { getEntryTypeColor, type ArcBeat, type UniverseBlock, type UniverseEntry } from '../universe/types';
import { sanitizeHtml } from '../../utils/sanitize';

export interface TimelineEvent {
  id: string;
  scene_id: string | null;
  calendar_id: string | null;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  title: string;
  description: string | null;
}

export interface EntityAppearance {
  chapterTitle: string;
  sceneTitle: string;
  sceneId: string;
}

/** Relacion de la entidad con otra, ya resuelta con el nombre del otro. */
export interface LoreRelationRow {
  id: string;
  otherId: string;
  otherName: string;
  relationType: string;
  description?: string;
}

export const TYPE_ICONS: Record<string, React.ComponentType<{ className?: string; color?: string }>> = {
  character: User,
  race: User,
  location: MapPin,
  faction: Users,
  organization: Users,
  kingdom: Crown,
  creature: PawPrint,
  item: Gem,
  event: Calendar,
  concept: Lightbulb,
  other: FileText,
};

const DIRECTION_ICONS = {
  up: ArrowUp,
  down: ArrowDown,
  flat: Circle,
} as const;

/** Quita acentos y baja a minusculas para comparar nombres. */
export const normalizeText = (value: string): string =>
  value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

/** Dice si el texto menciona el nombre de la entidad con limites de palabra. */
export const mentionsName = (text: string, name: string): boolean => {
  const haystack = normalizeText(text);
  const needle = normalizeText(name);
  if (needle.length < 3) return false;

  let index = haystack.indexOf(needle);
  while (index !== -1) {
    const before = index > 0 ? haystack[index - 1] : '';
    const after = index + needle.length < haystack.length ? haystack[index + needle.length] : '';
    const validBefore = !before || !/[\p{L}\p{N}]/u.test(before);
    const validAfter = !after || !/[\p{L}\p{N}]/u.test(after);
    if (validBefore && validAfter) return true;
    index = haystack.indexOf(needle, index + 1);
  }

  return false;
};

interface LoreEntityDetailProps {
  entry: UniverseEntry;
  typeLabel: string;
  categoryName: string;
  blocks: UniverseBlock[];
  relations: LoreRelationRow[];
  appearances: EntityAppearance[];
  events: TimelineEvent[];
  onBack: () => void;
  onOpenInWorldbuilding?: (entityId: string) => void;
  onGoToScene: (sceneId: string) => void;
}

/**
 * Ficha de una entidad: descripcion, arco, eventos, relaciones y apariciones.
 *
 * Es la vista de detalle del Lore Master: se llega desde la lista y todo lo que
 * se muestra sale de datos reales del proyecto (bloques del universo,
 * relaciones, eventos de la linea de tiempo y escenas donde se menciona).
 */
export const LoreEntityDetail: React.FC<LoreEntityDetailProps> = ({
  entry,
  typeLabel,
  categoryName,
  blocks,
  relations,
  appearances,
  events,
  onBack,
  onOpenInWorldbuilding,
  onGoToScene,
}) => {
  const { t } = useI18n();
  const [expandedEvents, setExpandedEvents] = useState<Set<string>>(new Set());

  const Icon = TYPE_ICONS[entry.entryType] || FileText;
  const color = getEntryTypeColor(entry.entryType);

  const descriptionHtml = useMemo(
    () =>
      blocks
        .filter((block) => block.blockType === 'rich-text')
        .map((block) => (block.content as { html?: string }).html || '')
        .filter(Boolean)
        .join(''),
    [blocks]
  );

  const arcBeats = useMemo(
    () =>
      blocks
        .filter((block) => block.blockType === 'arc')
        .flatMap((block) => (block.content as { beats?: ArcBeat[] }).beats || []),
    [blocks]
  );

  const toggleEvent = (eventId: string) => {
    setExpandedEvents((prev) => {
      const next = new Set(prev);
      if (next.has(eventId)) {
        next.delete(eventId);
      } else {
        next.add(eventId);
      }
      return next;
    });
  };

  const formatEventDate = (event: TimelineEvent) =>
    `${event.year}/${event.month.toString().padStart(2, '0')}/${event.day.toString().padStart(2, '0')}`;

  return (
    <div className="flex flex-col">
      {/* Cabecera de la ficha */}
      <div className="px-4 pt-3 pb-3 border-b border-[var(--color-border)]">
        <div className="flex items-center gap-2 mb-3">
          <button
            onClick={onBack}
            className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs text-[var(--color-text-muted)] hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-primary)] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {t('loreMaster.back')}
          </button>

          {onOpenInWorldbuilding && (
            <button
              onClick={() => onOpenInWorldbuilding(entry.id)}
              title={t('loreMaster.openInWorldbuilding')}
              className="ml-auto p-1.5 rounded-lg text-[var(--color-text-muted)] hover:bg-[var(--color-bg-hover)] hover:text-violet-400 transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex items-start gap-3">
          <div
            className="w-10 h-10 shrink-0 rounded-xl flex items-center justify-center border"
            style={{ borderColor: `${color}40`, backgroundColor: `${color}15` }}
          >
            <Icon className="w-5 h-5" color={color} />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[var(--color-text-primary)] leading-tight">
              {entry.name}
            </h3>
            <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
              {t('loreMaster.typeAndCategory', { type: typeLabel, category: categoryName })}
            </p>
          </div>
        </div>
      </div>

      <div className="px-4 py-4 space-y-5">
        {/* Descripcion */}
        <div>
          {descriptionHtml ? (
            <div
              className="prose prose-invert prose-sm max-w-none text-[var(--color-text-secondary)]"
              dangerouslySetInnerHTML={{ __html: sanitizeHtml(descriptionHtml) }}
            />
          ) : (
            <p className="text-sm text-[var(--color-text-muted)] italic">
              {entry.briefDescription || t('loreMaster.noDescription')}
            </p>
          )}
        </div>

        {/* Arco de personaje */}
        {arcBeats.length > 0 && (
          <section>
            <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--color-text-muted)] mb-2">
              <span className="text-violet-400">〰</span>
              {t('loreMaster.characterArc')}
            </h4>
            <ol className="space-y-2">
              {arcBeats.map((beat, idx) => {
                const DirectionIcon = DIRECTION_ICONS[beat.direction] || Circle;
                return (
                  <li key={beat.id} className="flex items-start gap-2.5">
                    <span className="w-4 shrink-0 text-right text-xs text-[var(--color-text-muted)] mt-0.5">
                      {idx + 1}
                    </span>
                    <DirectionIcon className="w-3.5 h-3.5 shrink-0 mt-0.5 text-violet-400" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--color-text-primary)]">
                        {beat.title}
                      </p>
                      {beat.note && (
                        <p className="text-xs text-[var(--color-text-muted)]">{beat.note}</p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        )}

        {/* Eventos */}
        {events.length > 0 && (
          <section>
            <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--color-text-muted)] mb-2">
              <Calendar className="w-3.5 h-3.5 text-amber-400" />
              {t('loreMaster.events')}
            </h4>
            <div className="space-y-1.5">
              {events.map((event, eventIndex) => {
                const isOpen = expandedEvents.has(event.id);
                return (
                  <div
                    key={event.id}
                    className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-primary)]/40 overflow-hidden"
                  >
                    <div className="flex items-start gap-2 px-2.5 py-2">
                      <span className="text-xs text-[var(--color-text-muted)] w-4 shrink-0 text-right mt-0.5">
                        {eventIndex + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-[var(--color-text-primary)] truncate">
                          {event.title}
                        </p>
                        <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
                          {formatEventDate(event)}
                        </p>
                      </div>
                    </div>
                    {event.description && (
                      <>
                        <button
                          onClick={() => toggleEvent(event.id)}
                          className="w-full flex items-center gap-1 px-2.5 py-1.5 border-t border-[var(--color-border)] text-xs text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] transition-colors"
                        >
                          {isOpen ? (
                            <ChevronDown className="w-3 h-3" />
                          ) : (
                            <ChevronRight className="w-3 h-3" />
                          )}
                          {t('loreMaster.details')}
                        </button>
                        {isOpen && (
                          <p className="px-2.5 pb-2.5 text-xs text-[var(--color-text-secondary)] whitespace-pre-wrap">
                            {event.description}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Relaciones */}
        {relations.length > 0 && (
          <section>
            <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--color-text-muted)] mb-2">
              <Users className="w-3.5 h-3.5 text-violet-400" />
              {t('loreMaster.relationships')}
            </h4>
            <div className="space-y-1.5">
              {relations.map((rel) => (
                <div
                  key={rel.id}
                  className="flex items-center gap-2 text-left"
                  title={rel.description || t('loreMaster.openInWorldbuilding')}
                >
                  <User className="w-3.5 h-3.5 shrink-0 text-[var(--color-text-muted)]" />
                  <span className="text-sm text-[var(--color-text-primary)] truncate">
                    {rel.otherName}
                  </span>
                  {rel.relationType && (
                    <span className="text-xs italic text-violet-400 truncate">— {rel.relationType}</span>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Apariciones */}
        {appearances.length > 0 && (
          <section>
            <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--color-text-muted)] mb-2">
              <MapPin className="w-3.5 h-3.5 text-emerald-400" />
              {t('loreMaster.appearances')}
            </h4>
            <div className="space-y-1">
              {appearances.map((appearance) => (
                <button
                  key={`${appearance.sceneId}-${appearance.chapterTitle}`}
                  onClick={() => onGoToScene(appearance.sceneId)}
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left hover:bg-[var(--color-bg-hover)] transition-colors"
                >
                  <ChevronRight className="w-3 h-3 shrink-0 text-[var(--color-text-muted)]" />
                  <span className="text-xs text-[var(--color-text-secondary)] truncate">
                    {appearance.chapterTitle}
                  </span>
                  <span className="text-xs text-[var(--color-text-muted)]">·</span>
                  <span className="text-xs text-[var(--color-text-secondary)] truncate">
                    {appearance.sceneTitle}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};

export default LoreEntityDetail;
