import React, { useState, useMemo } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { save } from '@tauri-apps/plugin-dialog';
import { useI18n } from '../../i18n';
import {
  ArrowLeft,
  FileText,
  FileCode,
  FileType,
  Globe,
  Loader2,
  Check,
  ChevronDown,
  ChevronRight,
  Settings2,
  Eye,
  X,
  Sparkles,
} from 'lucide-react';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { useManuscriptStore, ManuscriptNode } from '../../store/manuscriptStore';

export type ExportFormat = 'pdf' | 'docx' | 'html' | 'markdown' | 'txt';

interface ExportOptions {
  includeSceneTitles: boolean;
  includeSynopsis: boolean;
  includeAuthorNotes: boolean;
  includeChapterTitles: boolean;
  includePartTitles: boolean;
}

// ─── Format Icons ───────────────────────────────────────────────────────────

const FormatIcon = ({ format, className }: { format: ExportFormat; className?: string }) => {
  const iconClass = `w-5 h-5 ${className || ''}`;
  switch (format) {
    case 'pdf':
      return <FileText className={iconClass} />;
    case 'docx':
      return <FileType className={iconClass} />;
    case 'html':
      return <Globe className={iconClass} />;
    case 'markdown':
      return <FileCode className={iconClass} />;
    case 'txt':
      return <FileCode className={iconClass} />;
  }
};

// ─── Tree Building ──────────────────────────────────────────────────────────

interface SceneInfo {
  id: string;
  title: string;
}

interface ChapterInfo {
  id: string;
  title: string;
  scenes: SceneInfo[];
}

interface PartInfo {
  id: string;
  title: string;
  chapters: ChapterInfo[];
}

/** Revision de una escena, tal y como la devuelve el backend. */
interface RevisionMeta {
  id: string;
  node_id: string;
  revision_number: number;
  label: string | null;
  word_count: number;
  created_at: string | null;
  is_current: boolean;
}

/** Valor del selector de capitulo cuando sus escenas no van todas iguales. */
const MIXED_VALUE = '__mixed__';

const buildTree = (nodes: ManuscriptNode[]): { parts: PartInfo[]; orphanChapters: ChapterInfo[] } => {
  const parts: PartInfo[] = [];
  const orphanChapters: ChapterInfo[] = [];
  const partsAndFolders = nodes.filter((n) => n.type === 'part' || n.type === 'folder');
  const chapters = nodes.filter((n) => n.type === 'chapter');
  const scenes = nodes.filter((n) => n.type === 'scene');

  for (const pf of partsAndFolders) {
    const partChapters: ChapterInfo[] = [];
    const directChapters = chapters.filter((c) => c.parent_id === pf.id);
    for (const ch of directChapters) {
      const chScenes = scenes.filter((s) => s.parent_id === ch.id).map((s) => ({ id: s.id, title: s.title }));
      partChapters.push({ id: ch.id, title: ch.title, scenes: chScenes });
    }
    const childFolders = partsAndFolders.filter((f) => f.parent_id === pf.id);
    for (const cf of childFolders) {
      const cfChapters = chapters.filter((c) => c.parent_id === cf.id);
      for (const ch of cfChapters) {
        const chScenes = scenes.filter((s) => s.parent_id === ch.id).map((s) => ({ id: s.id, title: s.title }));
        partChapters.push({ id: ch.id, title: ch.title, scenes: chScenes });
      }
    }
    if (partChapters.length > 0 || directChapters.length > 0) {
      parts.push({ id: pf.id, title: pf.title, chapters: partChapters });
    }
  }

  for (const ch of chapters) {
    const parentIsPartOrFolder = partsAndFolders.some((pf) => pf.id === ch.parent_id);
    if (!parentIsPartOrFolder) {
      const chScenes = scenes.filter((s) => s.parent_id === ch.id).map((s) => ({ id: s.id, title: s.title }));
      orphanChapters.push({ id: ch.id, title: ch.title, scenes: chScenes });
    }
  }

  return { parts, orphanChapters };
};

// ─── Preview Modal ──────────────────────────────────────────────────────────

