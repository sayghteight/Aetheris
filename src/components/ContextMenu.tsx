import React, { useEffect, useRef } from 'react';
import { FileText, Plus, Trash2, SplitSquareHorizontal, Combine } from 'lucide-react';

export interface ContextMenuAction {
  id: string;
  label: string;
  icon?: React.ReactNode;
  disabled?: boolean;
  danger?: boolean;
  separator?: boolean;
}

interface ContextMenuProps {
  x: number;
  y: number;
  actions: ContextMenuAction[];
  onAction: (id: string) => void;
  onClose: () => void;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({ x, y, actions, onAction, onClose }) => {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [onClose]);

  // Adjust position to keep menu within viewport
  useEffect(() => {
    if (!menuRef.current) return;

    const rect = menuRef.current.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const margen = 8;

    // El menu se ancla donde se ha tocado, pero sin salirse de la pantalla:
    // en un movil el dedo puede pulsar muy cerca del borde.
    let left = x;
    let top = y;

    if (left + rect.width + margen > viewportWidth) {
      left = x - rect.width;
    }
    if (left < margen) {
      left = margen;
    }

    if (top + rect.height + margen > viewportHeight) {
      top = y - rect.height;
    }
    if (top < margen) {
      top = margen;
    }

    menuRef.current.style.left = `${left}px`;
    menuRef.current.style.top = `${top}px`;
  }, [x, y]);

  return (
    <div
      ref={menuRef}
      className="fixed z-50 max-w-[calc(100vw-16px)] bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-lg shadow-xl py-1 min-w-[180px] overflow-hidden"
      style={{ left: x, top: y }}
    >
      {actions.map((action, index) => {
        if (action.separator) {
          return <div key={`sep-${index}`} className="h-px bg-[var(--color-border)] my-1" />;
        }

        return (
          <button
            key={action.id}
            disabled={action.disabled}
            onClick={() => !action.disabled && onAction(action.id)}
            className={`w-full flex items-center gap-2 px-3 py-2.5 min-h-[44px] text-sm text-left transition-colors ${
              action.disabled
                ? 'text-[var(--color-text-muted)] cursor-not-allowed'
                : action.danger
                ? 'text-[var(--color-danger)] hover:bg-[var(--color-danger-bg)]'
                : 'text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-primary)]'
            }`}
          >
            {action.icon && <span className="w-4 h-4">{action.icon}</span>}
            <span>{action.label}</span>
          </button>
        );
      })}
    </div>
  );
};

// Helper to build merge actions
export const buildMergeActions = (
  selectedCount: number,
  hasScenesSelected: boolean,
  labels: { merge: string; split: string; addChild: string; rename: string; delete: string }
): ContextMenuAction[] => {
  const actions: ContextMenuAction[] = [];

  if (selectedCount >= 2 && hasScenesSelected) {
    actions.push({
      id: 'merge',
      label: labels.merge,
      icon: <Combine className="w-4 h-4" />,
    });
  }

  if (selectedCount === 1) {
    actions.push({
      id: 'split',
      label: labels.split,
      icon: <SplitSquareHorizontal className="w-4 h-4" />,
    });
    actions.push({ id: 'separator-1', label: '', separator: true });
    actions.push({
      id: 'addChild',
      label: labels.addChild,
      icon: <Plus className="w-4 h-4" />,
    });
  }

  if (selectedCount >= 1) {
    actions.push({ id: 'separator-2', label: '', separator: true });
    actions.push({
      id: 'rename',
      label: labels.rename,
      icon: <FileText className="w-4 h-4" />,
    });
    actions.push({
      id: 'delete',
      label: labels.delete,
      icon: <Trash2 className="w-4 h-4" />,
      danger: true,
    });
  }

  return actions;
};
