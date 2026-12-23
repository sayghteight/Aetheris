import React from 'react';
import { Plus, X } from 'lucide-react';
import { useI18n } from '../../../../i18n';
import type { UniverseBlock, BlockContent, QuoteItem } from '../../types';
import { normalizarCitas } from '../../types';

interface QuoteBlockProps {
  block: UniverseBlock;
  onUpdate: (content: BlockContent) => void;
  isEditing: boolean;
}

/**
 * Un bloque de citas.
 *
 * Puede contener varias: cada una con su texto, su atribucion y su fuente.
 * Las que ya estaban en el bloque se conservan: lo unico que cambia es que
 * ahora puede haber mas de una.
 */
export const QuoteBlock: React.FC<QuoteBlockProps> = ({ block, onUpdate, isEditing }) => {
  const { t } = useI18n();
  const contenido = normalizarCitas(block.content);
  const citas = contenido.items;

  const guardar = (nuevas: QuoteItem[]) => {
    onUpdate({ type: 'quote', items: nuevas });
  };

  const cambiar = (id: string, cambios: Partial<QuoteItem>) => {
    guardar(citas.map((cita) => (cita.id === id ? { ...cita, ...cambios } : cita)));
  };

  const quitar = (id: string) => {
    guardar(citas.filter((cita) => cita.id !== id));
  };

  const anadir = () => {
    guardar([
      ...citas,
      { id: crypto.randomUUID(), text: '', attribution: '', source: '' },
    ]);
  };

  if (!isEditing) {
    if (citas.length === 0) {
      return (
        <p className="text-sm italic text-slate-500">{t('universe.blocks.noQuotes')}</p>
      );
    }

    return (
      <div className="space-y-4">
        {citas.map((cita) => (
          <blockquote
            key={cita.id}
            className="border-l-2 border-violet-500/50 pl-4 italic text-slate-400"
          >
            <p>{cita.text || t('ui.noText')}</p>
            {cita.attribution && (
              <footer className="mt-2 text-xs text-slate-500">
                — {cita.attribution}
                {cita.source && <span className="text-slate-600"> ({cita.source})</span>}
              </footer>
            )}
          </blockquote>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {citas.map((cita) => (
        <div
          key={cita.id}
          className="space-y-2 rounded-lg border border-slate-700/50 bg-slate-800/20 p-3"
        >
          <textarea
            value={cita.text}
            onChange={(e) => cambiar(cita.id, { text: e.target.value })}
            placeholder={t('editor.quote') + '...'}
            className="w-full resize-none rounded border border-slate-700/50 bg-slate-800/30 px-3 py-2 text-sm italic text-slate-300 outline-none focus:border-violet-500/50"
            rows={3}
          />
          <div className="flex gap-2">
            <input
              type="text"
              value={cita.attribution || ''}
              onChange={(e) => cambiar(cita.id, { attribution: e.target.value })}
              placeholder={t('universe.blocks.attribution') + '...'}
              className="flex-1 rounded border border-slate-700/50 bg-slate-800/30 px-3 py-1.5 text-xs text-slate-400 outline-none focus:border-violet-500/50"
            />
            <input
              type="text"
              value={cita.source || ''}
              onChange={(e) => cambiar(cita.id, { source: e.target.value })}
              placeholder={t('universe.blocks.source')}
              className="flex-1 rounded border border-slate-700/50 bg-slate-800/30 px-3 py-1.5 text-xs text-slate-400 outline-none focus:border-violet-500/50"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => quitar(cita.id)}
              className="flex items-center gap-1 rounded px-2 py-1 text-xs text-slate-500 transition-colors hover:bg-red-500/10 hover:text-red-400"
            >
              <X className="h-3.5 w-3.5" />
              {t('universe.blocks.removeQuote')}
            </button>
          </div>
        </div>
      ))}

      <button
        type="button"
        onClick={anadir}
        className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-slate-700/50 bg-slate-800/20 px-3 py-2 text-xs text-slate-400 transition-colors hover:border-violet-500/50 hover:text-violet-300"
      >
        <Plus className="h-3.5 w-3.5" />
        {t('universe.blocks.addQuote')}
      </button>
    </div>
  );
};

export default QuoteBlock;
