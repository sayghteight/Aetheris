import React from 'react';
import {
  CorkboardFilters,
  CorkboardGroupBy,
  useCorkboardStore,
} from '../../store/corkboardStore';
import { useI18n } from '../../i18n';
import { Popover } from './Popover';
import { Check, ChevronDown, GitBranch, MapPin, Plus, Search, SlidersHorizontal, StickyNote, User } from 'lucide-react';

/** Boton de filtro: muestra cuantos filtros hay activos de ese tipo. */
const FilterButton: React.FC<{
  label: string;
  count: number;
  icon: React.ReactNode;
  children: (close: () => void) => React.ReactNode;
}> = ({ label, count, icon, children }) => {
  const active = count > 0;
  return (
    <Popover
      trigger={
        <span className="flex items-center gap-1.5 text-xs">
          {icon}
          {label}
          {active && (
            <span className="rounded-full bg-[var(--color-brand)] px-1.5 text-[10px] font-semibold text-[var(--color-text-inverse)]">
              {count}
            </span>
          )}
          <ChevronDown className="h-3 w-3 opacity-60" />
        </span>
      }
      buttonClassName={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 transition-colors ${
        active
          ? 'border-[var(--color-brand)] bg-[var(--color-brand-bg)] text-[var(--color-brand)]'
          : 'border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-hover)]'
      }`}
    >
      {children}
    </Popover>
  );
};

/** Lista de elementos con casilla, para los filtros. */
const FilterList: React.FC<{
  items: { id: string; name: string; color?: string }[];
  selected: string[];
  onToggle: (id: string) => void;
  empty?: string;
}> = ({ items, selected, onToggle, empty }) => (
  <div className="max-h-[260px] overflow-y-auto">
    {items.length === 0 && (
      <p className="px-2 py-3 text-center text-[10px] text-[var(--color-text-muted)]">
        {empty}
      </p>
    )}
    {items.map((item) => {
      const checked = selected.includes(item.id);
      return (
        <button
          key={item.id}
          onClick={() => onToggle(item.id)}
          className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-hover)]"
        >
          {item.color && (
            <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: item.color }} />
          )}
          <span className="flex-1 truncate">{item.name}</span>
          {checked && <Check className="h-3 w-3" />}
        </button>
      );
    })}
  </div>
);

interface CorkboardToolbarProps {
  onNewTag: () => void;
}

/**
 * La barra de herramientas del tablero: busqueda, eje de agrupacion y filtros.
 */
export const CorkboardToolbar: React.FC<CorkboardToolbarProps> = ({ onNewTag }) => {
  const { t } = useI18n();
  const { data, search, setSearch, groupBy, setGroupBy, filters, toggleFilter, clearFilters } =
    useCorkboardStore();

  const activeFilters =
    filters.characters.length +
    filters.locations.length +
    filters.tags.length +
    filters.plotlines.length +
    filters.statuses.length;

  const toggle = (kind: keyof CorkboardFilters) => (id: string) => toggleFilter(kind, id);

  const groupOptions: { value: CorkboardGroupBy; label: string }[] = [
    { value: 'part', label: t('corkboard.groupByPart') },
    { value: 'chapter', label: t('corkboard.groupByChapter') },
    { value: 'tag', label: t('corkboard.groupByTag') },
    { value: 'status', label: t('corkboard.groupByStatus') },
    { value: 'none', label: t('corkboard.groupByNone') },
  ];

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-[var(--color-border)] px-4 py-3">
      {/* Busqueda */}
      <div className="flex w-full shrink-0 items-center gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-input-bg)] px-2.5 py-1.5 sm:w-56">
        <Search className="h-3.5 w-3.5 shrink-0 text-[var(--color-text-muted)]" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('corkboard.searchPlaceholder')}
          className="w-full bg-transparent text-xs text-[var(--color-text-primary)] outline-none placeholder:text-[var(--color-text-muted)]"
        />
      </div>

      {/* Agrupacion */}
      <div className="relative">
        <select
          value={groupBy}
          onChange={(e) => setGroupBy(e.target.value as CorkboardGroupBy)}
          className="appearance-none rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-secondary)] py-1.5 pl-2.5 pr-8 text-xs text-[var(--color-text-secondary)] outline-none transition-colors hover:bg-[var(--color-bg-hover)]"
        >
          {groupOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3 w-3 -translate-y-1/2 text-[var(--color-text-muted)]" />
      </div>

      {/* Filtros */}
      <FilterButton
        label={t('corkboard.characters')}
        count={filters.characters.length}
        icon={<User className="h-3.5 w-3.5" />}
      >
        {() => (
          <FilterList
            items={(data?.characters ?? []).map((c) => ({ id: c.id, name: c.name, color: c.color }))}
            selected={filters.characters}
            onToggle={toggle('characters')}
            empty={t('corkboard.noCharacters')}
          />
        )}
      </FilterButton>

      <FilterButton
        label={t('corkboard.locations')}
        count={filters.locations.length}
        icon={<MapPin className="h-3.5 w-3.5" />}
      >
        {() => (
          <FilterList
            items={(data?.locations ?? []).map((l) => ({ id: l.id, name: l.name, color: l.color }))}
            selected={filters.locations}
            onToggle={toggle('locations')}
            empty={t('corkboard.noLocations')}
          />
        )}
      </FilterButton>

      <FilterButton
        label={t('corkboard.tags')}
        count={filters.tags.length}
        icon={<StickyNote className="h-3.5 w-3.5" />}
      >
        {() => (
          <FilterList
            items={(data?.tags ?? []).map((tag) => ({ id: tag.id, name: tag.name, color: tag.color }))}
            selected={filters.tags}
            onToggle={toggle('tags')}
            empty={t('corkboard.noTags')}
          />
        )}
      </FilterButton>

      {/* Crear etiqueta: va junto al filtro de etiquetas, que es donde se usa */}
      <button
        onClick={onNewTag}
        title={t('corkboard.newTag')}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--color-border)] text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-brand)]"
      >
        <Plus className="h-4 w-4" />
      </button>

      <FilterButton
        label={t('corkboard.plotlines')}
        count={filters.plotlines.length}
        icon={<GitBranch className="h-3.5 w-3.5" />}
      >
        {() => (
          <FilterList
            items={(data?.plotlines ?? []).map((p) => ({ id: p.id, name: p.name, color: p.color }))}
            selected={filters.plotlines}
            onToggle={toggle('plotlines')}
            empty={t('corkboard.noPlotlines')}
          />
        )}
      </FilterButton>

      <FilterButton
        label={t('corkboard.status')}
        count={filters.statuses.length}
        icon={<SlidersHorizontal className="h-3.5 w-3.5" />}
      >
        {() => (
          <FilterList
            items={[
              { id: 'draft', name: t('corkboard.statuses.draft') },
              { id: 'review', name: t('corkboard.statuses.review') },
              { id: 'final', name: t('corkboard.statuses.final') },
            ]}
            selected={filters.statuses}
            onToggle={toggle('statuses')}
          />
        )}
      </FilterButton>

      {activeFilters > 0 && (
        <button
          onClick={clearFilters}
          className="rounded-lg px-2 py-1.5 text-xs text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-primary)]"
        >
          {t('corkboard.clearFilters')}
        </button>
      )}
    </div>
  );
};
