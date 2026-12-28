import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import {
  useManuscriptStore,
  ManuscriptNode,
  MANUSCRIPT_STATUSES,
  MANUSCRIPT_STATUS_COLORS,
} from '../../store/manuscriptStore';
import { useNavigationStore } from '../../store/navigationStore';
import { useWorkspaceStore, scheduleWorkspaceSave } from '../../store/workspaceStore';
import { useI18n } from '../../i18n';
import { SceneEditor } from '../project/UniversePanel';
import { ContextMenu, buildMergeActions } from '../../components/ContextMenu';
import { EmptyState } from '../../components/EmptyState';
import { MergeScenesDialog } from '../../components/MergeScenesDialog';
import { SplitSceneDialog } from '../../components/SplitSceneDialog';
import {
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  BookOpen,
  FileText,
  Plus,
  PlusCircle,
  Target,
  StickyNote,
  Trash2,
  Sparkles,
  ScrollText,
  PanelLeft,
  X,
} from 'lucide-react';
import { LoreMasterPanel } from '../loreMaster/LoreMasterPanel';
import { useLoreStore } from '../loreMaster/loreStore';
import { getEntryTypeColorSafe } from '../universe/types';
import { useTabStore } from '../../store/tabStore';
import { useEsPantallaEstrecha } from '../../utils/useResponsive';

interface ManuscriptViewProps {
  onStatsUpdate?: (words: number, readTime: number) => void;
}

