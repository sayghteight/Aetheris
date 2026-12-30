import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../../i18n';
import { useEditor, EditorContent, useEditorState } from '@tiptap/react';
import type { Editor } from '@tiptap/core';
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
  Save,
} from 'lucide-react';
import { useAppSettingsStore, type EditorTextAlign } from '../../store/appSettingsStore';
import { isMobile } from '../../utils/platform';
import { saveActiveScene } from '../../utils/sceneSaver';
import { useCenteredWriting } from '../../hooks/useCenteredWriting';
import { CharacterMention } from './extensions/CharacterMention';
import { EntityLink } from './extensions/EntityLink';
import { AutoMention } from './mentions/AutoMentionExtension';
import {
  buildMentionIndex,
  searchMentionGroups,
  type MentionIndex,
  type MentionTarget,
} from './mentions/mentionIndex';
import { useUniverseStore } from '../universe/store/universeStore';
import { MentionTooltip } from './extensions/MentionTooltip';
import {
  MentionSuggestionExtension,
  type MentionSuggestionState,
} from './extensions/MentionSuggestionExtension';
import {
  MentionSuggestionList,
  type MentionSuggestionListRef,
  type MentionSuggestionItem,
  type MentionSuggestionGroup,
} from './extensions/MentionSuggestion';
import { SpellCheck } from './spell/SpellCheckExtension';
import { useContextMenuScope } from '../../components/context-menu/ContextMenuProvider';
import {
  buildEditorContextMenuItems,
  EDITOR_CONTEXT_MENU_ID,
  runEditorContextMenuAction,
} from './editorContextMenu';
import { VoiceControl, createEditorTarget } from '../voice';

/** Alineaciones que ofrece la barra de formato. */
const TEXT_ALIGNMENTS: EditorTextAlign[] = ['left', 'center', 'right', 'justify'];

