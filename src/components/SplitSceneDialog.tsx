import React, { useState, useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { useI18n } from '../i18n';
import { X, Scissors } from 'lucide-react';

interface SplitSceneDialogProps {
  sceneId: string;
  sceneTitle: string;
  onConfirm: (cursorPosition: number) => void;
  onCancel: () => void;
}

export const SplitSceneDialog: React.FC<SplitSceneDialogProps> = ({
  sceneId,
  sceneTitle,
  onConfirm,
  onCancel,
}) => {
  const { t } = useI18n();
  const [plainText, setPlainText] = useState('');
  const [splitPosition, setSplitPosition] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadContent = async () => {
      setLoading(true);
      try {
        // Se carga el TEXTO PLANO, que es la misma cadena que el backend
        // corta al dividir la escena. Antes se cargaba el HTML y el indice
        // se media sobre un texto distinto al que se dividia.
        const content = await invoke<string | null>('get_scene_plain_text', { nodeId: sceneId });
        setPlainText(content || '');
      } catch (err) {
        setPlainText('');
      }
      setLoading(false);
    };
    loadContent();
  }, [sceneId]);

  const handleTextClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0) {
      selection.removeAllRanges();
    }

    const range = document.caretRangeFromPoint?.(e.clientX, e.clientY);
    if (!range) return;

    const textNode = range.startContainer;
    if (textNode.nodeType !== Node.TEXT_NODE) return;

    const preText = textNode.textContent?.slice(0, range.startOffset) || '';

    // Calculate position relative to the full text
    // We need to count all text before this text node
    //
    // El indice se cuenta en CARACTERES (puntos de codigo), no en unidades
    // UTF-16: es lo que cuenta el backend al cortar. Con `String.length` un
    // emoji o un caracter fuera del plano basico desplazarian el corte.
    let absolutePos = 0;
    let node: Node | null = (e.target as HTMLElement).closest('.text-content')?.firstChild ?? null;
    while (node && node !== textNode) {
      if (node.textContent) {
        absolutePos += Array.from(node.textContent).length;
      }
      node = node.nextSibling;
    }
    absolutePos += Array.from(preText).length;

    setSplitPosition(absolutePos);
  };

  const handleConfirm = () => {
    if (splitPosition !== null) {
      onConfirm(splitPosition);
    }
  };

  // La vista previa se recorta por caracteres, igual que el backend.
  const caracteres = splitPosition !== null ? Array.from(plainText) : [];
  const firstPart = splitPosition !== null ? caracteres.slice(0, splitPosition).join('') : '';
  const secondPart = splitPosition !== null ? caracteres.slice(splitPosition).join('') : '';

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-t-2xl sm:rounded-2xl shadow-2xl w-full min-w-0 max-w-full max-h-[92dvh] sm:max-w-3xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3 sm:py-4 border-b border-slate-700">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-violet-600/20 flex items-center justify-center">
              <Scissors className="w-5 h-5 text-violet-400" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">{t('manuscript.splitScene') || 'Split Scene'}</h2>
              <p className="text-xs text-slate-400">{sceneTitle}</p>
            </div>
          </div>
          <button
            onClick={onCancel}
            className="p-2 hover:bg-slate-800 rounded-lg text-slate-400 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Instructions */}
        <div className="px-4 sm:px-6 py-3 border-b border-slate-700 bg-slate-800/30">
          <p className="text-sm text-slate-300">
            {t('manuscript.splitInstruction') || 'Click on the text where you want to split the scene'}
          </p>
        </div>

        {/* Content */}
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col p-4 sm:p-6">
          {loading ? (
            <div className="flex-1 flex items-center justify-center">
              <div className="text-slate-400">{t('common.loading') || 'Loading...'}</div>
            </div>
          ) : (
            <>
              <div className="flex-1 min-h-0 overflow-hidden flex flex-col gap-4 sm:flex-row">
                {/* Clickable Text */}
                <div className="w-full sm:w-1/2 flex flex-col">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                    {t('manuscript.sceneContent') || 'Scene content'}
                  </h3>
                  <div
                    onClick={handleTextClick}
                    className="flex-1 overflow-y-auto bg-slate-950/50 rounded-lg border border-slate-800 p-4 cursor-crosshair select-text"
                  >
                    <div className="text-base text-slate-200 whitespace-pre-wrap leading-relaxed font-sans text-content">
                      {plainText || <span className="text-slate-600 italic">(empty)</span>}
                    </div>
                  </div>
                  {splitPosition !== null && (
                    <div className="text-xs text-violet-400 mt-2 flex items-center gap-2">
                      <span className="inline-block w-2 h-2 rounded-full bg-violet-500 animate-pulse" />
                      {t('manuscript.splitAt') || 'Split at position'} {splitPosition} / {Array.from(plainText).length}
                    </div>
                  )}
                </div>

                {/* Preview Panels */}
                <div className="w-full sm:w-1/2 flex flex-col gap-4">
                  {/* First Part Preview */}
                  <div className="flex-1 flex flex-col min-h-0">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                      {t('manuscript.firstPart') || 'First part'} →
                    </h3>
                    <div className="flex-1 overflow-y-auto bg-slate-950/50 rounded-lg border border-slate-800 p-3">
                      <pre className="text-sm text-slate-300 whitespace-pre-wrap leading-relaxed font-sans">
                        {firstPart || <span className="text-slate-600 italic">(empty)</span>}
                      </pre>
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      {firstPart.split(/\s+/).filter(w => w.length > 0).length} {t('manuscript.words') || 'words'}
                    </div>
                  </div>

                  {/* Second Part Preview */}
                  <div className="flex-1 flex flex-col min-h-0">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                      ← {t('manuscript.secondPart') || 'Second part'}
                    </h3>
                    <div className="flex-1 overflow-y-auto bg-slate-950/50 rounded-lg border border-slate-800 p-3">
                      <pre className="text-sm text-slate-300 whitespace-pre-wrap leading-relaxed font-sans">
                        {secondPart || <span className="text-slate-600 italic">(empty)</span>}
                      </pre>
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      {secondPart.split(/\s+/).filter(w => w.length > 0).length} {t('manuscript.words') || 'words'}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 sm:gap-3 px-4 sm:px-6 py-3 sm:py-4 border-t border-slate-700 bg-slate-900/50">
          <button
            onClick={onCancel}
            className="px-4 py-2 text-sm text-slate-400 hover:text-white transition-colors"
          >
            {t('common.cancel')}
          </button>
          <button
            onClick={handleConfirm}
            disabled={splitPosition === null}
            className="px-6 py-2 text-sm font-semibold bg-violet-600 hover:bg-violet-500 text-white rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {t('manuscript.splitConfirm') || 'Split scene'}
          </button>
        </div>
      </div>
    </div>
  );
};
