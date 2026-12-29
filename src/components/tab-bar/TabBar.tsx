import React, { useCallback, useEffect, useRef } from 'react';
import { Plus, RotateCcw } from 'lucide-react';
import { useI18n } from '../../i18n';
import { Tab } from './Tab';
import { useTabStore, TabType } from '../../store/tabStore';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  horizontalListSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

interface TabBarProps {
  onOpenMainView?: (view: TabType) => void;
}

/**
 * Una pestana que se puede reordenar arrastrándola.
 *
 * El arrastre lo lleva `@dnd-kit` con eventos de puntero, de modo que
 * funciona igual con el raton y con el dedo: el drag & drop de HTML5 no
 * existe en Android.
 */
interface SortableTabProps {
  id: string;
  onMiddleClick: (e: React.MouseEvent) => void;
  children: React.ReactNode;
}

const SortableTab: React.FC<SortableTabProps> = ({ id, onMiddleClick, children }) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging, isOver } = useSortable({
    id,
  });

  return (
    <div
      ref={setNodeRef}
      data-tab-id={id}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
      className={`
        relative transition-all duration-150
        [touch-action:none]
        ${isDragging ? 'opacity-50' : ''}
        ${isOver ? 'before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-amber-500 before:rounded-full' : ''}
      `}
      {...attributes}
      {...listeners}
      onMouseDown={onMiddleClick}
    >
      {children}
    </div>
  );
};

export const TabBar: React.FC<TabBarProps> = ({ onOpenMainView }) => {
  const { t } = useI18n();
  const {
    tabs,
    activeTabId,
    recentlyClosedTabs,
    setActiveTab,
    closeTab,
    reorderTabs,
    reopenLastClosedTab,
  } = useTabStore();

  const tabBarRef = useRef<HTMLDivElement>(null);

  const sensors = useSensors(
    // Un poco de distancia: asi el arrastre no se confunde con el clic.
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // Scroll active tab into view
  useEffect(() => {
    const node = activeTabId
      ? tabBarRef.current?.querySelector<HTMLDivElement>(`[data-tab-id="${activeTabId}"]`)
      : null;

    if (node) {
      node.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
        inline: 'center',
      });
    }
  }, [activeTabId]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl+W - close active tab
      if ((e.ctrlKey || e.metaKey) && e.key === 'w') {
        e.preventDefault();
        const { closeActiveTab } = useTabStore.getState();
        closeActiveTab();
      }
      // Ctrl+Shift+T - reopen last closed tab
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'T') {
        e.preventDefault();
        reopenLastClosedTab();
      }
      // Ctrl+Tab - next tab
      if ((e.ctrlKey || e.metaKey) && e.key === 'Tab') {
        e.preventDefault();
        if (tabs.length > 1) {
          const currentIndex = tabs.findIndex((t) => t.id === activeTabId);
          const nextIndex = (currentIndex + 1) % tabs.length;
          setActiveTab(tabs[nextIndex].id);
        }
      }
      // Ctrl+Shift+Tab - previous tab
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'Tab') {
        e.preventDefault();
        if (tabs.length > 1) {
          const currentIndex = tabs.findIndex((t) => t.id === activeTabId);
          const prevIndex = (currentIndex - 1 + tabs.length) % tabs.length;
          setActiveTab(tabs[prevIndex].id);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [tabs, activeTabId, setActiveTab, reopenLastClosedTab]);

  const handleCloseTab = useCallback(
    (e: React.MouseEvent, tabId: string) => {
      e.stopPropagation();
      closeTab(tabId);
    },
    [closeTab]
  );

  const handleMiddleMouseClick = useCallback(
    (e: React.MouseEvent, tabId: string) => {
      if (e.button === 1) {
        e.preventDefault();
        closeTab(tabId);
      }
    },
    [closeTab]
  );

  // Al soltar, la pestana arrastrada se queda donde se ha dejado.
  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;

      const ids = tabs.map((tab) => tab.id);
      const desde = ids.indexOf(String(active.id));
      const hasta = ids.indexOf(String(over.id));
      if (desde === -1 || hasta === -1) return;

      reorderTabs(desde, hasta);
    },
    [tabs, reorderTabs]
  );

  if (tabs.length === 0) {
    return null;
  }

  return (
    <div
      className="flex items-center shrink-0 border-b border-[var(--color-border)] bg-[var(--color-bg-primary)] overflow-hidden"
      style={{ height: '40px' }}
    >
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        {/* Tabs container */}
        <SortableContext items={tabs.map((tab) => tab.id)} strategy={horizontalListSortingStrategy}>
          <div
            ref={tabBarRef}
            className="flex items-center flex-1 overflow-x-auto overscroll-x-contain scrollbar-thin scrollbar-thumb-[var(--color-border)] scrollbar-track-transparent [-webkit-overflow-scrolling:touch]"
            style={{ scrollbarWidth: 'thin' }}
          >
            {tabs.map((tab) => (
              <SortableTab
                key={tab.id}
                id={tab.id}
                onMiddleClick={(e) => handleMiddleMouseClick(e, tab.id)}
              >
                <Tab
                  id={tab.id}
                  type={tab.type}
                  title={tab.title}
                  isActive={tab.id === activeTabId}
                  isModified={tab.isModified}
                  onClick={() => setActiveTab(tab.id)}
                  onClose={(e) => handleCloseTab(e, tab.id)}
                />
              </SortableTab>
            ))}
          </div>
        </SortableContext>
      </DndContext>

      {/* Right side controls */}
      <div className="flex items-center gap-1 px-2 shrink-0">
        {/* Reopen closed tab */}
        {recentlyClosedTabs.length > 0 && (
          <button
            onClick={reopenLastClosedTab}
            className="p-1.5 rounded text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-hover)] transition-colors"
            title="Reopen last closed tab (Ctrl+Shift+T)"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        )}

        {/* New tab button */}
        {onOpenMainView && (
          <button
            onClick={() => onOpenMainView('manuscript')}
            className="p-1.5 rounded text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-hover)] transition-colors"
            title={t('ui.newTab')}
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};

export default TabBar;
