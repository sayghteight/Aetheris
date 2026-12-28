import React, { useEffect, useMemo, useState } from 'react';
import {
  selectGroups,
  selectVisibleCards,
  useCorkboardStore,
} from '../../store/corkboardStore';
import { useI18n } from '../../i18n';
import { useEsPantallaEstrecha } from '../../utils/useResponsive';
import { CorkboardToolbar } from './CorkboardToolbar';
import { CorkboardCardPreview } from './CorkboardCard';
import { CorkboardGroupSection } from './CorkboardGroupSection';
import { TagDialog } from './TagDialog';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  KeyboardSensor,
  closestCenter,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { Info, RefreshCw, ScrollText, Undo } from 'lucide-react';

/**
 * Que tarjeta cae sobre cual.
 *
 * Se mira primero lo que hay bajo el puntero y, si no hay nada, la tarjeta
 * mas cercana: al soltar entre dos tarjetas la escena va con una de las dos.
 */
const collisionDetection: CollisionDetection = (args) => {
  const bajoPuntero = pointerWithin(args);
  if (bajoPuntero.length > 0) return bajoPuntero;

  const solapados = rectIntersection(args);
  return solapados.length > 0 ? solapados : closestCenter(args);
};

/**
 * El tablero: las escenas de la novela en tarjetas.
 *
 * No guarda una copia del manuscrito: cada tarjeta es una escena y lo que se
 * escribe en ella se guarda en el sitio.
 */
