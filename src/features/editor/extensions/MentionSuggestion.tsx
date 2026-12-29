import React, { forwardRef, useEffect, useImperativeHandle, useState, useCallback, useMemo } from 'react';
import { User, MapPin, Users, Gem, Calendar, Crown, PawPrint, Lightbulb, FileText, Dot } from 'lucide-react';
import type { MentionSource } from '../mentions/mentionIndex';
import { useI18n } from '../../../i18n';

/** Una fila del desplegable: el nombre de la entidad o uno de sus datos. */
export interface MentionSuggestionItem {
  /** Clave unica de la fila. */
  id: string;
  /** El texto que se inserta en el editor. */
  name: string;
  /** Tipo de la entidad: character, location, item... */
  characterType: string;
  briefDescription?: string | null;
  categoryName?: string;
  /** La columna del dato ("Material"), si la fila es un dato. */
  label?: string;
  /** La entrada del universo a la que apunta. */
  entryId: string;
  /** El nombre canonico de esa entrada. */
  entryName: string;
  /** De donde sale el texto. */
  source: MentionSource;
  /** Que clase de fila es: el nombre de la entidad o uno de sus datos. */
  kind: 'name' | 'alias' | 'data';
}

/** Una entidad con todo lo que se sabe de ella. */
export interface MentionSuggestionGroup {
  entryId: string;
  entryName: string;
  characterType: string;
  categoryName?: string;
  briefDescription?: string | null;
  /** Las filas: primero el nombre, luego los alias y los datos. */
  items: MentionSuggestionItem[];
}

interface MentionSuggestionListProps {
  groups: MentionSuggestionGroup[];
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
 * Cada entidad aparece con su descripcion y con sus datos: al elegir uno de
 * ellos se inserta su valor, enlazado a la entidad. Se controla con el
 * teclado: flechas para moverse, Enter o Tab para elegir y Escape para
 * cerrar. El boton de arriba indica como se maneja.
 */
export const MentionSuggestionList = forwardRef<MentionSuggestionListRef, MentionSuggestionListProps>(
  ({ groups, command, onClose, hints }, ref) => {
    const { t } = useI18n();
    const [selectedIndex, setSelectedIndex] = useState(0);

    // Las filas de todas las entidades, en orden: lo que se mueve con las
    // flechas es esta lista, no las entidades.
    const filas = useMemo(() => groups.flatMap((group) => group.items), [groups]);

    const indiceDe = useCallback(
      (item: MentionSuggestionItem) => filas.findIndex((fila) => fila.id === item.id),
      [filas]
    );

    const selectItem = useCallback(
      (index: number) => {
        const item = filas[index];
        if (item) {
          command(item);
        }
      },
      [filas, command]
    );

    useEffect(() => {
      setSelectedIndex(0);
    }, [groups]);

    useImperativeHandle(ref, () => ({
      onKeyDown: ({ event }: { event: KeyboardEvent }) => {
        // Sin resultados no se traga ninguna tecla: el Enter tiene que poder
        // seguir partiendo el parrafo.
        if (filas.length === 0) return false;

        if (event.key === 'ArrowUp') {
          setSelectedIndex((selectedIndex + filas.length - 1) % filas.length);
          return true;
        }

        if (event.key === 'ArrowDown') {
          setSelectedIndex((selectedIndex + 1) % filas.length);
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

    // De donde sale el texto de cada clase de dato.
    const origen = useCallback(
      (source: MentionSource) => {
        if (source === 'alias') return t('editor.mentionSourceAlias');
        return t(`editor.mentionSource.${source}`);
      },
      [t]
    );

    if (groups.length === 0) {
      return (
        <div className="bg-[var(--color-bg-elevated)] border border-[var(--color-border)] rounded-xl shadow-2xl overflow-hidden">
          <p className="px-3 py-3 text-sm text-[var(--color-text-muted)]">
            No se encontraron entidades
          </p>
        </div>
      );
    }

    return (
      <div className="bg-[var(--color-bg-elevated)] border border-[var(--color-border)] rounded-xl shadow-2xl overflow-hidden max-h-[min(360px,45dvh)] flex flex-col">
        <div className="overflow-y-auto">
          {groups.map((group) => (
            <div
              key={group.entryId}
              className="border-b border-[var(--color-border)] last:border-b-0"
            >
              {group.items.map((item) => {
                const index = indiceDe(item);
                const Icon = ENTITY_ICONS[item.characterType] || User;
                const colorClass =
                  ENTITY_COLORS[item.characterType] ||
                  'bg-slate-500/20 text-slate-400 border-slate-500/30';
                const esNombre = item.kind === 'name';

                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`w-full flex items-center gap-3 px-3 py-2 text-left transition-colors ${
                      index === selectedIndex
                        ? 'bg-violet-500/15 text-[var(--color-text-primary)]'
                        : 'hover:bg-[var(--color-bg-hover)] text-[var(--color-text-secondary)]'
                    } ${esNombre ? 'pt-2.5' : 'py-1.5 pl-11'}`}
                    onMouseEnter={() => setSelectedIndex(index)}
                    onClick={() => selectItem(index)}
                  >
                    <div
                      className={`w-7 h-7 shrink-0 rounded-lg flex items-center justify-center border ${colorClass} ${
                        esNombre ? '' : 'w-5 h-5 rounded-md border-transparent bg-transparent'
                      }`}
                    >
                      {esNombre ? (
                        <Icon className="w-3.5 h-3.5" />
                      ) : (
                        <Dot className="w-3 h-3 opacity-70" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">
                        {item.label ? `${item.label}: ${item.name}` : item.name}
                      </p>
                      <p className="text-xs text-[var(--color-text-muted)] truncate">
                        {esNombre ? (
                          <>
                            {item.characterType}
                            {item.categoryName ? ` · ${item.categoryName}` : ''}
                          </>
                        ) : (
                          <>
                            {item.entryName}
                            {item.kind === 'alias' ? ` · ${origen(item.source)}` : ''}
                          </>
                        )}
                      </p>
                      {esNombre && group.briefDescription && (
                        <p className="text-xs text-[var(--color-text-secondary)] truncate mt-0.5">
                          {group.briefDescription}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          ))}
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
