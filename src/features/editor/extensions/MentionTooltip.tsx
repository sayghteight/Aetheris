import React, { useState, useRef, useEffect } from 'react';
import { ExternalLink, User, MapPin, Users, Gem, Calendar, Sparkles } from 'lucide-react';

interface MentionTooltipData {
  id: string;
  name: string;
  characterType?: string;
  briefDescription?: string | null;
  categoryName?: string;
  /** El dato concreto al que apunta el enlace, cuando no es el nombre. */
  detail?: string;
}

interface MentionTooltipProps {
  entity: MentionTooltipData;
  anchorRect: DOMRect | null;
  onOpenInWorldbuilding: (entityId: string) => void;
  /** Abre la ficha de la entidad en el Lore Master. */
  onOpenLoreMaster?: (entityId: string) => void;
  /** El raton entra en la ficha: se cancela el cierre. */
  onHoverEnter?: () => void;
  /** El raton sale de la ficha. */
  onHoverLeave?: () => void;
}

const ENTITY_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  character: User,
  race: User,
  location: MapPin,
  faction: Users,
  organization: Users,
  kingdom: Users,
  item: Gem,
  event: Calendar,
};

const ENTITY_COLORS: Record<string, string> = {
  character: 'from-violet-500 to-purple-600',
  race: 'from-violet-500 to-purple-600',
  location: 'from-emerald-500 to-teal-600',
  faction: 'from-amber-500 to-orange-600',
  organization: 'from-amber-500 to-orange-600',
  kingdom: 'from-amber-500 to-orange-600',
  item: 'from-rose-500 to-pink-600',
  event: 'from-indigo-500 to-blue-600',
};

/**
 * El hueco entre el texto enlazado y la ficha.
 *
 * No es solo decorativo: es zona viva de la ficha, para que el raton pueda
 * cruzar del texto al panel sin que este se cierre por el camino.
 */
const HUECO = 8;

export const MentionTooltip: React.FC<MentionTooltipProps> = ({
  entity,
  anchorRect,
  onOpenInWorldbuilding,
  onOpenLoreMaster,
  onHoverEnter,
  onHoverLeave,
}) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({
    top: 0,
    left: 0,
    placement: 'bottom' as 'bottom' | 'top',
  });

  useEffect(() => {
    if (!anchorRect || !cardRef.current) return;

    const cardRect = cardRef.current.getBoundingClientRect();
    const viewportHeight = window.innerHeight;
    const viewportWidth = window.innerWidth;

    // La ficha se coloca pegada al texto: el hueco va por dentro, asi que el
    // raton nunca pasa por un hueco muerto.
    let top = anchorRect.bottom;
    let placement: 'bottom' | 'top' = 'bottom';

    // Si no cabe debajo, se abre hacia arriba.
    if (top + HUECO + cardRect.height > viewportHeight - 20) {
      top = anchorRect.top - cardRect.height - HUECO;
      placement = 'top';
    }

    const margen = 12;
    const mitad = cardRect.width / 2;
    const centro = anchorRect.left + anchorRect.width / 2;
    const left = Math.min(
      Math.max(centro, margen + mitad),
      Math.max(margen + mitad, viewportWidth - margen - mitad)
    );

    setPosition({ top, left, placement });
  }, [anchorRect]);

  const Icon = ENTITY_ICONS[entity.characterType || 'character'] || User;
  const colorClass = ENTITY_COLORS[entity.characterType || 'character'] || 'from-slate-500 to-slate-600';

  return (
    <div
      className="fixed z-[100] pointer-events-auto"
      style={{
        top: position.top,
        left: position.left,
        transform: 'translateX(-50%)',
        // El hueco queda dentro del panel: es zona viva.
        paddingTop: position.placement === 'bottom' ? HUECO : 0,
        paddingBottom: position.placement === 'top' ? HUECO : 0,
        minWidth: '240px',
        maxWidth: '320px',
        animation: 'tooltipFadeIn 0.15s ease-out',
      }}
      onMouseEnter={onHoverEnter}
      onMouseLeave={onHoverLeave}
    >
      <div
        ref={cardRef}
        className="bg-[var(--color-bg-elevated)] border border-[var(--color-border)] rounded-xl shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center gap-3 p-3 border-b border-[var(--color-border)]">
          <div className={`w-10 h-10 rounded-lg bg-gradient-to-br ${colorClass} flex items-center justify-center text-white font-bold text-sm`}>
            {entity.name.charAt(0).toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            <h4 className="text-sm font-semibold text-[var(--color-text-primary)] truncate">
              {entity.name}
            </h4>
            <span className="text-xs text-[var(--color-text-muted)] capitalize">
              {entity.categoryName || entity.characterType || 'character'}
            </span>
            {entity.detail && (
              <p className="text-xs text-[var(--color-text-secondary)] truncate mt-0.5">
                {entity.detail}
              </p>
            )}
          </div>
          <Icon className={`w-4 h-4 text-[var(--color-text-muted)] shrink-0`} />
        </div>

        {/* Description */}
        {entity.briefDescription && (
          <div className="px-3 py-2 border-b border-[var(--color-border)]">
            <p className="text-xs text-[var(--color-text-secondary)] line-clamp-2">
              {entity.briefDescription}
            </p>
          </div>
        )}

        {/* Actions */}
        {onOpenLoreMaster && (
          <button
            onClick={() => onOpenLoreMaster(entity.id)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-medium text-violet-400 hover:bg-violet-500/10 hover:text-violet-300 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Abrir en el Lore Master
          </button>
        )}

        <button
          onClick={() => onOpenInWorldbuilding(entity.id)}
          className="w-full flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-medium text-[var(--color-text-muted)] hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-primary)] transition-colors"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          Abrir en Worldbuilding
        </button>
      </div>

      <style>{`
        @keyframes tooltipFadeIn {
          from {
            opacity: 0;
            transform: translateX(-50%) translateY(-4px);
          }
          to {
            opacity: 1;
            transform: translateX(-50%) translateY(0);
          }
        }
        .line-clamp-2 {
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
      `}</style>
    </div>
  );
};

export default MentionTooltip;