export const CorkboardPanel: React.FC = () => {
  const { t } = useI18n();
  const {
    data,
    isLoading,
    error,
    load,
    search,
    filters,
    groupBy,
    rebuildAppearances,
    moveCard,
    undoMove,
    undoStack,
    draggingId,
    setDraggingId,
  } = useCorkboardStore();
  const [tagDialogOpen, setTagDialogOpen] = useState(false);

  // En una pantalla estrecha los controles se agrandan para el dedo: el
  // criterio es el ancho, no la plataforma.
  const estrecha = useEsPantallaEstrecha();

  useEffect(() => {
    void load();
  }, [load]);

  const visibleCards = useMemo(
    () => selectVisibleCards(data, search, filters),
    [data, search, filters]
  );

  const groups = useMemo(
    () => selectGroups(visibleCards, groupBy, data?.total_words ?? 0),
    [visibleCards, groupBy, data?.total_words]
  );

  const totalWords = data?.total_words ?? 0;

  // Con un filtro puesto las tarjetas visibles no son todas, y el lugar donde
  // cae una escena no se puede calcular: el arrastre se desactiva.
  const hayFiltros =
    search.trim() !== '' || Object.values(filters).some((lista) => lista.length > 0);

  // Agrupar por etiqueta o por estado mezcla escenas de capitulos distintos:
  // ahi no hay un sitio al que moverlas.
  const puedeMover = !hayFiltros && (groupBy === 'chapter' || groupBy === 'none');

  const sensors = useSensors(
    // Un poco de distancia: asi el arrastre no se confunde con el scroll.
    // En tactil el `touch-action: none` va en el asa (CorkboardCard): si se
    // puso aqui, el panel dejaria de poder desplazarse con el dedo.
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor)
  );

  const handleDragStart = (event: DragStartEvent) => {
    setDraggingId(String(event.active.id));
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    setDraggingId(null);
    const { active, over } = event;
    if (!over || !active || active.id === over.id) return;

    const cards = data?.cards ?? [];
    const arrastrada = cards.find((c) => c.id === active.id);
    if (!arrastrada) return;

    const destinoId = String(over.id);

    // Las escenas que cuelgan del mismo padre, en el orden en que estan.
    const hermanasDe = (parentId: string) =>
      cards
        .filter((c) => c.parent_id === parentId && c.id !== arrastrada.id)
        .map((c) => c.id);

    // Se ha soltado sobre otra tarjeta: la escena cae donde estaba esa.
    const destino = cards.find((c) => c.id === destinoId);
    if (!destino || !destino.parent_id) return;

    const hermanas = hermanasDe(destino.parent_id);
    const posicion = Math.max(0, hermanas.indexOf(destino.id));
    await moveCard(arrastrada.id, destino.parent_id, posicion);
  };

  // Ctrl+Z devuelve la escena a su sitio. Si se esta escribiendo en una
  // sinopsis, el atajo es del texto.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return;
      const destino = e.target as HTMLElement | null;
      if (destino && ['INPUT', 'TEXTAREA'].includes(destino.tagName)) return;
      if (destino && destino.isContentEditable) return;
      if (undoStack.length === 0) return;
      e.preventDefault();
      void undoMove();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [undoMove, undoStack.length]);

  const tarjetaArrastrada = data?.cards.find((c) => c.id === draggingId) ?? null;

  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--color-bg-primary)]">
      {/* Cabecera */}
      <header className="flex items-center justify-between gap-3 px-4 pt-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--color-brand-bg)]">
            <ScrollText className="h-4 w-4 text-[var(--color-brand)]" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base font-semibold text-[var(--color-text-primary)]">
              {t('corkboard.title')}
            </h1>
            <p className="text-xs text-[var(--color-text-muted)]">
              {data
                ? `${data.total_scenes} ${t('corkboard.scenes')} · ${totalWords} ${t('corkboard.words')}`
                : t('corkboard.subtitle')}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            onClick={() => void undoMove()}
            disabled={undoStack.length === 0}
            title={t('corkboard.undoMove')}
            className="flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--color-border)] text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-brand)] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-[var(--color-text-secondary)] sm:h-8 sm:w-8"
          >
            <Undo className="h-3.5 w-3.5" />
          </button>

          <button
            onClick={() => void load()}
            title={t('corkboard.refresh')}
            className="flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--color-border)] text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-brand)] sm:h-8 sm:w-8"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </header>

      <div className="mt-3">
        <CorkboardToolbar onNewTag={() => setTagDialogOpen(true)} />
      </div>

      {/* Aviso del arrastre: depende de si se puede mover y de por que no. */}
      {data && (
        <div className="mt-2 flex items-start gap-2 px-0.5 text-[11px] leading-relaxed">
          {puedeMover ? (
            <>
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--color-text-muted)]" />
              <span className="text-[var(--color-text-muted)]">{t('corkboard.dragHint')}</span>
            </>
          ) : (
            <>
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--color-accent)]" />
              <span className="text-[var(--color-accent)]">
                {hayFiltros
                  ? t('corkboard.dragBlockedByFilters')
                  : t('corkboard.dragBlockedByGroup')}
              </span>
            </>
          )}
        </div>
      )}

      {/* Contenido */}
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto px-4 py-4">
        {error && (
          <div className="mb-4 rounded-xl border border-[var(--color-danger)]/40 bg-[var(--color-danger-bg)] px-4 py-3 text-xs text-[var(--color-danger)]">
            {error}
          </div>
        )}

        {!data && !isLoading && (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <ScrollText className="h-10 w-10 text-[var(--color-text-muted)]" />
            <p className="text-sm text-[var(--color-text-secondary)]">{t('corkboard.emptyTitle')}</p>
            <p className="max-w-sm text-xs text-[var(--color-text-muted)]">
              {t('corkboard.emptyHint')}
            </p>
          </div>
        )}

        {data && visibleCards.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <p className="text-sm text-[var(--color-text-secondary)]">
              {t('corkboard.noResults')}
            </p>
            <p className="max-w-sm text-xs text-[var(--color-text-muted)]">
              {t('corkboard.noResultsHint')}
            </p>
          </div>
        )}

        <DndContext
          sensors={sensors}
          collisionDetection={collisionDetection}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={() => setDraggingId(null)}
        >
          <div className="space-y-6">
            {groups.map((group) => (
              <CorkboardGroupSection
                key={group.id}
                group={group}
                draggable={puedeMover}
                estrecha={estrecha}
              />
            ))}
          </div>

          <DragOverlay>
            {tarjetaArrastrada ? <CorkboardCardPreview card={tarjetaArrastrada} /> : null}
          </DragOverlay>
        </DndContext>
      </div>

      {/* Reconstruir las localizaciones: solo hace falta si el universo ha
          cambiado despues de haber escrito las escenas. */}
      {data && data.entities.length > 0 && (
        <div className="flex justify-end border-t border-[var(--color-border)] px-4 py-2">
          <button
            onClick={() => void rebuildAppearances()}
            className="min-h-[44px] text-[11px] text-[var(--color-text-muted)] underline-offset-2 hover:text-[var(--color-text-secondary)] hover:underline sm:min-h-0"
          >
            {t('corkboard.rebuildAppearances')}
          </button>
        </div>
      )}

      {tagDialogOpen && <TagDialog tag={null} onClose={() => setTagDialogOpen(false)} />}
    </div>
  );
};

export default CorkboardPanel;