export const ManuscriptView: React.FC<ManuscriptViewProps> = ({ onStatsUpdate }) => {
  const { setSelectedUniverse } = useNavigationStore();
  const { openTab } = useTabStore();

  /**
   * En una pantalla estrecha el arbol y el panel de lore no caben a la vez:
   * los dos pasan a ser cajones (con fondo oscuro detras) y solo uno puede
   * estar abierto a la vez. En escritorio esto no cambia: siguen siendo dos
   * columnas.
   */
  const estrecha = useEsPantallaEstrecha();
  const [panelMovil, setPanelMovil] = useState<'arbol' | 'lore' | null>(null);

  const handleOpenInWorldbuilding = useCallback((entityId: string) => {
    setSelectedUniverse(null, entityId);
    openTab({
      type: 'universe',
      title: 'Universe',
      resourceId: entityId,
    });
  }, [setSelectedUniverse, openTab]);
  const { t } = useI18n();
  const { nodes, fetchNodes, createNode, updateNode, deleteNode, mergeScenes, splitSceneAtCursor, undo } = useManuscriptStore();
  const { appearances, load: loadAppearances } = useLoreStore();
  const { activeSceneId, setActiveSceneId, selectedNodeId, setSelectedNodeId } = useNavigationStore();
  const {
    expandedNodeIds,
    setExpandedNodeIds,
    treeScrollPosition,
    setTreeScrollPosition,
    isLoaded,
    sidebarExpanded,
    setSidebarExpanded,
    rightPanelExpanded,
    setRightPanelExpanded,
  } = useWorkspaceStore();

  /**
   * Abre la ficha de una entidad en el Lore Master.
   *
   * Es lo que pasa al pulsar un enlace del texto: el panel de la derecha se
   * despliega y muestra la ficha de esa entidad.
   */
  const handleOpenLoreEntity = useCallback((entityId: string) => {
    useLoreStore.getState().openEntity(entityId);
    setRightPanelExpanded(true);
    // En movil el panel es un cajon: hay que abrirlo para que se vea.
    if (estrecha) setPanelMovil('lore');
  }, [setRightPanelExpanded, estrecha]);

  const treeRef = useRef<HTMLDivElement>(null);
  const [isAddingRoot, setIsAddingRoot] = useState(false);
  const [newRootTitle, setNewRootTitle] = useState('');
  const [newRootType, setNewRootType] = useState<'chapter' | 'scene'>('chapter');
  const [addingChildTo, setAddingChildTo] = useState<string | null>(null);
  const [newChildTitle, setNewChildTitle] = useState('');
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<string | null>(null);
  const [rootTitleError, setRootTitleError] = useState<string | null>(null);
  const [childTitleError, setChildTitleError] = useState<string | null>(null);

  // Multi-select state
  const [selectedNodeIds, setSelectedNodeIds] = useState<Set<string>>(new Set());
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  /**
   * Pulsacion larga sobre un nodo del arbol.
   *
   * En el escritorio el menu se abre con el boton derecho. En Android ese
   * boton no existe: lo sustituye mantener el dedo pulsado. El temporizador
   * vive aqui porque el arbol se dibuja many times y cada nodo necesita
   * saber cuando se cancela la pulsacion.
   */
  const longPressRef = useRef<{
    timer: number;
    nodeId: string;
    x: number;
    y: number;
    startX: number;
    startY: number;
  } | null>(null);
  const [mergeDialogScenes, setMergeDialogScenes] = useState<ManuscriptNode[] | null>(null);
  const [splitDialogScene, setSplitDialogScene] = useState<{ id: string; title: string } | null>(null);
  // El arbol se puede ver por estructura o agrupado por estado de trabajo.
  const [treeMode, setTreeMode] = useState<'structure' | 'status'>('structure');

  // Keyboard shortcut for undo
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [undo]);

  const expandedMap = expandedNodeIds.reduce(
    (acc, id) => ({ ...acc, [id]: true }),
    {} as Record<string, boolean>
  );

  useEffect(() => {
    fetchNodes();
  }, []);

  // Las entidades de cada escena (las etiquetas del arbol) se piden al
  // backend: se recalculan al cambiar de escena, que es cuando el texto
  // puede haber cambiado.
  useEffect(() => {
    loadAppearances();
  }, [activeSceneId, loadAppearances]);

  useEffect(() => {
    if (isLoaded && treeScrollPosition > 0 && treeRef.current) {
      requestAnimationFrame(() => {
        if (treeRef.current) treeRef.current.scrollTop = treeScrollPosition;
      });
    }
  }, [isLoaded, treeScrollPosition]);

  /**
   * El panel de lore se cierra desde dentro, con su propia X. En movil eso
   * tiene que cerrar tambien el cajon que lo contiene.
   */
  useEffect(() => {
    if (estrecha && !rightPanelExpanded && panelMovil === 'lore') {
      setPanelMovil(null);
    }
  }, [estrecha, rightPanelExpanded, panelMovil]);

  const toggleExpand = (id: string) => {
    const newIds = expandedMap[id]
      ? expandedNodeIds.filter(nid => nid !== id)
      : [...expandedNodeIds, id];
    setExpandedNodeIds(newIds);
    scheduleWorkspaceSave();
  };

  const handleAddRoot = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newRootTitle.trim();
    if (!trimmed) {
      setRootTitleError('Title is required');
      return;
    }
    // Check for duplicate root nodes
    const isDuplicate = nodes.some(n => !n.parent_id && n.title.toLowerCase() === trimmed.toLowerCase());
    if (isDuplicate) {
      setRootTitleError(t('common.alreadyExists'));
      return;
    }
    try {
      const created = await createNode(null, trimmed, newRootType);
      setNewRootTitle('');
      setRootTitleError(null);
      setIsAddingRoot(false);
      setSelectedNodeId(created.id);
      if (created.type === 'scene') setActiveSceneId(created.id);
    } catch (err) {
      console.error(err);
    }
  };

  const handleAddChild = async (parentId: string) => {
    const trimmed = newChildTitle.trim();
    if (!trimmed) {
      setChildTitleError('Title is required');
      return;
    }
    // Check for duplicate children under this parent
    const isDuplicate = nodes.some(n => n.parent_id === parentId && n.title.toLowerCase() === trimmed.toLowerCase());
    if (isDuplicate) {
      setChildTitleError(t('common.alreadyExists'));
      return;
    }
    try {
      // Dentro de un capitulo solo hay escenas: es el unico hijo posible.
      const created = await createNode(parentId, trimmed, 'scene');
      if (!expandedNodeIds.includes(parentId)) {
        setExpandedNodeIds([...expandedNodeIds, parentId]);
      }
      setNewChildTitle('');
      setChildTitleError(null);
      setAddingChildTo(null);
      setSelectedNodeId(created.id);
      setActiveSceneId(created.id);
    } catch (err) {
      console.error(err);
    }
  };

  const startEditingTitle = (node: ManuscriptNode) => {
    setEditingNodeId(node.id);
    setEditingTitle(node.title);
  };

  const handleRename = async () => {
    if (!editingNodeId || !editingTitle.trim()) {
      setEditingNodeId(null);
      return;
    }
    const node = nodes.find(n => n.id === editingNodeId);
    if (node) {
      await updateNode(editingNodeId, { ...node, title: editingTitle.trim() });
    }
    setEditingNodeId(null);
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteNode(id);
      if (selectedNodeId === id) setSelectedNodeId(null);
      if (activeSceneId === id) setActiveSceneId(null);
      setShowDeleteConfirm(null);
    } catch (err) {
      console.error(err);
    }
  };

  // Multi-select handlers
  const handleNodeClick = (node: ManuscriptNode, e: React.MouseEvent) => {
    if (e.shiftKey && selectedNodeIds.size > 0) {
      // Range select
      const nodeList = nodes.filter(n => n.type === 'scene' || n.type === 'chapter');
      const lastSelected = Array.from(selectedNodeIds).pop();
      const lastIndex = nodeList.findIndex(n => n.id === lastSelected);
      const currentIndex = nodeList.findIndex(n => n.id === node.id);
      const [start, end] = lastIndex < currentIndex ? [lastIndex, currentIndex] : [currentIndex, lastIndex];
      const rangeIds = nodeList.slice(start, end + 1).map(n => n.id);
      setSelectedNodeIds(new Set(rangeIds));
    } else if (e.ctrlKey || e.metaKey) {
      // Toggle select
      const newSet = new Set(selectedNodeIds);
      if (newSet.has(node.id)) {
        newSet.delete(node.id);
      } else {
        newSet.add(node.id);
      }
      setSelectedNodeIds(newSet);
    } else {
      // Single select
      setSelectedNodeIds(new Set([node.id]));
      setSelectedNodeId(node.id);
      if (node.type === 'scene') setActiveSceneId(node.id);
      // En movil el arbol es un cajon que tapa el editor: al elegir algo
      // se cierra para dejar sitio al contenido.
      if (estrecha) setPanelMovil(null);
    }
  };

  const handleContextMenu = (e: React.MouseEvent, node: ManuscriptNode) => {
    e.preventDefault();
    if (!selectedNodeIds.has(node.id)) {
      setSelectedNodeIds(new Set([node.id]));
    }
    setContextMenu({ x: e.clientX, y: e.clientY });
  };

  /** Cancela la pulsacion larga en curso, si la hay. */
  const cancelLongPress = useCallback(() => {
    if (longPressRef.current) {
      window.clearTimeout(longPressRef.current.timer);
      longPressRef.current = null;
    }
  }, []);

  /**
   * Empieza la pulsacion larga sobre un nodo.
   *
   * Solo cuenta con el dedo: con el raton el menu se abre con el boton
   * derecho, y no queremos que un clic normal tarde mas de lo normal.
   */
  const startLongPress = useCallback(
    (e: React.PointerEvent, node: ManuscriptNode) => {
      if (e.pointerType !== 'touch') return;

      cancelLongPress();

      const timer = window.setTimeout(() => {
        longPressRef.current = null;

        // El nodo se selecciona antes de abrir el menu: el menu acts on the
        // selection, and on a phone the long press is also how you select.
        if (!selectedNodeIds.has(node.id)) {
          setSelectedNodeIds(new Set([node.id]));
          setSelectedNodeId(node.id);
        }

        setContextMenu({ x: e.clientX, y: e.clientY });
      }, 500);

      longPressRef.current = {
        timer,
        nodeId: node.id,
        x: e.clientX,
        y: e.clientY,
        startX: e.clientX,
        startY: e.clientY,
      };
    },
    [cancelLongPress, selectedNodeIds],
  );

  /** Si el dedo se mueve, la pulsacion deja de ser larga: es un scroll. */
  const trackLongPress = useCallback(
    (e: React.PointerEvent) => {
      const pending = longPressRef.current;
      if (!pending) return;

      const movido = Math.hypot(e.clientX - pending.startX, e.clientY - pending.startY);
      if (movido > 10) {
        cancelLongPress();
      }
    },
    [cancelLongPress],
  );

  // El temporizador no puede quedarse vivo si el arbol se desmonta.
  useEffect(() => cancelLongPress, [cancelLongPress]);

  const handleContextMenuAction = async (actionId: string) => {
    setContextMenu(null);
    const selected = Array.from(selectedNodeIds);

    switch (actionId) {
      case 'merge':
        if (selected.length >= 2) {
          // Show merge dialog
          const scenesToMerge = nodes.filter(n => selected.includes(n.id));
          setMergeDialogScenes(scenesToMerge);
        }
        break;
      case 'split':
        if (selected.length === 1) {
          const node = nodes.find(n => n.id === selected[0]);
          if (node?.type === 'scene') {
            setSplitDialogScene({ id: node.id, title: node.title });
          }
        }
        break;
      case 'addChild':
        if (selected.length === 1) {
          setAddingChildTo(selected[0]);
        }
        break;
      case 'rename':
        if (selected.length === 1) {
          const node = nodes.find(n => n.id === selected[0]);
          if (node) startEditingTitle(node);
        }
        break;
      case 'delete':
        if (selected.length >= 1) {
          setShowDeleteConfirm(selected[0]);
        }
        break;
    }
  };

  const rootNodes = nodes.filter(n => !n.parent_id);
  const getChildren = (parentId: string) => nodes.filter(n => n.parent_id === parentId);
  const selectedNode = selectedNodeId ? nodes.find(n => n.id === selectedNodeId) : null;

  const handleMetadataChange = useCallback(
    (field: 'synopsis' | 'writing_goals' | 'author_notes', value: string) => {
      if (!selectedNode) return;
      updateNode(selectedNode.id, { ...selectedNode, [field]: value || null });
    },
    [selectedNode, updateNode]
  );

  // Las escenas agrupadas por estado, para el segundo modo del arbol.
  const scenesByStatus = useMemo(() => {
    const groups = new Map<string, ManuscriptNode[]>();
    MANUSCRIPT_STATUSES.forEach((status) => groups.set(status, []));
    for (const node of nodes) {
      if (node.type === 'scene') {
        groups.get(node.status)?.push(node);
      }
    }
    return groups;
  }, [nodes]);

  const openCorkboard = () => {
    openTab({ type: 'corkboard', title: 'Corkboard' });
  };

  const renderStatusTree = () => (
    <div className="space-y-3">
      {MANUSCRIPT_STATUSES.map((status) => {
        const scenes = scenesByStatus.get(status) ?? [];
        return (
          <div key={status}>
            <div className="flex items-center gap-1.5 px-2 py-1">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: MANUSCRIPT_STATUS_COLORS[status] }}
              />
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
                {t(`corkboard.statuses.${status}`)}
              </span>
              <span className="text-[10px] text-[var(--color-text-muted)]">{scenes.length}</span>
            </div>

            {scenes.length === 0 && (
              <p className="px-2 py-1 text-[10px] text-[var(--color-text-muted)]">
                {t('manuscript.noScenesInStatus')}
              </p>
            )}

            {scenes.map((scene) => {
              const chapter = scene.parent_id
                ? nodes.find((n) => n.id === scene.parent_id)
                : null;
              return (
                <button
                  key={scene.id}
                  onClick={() => {
                    setSelectedNodeId(scene.id);
                    setActiveSceneId(scene.id);
                    // El arbol se cierra solo: la escena se abre en el editor.
                    if (estrecha) setPanelMovil(null);
                  }}
                  className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors ${
                    selectedNodeId === scene.id
                      ? 'bg-[var(--color-brand-bg)] text-[var(--color-brand)]'
                      : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-hover)]'
                  }`}
                >
                  <FileText className="h-3.5 w-3.5 shrink-0 opacity-60" />
                  <span className="truncate text-xs">{scene.title}</span>
                  {chapter && (
                    <span className="ml-auto shrink-0 text-[10px] text-[var(--color-text-muted)]">
                      {chapter.title}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        );
      })}
    </div>
  );

  const renderNode = (node: ManuscriptNode, depth: number = 0) => {
    const children = getChildren(node.id);
    const hasChildren = children.length > 0;
    const isExpanded = !!expandedMap[node.id];
    const isActive = selectedNodeId === node.id;
    const isEditing = editingNodeId === node.id;
    const sceneTags = node.type === 'scene' ? appearances?.byScene[node.id] || [] : [];

    let Icon = FileText;
    let iconColor = 'text-slate-400';
    if (node.type === 'chapter') { Icon = BookOpen; iconColor = 'text-violet-400'; }

    return (
      <div key={node.id}>
        <div
          style={{ paddingLeft: `${depth * 12 + 8}px` }}
          className={`group flex items-center justify-between py-1.5 pr-2 rounded-lg cursor-pointer transition-all duration-150 ${
            isActive
              ? 'bg-[var(--color-brand-bg)] border-l-2 border-[var(--color-brand)] text-[var(--color-brand)]'
              : selectedNodeIds.has(node.id)
              ? 'bg-[var(--color-brand-bg)] border border-[var(--color-brand)]/30 text-[var(--color-brand)]'
              : 'hover:bg-[var(--color-bg-hover)] text-[var(--color-text-secondary)]'
          }`}
          onClick={(e) => handleNodeClick(node, e)}
          onContextMenu={(e) => handleContextMenu(e, node)}
          onPointerDown={(e) => startLongPress(e, node)}
          onPointerMove={trackLongPress}
          onPointerUp={cancelLongPress}
          onPointerCancel={cancelLongPress}
          onPointerLeave={cancelLongPress}
        >
          <div className="flex items-center gap-1.5 overflow-hidden flex-1">
            {node.type !== 'scene' ? (
              <span
                onClick={(e) => { e.stopPropagation(); toggleExpand(node.id); }}
                className="p-0.5 hover:bg-[var(--color-bg-hover)] rounded text-[var(--color-text-muted)]"
              >
                {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              </span>
            ) : (
              <span className="w-4" />
            )}
            <Icon className={`w-4 h-4 shrink-0 ${iconColor}`} />
            {isEditing ? (
              <input
                autoFocus
                value={editingTitle}
                onChange={e => setEditingTitle(e.target.value)}
                onBlur={handleRename}
                onKeyDown={e => {
                  if (e.key === 'Enter') handleRename();
                  if (e.key === 'Escape') setEditingNodeId(null);
                }}
                onClick={e => e.stopPropagation()}
                className="bg-[var(--color-bg-secondary)] border border-[var(--color-brand)] rounded px-1 py-0.5 text-sm text-[var(--color-text-primary)] outline-none flex-1"
              />
            ) : (
              <span className="text-sm truncate font-medium">{node.title}</span>
            )}

            {/* Entidades que aparecen en la escena */}
            {node.type === 'scene' && sceneTags.length > 0 && (
              <div className="flex items-center gap-0.5 shrink-0">
                {sceneTags.slice(0, 4).map((entity) => (
                  <span
                    key={entity.id}
                    className="w-1.5 h-1.5 rounded-[2px]"
                    style={{ backgroundColor: getEntryTypeColorSafe(entity.entryType) }}
                    title={entity.name}
                  />
                ))}
                {sceneTags.length > 4 && (
                  <span className="text-[10px] text-[var(--color-text-muted)] ml-0.5">
                    +{sceneTags.length - 4}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Node actions */}
          <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
            {node.type !== 'scene' && (
              <button
                onClick={(e) => { e.stopPropagation(); setAddingChildTo(node.id); }}
                className="p-1 hover:bg-[var(--color-bg-hover)] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] rounded"
                title={t('common.create')}
              >
                <Plus className="w-3 h-3" />
              </button>
            )}
            <button
              onClick={(e) => { e.stopPropagation(); startEditingTitle(node); }}
              className="p-1 hover:bg-[var(--color-bg-hover)] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] rounded"
              title={t('manuscript.rename')}
            >
              <FileText className="w-3 h-3" />
            </button>
            <button
              onClick={(e) => { e.stopPropagation(); setShowDeleteConfirm(node.id); }}
              className="p-1 hover:bg-[var(--color-danger-bg)] text-[var(--color-text-muted)] hover:text-[var(--color-danger)] rounded"
              title={t('common.delete')}
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Delete confirm */}
        {showDeleteConfirm === node.id && (
          <div style={{ paddingLeft: `${(depth + 1) * 12 + 8}px` }} className="py-1 pr-2">
            <div className="flex items-center gap-2 bg-[var(--color-danger-bg)] border border-[var(--color-danger)]/30 rounded-lg px-3 py-2">
              <span className="text-xs text-[var(--color-danger)] flex-1">{t('manuscript.deleteConfirm') || '¿Eliminar este nodo?'}</span>
              <button onClick={() => handleDelete(node.id)} className="text-xs bg-[var(--color-danger)] hover:bg-[var(--color-danger)]/80 text-white px-2 py-1 rounded font-semibold">{t('common.delete')}</button>
              <button onClick={() => setShowDeleteConfirm(null)} className="text-xs text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] px-2 py-1">{t('common.cancel')}</button>
            </div>
          </div>
        )}

        {/* Add child form */}
        {addingChildTo === node.id && (
          <div style={{ paddingLeft: `${(depth + 1) * 12 + 8}px` }} className="py-2 pr-2">
            <div className="flex flex-col gap-2 bg-[var(--color-bg-secondary)] p-2 rounded-lg border border-[var(--color-border)]">
              <input
                type="text"
                autoFocus
                value={newChildTitle}
                onChange={e => {
                  setNewChildTitle(e.target.value);
                  setChildTitleError(null);
                }}
                placeholder="Título..."
                className={`w-full bg-[var(--color-bg-primary)] border rounded px-2 py-1 text-xs outline-none text-[var(--color-text-primary)] ${
                  childTitleError ? 'border-red-500 focus:border-red-500' : 'border-[var(--color-border)] focus:border-[var(--color-brand)]'
                }`}
                onKeyDown={e => {
                  if (e.key === 'Enter') handleAddChild(node.id);
                  if (e.key === 'Escape') () => { setAddingChildTo(null); setChildTitleError(null); };
                }}
              />
              {childTitleError && <p className="text-[10px] text-red-400">{childTitleError}</p>}
              <div className="flex justify-between items-center gap-2">
                <span className="text-[10px] text-[var(--color-text-muted)]">{t('manuscript.scene')}</span>
                <div className="flex gap-1.5">
                  <button onClick={() => { setAddingChildTo(null); setChildTitleError(null); }} className="text-[10px] text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]">{t('common.cancel')}</button>
                  <button onClick={() => handleAddChild(node.id)} disabled={!newChildTitle.trim() || !!childTitleError} className="text-[10px] bg-[var(--color-brand)] hover:bg-[var(--color-brand-hover)] disabled:opacity-50 disabled:cursor-not-allowed text-white px-2 py-0.5 rounded font-semibold">{t('common.create')}</button>
                </div>
              </div>
            </div>
          </div>
        )}

        {node.type !== 'scene' && isExpanded && hasChildren && (
          <div className="mt-0.5">
            {children.map(child => renderNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  // ─── Main Content ─────────────────────────────────────────────
  const renderMainContent = () => {
    if (!selectedNode) {
      return (
        <EmptyState variant="manuscript" />
      );
    }

    if (selectedNode.type === 'scene') {
      return (
        <SceneEditor
          sceneId={selectedNode.id}
          onStatsUpdate={onStatsUpdate || (() => {})}
          onOpenInWorldbuilding={handleOpenInWorldbuilding}
          onOpenLoreEntity={handleOpenLoreEntity}
        />
      );
    }

    // Capitulo — metadata panel
    return (
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-2xl mx-auto space-y-6">
          {/* Header */}
          <div className="flex items-center gap-3 mb-2">
            <BookOpen className="w-6 h-6 text-violet-400" />
            <div>
              <h2 className="text-xl font-bold text-white">{selectedNode.title}</h2>
              <p className="text-xs text-slate-500 capitalize">{t(`manuscript.${selectedNode.type}`) || selectedNode.type}</p>
            </div>
          </div>

          {/* Synopsis */}
          <div className="bg-slate-900/40 border border-slate-800/80 rounded-xl p-5">
            <div className="flex items-center gap-2 mb-3">
              <BookOpen className="w-4 h-4 text-violet-400" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t('manuscript.synopsis')}</h3>
            </div>
            <textarea
              value={selectedNode.synopsis ?? ''}
              onChange={e => handleMetadataChange('synopsis', e.target.value)}
              rows={5}
              placeholder={t('manuscript.synopsisPlaceholder') || 'Escribe la sinopsis de este capítulo...'}
              className="w-full bg-slate-950/60 border border-slate-800 focus:border-violet-500 rounded-lg px-3 py-2 text-sm text-slate-200 outline-none resize-none leading-relaxed"
            />
          </div>

          {/* Writing Goals */}
          <div className="bg-slate-900/40 border border-slate-800/80 rounded-xl p-5">
            <div className="flex items-center gap-2 mb-3">
              <Target className="w-4 h-4 text-emerald-400" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t('manuscript.writingGoals')}</h3>
            </div>
            <textarea
              value={selectedNode.writing_goals ?? ''}
              onChange={e => handleMetadataChange('writing_goals', e.target.value)}
              rows={4}
              placeholder={t('manuscript.writingGoalsPlaceholder') || '¿Qué quieres lograr con este capítulo?'}
              className="w-full bg-slate-950/60 border border-slate-800 focus:border-emerald-500 rounded-lg px-3 py-2 text-sm text-slate-200 outline-none resize-none leading-relaxed"
            />
          </div>

          {/* Author Notes */}
          <div className="bg-slate-900/40 border border-slate-800/80 rounded-xl p-5">
            <div className="flex items-center gap-2 mb-3">
              <StickyNote className="w-4 h-4 text-amber-400" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t('manuscript.authorNotes')}</h3>
            </div>
            <textarea
              value={selectedNode.author_notes ?? ''}
              onChange={e => handleMetadataChange('author_notes', e.target.value)}
              rows={5}
              placeholder={t('manuscript.authorNotesPlaceholder') || 'Notas privadas sobre este capítulo...'}
              className="w-full bg-slate-950/60 border border-slate-800 focus:border-amber-500 rounded-lg px-3 py-2 text-sm text-slate-200 outline-none resize-none leading-relaxed"
            />
          </div>

          {/* Stats footer */}
          <div className="flex items-center justify-between text-xs text-slate-600 pt-2">
            <span>{childrenCount(selectedNode.id)} {t('manuscript.childNodes') || 'elementos hijos'}</span>
            <span>{t('manuscript.status')}: <span className="text-slate-400 capitalize">{selectedNode.status}</span></span>
          </div>
        </div>
      </div>
    );
  };

  const childrenCount = (nodeId: string) => getChildren(nodeId).length;

  // ─── Render ───────────────────────────────────────────────────
  /** En movil el arbol se dibuja siempre: no hay sitio para una columna plegada. */
  const mostrarArbol = estrecha || sidebarExpanded;

  return (
    <div className="relative flex h-full w-full overflow-hidden pt-4">
      {/* En movil el cajon del arbol se cierra tocando fuera */}
      {estrecha && panelMovil === 'arbol' && (
        <div
          className="absolute inset-0 z-30 bg-black/50"
          onClick={() => setPanelMovil(null)}
          aria-hidden="true"
        />
      )}

      {/* Left Sidebar — Tree */}
      <div
        className={
          estrecha
            ? `absolute inset-y-0 left-0 z-40 flex w-[85%] max-w-[20rem] flex-col border-r border-[var(--color-border)] bg-[var(--color-bg-primary)] shadow-2xl transition-transform duration-200 ${
                panelMovil === 'arbol' ? 'translate-x-0' : '-translate-x-full'
              }`
            : `flex flex-col shrink-0 border-r border-[var(--color-border)] bg-[var(--color-bg-primary)]/50 transition-all duration-200 ${
                sidebarExpanded ? 'w-64' : 'w-14'
              }`
        }
      >
        {/* Header */}
        <div className={`px-2 py-3 border-b border-[var(--color-border)] gap-2 ${estrecha ? 'flex items-center justify-between' : ''}`}>
          {/* Always visible toggle button */}
          {estrecha ? (
            /* En movil el arbol es un cajon: se cierra con la X. */
            <button
              onClick={() => setPanelMovil(null)}
              className="w-11 h-11 -ml-1 flex items-center justify-center rounded-md text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)] transition-colors shrink-0"
              title={t('common.close')}
              aria-label={t('common.close')}
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <button
              onClick={() => setSidebarExpanded(!sidebarExpanded)}
              className="p-1.5 rounded transition-all shrink-0 text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-hover)]"
              title={sidebarExpanded ? 'Colapsar' : 'Expandir'}
            >
              {sidebarExpanded ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
          )}

          {/* Lore Master button - only when expanded */}
          {mostrarArbol && (
            <button
              onClick={() => {
                if (estrecha) {
                  setRightPanelExpanded(true);
                  setPanelMovil('lore');
                } else {
                  setRightPanelExpanded(!rightPanelExpanded);
                  scheduleWorkspaceSave();
                }
              }}
              className={`p-1.5 rounded transition-colors shrink-0 ${
                rightPanelExpanded
                  ? 'bg-violet-500/15 text-violet-400 hover:bg-violet-500/25'
                  : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-hover)]'
              }`}
              title="Lore Master"
            >
              <Sparkles className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Title - only when expanded */}
        {mostrarArbol && (
          <div className="flex items-center justify-between px-3 py-2 border-b border-[var(--color-border)]">
            <h2 className="text-xs font-bold text-[var(--color-text-muted)] uppercase tracking-wider">Manuscrito</h2>
            <button
              onClick={openCorkboard}
              title={t('corkboard.openFromManuscript')}
              className="p-1 rounded text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-brand)]"
            >
              <ScrollText className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Tree content */}
        {mostrarArbol && (
          <>
            <div className="px-2 py-2 border-b border-[var(--color-border)] space-y-2">
              <button
                onClick={() => { setIsAddingRoot(true); setNewRootType('chapter'); }}
                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs text-[var(--color-text-muted)] hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-brand)] transition-colors"
              >
                <PlusCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{t('manuscript.newChapter')}</span>
              </button>

              {/* Estructura o estado: las dos formas de ver el manuscrito */}
              <div className="flex rounded-lg border border-[var(--color-border)] p-0.5">
                <button
                  onClick={() => setTreeMode('structure')}
                  className={`flex-1 rounded-md px-1.5 py-1 text-[10px] font-medium transition-colors ${
                    treeMode === 'structure'
                      ? 'bg-[var(--color-brand-bg)] text-[var(--color-brand)]'
                      : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]'
                  }`}
                >
                  {t('manuscript.treeStructure')}
                </button>
                <button
                  onClick={() => setTreeMode('status')}
                  className={`flex-1 rounded-md px-1.5 py-1 text-[10px] font-medium transition-colors ${
                    treeMode === 'status'
                      ? 'bg-[var(--color-brand-bg)] text-[var(--color-brand)]'
                      : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]'
                  }`}
                >
                  {t('manuscript.treeByStatus')}
                </button>
              </div>
            </div>

            <div ref={treeRef} className="flex-1 overflow-y-auto px-2 py-2 space-y-0.5" onScroll={e => {
              setTreeScrollPosition(e.currentTarget.scrollTop);
              scheduleWorkspaceSave();
            }}>
              {treeMode === 'status'
                ? renderStatusTree()
                : rootNodes.map(node => renderNode(node))}

              {treeMode === 'structure' && rootNodes.length === 0 && !isAddingRoot && (
                <EmptyState variant="manuscript-tree" />
              )}

              {isAddingRoot && (
                <form onSubmit={handleAddRoot} className="p-3 bg-[var(--color-bg-secondary)] rounded-xl border border-[var(--color-border)] flex flex-col gap-2 mt-2">
                  <input
                    type="text"
                    autoFocus
                    required
                    value={newRootTitle}
                    onChange={e => {
                      setNewRootTitle(e.target.value);
                      setRootTitleError(null);
                    }}
                    placeholder="Título del nodo..."
                    className={`bg-[var(--color-bg-primary)] border rounded-lg px-2.5 py-1.5 text-xs text-[var(--color-text-primary)] outline-none ${
                      rootTitleError ? 'border-red-500 focus:border-red-500' : 'border-[var(--color-border)] focus:border-[var(--color-brand)]'
                    }`}
                  />
                  {rootTitleError && <p className="text-[10px] text-red-400">{rootTitleError}</p>}
                  <div className="flex justify-between items-center">
                    <select value={newRootType} onChange={e => setNewRootType(e.target.value as any)} className="bg-[var(--color-bg-primary)] border border-[var(--color-border)] rounded text-xs text-[var(--color-text-secondary)] px-2 py-1 outline-none">
                      <option value="chapter">{t('manuscript.chapter')}</option>
                      <option value="scene">{t('manuscript.scene')}</option>
                    </select>
                    <div className="flex gap-2 text-xs">
                      <button type="button" onClick={() => { setIsAddingRoot(false); setRootTitleError(null); }} className="text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]">{t('common.cancel')}</button>
                      <button type="submit" disabled={!newRootTitle.trim() || !!rootTitleError} className="bg-[var(--color-brand)] hover:bg-[var(--color-brand-hover)] disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold px-2.5 py-1 rounded">{t('common.create')}</button>
                    </div>
                  </div>
                </form>
              )}
            </div>
          </>
        )}
      </div>

      {/* Main Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden bg-[var(--color-bg-primary)]/10">
        {/* En movil los dos paneles son cajones: hace falta una barra para
            abrirlos y cerrarlos. */}
        {estrecha && (
          <div className="flex items-center gap-2 px-3 py-2 border-b border-[var(--color-border)] bg-[var(--color-bg-primary)] shrink-0">
            <button
              onClick={() => setPanelMovil('arbol')}
              className="flex h-11 min-w-[44px] items-center gap-2 rounded-lg border border-[var(--color-border)] px-3 text-xs font-medium text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-bg-hover)]"
              title={t('nav.manuscript')}
              aria-label={t('nav.manuscript')}
            >
              <PanelLeft className="h-4 w-4 shrink-0" />
              <span className="truncate">{t('nav.manuscript')}</span>
            </button>
            <button
              onClick={() => { setRightPanelExpanded(true); setPanelMovil('lore'); }}
              className="flex h-11 min-w-[44px] items-center gap-2 rounded-lg border border-[var(--color-border)] px-3 text-xs font-medium text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-bg-hover)]"
              title={t('loreMaster.title')}
              aria-label={t('loreMaster.title')}
            >
              <Sparkles className="h-4 w-4 shrink-0" />
              <span className="truncate">{t('loreMaster.title')}</span>
            </button>
          </div>
        )}
        {renderMainContent()}
      </div>

      {/* Lore Master Panel */}
      {estrecha ? (
        /* En movil el panel de lore es un cajon: tapa el editor y se cierra
           tocando fuera o con su propia X. */
        <>
          {panelMovil === 'lore' && (
            <div
              className="absolute inset-0 z-40 bg-black/50"
              onClick={() => { setPanelMovil(null); setRightPanelExpanded(false); }}
              aria-hidden="true"
            />
          )}
          {panelMovil === 'lore' && (
            <div className="absolute inset-y-0 right-0 z-50 flex h-full w-[92%] max-w-[24rem] flex-col shadow-2xl">
              <LoreMasterPanel onOpenInWorldbuilding={(entityId) => {
                // Set navigation store first so UniversePanel can use it
                useNavigationStore.getState().setSelectedUniverse(null, entityId);
                // Open universe tab
                useTabStore.getState().openTab({
                  type: 'universe',
                  title: 'Universe',
                  resourceId: entityId,
                });
              }} />
            </div>
          )}
        </>
      ) : (
        rightPanelExpanded && selectedNode?.type === 'scene' && (
          <div className="w-96 shrink-0 h-full">
            <LoreMasterPanel onOpenInWorldbuilding={(entityId) => {
              // Set navigation store first so UniversePanel can use it
              useNavigationStore.getState().setSelectedUniverse(null, entityId);
              // Open universe tab
              useTabStore.getState().openTab({
                type: 'universe',
                title: 'Universe',
                resourceId: entityId,
              });
            }} />
          </div>
        )
      )}

      {/* Context Menu */}
      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          actions={buildMergeActions(
            selectedNodeIds.size,
            nodes.filter(n => selectedNodeIds.has(n.id)).some(n => n.type === 'scene'),
            {
              merge: t('manuscript.mergeScenes') || 'Merge Scenes',
              split: t('manuscript.splitScene') || 'Split Scene',
              addChild: t('manuscript.addChild') || 'Add Child',
              rename: t('manuscript.rename') || 'Rename',
              delete: t('common.delete') || 'Delete',
            }
          )}
          onAction={handleContextMenuAction}
          onClose={() => setContextMenu(null)}
        />
      )}

      {/* Merge Dialog */}
      {mergeDialogScenes && (
        <MergeScenesDialog
          scenes={mergeDialogScenes}
          onConfirm={async (_content, _plainText, _keepMetadataFrom) => {
            setMergeDialogScenes(null);
            if (mergeDialogScenes.length >= 2) {
              const targetId = mergeDialogScenes[0].id;
              const sourceIds = mergeDialogScenes.slice(1).map(s => s.id);
              try {
                // Call merge - the backend will concatenate all content
                await mergeScenes(sourceIds, targetId);
              } catch (err) {
                console.error('Error merging scenes:', err);
              }
            }
          }}
          onCancel={() => setMergeDialogScenes(null)}
        />
      )}

      {/* Split Dialog */}
      {splitDialogScene && (
        <SplitSceneDialog
          sceneId={splitDialogScene.id}
          sceneTitle={splitDialogScene.title}
          onConfirm={async (cursorPosition) => {
            setSplitDialogScene(null);
            try {
              await splitSceneAtCursor(splitDialogScene.id, cursorPosition);
            } catch (err) {
              console.error('Error splitting scene:', err);
            }
          }}
          onCancel={() => setSplitDialogScene(null)}
        />
      )}
    </div>
  );
};
