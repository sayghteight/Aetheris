import React, { useEffect, useState } from 'react';
import { CorkboardTag, useCorkboardStore } from '../../store/corkboardStore';
import { useI18n } from '../../i18n';
import { X, Trash2 } from 'lucide-react';

/** Paleta de colores para las etiquetas. */
const PALETTE = [
  '#e879f9',
  '#f87171',
  '#fb923c',
  '#fbbf24',
  '#4ade80',
  '#22d3ee',
  '#60a5fa',
  '#a78bfa',
  '#f472b6',
  '#94a3b8',
  '#2dd4bf',
  '#c084fc',
];

interface TagDialogProps {
  /** La etiqueta que se esta editando. `null` para crear una nueva. */
  tag: CorkboardTag | null;
  onClose: () => void;
  /** Se llama cuando la etiqueta queda lista para asignarse. */
  onSaved?: (tag: CorkboardTag) => void;
}

export const TagDialog: React.FC<TagDialogProps> = ({ tag, onClose, onSaved }) => {
  const { t } = useI18n();
  const { createTag, updateTag, deleteTag } = useCorkboardStore();

  const [name, setName] = useState(tag?.name ?? '');
  const [color, setColor] = useState(tag?.color ?? PALETTE[0]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setName(tag?.name ?? '');
    setColor(tag?.color ?? PALETTE[0]);
    setError(null);
  }, [tag]);

  const handleSave = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError(t('corkboard.tagNameRequired'));
      return;
    }

    if (tag) {
      await updateTag(tag.id, trimmed, color);
      onSaved?.({ ...tag, name: trimmed, color });
    } else {
      const created = await createTag(trimmed, color);
      if (created) {
        onSaved?.(created);
      } else {
        return;
      }
    }
    onClose();
  };

  const handleDelete = async () => {
    if (!tag) return;
    await deleteTag(tag.id);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">
            {tag ? t('corkboard.editTag') : t('corkboard.newTag')}
          </h2>
          <button
            onClick={onClose}
            className="p-1 rounded text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--color-text-muted)] mb-1.5">
          {t('corkboard.tagName')}
        </label>
        <input
          autoFocus
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void handleSave();
            if (e.key === 'Escape') onClose();
          }}
          placeholder={t('corkboard.tagNamePlaceholder')}
          className={`w-full bg-[var(--color-input-bg)] border rounded-lg px-3 py-2 text-sm text-[var(--color-text-primary)] outline-none transition-colors ${
            error
              ? 'border-[var(--color-danger)]'
              : 'border-[var(--color-border)] focus:border-[var(--color-brand)]'
          }`}
        />
        {error && <p className="mt-1 text-[10px] text-[var(--color-danger)]">{error}</p>}

        <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--color-text-muted)] mt-4 mb-1.5">
          {t('corkboard.tagColor')}
        </label>
        <div className="flex flex-wrap gap-2">
          {PALETTE.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              className={`w-7 h-7 rounded-lg transition-transform ${
                color === c ? 'ring-2 ring-white/70 scale-110' : 'hover:scale-105'
              }`}
              style={{ backgroundColor: c }}
              aria-label={c}
            />
          ))}
        </div>

        <div className="flex items-center justify-between mt-6">
          {tag ? (
            <button
              onClick={handleDelete}
              className="flex items-center gap-1.5 text-xs text-[var(--color-danger)] hover:opacity-80"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {t('corkboard.deleteTag')}
            </button>
          ) : (
            <span />
          )}

          <div className="flex gap-2">
            <button
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg text-xs text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)]"
            >
              {t('common.cancel')}
            </button>
            <button
              onClick={handleSave}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[var(--color-text-inverse)] bg-[var(--color-brand)] hover:bg-[var(--color-brand-hover)]"
            >
              {t('common.save')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
