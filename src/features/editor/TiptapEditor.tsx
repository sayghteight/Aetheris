import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../../i18n';
import { useEditor, EditorContent, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import Typography from '@tiptap/extension-typography';
import Underline from '@tiptap/extension-underline';
import Link from '@tiptap/extension-link';
import CharacterCount from '@tiptap/extension-character-count';
import TextAlign from '@tiptap/extension-text-align';
import {
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Strikethrough,
  Undo,
  Redo,
  MessageCircle,
  User,
  Search,
  X,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
} from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { useAppSettingsStore, type EditorTextAlign } from '../../store/appSettingsStore';
import { useCenteredWriting } from '../../hooks/useCenteredWriting';
import { CharacterMention } from './extensions/CharacterMention';
import { MentionTooltip } from './extensions/MentionTooltip';
import {
  MentionSuggestionExtension,
  type MentionSuggestionState,
} from './extensions/MentionSuggestionExtension';
import {
  MentionSuggestionList,
  type MentionSuggestionListRef,
} from './extensions/MentionSuggestion';
import { SpellCheck } from './spell/SpellCheckExtension';
import { useContextMenuScope } from '../../components/context-menu/ContextMenuProvider';
import {
  buildEditorContextMenuItems,
  EDITOR_CONTEXT_MENU_ID,
  runEditorContextMenuAction,
} from './editorContextMenu';

interface UniverseCategory {
  id: string;
  name: string;
  entries: UniverseEntry[];
}

/** Alineaciones que ofrece la barra de formato. */
const TEXT_ALIGNMENTS: EditorTextAlign[] = ['left', 'center', 'right', 'justify'];

interface UniverseEntry {
  id: string;
  name: string;
  type: 'folder' | 'entry';
  entryType?: string;
  briefDescription?: string | null;
}

interface MentionEntity {
  id: string;
  name: string;
  characterType: string;
  briefDescription?: string | null;
  categoryName?: string;
}

interface TiptapEditorProps {
  content: string;
  onChange: (content: string) => void;
  placeholder?: string;
  onStatsUpdate?: (words: number, readTime: number) => void;
  onSelectionChange?: (selection: { from: number; to: number } | null) => void;
  onOpenInWorldbuilding?: (entityId: string) => void;
  /** Cuando es false el editor es de solo lectura y no muestra la barra de herramientas. */
  editable?: boolean;
  /**
   * 'full' es el editor de escena: tarjeta, scroll propio y contador de
   * palabras. 'inline' es el mismo editor dentro de un bloque de texto del
   * universo: sin tarjeta, sin scroll propio (crece con el texto) y la barra de
   * formato solo aparece cuando el cursor esta en el bloque.
   */
  variant?: 'full' | 'inline';
}

// Toolbar Button Component
interface ToolbarButtonProps {
  onClick: () => void;
  isActive?: boolean;
  disabled?: boolean;
  title: string;
  children: React.ReactNode;
}

const ToolbarButton: React.FC<ToolbarButtonProps> = ({
  onClick,
  isActive = false,
  disabled = false,
  title,
  children,
}) => (
  <button
    type="button"
    onClick={onClick}
    onMouseDown={(e) => e.preventDefault()}
    disabled={disabled}
    title={title}
    className={`p-2 rounded-lg transition-all ${
      isActive
        ? 'bg-[var(--color-brand)] text-white'
        : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-primary)]'
    } ${disabled ? 'opacity-40 cursor-not-allowed' : ''}`}
  >
    {children}
  </button>
);

const Divider = () => (
  <div className="w-px h-6 bg-[var(--color-border)] mx-1" />
);

export const TiptapEditor: React.FC<TiptapEditorProps> = ({
  content,
  onChange,
  placeholder,
  onStatsUpdate,
  onSelectionChange,
  onOpenInWorldbuilding,
  editable = true,
  variant = 'full',
}) => {
  const { t } = useI18n();
  const { settings: appSettings } = useAppSettingsStore();
  const { registerScope } = useContextMenuScope();
  const placeholderText = placeholder || t('ui.scenePlaceholder');
  const [wordCount, setWordCount] = useState(0);
  const [focused, setFocused] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const inline = variant === 'inline';

  // Tooltip state for character mentions
  const [hoveredMention, setHoveredMention] = useState<MentionEntity | null>(null);
  const [mentionRect, setMentionRect] = useState<DOMRect | null>(null);
  const tooltipTimeoutRef = useRef<number | null>(null);

  // Mention insertion panel state
  const [showMentionPanel, setShowMentionPanel] = useState(false);
  const [mentionEntities, setMentionEntities] = useState<MentionEntity[]>([]);
  const [mentionSearch, setMentionSearch] = useState('');
  const [mentionLoading, setMentionLoading] = useState(false);
  const mentionPanelRef = useRef<HTMLDivElement>(null);
  const mentionInputRef = useRef<HTMLInputElement>(null);

  // Desplegable de menciones con "@"
  const [mentionSuggestion, setMentionSuggestion] = useState<MentionSuggestionState | null>(null);
  const mentionListRef = useRef<MentionSuggestionListRef>(null);
  const mentionSuggestionRef = useRef<MentionSuggestionState | null>(null);

  // Load universe entities for mention panel
  const loadMentionEntities = useCallback(async () => {
    setMentionLoading(true);
    try {
      const data = await invoke<UniverseCategory[]>('get_universe_data');
      const entities: MentionEntity[] = [];
      data.forEach((cat: UniverseCategory) => {
        cat.entries.forEach((entry: UniverseEntry) => {
          if (entry.type === 'entry') {
            entities.push({
              id: entry.id,
              name: entry.name,
              characterType: entry.entryType || 'character',
              briefDescription: entry.briefDescription,
              categoryName: cat.name,
            });
          }
        });
      });
      setMentionEntities(entities);
    } catch (err) {
      console.error('Error loading entities for mentions:', err);
    } finally {
      setMentionLoading(false);
    }
  }, []);

  const handleShowMentionPanel = useCallback(() => {
    loadMentionEntities();
    setShowMentionPanel(true);
    setMentionSearch('');
    setTimeout(() => mentionInputRef.current?.focus(), 50);
  }, [loadMentionEntities]);

  // Las entidades se cargan al montar para que el desplegable de "@" tenga
  // datos sin necesidad de abrir antes el panel de insercion.
  useEffect(() => {
    if (!inline) {
      loadMentionEntities();
    }
  }, [inline, loadMentionEntities]);

  const handleInsertMention = useCallback((entity: MentionEntity) => {
    editor?.chain().focus().insertContent([
      {
        type: 'characterMention',
        attrs: {
          id: entity.id,
          name: entity.name,
          characterType: entity.characterType,
          briefDescription: entity.briefDescription,
          categoryName: entity.categoryName,
        },
      },
      { type: 'text', text: ' ' },
    ]).run();
    setShowMentionPanel(false);
  }, []);

  // Filter entities based on search
  const filteredEntities = mentionEntities.filter(e =>
    e.name.toLowerCase().includes(mentionSearch.toLowerCase())
  );

  // ─── Desplegable de menciones con "@" ───────────────────────────────────────

  // La extension avisa del estado del desplegable (se abre con "@" y lleva la
  // consulta que se ha escrito). La lista y la insercion son de React.
  const handleMentionStateChange = useCallback((state: MentionSuggestionState) => {
    mentionSuggestionRef.current = state;
    setMentionSuggestion(state.active ? state : null);
  }, []);

  const handleMentionKeyDown = useCallback((event: KeyboardEvent): boolean => {
    const list = mentionListRef.current;
    if (!list) return false;
    return list.onKeyDown({ event });
  }, []);

  const suggestionItems = useMemo(() => {
    if (!mentionSuggestion) return [];
    const needle = mentionSuggestion.query.trim().toLowerCase();

    return mentionEntities
      .filter((entity) => {
        if (!needle) return true;
        return (
          entity.name.toLowerCase().includes(needle) ||
          (entity.categoryName || '').toLowerCase().includes(needle)
        );
      })
      .slice(0, 12);
  }, [mentionEntities, mentionSuggestion]);

  // Calculate stats
  const calculateStats = useCallback((text: string) => {
    const plainText = text.replace(/<[^>]+>/g, ' ').trim();
    const words = plainText === '' ? 0 : plainText.split(/\s+/).length;
    const readTime = Math.ceil(words / 200);
    return { words, readTime };
  }, []);

  const editor = useEditor({
    editable,
    extensions: [
      StarterKit.configure({
        heading: {
          levels: [1, 2, 3],
        },
        bulletList: {},
        orderedList: {},
        blockquote: {},
        codeBlock: false,
        horizontalRule: false,
        dropcursor: false,
        gapcursor: false,
      }),
      Placeholder.configure({
        placeholder: placeholderText,
        emptyEditorClass: 'is-editor-empty',
      }),
      Typography,
      Underline,
      TextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: {
          class: 'text-[var(--color-brand)] underline cursor-pointer',
        },
      }),
      CharacterCount,
      CharacterMention,
      MentionSuggestionExtension.configure({
        onStateChange: handleMentionStateChange,
        onKeyDown: handleMentionKeyDown,
      }),
      SpellCheck,
    ],
    content,
    onUpdate: ({ editor }) => {
      const html = editor.getHTML();
      onChange(html);

      // Update stats
      const text = editor.getText();
      const { words, readTime } = calculateStats(text);
      setWordCount(words);
      onStatsUpdate?.(words, readTime);
    },
    onSelectionUpdate: ({ editor }) => {
      const { from, to } = editor.state.selection;
      if (from !== to) {
        onSelectionChange?.({ from, to });
      } else {
        onSelectionChange?.(null);
      }
    },
    editorProps: {
      attributes: {
        class: inline
          ? 'prose prose-invert prose-sm max-w-none focus:outline-none min-h-[60px] text-[var(--color-text-primary)] leading-relaxed'
          : 'prose prose-lg max-w-none focus:outline-none min-h-[60vh] text-[var(--color-text-primary)] leading-relaxed',
        // En la variante inline la tipografia es la de la lectura del universo
        // (la de las entradas), no la del editor de escenas.
        style: inline
          ? ''
          : `font-family: ${appSettings.fontFamily === 'serif' ? 'Georgia, Iowan Old Style, Palatino Linotype, serif' : appSettings.fontFamily === 'mono' ? 'ui-monospace, monospace' : 'Inter, system-ui, sans-serif'}; font-size: ${appSettings.fontSize || 18}px; line-height: ${appSettings.lineHeight || 1.75}; text-align: ${appSettings.textAlign || 'left'};`,
        // Desactiva el corrector ortografico nativo de WebView2: el menu
        // contextual nativo ya esta desactivado en la capa de Rust y el
        // corrector lo controla Aetheris con su propio motor.
        spellcheck: 'false',
      },
    },
  });

  // Registra el ambito del menu contextual propio del editor. El proveedor
  // global lo consulta en cada clic derecho dentro de la zona editable.
  useEffect(() => {
    if (!editor) return;

    return registerScope({
      id: EDITOR_CONTEXT_MENU_ID,
      matches: (target) => {
        const dom = editor.view.dom;
        return dom === target || dom.contains(target);
      },
      build: () => buildEditorContextMenuItems(editor, t),
      run: (itemId) => runEditorContextMenuAction(itemId, editor),
    });
  }, [editor, registerScope, t]);

  // Sync content from props (for loading saved content)
  useEffect(() => {
    if (editor && content !== editor.getHTML()) {
      editor.commands.setContent(content);
    }
  }, [content, editor]);

  // Inserta la entidad elegida en el desplegable de "@": sustituye lo escrito
  // (la "@" y la consulta) por la mencion.
  const insertSuggestedMention = useCallback(
    (entity: MentionEntity) => {
      const state = mentionSuggestionRef.current;
      if (!editor || !state) return;

      editor
        .chain()
        .focus()
        .deleteRange({ from: state.from, to: state.to })
        .insertContent([
          {
            type: 'characterMention',
            attrs: {
              id: entity.id,
              name: entity.name,
              characterType: entity.characterType,
              briefDescription: entity.briefDescription,
              categoryName: entity.categoryName,
            },
          },
          { type: 'text', text: ' ' },
        ])
        .run();

      mentionSuggestionRef.current = null;
      setMentionSuggestion(null);
    },
    [editor]
  );

  // En la variante inline la barra de formato solo aparece cuando el cursor
  // esta en el bloque: asi el formulario no parece una lista de barras.
  useEffect(() => {
    if (!editor) return;

    const handleFocus = () => setFocused(true);
    const handleBlur = () => setFocused(false);

    editor.on('focus', handleFocus);
    editor.on('blur', handleBlur);

    return () => {
      editor.off('focus', handleFocus);
      editor.off('blur', handleBlur);
    };
  }, [editor]);

  // Word count display
  useEffect(() => {
    if (editor) {
      const { words, readTime } = calculateStats(editor.getText());
      setWordCount(words);
      onStatsUpdate?.(words, readTime);
    }
  }, [editor, calculateStats, onStatsUpdate]);

  // Centered writing mode hook
  useCenteredWriting({
    editor,
    enabled: appSettings.centeredWritingMode ?? false,
    targetPosition: appSettings.centeredWritingPosition ?? 50,
    scrollContainerRef,
  });

  // Handle mention hover/leave events for tooltip
  useEffect(() => {
    let isTooltipHovered = false;

    const handleMentionHover = (e: Event) => {
      const customEvent = e as CustomEvent<{ entity: MentionEntity; rect: DOMRect }>;
      if (tooltipTimeoutRef.current) {
        clearTimeout(tooltipTimeoutRef.current);
      }
      isTooltipHovered = false;
      setHoveredMention(customEvent.detail.entity);
      setMentionRect(customEvent.detail.rect);
    };

    const handleMentionLeave = () => {
      // Delay to allow moving to tooltip
      tooltipTimeoutRef.current = window.setTimeout(() => {
        if (!isTooltipHovered) {
          setHoveredMention(null);
          setMentionRect(null);
        }
      }, 300);
    };

    const handleMentionClick = (e: Event) => {
      const customEvent = e as CustomEvent<{ entity: MentionEntity }>;
      console.log('[TiptapEditor] Mention clicked:', customEvent.detail.entity);
      // Could trigger navigation or other actions here
    };

    window.addEventListener('mention-hover', handleMentionHover);
    window.addEventListener('mention-leave', handleMentionLeave);
    window.addEventListener('mention-click', handleMentionClick);

    return () => {
      window.removeEventListener('mention-hover', handleMentionHover);
      window.removeEventListener('mention-leave', handleMentionLeave);
      window.removeEventListener('mention-click', handleMentionClick);
      if (tooltipTimeoutRef.current) {
        clearTimeout(tooltipTimeoutRef.current);
      }
    };
  }, []);

  // Calculate bottom padding for centered writing mode
  // This ensures the last line can reach the centered cursor position
  const centeredWritingPadding = appSettings.centeredWritingMode
    ? `calc(${100 - (appSettings.centeredWritingPosition ?? 50)}vh + 20vh)`
    : '0';

  // Alineacion vigente del parrafo o del titulo donde esta el cursor: la que
  // tenga el propio texto o, si no tiene ninguna, la de los ajustes de la
  // aplicacion (en los bloques del universo manda la de la lectura: izquierda).
  // `useEditorState` mantiene el estado al dia al mover el cursor: el editor
  // ya no vuelve a renderizar el componente en cada transaccion.
  const activeAlign = useEditorState({
    editor,
    selector: ({ editor: instance }) =>
      TEXT_ALIGNMENTS.find((align) => instance.isActive({ textAlign: align })) ?? null,
  });
  const currentAlign: EditorTextAlign =
    activeAlign ?? (inline ? 'left' : appSettings.textAlign || 'left');

  // El comando de la extension decide: si la alineacion ya esta puesta la
  // quita y el texto vuelve a la alineacion general de los ajustes.
  const toggleAlign = (align: EditorTextAlign) => {
    if (!editor) return;
    editor.chain().focus().toggleTextAlign(align).run();
  };

  if (!editor) {
    return (
      <div className={inline ? 'min-h-[60px]' : 'flex items-center justify-center h-full text-[var(--color-text-muted)]'}>
        {inline ? '' : 'Cargando editor...'}
      </div>
    );
  }

  return (
    <div
      className={
        inline
          ? 'flex flex-col min-h-0 w-full editor-inline'
          : 'flex flex-col h-full bg-[var(--color-bg-secondary)] rounded-3xl border border-[var(--color-border)] overflow-hidden'
      }
    >
      {/* Toolbar */}
      {editable && (!inline || focused) && (
      <div className="flex flex-wrap items-center gap-1 p-3 border-b border-[var(--color-border)] bg-[var(--color-bg-primary)]">
        {/* Text Formatting */}
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleBold().run()}
          isActive={editor.isActive('bold')}
          title={`${t('editor.bold')} (Ctrl+B)`}
        >
          <Bold className="w-4 h-4" />
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleItalic().run()}
          isActive={editor.isActive('italic')}
          title={`${t('editor.italic')} (Ctrl+I)`}
        >
          <Italic className="w-4 h-4" />
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          isActive={editor.isActive('underline')}
          title={`${t('editor.underline')} (Ctrl+U)`}
      >
          <UnderlineIcon className="w-4 h-4" />
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleStrike().run()}
          isActive={editor.isActive('strike')}
          title={t('editor.strikethrough')}
        >
          <Strikethrough className="w-4 h-4" />
        </ToolbarButton>

        <Divider />

        {/* Dialogue marker */}
        <ToolbarButton
          onClick={() => {
            editor.chain().focus().insertContent('— ').run();
          }}
          title={t('editor.dialogue')}
        >
          <MessageCircle className="w-4 h-4" />
        </ToolbarButton>

        <ToolbarButton
          onClick={() => {
            editor.chain().focus().insertContent('«').run();
          }}
          title={t('editor.openQuotes')}
        >
          <span className="text-sm font-semibold">«</span>
        </ToolbarButton>

        <ToolbarButton
          onClick={() => {
            editor.chain().focus().insertContent('»').run();
          }}
          title={t('editor.closeQuotes')}
        >
          <span className="text-sm font-semibold">»</span>
        </ToolbarButton>

        <ToolbarButton
        onClick={() => editor.chain().focus().insertContent('…').run()}
        title={t('ui.ellipsis')}
        >
          <span className="text-sm font-semibold">…</span>
        </ToolbarButton>

        <ToolbarButton
          onClick={() => editor.chain().focus().insertContent('\n\n⁂\n\n').run()}
          title={t('ui.sceneBreak')}
        >
          <span className="text-sm font-semibold">⁂</span>
        </ToolbarButton>

        <Divider />

        {/* Alineacion del parrafo o del titulo */}
        <ToolbarButton
          onClick={() => toggleAlign('left')}
          isActive={currentAlign === 'left'}
          title={t('editor.alignLeft')}
        >
          <AlignLeft className="w-4 h-4" />
        </ToolbarButton>
        <ToolbarButton
          onClick={() => toggleAlign('center')}
          isActive={currentAlign === 'center'}
          title={t('editor.alignCenter')}
        >
          <AlignCenter className="w-4 h-4" />
        </ToolbarButton>
        <ToolbarButton
          onClick={() => toggleAlign('right')}
          isActive={currentAlign === 'right'}
          title={t('editor.alignRight')}
        >
          <AlignRight className="w-4 h-4" />
        </ToolbarButton>
        <ToolbarButton
          onClick={() => toggleAlign('justify')}
          isActive={currentAlign === 'justify'}
          title={t('editor.alignJustify')}
        >
          <AlignJustify className="w-4 h-4" />
        </ToolbarButton>

        <Divider />

        {/* Mention Insert Button */}
        <ToolbarButton
          onClick={handleShowMentionPanel}
          title={t('editor.mention')}
        >
          <User className="w-4 h-4" />
        </ToolbarButton>

        <Divider />

        {/* Undo/Redo */}
        <ToolbarButton
          onClick={() => editor.chain().focus().undo().run()}
          disabled={!editor.can().undo()}
          title={`${t('editor.undo')} (Ctrl+Z)`}
        >
          <Undo className="w-4 h-4" />
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().redo().run()}
          disabled={!editor.can().redo()}
          title={`${t('editor.redo')} (Ctrl+Y)`}
        >
          <Redo className="w-4 h-4" />
        </ToolbarButton>
      </div>
      )}

      {/* Editor Content */}
      {inline ? (
        <div className="min-h-0">
          <EditorContent editor={editor} />
        </div>
      ) : (
        <div ref={scrollContainerRef} className="flex-1 overflow-y-auto px-8 py-6">
          <div
            className="min-h-full"
            style={{
              paddingBottom: centeredWritingPadding,
            }}
          >
            <EditorContent editor={editor} className="min-h-full" />
          </div>
        </div>
      )}

      {/* Footer with word count */}
      {!inline && appSettings.showWordCount && (
        <div className="flex items-center justify-end px-4 py-2 border-t border-[var(--color-border)] bg-[var(--color-bg-primary)] text-xs text-[var(--color-text-muted)]">
          <span>{wordCount} {t('editor.words')}</span>
        </div>
      )}

      {/* Mention Tooltip */}
      {hoveredMention && mentionRect && (        <div
          onMouseEnter={() => {
            if (tooltipTimeoutRef.current) clearTimeout(tooltipTimeoutRef.current);
          }}
          onMouseLeave={() => {
            setHoveredMention(null);
            setMentionRect(null);
          }}
        >
          <MentionTooltip
            entity={hoveredMention}
            anchorRect={mentionRect}
            onOpenInWorldbuilding={onOpenInWorldbuilding || (() => {})}
          />
        </div>
      )}

      {/* Mention Insertion Panel */}
      {showMentionPanel && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/50">
          <div
            ref={mentionPanelRef}
            className="bg-[var(--color-bg-elevated)] border border-[var(--color-border)] rounded-2xl shadow-2xl w-[400px] max-h-[500px] flex flex-col overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--color-border)]">
              <div className="flex items-center gap-2">
                <User className="w-5 h-5 text-violet-400" />
                <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">{t('editor.insertMention')}</h3>
              </div>
              <button
                onClick={() => setShowMentionPanel(false)}
                className="p-1 hover:bg-[var(--color-bg-hover)] rounded-lg text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Search */}
            <div className="px-4 py-3 border-b border-[var(--color-border)]">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--color-text-muted)]" />
                <input
                  ref={mentionInputRef}
                  type="text"
                  value={mentionSearch}
                  onChange={e => setMentionSearch(e.target.value)}
                  placeholder={t('editor.searchCharacters')}
                  className="w-full bg-[var(--color-bg-primary)] border border-[var(--color-border)] rounded-lg pl-10 pr-4 py-2 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:outline-none focus:border-violet-500"
                />
              </div>
            </div>

            {/* Entity List */}
            <div className="flex-1 overflow-y-auto p-2">
              {mentionLoading ? (
                <div className="flex items-center justify-center py-8 text-[var(--color-text-muted)]">
                  <div className="animate-spin w-5 h-5 border-2 border-violet-500 border-t-transparent rounded-full mr-2" />
                  {t('common.loading')}
                </div>
              ) : filteredEntities.length === 0 ? (
                <div className="text-center py-8 text-[var(--color-text-muted)] text-sm">
                  {t('editor.noEntitiesFound')}
                </div>
              ) : (
                <div className="space-y-1">
                  {filteredEntities.map(entity => (
                    <button
                      key={entity.id}
                      onClick={() => handleInsertMention(entity)}
                      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-[var(--color-bg-hover)] text-left transition-colors"
                    >
                      <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center text-white font-semibold text-sm">
                        {entity.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-[var(--color-text-primary)] truncate">{entity.name}</span>
                          <span className="text-xs text-[var(--color-text-muted)] capitalize">
                            {entity.categoryName || entity.characterType}
                          </span>
                        </div>
                        {entity.briefDescription && (
                          <p className="text-xs text-[var(--color-text-muted)] truncate mt-0.5">
                            {entity.briefDescription}
                          </p>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Footer hint */}
            <div className="px-4 py-2 border-t border-[var(--color-border)] text-xs text-[var(--color-text-muted)] text-center">
              {t('editor.clickToInsertMention')}
            </div>
          </div>
        </div>
      )}

      {/* Desplegable de menciones con "@": va al body para que el editor no
          lo recorte con su propio overflow. */}
      {mentionSuggestion &&
        suggestionItems.length > 0 &&
        createPortal(
          <div
            className="fixed z-[1000] w-72"
            style={{
              left: Math.max(8, Math.min(mentionSuggestion.coords.left, window.innerWidth - 296)),
              top: Math.max(
                8,
                Math.min(mentionSuggestion.coords.bottom + 4, window.innerHeight - 320)
              ),
            }}
          >
            <MentionSuggestionList
              ref={mentionListRef}
              items={suggestionItems}
              command={(entity) => insertSuggestedMention(entity)}
              onClose={() => {
                mentionSuggestionRef.current = null;
                setMentionSuggestion(null);
              }}
              hints={{
                navigate: t('editor.mentionNavigate'),
                select: t('editor.mentionSelect'),
                close: t('editor.mentionClose'),
              }}
            />
          </div>,
          document.body
        )}
    </div>
  );
};

export default TiptapEditor;
