import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import {
  Sparkles,
  Search,
  X,
  Loader2,
  Layers,
  ScrollText,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { useNavigationStore } from '../../store/navigationStore';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { useUniverseStore } from '../universe/store/universeStore';
import { getEntryTypeColor, type UniverseEntry, type EntryType } from '../universe/types';
import { useLoreStore } from './loreStore';
import { LoreEntityDetail, TYPE_ICONS, mentionsName, normalizeText } from './LoreEntityDetail';
import type { TimelineEvent } from './LoreEntityDetail';

interface LoreMasterPanelProps {
  onOpenInWorldbuilding?: (entityId: string) => void;
}

type TypeFilter = EntryType | 'all';

/**
 * Lore Master: la ficha de todo lo que el universo sabe del manuscrito.
 *
 * Funciona en dos niveles: la lista de entidades (con buscador y pestañas por
 * tipo) y la ficha de una entidad concreta (descripcion, arco, eventos,
 * relaciones y apariciones). Es el mismo recorrido que hace Penpoint, pero
 * con los datos reales del proyecto: bloques del universo, relaciones,
 * eventos de la linea de tiempo y las escenas donde se menciona cada cosa.
 */
export const LoreMasterPanel: React.FC<LoreMasterPanelProps> = ({ onOpenInWorldbuilding }) => {
  const { t, language } = useI18n();
  const { activeSceneId, setActiveSceneId } = useNavigationStore();
  const { setRightPanelExpanded } = useWorkspaceStore();
  const {
    entries,
    entryTypes,
    categories,
    relations,
    blocks,
    loadUniverse,
    isLoading: isUniverseLoading,
  } = useUniverseStore();
  const { appearances, load: loadAppearances } = useLoreStore();

  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sceneOnly, setSceneOnly] = useState(false);
  const [events, setEvents] = useState<TimelineEvent[]>([]);

  // El universo es la fuente de las entidades: si no esta cargado, se carga.
  useEffect(() => {
    if (entries.length === 0 && !isUniverseLoading) {
      loadUniverse();
    }
  }, [entries.length, isUniverseLoading, loadUniverse]);

  // Las apariciones se recalculan al cambiar de escena: el panel y el arbol
  // comparten el mismo dato.
  useEffect(() => {
    loadAppearances();
  }, [activeSceneId, loadAppearances]);

  // Eventos de la linea de tiempo: se usan para las fechas de las fichas.
  useEffect(() => {
    let cancelled = false;

    const loadEvents = async () => {
      try {
        const data = await invoke<TimelineEvent[]>('get_timeline_events');
        if (!cancelled) setEvents(data);
      } catch (error) {
        console.error('Error cargando los eventos de la linea de tiempo:', error);
      }
    };

    loadEvents();
    return () => {
      cancelled = true;
    };
  }, [activeSceneId]);

  const categoryName = useCallback(
    (entry: UniverseEntry) => categories.find((c) => c.id === entry.categoryId)?.name || '',
    [categories]
  );

  const typeLabel = useCallback(
    (entry: UniverseEntry) => {
      const type = entryTypes.find((et) => et.id === entry.entryType);
      if (!type) return entry.entryType;
      return language === 'en' ? type.nameEn : type.nameEs;
    },
    [entryTypes, language]
  );

  // Las entidades de la escena actual, para el filtro "en esta escena".
  const sceneEntityIds = useMemo(() => {
    if (!activeSceneId || !appearances) return null;
    const ids = appearances.byScene[activeSceneId]?.map((entity) => entity.id) || [];
    return new Set(ids);
  }, [activeSceneId, appearances]);

  const usedTypes = useMemo(() => {
    const used = new Set(entries.map((entry) => entry.entryType));
    return entryTypes.filter((type) => used.has(type.id));
  }, [entries, entryTypes]);

  const filteredEntries = useMemo(() => {
    const needle = normalizeText(query);

    return entries.filter((entry) => {
      if (typeFilter !== 'all' && entry.entryType !== typeFilter) return false;
      if (sceneOnly && sceneEntityIds && !sceneEntityIds.has(entry.id)) return false;
      if (needle && !normalizeText(entry.name).includes(needle)) return false;
      return true;
    });
  }, [entries, typeFilter, sceneOnly, sceneEntityIds, query]);

  const selectedEntry = useMemo(
    () => entries.find((entry) => entry.id === selectedId) || null,
    [entries, selectedId]
  );

  const entityEvents = useMemo(() => {
    if (!selectedEntry) return [];
    return events.filter(
      (event) =>
        mentionsName(event.title, selectedEntry.name) ||
        (event.description ? mentionsName(event.description, selectedEntry.name) : false)
    );
  }, [events, selectedEntry]);

  const entityRelations = useMemo(() => {
    if (!selectedEntry) return [];
    return relations
      .filter((rel) => rel.sourceEntryId === selectedEntry.id || rel.targetEntryId === selectedEntry.id)
      .map((rel) => {
        const otherId = rel.sourceEntryId === selectedEntry.id ? rel.targetEntryId : rel.sourceEntryId;
        return {
          id: rel.id,
          otherId,
          otherName: entries.find((entry) => entry.id === otherId)?.name || '',
          relationType: rel.relationType,
          description: rel.description,
        };
      });
  }, [relations, entries, selectedEntry]);

  const entityAppearances = useMemo(() => {
    if (!selectedEntry || !appearances) return [];
    return appearances.byEntity[selectedEntry.id] || [];
  }, [appearances, selectedEntry]);

  const entityBlocks = useMemo(() => {
    if (!selectedEntry) return [];
    return blocks.get(selectedEntry.id) || [];
  }, [blocks, selectedEntry]);

  const goToScene = useCallback(
    (sceneId: string) => {
      setActiveSceneId(sceneId);
    },
    [setActiveSceneId]
  );

  const isLoading = isUniverseLoading || (!appearances && entries.length > 0);

  return (
    <div className="h-full flex flex-col bg-[var(--color-bg-secondary)] border-l border-[var(--color-border)]">
      {/* Cabecera */}
      <div className="px-4 py-3 border-b border-[var(--color-border)]">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-500/20 to-purple-500/20 border border-violet-500/20 flex items-center justify-center">
            <Sparkles className="w-4 h-4 text-violet-400" />
          </div>
          <h2 className="text-sm font-bold text-[var(--color-text-primary)]">{t('loreMaster.title')}</h2>
          <button
            onClick={() => setRightPanelExpanded(false)}
            className="ml-auto p-1.5 rounded-lg hover:bg-[var(--color-bg-hover)] text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)] transition-colors"
            title={t('ui.closePanel')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Buscador y filtros: solo en la lista */}
      {!selectedEntry && (
        <div className="px-3 pt-3 pb-2 border-b border-[var(--color-border)]">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--color-text-muted)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('loreMaster.searchPlaceholder')}
              className="w-full bg-[var(--color-bg-primary)] border border-[var(--color-border)] rounded-lg pl-8 pr-3 py-1.5 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:outline-none focus:border-violet-500"
            />
          </div>

          {/* Pestañas por tipo de entidad */}
          <div className="mt-2 flex items-center gap-1 overflow-x-auto pb-1">
            <button
              onClick={() => setTypeFilter('all')}
              title={t('loreMaster.allTypes')}
              className={`shrink-0 flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium transition-colors ${
                typeFilter === 'all'
                  ? 'bg-violet-500/15 text-violet-400'
                  : 'text-[var(--color-text-muted)] hover:bg-[var(--color-bg-hover)]'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('loreMaster.allTypes')}</span>
            </button>

            {usedTypes.map((type) => {
              const Icon = TYPE_ICONS[type.id] || ScrollText;
              const color = getEntryTypeColor(type.id);
              const isActive = typeFilter === type.id;
              const count = entries.filter((entry) => entry.entryType === type.id).length;

              return (
                <button
                  key={type.id}
                  onClick={() => setTypeFilter(isActive ? 'all' : type.id)}
                  title={`${type.nameEs} (${count})`}
                  className={`shrink-0 flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium transition-colors ${
                    isActive ? 'bg-violet-500/15' : 'hover:bg-[var(--color-bg-hover)]'
                  }`}
                  style={{ color: isActive ? color : 'var(--color-text-muted)' }}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{count}</span>
                </button>
              );
            })}
          </div>

          {/* Filtro por escena */}
          {activeSceneId && (
            <button
              onClick={() => setSceneOnly(!sceneOnly)}
              className={`mt-1.5 flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs transition-colors ${
                sceneOnly
                  ? 'bg-violet-500/15 text-violet-400'
                  : 'text-[var(--color-text-muted)] hover:bg-[var(--color-bg-hover)]'
              }`}
            >
              <ScrollText className="w-3.5 h-3.5" />
              {t('loreMaster.inThisScene')}
            </button>
          )}
        </div>
      )}

      {/* Contenido */}
      <div className="flex-1 overflow-y-auto">
        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-5 h-5 text-violet-400 animate-spin" />
          </div>
        ) : selectedEntry ? (
          <LoreEntityDetail
            entry={selectedEntry}
            typeLabel={typeLabel(selectedEntry)}
            categoryName={categoryName(selectedEntry)}
            blocks={entityBlocks}
            relations={entityRelations}
            appearances={entityAppearances}
            events={entityEvents}
            onBack={() => setSelectedId(null)}
            onOpenInWorldbuilding={onOpenInWorldbuilding}
            onGoToScene={goToScene}
          />
        ) : filteredEntries.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 px-6 text-center">
            <div className="w-14 h-14 rounded-2xl bg-[var(--color-bg-tertiary)] flex items-center justify-center mb-3">
              <Sparkles className="w-6 h-6 text-[var(--color-text-muted)]" />
            </div>
            <p className="text-sm text-[var(--color-text-secondary)]">
              {entries.length === 0 ? t('loreMaster.emptyTitle') : t('loreMaster.noResults')}
            </p>
            <p className="text-xs text-[var(--color-text-muted)] mt-1">
              {entries.length === 0 ? t('loreMaster.emptyHint') : t('loreMaster.noResultsHint')}
            </p>
          </div>
        ) : (
          <div className="p-2">
            {filteredEntries.map((entry) => {
              const Icon = TYPE_ICONS[entry.entryType] || ScrollText;
              const color = getEntryTypeColor(entry.entryType);
              const inScene = sceneEntityIds?.has(entry.id);

              return (
                <button
                  key={entry.id}
                  onClick={() => setSelectedId(entry.id)}
                  className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded-lg text-left hover:bg-[var(--color-bg-hover)] transition-colors"
                >
                  <div
                    className="w-7 h-7 shrink-0 rounded-lg flex items-center justify-center border"
                    style={{ borderColor: `${color}40`, backgroundColor: `${color}15` }}
                  >
                    <Icon className="w-3.5 h-3.5" color={color} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-medium text-[var(--color-text-primary)] truncate">
                        {entry.name}
                      </span>
                      {inScene && (
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"
                          title={t('loreMaster.inThisScene')}
                        />
                      )}
                    </div>
                    <p className="text-xs text-[var(--color-text-muted)] truncate">
                      {t('loreMaster.typeAndCategory', {
                        type: typeLabel(entry),
                        category: categoryName(entry),
                      })}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Pie */}
      <div className="px-4 py-2.5 border-t border-[var(--color-border)] bg-[var(--color-bg-primary)]/50">
        <p className="text-[11px] font-medium tracking-wide text-[var(--color-text-muted)] uppercase">
          {t('loreMaster.footer')}
        </p>
      </div>
    </div>
  );
};

export default LoreMasterPanel;
