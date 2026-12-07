import React, { forwardRef, useEffect, useImperativeHandle, useState, useCallback } from 'react';
import { User, MapPin, Users, Gem, Calendar, Crown, PawPrint, Lightbulb, FileText } from 'lucide-react';

export interface MentionSuggestionItem {
  id: string;
  name: string;
  characterType: string;
  briefDescription?: string | null;
  categoryName?: string;
}

interface MentionSuggestionListProps {
  items: MentionSuggestionItem[];
  command: (item: MentionSuggestionItem) => void;
  /** Se llama al pulsar Escape, para cerrar el desplegable. */
  onClose?: () => void;
  /** Texto de las pistas de teclado. */
  hints?: { navigate: string; select: string; close: string };
}

const ENTITY_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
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

const ENTITY_COLORS: Record<string, string> = {
  character: 'bg-violet-500/20 text-violet-400 border-violet-500/30',
  race: 'bg-violet-500/20 text-violet-400 border-violet-500/30',
  location: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
  faction: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
  organization: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
  kingdom: 'bg-violet-500/20 text-violet-400 border-violet-500/30',
  creature: 'bg-red-500/20 text-red-400 border-red-500/30',
  item: 'bg-rose-500/20 text-rose-400 border-rose-500/30',
  event: 'bg-indigo-500/20 text-indigo-400 border-indigo-500/30',
  concept: 'bg-slate-500/20 text-slate-300 border-slate-500/30',
  other: 'bg-slate-500/20 text-slate-400 border-slate-500/30',
};

export interface MentionSuggestionListRef {
  onKeyDown: (props: { event: KeyboardEvent }) => boolean;
}

/**
 * Lista de entidades del desplegable de menciones.
 *
 * Se controla con el teclado: flechas para moverse, Enter o Tab para elegir y
 * Escape para cerrar. El boton de arriba indica como se maneja.
 */
export const MentionSuggestionList = forwardRef<MentionSuggestionListRef, MentionSuggestionListProps>(
  ({ items, command, onClose, hints }, ref) => {
    const [selectedIndex, setSelectedIndex] = useState(0);

    const selectItem = useCallback(
      (index: number) => {
        const item = items[index];
        if (item) {
          command(item);
        }
      },
      [items, command]
    );

    useEffect(() => {
      setSelectedIndex(0);
    }, [items]);

    useImperativeHandle(ref, () => ({
      onKeyDown: ({ event }: { event: KeyboardEvent }) => {
        if (event.key === 'ArrowUp') {
          setSelectedIndex((selectedIndex + items.length - 1) % Math.max(items.length, 1));
          return true;
        }

        if (event.key === 'ArrowDown') {
          setSelectedIndex((selectedIndex + 1) % Math.max(items.length, 1));
          return true;
        }

        if (event.key === 'Enter' || event.key === 'Tab') {
          selectItem(selectedIndex);
          return true;
        }

        if (event.key === 'Escape') {
          onClose?.();
          return true;
        }

        return false;
      },
    }));

    if (items.length === 0) {
      return (
        <div className="bg-[var(--color-bg-elevated)] border border-[var(--color-border)] rounded-xl shadow-2xl overflow-hidden">
          <p className="px-3 py-3 text-sm text-[var(--color-text-muted)]">
            No se encontraron entidades
          </p>
        </div>
      );
    }

    return (
      <div className="bg-[var(--color-bg-elevated)] border border-[var(--color-border)] rounded-xl shadow-2xl overflow-hidden max-h-[280px] flex flex-col">
        <div className="overflow-y-auto">
          {items.map((item, index) => {
            const Icon = ENTITY_ICONS[item.characterType] || User;
            const colorClass = ENTITY_COLORS[item.characterType] || 'bg-slate-500/20 text-slate-400 border-slate-500/30';

            return (
              <button
                key={item.id}
                type="button"
                className={`w-full flex items-center gap-3 px-3 py-2 text-left transition-colors ${
                  index === selectedIndex
                    ? 'bg-violet-500/15 text-[var(--color-text-primary)]'
                    : 'hover:bg-[var(--color-bg-hover)] text-[var(--color-text-secondary)]'
                }`}
                onMouseEnter={() => setSelectedIndex(index)}
                onClick={() => selectItem(index)}
              >
                <div className={`w-7 h-7 rounded-lg flex items-center justify-center border ${colorClass}`}>
                  <Icon className="w-3.5 h-3.5" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{item.name}</p>
                  <p className="text-xs text-[var(--color-text-muted)] truncate">
                    {item.characterType}
                    {item.categoryName ? ` · ${item.categoryName}` : ''}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {hints && (
          <div className="flex items-center gap-3 px-3 py-1.5 border-t border-[var(--color-border)] text-[10px] text-[var(--color-text-muted)]">
            <span>↑↓ {hints.navigate}</span>
            <span>↵ {hints.select}</span>
            <span>esc {hints.close}</span>
          </div>
        )}
      </div>
    );
  }
);

MentionSuggestionList.displayName = 'MentionSuggestionList';

export default MentionSuggestionList;
