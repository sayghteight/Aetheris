import React from 'react';
import { Trash2, ArrowUp, ArrowDown, Circle } from 'lucide-react';
import type { UniverseBlock, BlockContent, ArcBeat, ArcDirection } from '../../types';
import { useI18n } from '../../../../i18n';

interface ArcBlockProps {
  block: UniverseBlock;
  onUpdate: (content: BlockContent) => void;
  isEditing: boolean;
}

const DIRECTIONS: Array<{ value: ArcDirection; icon: React.ComponentType<{ className?: string }> }> = [
  { value: 'up', icon: ArrowUp },
  { value: 'down', icon: ArrowDown },
  { value: 'flat', icon: Circle },
];

/** Arco de personaje: beats ordenados con titulo, nota y direccion. */
export const ArcBlock: React.FC<ArcBlockProps> = ({ block, onUpdate, isEditing }) => {
  const { t } = useI18n();
  const content = block.content as { type: 'arc'; beats: ArcBeat[] };
  const beats = content.beats || [];

  const addBeat = () => {
    onUpdate({
      ...content,
      beats: [...beats, { id: crypto.randomUUID(), title: '', note: '', direction: 'up' }],
    });
  };

  const updateBeat = (index: number, patch: Partial<ArcBeat>) => {
    const newBeats = [...beats];
    newBeats[index] = { ...newBeats[index], ...patch };
    onUpdate({ ...content, beats: newBeats });
  };

  const removeBeat = (index: number) => {
    onUpdate({ ...content, beats: beats.filter((_, i) => i !== index) });
  };

  const moveBeat = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= beats.length) return;
    const newBeats = [...beats];
    const [moved] = newBeats.splice(index, 1);
    newBeats.splice(target, 0, moved);
    onUpdate({ ...content, beats: newBeats });
  };

  if (!isEditing) {
    if (beats.length === 0) {
      return <p className="text-sm text-slate-500">{t('universe.blocks.noElements')}</p>;
    }

    return (
      <ol className="space-y-2">
        {beats.map((beat, idx) => {
          const DirectionIcon = DIRECTIONS.find((d) => d.value === beat.direction)?.icon || Circle;
          return (
            <li key={beat.id} className="flex items-start gap-3">
              <span className="mt-0.5 w-4 shrink-0 text-right text-xs text-slate-500">{idx + 1}</span>
              <DirectionIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-violet-400" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-200">
                  {beat.title || <span className="text-slate-600">{t('universe.blocks.emptyElement')}</span>}
                </p>
                {beat.note && <p className="text-xs text-slate-500">{beat.note}</p>}
              </div>
            </li>
          );
        })}
      </ol>
    );
  }

  return (
    <div className="space-y-2">
      {beats.map((beat, idx) => (
        <div key={beat.id} className="rounded-lg border border-slate-700/50 bg-slate-800/30 p-2">
          <div className="flex items-center gap-2">
            <span className="w-4 shrink-0 text-right text-xs text-slate-500">{idx + 1}</span>

            <div className="flex shrink-0 items-center gap-0.5">
              {DIRECTIONS.map(({ value, icon: Icon }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => updateBeat(idx, { direction: value })}
                  title={t(`universe.blocks.arcDirection.${value}`)}
                  className={`rounded p-1 transition ${
                    beat.direction === value
                      ? 'bg-violet-600/30 text-violet-300'
                      : 'text-slate-600 hover:bg-slate-800 hover:text-slate-400'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                </button>
              ))}
            </div>

            <input
              type="text"
              value={beat.title}
              onChange={(e) => updateBeat(idx, { title: e.target.value })}
              placeholder={t('universe.blocks.arcBeatTitle')}
              className="min-w-0 flex-1 rounded border border-slate-700/50 bg-slate-900/40 px-2 py-1 text-sm text-slate-200 outline-none focus:border-violet-500/50"
            />

            <button
              type="button"
              onClick={() => moveBeat(idx, -1)}
              disabled={idx === 0}
              className="text-slate-600 hover:text-slate-400 disabled:opacity-30"
              title={t('universe.blocks.arcMoveUp')}
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => moveBeat(idx, 1)}
              disabled={idx === beats.length - 1}
              className="text-slate-600 hover:text-slate-400 disabled:opacity-30"
              title={t('universe.blocks.arcMoveDown')}
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => removeBeat(idx)}
              className="text-slate-600 hover:text-red-400"
              title={t('common.delete')}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>

          <input
            type="text"
            value={beat.note || ''}
            onChange={(e) => updateBeat(idx, { note: e.target.value })}
            placeholder={t('universe.blocks.arcBeatNote')}
            className="mt-2 w-full rounded border border-slate-700/50 bg-slate-900/40 px-2 py-1 text-xs text-slate-400 outline-none focus:border-violet-500/50"
          />
        </div>
      ))}

      <button
        type="button"
        onClick={addBeat}
        className="text-xs text-violet-400 hover:text-violet-300"
      >
        + {t('universe.blocks.arcAddBeat')}
      </button>
    </div>
  );
};

export default ArcBlock;