interface TiptapEditorProps {
  content: string;
  onChange: (content: string) => void;
  placeholder?: string;
  onStatsUpdate?: (words: number, readTime: number) => void;
  onSelectionChange?: (selection: { from: number; to: number } | null) => void;
  onOpenInWorldbuilding?: (entityId: string) => void;
  /**
   * Se ha pulsado un enlace a una entidad del universo.
   *
   * El editor lo usa para abrir la ficha de esa entidad en el Lore Master.
   */
  onOpenLoreEntity?: (entityId: string) => void;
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
}) => {
  // Con el dedo los botones necesitan mas superficie: 44x44 es el minimo
  // recomendado para un objetivo tactil.
  const esMovil = isMobile();

  return (
    <button
      type="button"
      onClick={onClick}
      onMouseDown={(e) => e.preventDefault()}
      disabled={disabled}
      title={title}
      aria-label={title}
      className={`${esMovil ? 'h-11 w-11' : 'p-2'} flex items-center justify-center rounded-lg transition-all ${
        isActive
          ? 'bg-[var(--color-brand)] text-white'
          : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-primary)]'
      } ${disabled ? 'opacity-40 cursor-not-allowed' : ''}`}
    >
      {children}
    </button>
  );
};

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
  onOpenLoreEntity,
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
  /**
   * En un movil los botones de la barra tienen que poder pulsarse con el
   * dedo: 44x44 pixeles es el minimo que el sistema、Android y las guias de
   * accesibilidad dan por aceptable.
   */
  const esMovil = isMobile();

  // ─── La ficha de la entidad enlazada ────────────────────────────────────
  //
  // Se mantiene abierta mientras el raton siga encima del texto enlazado o
  // de la propia ficha. Si no, al ir del texto al boton se esconderia por el
  // camino, que es justo cuando se quiere pulsar.
  const [hoveredMention, setHoveredMention] = useState<MentionTarget | null>(null);
  const [mentionRect, setMentionRect] = useState<DOMRect | null>(null);
  const tooltipTimeoutRef = useRef<number | null>(null);
  /** El raton esta encima del texto enlazado. */
  const sobreEnlaceRef = useRef(false);
  /** El raton esta encima de la ficha. */
  const sobreFichaRef = useRef(false);

  const mostrarFicha = useCallback((target: MentionTarget, rect: DOMRect) => {
    if (tooltipTimeoutRef.current) {
      clearTimeout(tooltipTimeoutRef.current);
      tooltipTimeoutRef.current = null;
    }
    setHoveredMention(target);
    setMentionRect(rect);
  }, []);

  const ocultarFicha = useCallback(() => {
    if (tooltipTimeoutRef.current) clearTimeout(tooltipTimeoutRef.current);
    tooltipTimeoutRef.current = window.setTimeout(() => {
      tooltipTimeoutRef.current = null;
      // Mientras el raton siga sobre el texto enlazado o sobre la ficha, esta
      // se mantiene: el cierre solo cuenta si el raton se ha ido de verdad.
      if (sobreEnlaceRef.current || sobreFichaRef.current) return;
      setHoveredMention(null);
      setMentionRect(null);
    }, 300);
  }, []);

  const entrarEnFicha = useCallback(() => {
    sobreFichaRef.current = true;
    if (tooltipTimeoutRef.current) {
      clearTimeout(tooltipTimeoutRef.current);
      tooltipTimeoutRef.current = null;
    }
  }, []);

  const salirDeFicha = useCallback(() => {
    sobreFichaRef.current = false;
    ocultarFicha();
  }, []);

  // Mention insertion panel state
  const [showMentionPanel, setShowMentionPanel] = useState(false);
  const [mentionSearch, setMentionSearch] = useState('');
  const mentionPanelRef = useRef<HTMLDivElement>(null);
  const mentionInputRef = useRef<HTMLInputElement>(null);

  // Desplegable de menciones con "@"
  const [mentionSuggestion, setMentionSuggestion] = useState<MentionSuggestionState | null>(null);
  const mentionListRef = useRef<MentionSuggestionListRef>(null);
  const mentionSuggestionRef = useRef<MentionSuggestionState | null>(null);

  // ─── El universo, fuente de las menciones ─────────────────────────────────
  //
  // De el salen los nombres de todas las entradas —no solo de los
  // personajes—, sus alias y los textos concretos de sus bloques: los
  // valores de los datos de informacion clave, los elementos de las listas y
  // los titulos de los hitos de los arcos.
  const {
    entries: universeEntries,
    blocks: universeBlocks,
    categories: universeCategories,
    entryTypes: universeEntryTypes,
    loadUniverse,
    isLoading: isUniverseLoading,
  } = useUniverseStore();

  const mentionIndex = useMemo<MentionIndex | null>(
    () =>
      universeEntries.length > 0
        ? buildMentionIndex({
            entries: universeEntries,
            blocks: universeBlocks,
            categories: universeCategories,
            entryTypes: universeEntryTypes,
          })
        : null,
    [universeEntries, universeBlocks, universeCategories, universeEntryTypes]
  );

  // La extension de deteccion lee el indice desde una ref: asi siempre tiene
  // el ultimo, y no el que habia cuando se creo el editor.
  const mentionIndexRef = useRef<MentionIndex | null>(null);
  useEffect(() => {
    mentionIndexRef.current = mentionIndex;
  }, [mentionIndex]);

  // El editor se crea una sola vez, asi que la accion de abrir el Lore
  // Master se lee desde una ref para tener siempre la prop vigente.
  const openLoreEntityRef = useRef(onOpenLoreEntity);
  useEffect(() => {
    openLoreEntityRef.current = onOpenLoreEntity;
  }, [onOpenLoreEntity]);

  // Sin universo no hay nombres que reconocer, asi que se carga si hace falta.
  useEffect(() => {
    if (universeEntries.length === 0 && !isUniverseLoading) {
      void loadUniverse();
    }
  }, [universeEntries.length, isUniverseLoading, loadUniverse]);

  const handleShowMentionPanel = useCallback(() => {
    setShowMentionPanel(true);
    setMentionSearch('');
    setTimeout(() => mentionInputRef.current?.focus(), 50);
  }, []);

  /**
   * Inserta un enlace a una entidad del universo.
   *
   * El texto es el que el autor ha elegido —el nombre, el alias o el valor
   * del dato— y queda enlazado, sin cambiar: el enlace se puede quitar
   * seleccionando las palabras.
   */
  const insertMentionLink = useCallback((target: MentionTarget) => {
    editor
      ?.chain()
      .focus()
      .insertContent([
        {
          type: 'text',
          text: target.text,
          marks: [
            {
              type: 'entityLink',
              attrs: {
                id: target.entryId,
                name: target.entryName,
                type: target.entryType,
                label: target.label ?? null,
                source: target.source,
              },
            },
          ],
        },
        { type: 'text', text: ' ' },
      ])
      .run();
  }, []);

  // Filter entities based on search
  const filteredGroups = useMemo(
    () => (mentionIndex ? searchMentionGroups(mentionIndex, mentionSearch, 30) : []),
    [mentionIndex, mentionSearch]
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

  /**
   * Lo que se ofrece en el desplegable de "@".
   *
   * Cada entidad viene con todo lo que el proyecto sabe de ella: su
   * descripcion, sus alias y sus datos —los valores de sus bloques de
   * informacion clave, los elementos de sus listas y los hitos de sus
   * arcos—. Al elegir uno de ellos se inserta su valor, enlazado a la
   * entidad.
   */
  const suggestionGroups = useMemo<MentionSuggestionGroup[]>(() => {
    if (!mentionSuggestion || !mentionIndex) return [];

    return searchMentionGroups(mentionIndex, mentionSuggestion.query, 10).map((grupo) => {
      const items: MentionSuggestionItem[] = [
        {
          id: `${grupo.entryId}|name`,
          name: grupo.entryName,
          characterType: grupo.entryType,
          briefDescription: grupo.briefDescription,
          categoryName: grupo.categoryName,
          entryId: grupo.entryId,
          entryName: grupo.entryName,
          source: 'name',
          kind: 'name',
        },
      ];

      for (const alias of grupo.aliases) {
        items.push({
          id: `${grupo.entryId}|alias|${alias.text}`,
          name: alias.text,
          characterType: grupo.entryType,
          briefDescription: grupo.briefDescription,
          categoryName: grupo.categoryName,
          entryId: grupo.entryId,
          entryName: grupo.entryName,
          source: 'alias',
          kind: 'alias',
        });
      }

      for (const dato of grupo.dataTargets) {
        items.push({
          id: `${grupo.entryId}|${dato.source}|${dato.text}`,
          name: dato.text,
          characterType: grupo.entryType,
          briefDescription: grupo.briefDescription,
          categoryName: grupo.categoryName,
          label: dato.label,
          entryId: grupo.entryId,
          entryName: grupo.entryName,
          source: dato.source,
          kind: 'data',
        });
      }

      return {
        entryId: grupo.entryId,
        entryName: grupo.entryName,
        characterType: grupo.entryType,
        categoryName: grupo.categoryName,
        briefDescription: grupo.briefDescription,
        items,
      };
    });
  }, [mentionIndex, mentionSuggestion]);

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
        // StarterKit ya incluye el enlace y el subrayado:
        // se desactivan aqui para configurarlos mas abajo, sin duplicarlos.
        link: false,
        underline: false,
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
      EntityLink,
      AutoMention.configure({
        getIndex: () => mentionIndexRef.current,
        enabled: () => editable,
        onOpenEntity: (entryId) => openLoreEntityRef.current?.(entryId),
        onHoverEntity: (target, rect) => {
          sobreEnlaceRef.current = target !== null;
          if (target && rect) {
            mostrarFicha(target, rect);
            return;
          }
          ocultarFicha();
        },
      }),
      MentionSuggestionExtension.configure({
        onStateChange: handleMentionStateChange,
        onKeyDown: handleMentionKeyDown,
        // La consulta puede llevar espacios ("La Sombra"): el desplegable se
        // cierra cuando ya no encaja con nada, no por un espacio.
        hasMatches: (query) => {
          const index = mentionIndexRef.current;
          return index ? searchMentionGroups(index, query, 1).length > 0 : false;
        },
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
          : 'prose prose-lg max-w-none focus:outline-none min-h-[45dvh] sm:min-h-[60vh] text-[var(--color-text-primary)] leading-relaxed',
        // En la variante inline la tipografia es la de la lectura del universo
        // (la de las entradas), no la del editor de escenas.
        style: inline
          ? ''
          : `font-family: ${appSettings.fontFamily === 'serif' ? 'Georgia, Iowan Old Style, Palatino Linotype, serif' : appSettings.fontFamily === 'mono' ? 'ui-monospace, monospace' : 'Inter, system-ui, sans-serif'}; font-size: ${appSettings.fontSize || 18}px; line-height: ${appSettings.lineHeight || 1.75}; text-align: ${appSettings.textAlign || 'left'};`,
        // Desactiva el corrector ortografico nativo de WebView2: el menu
        // contextual nativo ya esta desactivado en la capa de Rust y el
        // corrector lo controla Aetheris con su propio motor.
        //
        // En Android es al reves: el teclado del sistema trae su corrector y
        // sus sugerencias al mantener pulsado, que es de las pocas ayudas
        // que compensa la falta de atajos con Ctrl. Ahi se deja el nativo
        // activado.
        spellcheck: esMovil ? 'true' : 'false',
      },
    },
  });

  // ─── Dictado por voz ───────────────────────────────────────────────────────
  //
  // El editor se guarda en una referencia para que el destino del dictado
  // use siempre el editor de ahora, no el que habia cuando se creo.
  const editorRef = useRef<Editor | null>(null);
  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  const voiceTarget = useMemo(() => createEditorTarget(() => editorRef.current), []);

  // Registra el ambito del menu contextual propio del editor. El proveedor
  // global lo consulta en cada clic derecho dentro de la zona editable.
  useEffect(() => {    if (!editor) return;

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
  // (la "@" y la consulta) por el enlace.
  const insertSuggestedMention = useCallback(
    (item: MentionSuggestionItem) => {
      const state = mentionSuggestionRef.current;
      if (!editor || !state) return;

      editor
        .chain()
        .focus()
        .deleteRange({ from: state.from, to: state.to })
        .insertContent([
          {
            type: 'text',
            text: item.name,
            marks: [
              {
                type: 'entityLink',
                attrs: {
                  id: item.entryId,
                  name: item.entryName,
                  type: item.characterType,
                  label: item.label ?? null,
                  source: item.source,
                },
              },
            ],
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
    const handleMentionHover = (e: Event) => {
      const customEvent = e as CustomEvent<{
        entity: {
          id: string;
          name: string;
          characterType?: string;
          briefDescription?: string | null;
          categoryName?: string;
        };
        rect: DOMRect;
      }>;
      const entidad = customEvent.detail.entity;
      sobreEnlaceRef.current = true;
      mostrarFicha(
        {
          entryId: entidad.id,
          entryName: entidad.name,
          entryType: entidad.characterType || 'character',
          text: entidad.name,
          source: 'name',
          briefDescription: entidad.briefDescription,
          categoryName: entidad.categoryName,
        },
        customEvent.detail.rect
      );
    };

    const handleMentionLeave = () => {
      sobreEnlaceRef.current = false;
      ocultarFicha();
    };

    // Las menciones antiguas (las que ya estaban en el texto) abren su ficha
    // en el Lore Master, igual que los enlaces nuevos.
    const handleMentionClick = (e: Event) => {
      const customEvent = e as CustomEvent<{ entity: { id?: string } }>;
      const id = customEvent.detail?.entity?.id;
      if (id) onOpenLoreEntity?.(id);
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
      <div className="flex flex-nowrap items-center gap-1 overflow-x-auto overscroll-x-contain p-2 sm:flex-wrap sm:overflow-x-visible sm:p-3 border-b border-[var(--color-border)] bg-[var(--color-bg-primary)] [-webkit-overflow-scrolling:touch]">
        {/* Guardar. En el escritorio el atajo Ctrl+S ya esta, pero en un movil
            no hay teclado fisico: sin este boton no hay forma de guardar a
            mano cuando el autoguardado esta desactivado. */}
        {esMovil && (
          <>
            <ToolbarButton
              onClick={() => {
                void saveActiveScene();
              }}
              title={t('common.save')}
            >
              <Save className="w-4 h-4" />
            </ToolbarButton>

            <Divider />
          </>
        )}

        {/* Dictado por voz: lo que se dice se escribe en el cursor. */}
        <VoiceControl target={voiceTarget} />

        <Divider />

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
          onClick={() => {
            // El corte de escena va en su propio parrafo. Insertar "\n" como
            // texto no crea saltos de linea: en HTML un salto de linea es solo
            // un espacio en blanco, asi que el separador se perdia.
            editor
              .chain()
              .focus()
              .splitBlock()
              .insertContent('⁂')
              .splitBlock()
              .run();
          }}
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
      {hoveredMention && mentionRect && (
        <MentionTooltip
          entity={{
            id: hoveredMention.entryId,
            name: hoveredMention.entryName,
            characterType: hoveredMention.entryType,
            briefDescription: hoveredMention.briefDescription,
            categoryName: hoveredMention.categoryName,
            detail: hoveredMention.source === 'name' ? undefined : hoveredMention.text,
          }}
          anchorRect={mentionRect}
          onOpenInWorldbuilding={onOpenInWorldbuilding || (() => {})}
          onOpenLoreMaster={
            onOpenLoreEntity ? (entityId: string) => onOpenLoreEntity(entityId) : undefined
          }
          // El raton esta dentro de la ficha: no se cierra.
          onHoverEnter={entrarEnFicha}
          onHoverLeave={salirDeFicha}
        />
      )}

      {/* Mention Insertion Panel */}
      {showMentionPanel && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/50">
          <div
            ref={mentionPanelRef}
            className="bg-[var(--color-bg-elevated)] border border-[var(--color-border)] rounded-2xl shadow-2xl w-[min(400px,calc(100vw-2rem))] max-h-[min(500px,80dvh)] flex flex-col overflow-hidden"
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
              {filteredGroups.length === 0 ? (
                <div className="text-center py-8 text-[var(--color-text-muted)] text-sm">
                  {t('editor.noEntitiesFound')}
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredGroups.map(grupo => (
                    <div
                      key={grupo.entryId}
                      className="rounded-xl border border-[var(--color-border)] overflow-hidden"
                    >
                      {/* La entidad: su nombre y su descripcion */}
                      <button
                        onClick={() => {
                          insertMentionLink({
                            entryId: grupo.entryId,
                            entryName: grupo.entryName,
                            entryType: grupo.entryType,
                            categoryName: grupo.categoryName,
                            briefDescription: grupo.briefDescription,
                            text: grupo.entryName,
                            source: 'name',
                          });
                          setShowMentionPanel(false);
                        }}
                        className="w-full flex items-center gap-3 px-3 py-2.5 hover:bg-[var(--color-bg-hover)] text-left transition-colors"
                      >
                        <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center text-white font-semibold text-sm">
                          {grupo.entryName.charAt(0).toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-[var(--color-text-primary)] truncate">
                              {grupo.entryName}
                            </span>
                            <span className="text-xs text-[var(--color-text-muted)] capitalize">
                              {grupo.categoryName || grupo.entryType}
                            </span>
                          </div>
                          {grupo.briefDescription && (
                            <p className="text-xs text-[var(--color-text-secondary)] truncate mt-0.5">
                              {grupo.briefDescription}
                            </p>
                          )}
                        </div>
                      </button>

                      {/* Sus datos: al elegir uno se inserta su valor */}
                      {grupo.aliases.length > 0 || grupo.dataTargets.length > 0 ? (
                        <div className="border-t border-[var(--color-border)] bg-[var(--color-bg-primary)]/40 py-1">
                          {grupo.aliases.map(alias => (
                            <button
                              key={`alias|${alias.text}`}
                              onClick={() => {
                                insertMentionLink(alias);
                                setShowMentionPanel(false);
                              }}
                              className="w-full flex items-center gap-2 px-3 py-1.5 pl-11 hover:bg-[var(--color-bg-hover)] text-left transition-colors"
                            >
                              <span className="text-xs text-[var(--color-text-secondary)] truncate">
                                {alias.text}
                              </span>
                              <span className="text-[10px] text-[var(--color-text-muted)] shrink-0">
                                {t('editor.mentionSourceAlias')}
                              </span>
                            </button>
                          ))}
                          {grupo.dataTargets.map(dato => (
                            <button
                              key={`${dato.source}|${dato.text}`}
                              onClick={() => {
                                insertMentionLink(dato);
                                setShowMentionPanel(false);
                              }}
                              className="w-full flex items-center gap-2 px-3 py-1.5 pl-11 hover:bg-[var(--color-bg-hover)] text-left transition-colors"
                            >
                              <span className="text-xs text-[var(--color-text-secondary)] truncate">
                                {dato.label ? `${dato.label}: ${dato.text}` : dato.text}
                              </span>
                              <span className="text-[10px] text-[var(--color-text-muted)] shrink-0">
                                {t(`editor.mentionSource.${dato.source}`)}
                              </span>
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </div>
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
        suggestionGroups.length > 0 &&
        createPortal(
          <div
            className="fixed z-[1000] w-96"
            style={{
              left: Math.max(8, Math.min(mentionSuggestion.coords.left, window.innerWidth - 400)),
              top: Math.max(
                8,
                Math.min(mentionSuggestion.coords.bottom + 4, window.innerHeight - 380)
              ),
            }}
          >
            <MentionSuggestionList
              ref={mentionListRef}
              groups={suggestionGroups}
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
