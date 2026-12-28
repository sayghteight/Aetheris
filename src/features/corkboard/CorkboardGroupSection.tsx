import React from 'react';
import { SortableContext, rectSortingStrategy } from '@dnd-kit/sortable';
import { CorkboardGroup } from '../../store/corkboardStore';
import { useI18n } from '../../i18n';
import { CorkboardSceneCard } from './CorkboardCard';

/**
 * Un grupo de tarjetas: un acto, un capitulo, una etiqueta o un estado.
 */
interface CorkboardGroupSectionProps {
  group: CorkboardGroup;
  /** Si las tarjetas de este grupo se pueden arrastrar. */
  draggable: boolean;
  /** Si la pantalla es estrecha: los controles se agrandan para el dedo. */
  estrecha: boolean;
}

export const CorkboardGroupSection: React.FC<CorkboardGroupSectionProps> = ({
  group,
  draggable,
  estrecha,
}) => {
  const { t } = useI18n();

  const titulo =
    group.kind === 'status'
      ? t(`corkboard.statuses.${group.id}`)
      : group.title || t(`corkboard.groups.${group.kind}`);

  return (
    <section>
      {/* El titulo y el recuento caben en una linea en un escritorio; en un
          movil el recuento pasa a la linea de abajo si no cabe. */}
      <div className="mb-2.5 flex flex-wrap items-center gap-2">
        {group.color && (
          <span className="h-3 w-3 rounded-sm" style={{ backgroundColor: group.color }} />
        )}
        <h2 className="min-w-0 text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
          {titulo}
        </h2>
        <span className="text-[11px] text-[var(--color-text-muted)]">
          {group.cards.length} {t('corkboard.scenes')} · {group.percent.toFixed(0)}%{' '}
          {t('corkboard.ofManuscript')}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        <SortableContext
          items={group.cards.map((card) => card.id)}
          strategy={rectSortingStrategy}
        >
          {group.cards.map((card) => (
            <CorkboardSceneCard
              key={card.id}
              card={card}
              draggable={draggable}
              estrecha={estrecha}
            />
          ))}
        </SortableContext>
      </div>
    </section>
  );
};

export default CorkboardGroupSection;
