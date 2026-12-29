import React, { useState, useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { useI18n } from '../i18n';
import { ManuscriptNode } from '../store/manuscriptStore';
import { X, Check, FileText } from 'lucide-react';

interface MergeScenesDialogProps {
  scenes: ManuscriptNode[];
  onConfirm: (mergedContent: string, mergedPlainText: string, keepMetadataFrom: string) => void;
  onCancel: () => void;
}

interface SceneContent {
  id: string;
  title: string;
  content: string;
  plainText: string;
}

export const MergeScenesDialog: React.FC<MergeScenesDialogProps> = ({
  scenes,
  onConfirm,
  onCancel,
}) => {
  const { t } = useI18n();
  const [contents, setContents] = useState<SceneContent[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [mergedPreview, setMergedPreview] = useState('');

  useEffect(() => {
    const loadContents = async () => {
      setLoading(true);
      const loaded: SceneContent[] = [];
      for (const scene of scenes) {
        try {
          const content = await invoke<string | null>('get_scene_content', { nodeId: scene.id });
          const plainText = content || '';
          loaded.push({
            id: scene.id,
            title: scene.title,
            content: content || '',
            plainText,
          });
        } catch (err) {
          loaded.push({
            id: scene.id,
            title: scene.title,
            content: '',
            plainText: '',
          });
        }
      }
      setContents(loaded);
      setMergedPreview(loaded.map(c => c.plainText).join('\n\n---\n\n'));
      setLoading(false);
    };
    loadContents();
  }, [scenes]);

  const handleConfirm = () => {
    const selected = contents[selectedIndex];
    onConfirm(selected.content, selected.plainText, selected.id);
  };

  const toggleScene = (index: number) => {
    setSelectedIndex(index);
    // Build preview with selected scene first
    const reordered = [...contents];
    const [selectedScene] = reordered.splice(index, 1);
    reordered.unshift(selectedScene);
    setMergedPreview(reordered.map(c => c.plainText).join('\n\n---\n\n'));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-t-2xl sm:rounded-2xl shadow-2xl w-full min-w-0 max-w-full max-h-[92dvh] sm:max-w-4xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3 sm:py-4 border-b border-slate-700">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-violet-600/20 flex items-center justify-center">
              <FileText className="w-5 h-5 text-violet-400" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">{t('manuscript.mergeScenes') || 'Merge Scenes'}</h2>
              <p className="text-xs text-slate-400">{t('manuscript.mergeScenesSubtitle') || 'Select which content and metadata to keep'}</p>
            </div>
          </div>
          <button
            onClick={onCancel}
            className="p-2 hover:bg-slate-800 rounded-lg text-slate-400 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col sm:flex-row sm:overflow-hidden">
          {loading ? (
            <div className="flex-1 flex items-center justify-center">
              <div className="text-slate-400">{t('common.loading') || 'Loading...'}</div>
            </div>
          ) : (
            <>
              {/* Scene Selection */}
              <div className="w-full sm:w-72 border-b sm:border-b-0 sm:border-r border-slate-700 flex flex-col shrink-0 sm:shrink">
                <div className="p-4 border-b border-slate-700">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    {t('manuscript.selectSceneToKeep') || 'Scene to keep'}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    {t('manuscript.mergeInstructions') || 'Choose which scene will be the main one and what content to use'}
                  </p>
                </div>
                <div className="flex-1 overflow-y-auto p-2">
                  {contents.map((scene, index) => (
                    <button
                      key={scene.id}
                      onClick={() => toggleScene(index)}
                      className={`w-full text-left p-3 rounded-lg mb-1 transition-all ${
                        selectedIndex === index
                          ? 'bg-violet-600/20 border border-violet-500/50'
                          : 'bg-slate-800/50 border border-transparent hover:bg-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                          selectedIndex === index
                            ? 'border-violet-500 bg-violet-500'
                            : 'border-slate-600'
                        }`}>
                          {selectedIndex === index && <Check className="w-3 h-3 text-white" />}
                        </div>
                        <span className="text-sm text-slate-200 truncate">{scene.title}</span>
                      </div>
                      <div className="text-xs text-slate-500 mt-1 ml-6 line-clamp-2">
                        {scene.plainText.slice(0, 100)}...
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Preview */}
              <div className="flex-1 flex flex-col">
                <div className="p-4 border-b border-slate-700">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    {t('manuscript.mergePreview') || 'Merge preview'}
                  </h3>
                </div>
                <div className="flex-1 overflow-y-auto p-4">
                  <div className="bg-slate-950/50 rounded-lg border border-slate-800 p-4">
                    <pre className="text-sm text-slate-300 whitespace-pre-wrap font-mono leading-relaxed">
                      {mergedPreview}
                    </pre>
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
            disabled={loading}
            className="px-6 py-2 text-sm font-semibold bg-violet-600 hover:bg-violet-500 text-white rounded-lg transition-colors disabled:opacity-50"
          >
            {t('manuscript.mergeConfirm') || 'Merge scenes'}
          </button>
        </div>
      </div>
    </div>
  );
};