const PreviewModal = ({
  format,
  sceneIds,
  options,
  revisions,
  onClose,
}: {
  format: ExportFormat;
  sceneIds: string[] | null;
  options: ExportOptions;
  revisions: Record<string, string> | null;
  onClose: () => void;
}) => {
  const { t } = useI18n();
  const [preview, setPreview] = useState<string>('');
  const [loading, setLoading] = useState(true);

  React.useEffect(() => {
    const loadPreview = async () => {
      setLoading(true);
      try {
        // Only HTML, Markdown, TXT support preview
        const previewFormat = format === 'docx' || format === 'pdf' ? 'html' : format;
        const data: number[] = await invoke('export_preview', {
          format: previewFormat,
          sceneIds,
          options,
          revisions,
        });
        const text = new TextDecoder().decode(new Uint8Array(data));
        setPreview(text);
      } catch (err) {
        console.error('Preview error:', err);
        setPreview('Error cargando vista previa');
      } finally {
        setLoading(false);
      }
    };
    loadPreview();
  }, [format, sceneIds, options, revisions]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="w-full max-w-4xl max-h-[85vh] bg-slate-900 rounded-2xl border border-slate-700/50 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <Eye className="w-5 h-5 text-amber-400" />
            <h3 className="text-lg font-semibold text-white">{t('export.preview')}</h3>
            <span className="px-2 py-0.5 rounded text-xs font-medium bg-slate-800 text-slate-400 uppercase">
              {format}
            </span>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-slate-800 transition-colors text-slate-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-auto p-6">
          {loading ? (
            <div className="flex items-center justify-center h-64">
              <Loader2 className="w-8 h-8 text-amber-400 animate-spin" />
            </div>
          ) : (
            <pre className="text-sm text-slate-300 whitespace-pre-wrap font-mono leading-relaxed bg-slate-950 rounded-xl p-4 border border-slate-800">
              {preview}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
};

// ─── Scene Selector ────────────────────────────────────────────────────────

const SceneSelector = ({
  tree,
  selectedSceneIds,
  onToggleScene,
  onToggleAll,
  selectAll,
  revisions,
  sceneRevisionNumber,
  onSetSceneRevision,
  onSetChapterRevision,
}: {
  tree: { parts: PartInfo[]; orphanChapters: ChapterInfo[] };
  selectedSceneIds: Set<string>;
  onToggleScene: (id: string) => void;
  onToggleAll: () => void;
  selectAll: boolean;
  /** Historial de cada escena, indexado por id de escena. */
  revisions: Map<string, RevisionMeta[]>;
  /** Numero de revision elegida para cada escena (si la hay). */
  sceneRevisionNumber: Map<string, number>;
  onSetSceneRevision: (sceneId: string, number: number | null) => void;
  onSetChapterRevision: (scenes: SceneInfo[], number: number | null) => void;
}) => {
  const { t } = useI18n();
  const [expandedParts, setExpandedParts] = useState<Set<string>>(new Set(tree.parts.map((p) => p.id)));
  const [expandedChapters, setExpandedChapters] = useState<Set<string>>(new Set());

  /** Numeros de revision disponibles en las escenas de un capitulo. */
  const chapterNumbers = (scenes: SceneInfo[]): number[] => {
    const numbers = new Set<number>();
    for (const scene of scenes) {
      for (const revision of revisions.get(scene.id) ?? []) {
        numbers.add(revision.revision_number);
      }
    }
    return [...numbers].sort((a, b) => b - a);
  };

  /**
   * Revision que muestra el selector del capitulo: si todas sus escenas usan
   * la misma, se muestra esa. Si cada una va por su lado, se muestra el
   * estado mixto, porque el numero de revision es por escena.
   */
  const chapterSelection = (scenes: SceneInfo[]): string => {
    const numbers = new Set<number>();
    let someWithout = false;
    for (const scene of scenes) {
      const number = sceneRevisionNumber.get(scene.id);
      if (number === undefined) someWithout = true;
      else numbers.add(number);
    }
    if (numbers.size === 0) return '';
    if (someWithout || numbers.size > 1) return MIXED_VALUE;
    return String([...numbers][0]);
  };

  const revisionOptionLabel = (revision: RevisionMeta): string => {
    const base = `r${revision.revision_number}`;
    return revision.label ? `${base} · ${revision.label}` : base;
  };

  const selectClass =
    'shrink-0 rounded-md border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300 outline-none focus:border-amber-500 max-w-[8.5rem]';

  const togglePart = (id: string) => {
    const next = new Set(expandedParts);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setExpandedParts(next);
  };

  const toggleChapter = (id: string) => {
    const next = new Set(expandedChapters);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setExpandedChapters(next);
  };

  const totalScenes = tree.parts.reduce((acc, p) => acc + p.chapters.reduce((a, c) => a + c.scenes.length, 0), 0) +
    tree.orphanChapters.reduce((a, c) => a + c.scenes.length, 0);

  return (
    <div className="rounded-2xl border border-slate-800/60 bg-slate-900/40 overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-800/60 flex items-center justify-between">
        <div>
          <h3 className="text-white font-semibold">{t('export.content')}</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {selectAll ? `${totalScenes} escenas` : `${selectedSceneIds.size} de ${totalScenes} escenas`}
          </p>
        </div>
        <button
          onClick={onToggleAll}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
            selectAll
              ? 'bg-amber-500 text-black'
              : 'bg-slate-800 text-slate-400 hover:bg-slate-700 hover:text-white'
          }`}
        >
          {selectAll ? 'Todas' : 'Ninguna'}
        </button>
      </div>

      <div className="max-h-80 overflow-y-auto p-4 space-y-3">
        {tree.parts.map((part) => (
          <div key={part.id} className="space-y-1">
            {/* Part Header */}
            <button
              onClick={() => togglePart(part.id)}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-800/40 hover:bg-slate-800/60 transition-colors text-left"
            >
              {expandedParts.has(part.id) ? (
                <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
              ) : (
                <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
              )}
              <span className="text-sm font-semibold text-slate-300 truncate">{part.title}</span>
              <span className="ml-auto text-xs text-slate-600">
                {part.chapters.reduce((a, c) => a + c.scenes.length, 0)} escenas
              </span>
            </button>

            {/* Chapters */}
            {expandedParts.has(part.id) && (
              <div className="ml-4 space-y-1">
                {part.chapters.map((chapter) => (
                  <div key={chapter.id}>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => toggleChapter(chapter.id)}
                        className="flex-1 min-w-0 flex items-center gap-2 px-3 py-1.5 rounded-lg hover:bg-slate-800/30 transition-colors text-left"
                      >
                        {expandedChapters.has(chapter.id) ? (
                          <ChevronDown className="w-3 h-3 text-slate-600 shrink-0" />
                        ) : (
                          <ChevronRight className="w-3 h-3 text-slate-600 shrink-0" />
                        )}
                        <span className="text-xs font-medium text-slate-400 truncate">{chapter.title}</span>
                      </button>

                      {/* Revision del capitulo: se aplica a todas sus escenas */}
                      {chapterNumbers(chapter.scenes).length > 0 && (
                        <select
                          value={chapterSelection(chapter.scenes)}
                          onChange={(e) =>
                            onSetChapterRevision(
                              chapter.scenes,
                              e.target.value === '' ? null : Number(e.target.value)
                            )
                          }
                          title={t('export.revisionsHint')}
                          className={selectClass}
                        >
                          <option value="">{t('export.revisionCurrent')}</option>
                          {chapterNumbers(chapter.scenes).map((number) => (
                            <option key={number} value={number}>
                              r{number}
                            </option>
                          ))}
                          <option value={MIXED_VALUE} disabled>
                            {t('export.revisionMixed')}
                          </option>
                        </select>
                      )}
                    </div>

                    {expandedChapters.has(chapter.id) && (
                      <div className="ml-6 space-y-0.5 mt-1">
                        {chapter.scenes.map((scene) => {
                          const sceneRevisions = revisions.get(scene.id) ?? [];
                          const selected = sceneRevisionNumber.get(scene.id);
                          return (
                            <div
                              key={scene.id}
                              className="flex items-center gap-2 px-2 py-1 rounded hover:bg-slate-800/20 group"
                            >
                              <label className="flex flex-1 min-w-0 items-center gap-2 cursor-pointer">
                                <div
                                  className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                    selectedSceneIds.has(scene.id)
                                      ? 'bg-amber-500 border-amber-500'
                                      : 'border-slate-600 group-hover:border-slate-500'
                                  }`}
                                >
                                  {selectedSceneIds.has(scene.id) && (
                                    <Check className="w-2.5 h-2.5 text-black" />
                                  )}
                                </div>
                                <input
                                  type="checkbox"
                                  checked={selectedSceneIds.has(scene.id)}
                                  onChange={() => onToggleScene(scene.id)}
                                  className="sr-only"
                                />
                                <span className="text-xs text-slate-500 truncate group-hover:text-slate-400">
                                  {scene.title}
                                </span>
                              </label>

                              {/* Revision de la escena */}
                              {sceneRevisions.length > 0 && (
                                <select
                                  value={selected !== undefined ? String(selected) : ''}
                                  onChange={(e) =>
                                    onSetSceneRevision(
                                      scene.id,
                                      e.target.value === '' ? null : Number(e.target.value)
                                    )
                                  }
                                  title={t('export.revisionsHint')}
                                  className={selectClass}
                                >
                                  <option value="">{t('export.revisionCurrent')}</option>
                                  {sceneRevisions.map((revision) => (
                                    <option key={revision.id} value={revision.revision_number}>
                                      {revisionOptionLabel(revision)}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}

        {/* Orphan Chapters */}
        {tree.orphanChapters.length > 0 && (
          <div className="pt-2 border-t border-slate-800/40 space-y-1">
            <p className="text-xs font-medium text-slate-600 px-3 py-1">Independent chapters</p>
            {tree.orphanChapters.map((chapter) => (
              <div key={chapter.id}>
                <div className="flex items-center gap-1 px-3 py-1">
                  <span className="text-xs font-medium text-slate-500 truncate flex-1">
                    {chapter.title}
                  </span>
                  {chapterNumbers(chapter.scenes).length > 0 && (
                    <select
                      value={chapterSelection(chapter.scenes)}
                      onChange={(e) =>
                        onSetChapterRevision(
                          chapter.scenes,
                          e.target.value === '' ? null : Number(e.target.value)
                        )
                      }
                      title={t('export.revisionsHint')}
                      className={selectClass}
                    >
                      <option value="">{t('export.revisionCurrent')}</option>
                      {chapterNumbers(chapter.scenes).map((number) => (
                        <option key={number} value={number}>
                          r{number}
                        </option>
                      ))}
                      <option value={MIXED_VALUE} disabled>
                        {t('export.revisionMixed')}
                      </option>
                    </select>
                  )}
                </div>
                <div className="ml-4 space-y-0.5">
                  {chapter.scenes.map((scene) => {
                    const sceneRevisions = revisions.get(scene.id) ?? [];
                    const selected = sceneRevisionNumber.get(scene.id);
                    return (
                      <div
                        key={scene.id}
                        className="flex items-center gap-2 px-2 py-1 rounded hover:bg-slate-800/20 group"
                      >
                        <label className="flex flex-1 min-w-0 items-center gap-2 cursor-pointer">
                          <div
                            className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                              selectedSceneIds.has(scene.id)
                                ? 'bg-amber-500 border-amber-500'
                                : 'border-slate-600 group-hover:border-slate-500'
                            }`}
                          >
                            {selectedSceneIds.has(scene.id) && (
                              <Check className="w-2.5 h-2.5 text-black" />
                            )}
                          </div>
                          <input
                            type="checkbox"
                            checked={selectedSceneIds.has(scene.id)}
                            onChange={() => onToggleScene(scene.id)}
                            className="sr-only"
                          />
                          <span className="text-xs text-slate-500 truncate group-hover:text-slate-400">
                            {scene.title}
                          </span>
                        </label>

                        {sceneRevisions.length > 0 && (
                          <select
                            value={selected !== undefined ? String(selected) : ''}
                            onChange={(e) =>
                              onSetSceneRevision(
                                scene.id,
                                e.target.value === '' ? null : Number(e.target.value)
                              )
                            }
                            title={t('export.revisionsHint')}
                            className={selectClass}
                          >
                            <option value="">{t('export.revisionCurrent')}</option>
                            {sceneRevisions.map((revision) => (
                              <option key={revision.id} value={revision.revision_number}>
                                {revisionOptionLabel(revision)}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// ─── Options Panel ──────────────────────────────────────────────────────────

const OptionsPanel = ({
  options,
  onChange,
}: {
  options: ExportOptions;
  onChange: (options: ExportOptions) => void;
}) => {
  const { t } = useI18n();
  const [isOpen, setIsOpen] = useState(false);

  const toggle = (key: keyof ExportOptions) => {
    onChange({ ...options, [key]: !options[key] });
  };

  return (
    <div className="rounded-2xl border border-slate-800/60 bg-slate-900/40 overflow-hidden">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between px-5 py-4 hover:bg-slate-800/30 transition-colors"
      >
        <div className="flex items-center gap-3">
          <Settings2 className="w-4 h-4 text-slate-400" />
          <span className="text-white font-medium">{t('export.options')}</span>
        </div>
        {isOpen ? (
          <ChevronDown className="w-4 h-4 text-slate-400" />
        ) : (
          <ChevronRight className="w-4 h-4 text-slate-400" />
        )}
      </button>

      {isOpen && (
        <div className="px-5 pb-4 border-t border-slate-800/60 space-y-3 pt-4">
          {[
            { key: 'includePartTitles', label: t('ui.partTitles') },
            { key: 'includeChapterTitles', label: t('ui.chapterTitles') },
            { key: 'includeSceneTitles', label: t('ui.sceneTitles') },
            { key: 'includeSynopsis', label: t('manuscript.synopsis') },
            { key: 'includeAuthorNotes', label: t('manuscript.authorNotes') },
          ].map(({ key, label }) => (
            <label key={key} className="flex items-center gap-3 cursor-pointer group">
              <div
                onClick={() => toggle(key as keyof ExportOptions)}
                className={`w-5 h-5 rounded border-2 flex items-center justify-center transition-colors cursor-pointer ${
                  options[key as keyof ExportOptions]
                    ? 'bg-amber-500 border-amber-500'
                    : 'border-slate-600 group-hover:border-slate-500'
                }`}
              >
                {options[key as keyof ExportOptions] && <Check className="w-3 h-3 text-black" />}
              </div>
              <input
                type="checkbox"
                checked={options[key as keyof ExportOptions]}
                onChange={() => toggle(key as keyof ExportOptions)}
                className="sr-only"
              />
              <span className="text-sm text-slate-400 group-hover:text-slate-300">{label}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
};

// ─── Main Export Panel ──────────────────────────────────────────────────────

export const ExportPanel: React.FC = () => {
  const { setActiveView } = useWorkspaceStore();
  const { nodes: manuscriptNodes } = useManuscriptStore();
  const [exporting, setExporting] = useState<ExportFormat | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedSceneIds, setSelectedSceneIds] = useState<Set<string>>(new Set());
  const [selectAll, setSelectAll] = useState(true);
  const [options, setOptions] = useState<ExportOptions>({
    includeSceneTitles: true,
    includeSynopsis: false,
    includeAuthorNotes: false,
    includeChapterTitles: true,
    includePartTitles: true,
  });
  const [previewFormat, setPreviewFormat] = useState<ExportFormat | null>(null);
  /** Historial de cada escena, indexado por id de escena. */
  const [revisions, setRevisions] = useState<Map<string, RevisionMeta[]>>(new Map());
  /** Numero de revision con la que se exporta cada escena. */
  const [sceneRevisionNumber, setSceneRevisionNumber] = useState<Map<string, number>>(new Map());
  const { t } = useI18n();

  // El historial de todas las escenas del proyecto, para poder elegir con que
  // revision se exporta cada una.
  React.useEffect(() => {
    let cancelled = false;
    const loadRevisions = async () => {
      try {
        const list = await invoke<RevisionMeta[]>('list_project_scene_revisions');
        if (cancelled) return;
        const grouped = new Map<string, RevisionMeta[]>();
        for (const revision of list) {
          const group = grouped.get(revision.node_id);
          if (group) group.push(revision);
          else grouped.set(revision.node_id, [revision]);
        }
        setRevisions(grouped);
      } catch (err) {
        // Si el historial no se puede cargar, se exporta el texto actual: no
        // es un motivo para impedir la exportacion.
        console.error('Error cargando las revisiones:', err);
      }
    };
    loadRevisions();
    return () => {
      cancelled = true;
    };
  }, []);

  const tree = useMemo(() => buildTree(manuscriptNodes), [manuscriptNodes]);

  const allSceneIds = useMemo(() => {
    const ids: string[] = [];
    for (const part of tree.parts) {
      for (const ch of part.chapters) {
        ids.push(...ch.scenes.map((s) => s.id));
      }
    }
    for (const ch of tree.orphanChapters) {
      ids.push(...ch.scenes.map((s) => s.id));
    }
    return ids;
  }, [tree]);

  const totalScenes = allSceneIds.length;

  React.useEffect(() => {
    if (selectAll) {
      setSelectedSceneIds(new Set(allSceneIds));
    }
  }, [selectAll, allSceneIds]);

  const toggleScene = (sceneId: string) => {
    const newSelected = new Set(selectedSceneIds);
    if (newSelected.has(sceneId)) {
      newSelected.delete(sceneId);
    } else {
      newSelected.add(sceneId);
    }
    setSelectedSceneIds(newSelected);
    if (newSelected.size < totalScenes) {
      setSelectAll(false);
    }
  };

  const toggleSelectAll = () => {
    if (selectAll) {
      setSelectedSceneIds(new Set());
      setSelectAll(false);
    } else {
      setSelectedSceneIds(new Set(allSceneIds));
      setSelectAll(true);
    }
  };

  /** Elige la revision con la que se exporta una escena. */
  const setSceneRevision = (sceneId: string, number: number | null) => {
    setSceneRevisionNumber((current) => {
      const next = new Map(current);
      if (number === null) next.delete(sceneId);
      else next.set(sceneId, number);
      return next;
    });
  };

  /**
   * Elige la revision para todas las escenas de un capitulo. La numeracion es
   * por escena, asi que si alguna escena no tiene esa revision se queda con
   * su texto actual.
   */
  const setChapterRevision = (scenes: SceneInfo[], number: number | null) => {
    setSceneRevisionNumber((current) => {
      const next = new Map(current);
      for (const scene of scenes) {
        if (number === null) {
          next.delete(scene.id);
          continue;
        }
        const exists = (revisions.get(scene.id) ?? []).some(
          (revision) => revision.revision_number === number
        );
        if (exists) next.set(scene.id, number);
        else next.delete(scene.id);
      }
      return next;
    });
  };

  /** Mapa escena -> revision que viaja al backend al exportar. */
  const revisionsMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const [sceneId, number] of sceneRevisionNumber) {
      const revision = (revisions.get(sceneId) ?? []).find(
        (item) => item.revision_number === number
      );
      if (revision) map[sceneId] = revision.id;
    }
    return map;
  }, [sceneRevisionNumber, revisions]);

  const scenesWithRevision = Object.keys(revisionsMap).length;

  const handleExport = async (format: ExportFormat) => {
    setExporting(format);
    setError(null);

    try {
      const extensions: Record<ExportFormat, string> = {
        pdf: 'pdf',
        docx: 'docx',
        html: 'html',
        markdown: 'md',
        txt: 'txt',
      };

      const filePath = await save({
        filters: [
          {
            name: format.toUpperCase(),
            extensions: [extensions[format]],
          },
        ],
        defaultPath: `manuscript.${extensions[format]}`,
      });

      if (!filePath) {
        setExporting(null);
        return;
      }

      const sceneIdsToExport = selectAll ? null : selectedSceneIds.size > 0 ? Array.from(selectedSceneIds) : null;

      const data: number[] = await invoke('export_manuscript', {
        format,
        sceneIds: sceneIdsToExport,
        revisions: scenesWithRevision > 0 ? revisionsMap : null,
      });

      await invoke('save_exported_file', { path: filePath, data });
    } catch (err) {
      console.error('Export error:', err);
      setError(err instanceof Error ? err.message : 'Error desconocido al exportar');
    } finally {
      setExporting(null);
    }
  };

  const sceneIdsToExport = selectAll ? null : selectedSceneIds.size > 0 ? Array.from(selectedSceneIds) : null;
  const exportCount = selectAll ? totalScenes : selectedSceneIds.size;

  const formats: { id: ExportFormat; name: string; desc: string; badge?: string }[] = [
    { id: 'pdf', name: 'PDF', desc: 'Para imprenta o compartir documentos', badge: 'Experimental' },
    { id: 'docx', name: 'Word', desc: 'Compatible con Microsoft Word' },
    { id: 'html', name: 'HTML', desc: 'Web publication or conversion' },
    { id: 'markdown', name: 'Markdown', desc: 'Editores de texto avanzados' },
    { id: 'txt', name: 'Texto', desc: 'Archivo de texto plano' },
  ];

  return (
    // El area principal de la aplicacion no tiene scroll propio: el panel
    // aporta el suyo, o en pantallas bajas la lista de escenas se cortaba.
    <div className="flex-1 min-h-0 overflow-y-auto bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950">
      {/* Header */}
      <div className="border-b border-slate-800/50 bg-slate-900/30 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-6 py-4">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setActiveView('manuscript')}
              className="flex items-center gap-2 text-sm text-slate-400 hover:text-white transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Volver
            </button>
            <div className="h-4 w-px bg-slate-700" />
            <div>
              <h1 className="text-xl font-bold text-white">{t('export.title')}</h1>
              <p className="text-xs text-slate-500">
                {selectAll ? `${totalScenes} escenas` : `${exportCount} de ${totalScenes} escenas`}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-5xl mx-auto px-6 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
          {/* Left Column - Scene Selection & Options */}
          <div className="lg:col-span-2 space-y-4">
            <SceneSelector
              tree={tree}
              selectedSceneIds={selectedSceneIds}
              onToggleScene={toggleScene}
              onToggleAll={toggleSelectAll}
              selectAll={selectAll}
              revisions={revisions}
              sceneRevisionNumber={sceneRevisionNumber}
              onSetSceneRevision={setSceneRevision}
              onSetChapterRevision={setChapterRevision}
            />
            {scenesWithRevision > 0 && (
              <p className="px-1 text-xs text-amber-400/90">
                {t('export.scenesWithRevision', { count: scenesWithRevision })}
              </p>
            )}
            <OptionsPanel options={options} onChange={setOptions} />
          </div>

          {/* Right Column - Format Selection */}
          <div className="lg:col-span-3 space-y-6">
            <div>
              <h2 className="text-lg font-semibold text-white mb-4">{t('export.exportFormat')}</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {formats.map((fmt) => {
                  const isExporting = exporting === fmt.id;
                  return (
                    <button
                      key={fmt.id}
                      onClick={() => handleExport(fmt.id)}
                      disabled={exporting !== null}
                      className="group relative flex items-start gap-4 p-5 rounded-2xl border border-slate-800/60 bg-slate-900/40 hover:bg-slate-900/80 hover:border-amber-500/40 hover:shadow-lg hover:shadow-amber-500/5 transition-all duration-200 text-left disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {/* Icon */}
                      <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-amber-500/20 to-orange-600/20 border border-amber-500/20 flex items-center justify-center shrink-0 group-hover:from-amber-500/30 group-hover:to-orange-600/30 transition-all">
                        {isExporting ? (
                          <Loader2 className="w-5 h-5 text-amber-400 animate-spin" />
                        ) : (
                          <FormatIcon format={fmt.id} className="text-amber-400" />
                        )}
                      </div>

                      {/* Content */}
                      <div className="flex-1 min-w-0">
                        <h3 className="text-white font-semibold mb-0.5 flex items-center gap-2">
                          {fmt.name}
                          {fmt.badge && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-400 border border-amber-500/30 uppercase tracking-wide">
                              {fmt.badge}
                            </span>
                          )}
                        </h3>
                        <p className="text-xs text-slate-500 leading-relaxed">{fmt.desc}</p>
                      </div>

                      {/* Preview button */}
                      {(fmt.id === 'html' || fmt.id === 'markdown' || fmt.id === 'txt') && !isExporting && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setPreviewFormat(fmt.id);
                          }}
                          className="absolute -top-2 -right-2 p-1.5 rounded-full bg-slate-800 border border-slate-700 hover:bg-slate-700 hover:border-amber-500/50 transition-all opacity-0 group-hover:opacity-100"
                          title={t('ui.preview')}
                        >
                          <Eye className="w-3 h-3 text-slate-400" />
                        </button>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Info */}
            <div className="rounded-xl border border-slate-800/60 bg-slate-900/20 p-4 flex items-start gap-3">
              <Sparkles className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <p className="text-xs text-slate-500">
                DOCX and PDF formats use optimized settings automatically. Use the options to
                customize what elements to include in the export.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Error Toast */}
      {error && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 rounded-xl border border-red-800/60 bg-red-950/90 px-5 py-3 text-sm text-red-300 shadow-xl">
          {error}
        </div>
      )}

      {/* Preview Modal */}
      {previewFormat && (
        <PreviewModal
          format={previewFormat}
          sceneIds={sceneIdsToExport}
          options={options}
          revisions={scenesWithRevision > 0 ? revisionsMap : null}
          onClose={() => setPreviewFormat(null)}
        />
      )}
    </div>
  );
};

export default ExportPanel;
