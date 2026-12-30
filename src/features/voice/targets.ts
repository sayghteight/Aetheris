import type { Editor } from '@tiptap/core';
import type { VoiceTarget } from './types';

/**
 * Destinos del dictado: donde se escribe lo que se dice.
 *
 * Hay dos tipos de sitio. El editor (TipTap) y los campos de texto
 * (lineas de tiempo, universo, asistente). Los dos implementan el mismo
 * contrato, asi que el modulo de voz no necesita saber cual es cual.
 */

/** El editor del manuscrito y de los bloques del universo. */
export function createEditorTarget(getEditor: () => Editor | null): VoiceTarget {
  return {
    insertText(text) {
      const editor = getEditor();
      if (!editor) return;
      // El texto entra como nodo de texto, no como HTML: lo que dice el
      // autor se escribe tal cual, sin que los signos se confundan con
      // etiquetas.
      editor.chain().focus().insertContent({ type: 'text', text }).run();
    },

    newParagraph() {
      const editor = getEditor();
      if (!editor) return;
      editor.chain().focus().splitBlock().run();
    },

    lineBreak() {
      const editor = getEditor();
      if (!editor) return;
      editor.chain().focus().insertContent({ type: 'hardBreak' }).run();
    },

    deleteLastChar() {
      const editor = getEditor();
      if (!editor) return;
      const { from } = editor.state.selection;
      if (from <= 1) return;
      editor.chain().focus().deleteRange({ from: from - 1, to: from }).run();
    },

    deleteLastWord() {
      const editor = getEditor();
      if (!editor) return;

      const { $from } = editor.state.selection;
      const parent = $from.parent;
      const offset = $from.parentOffset;
      if (offset === 0) return;

      // Se mira el texto del parrafo que hay antes del cursor para saber
      // donde acaba la ultima palabra.
      const antes = parent.textBetween(Math.max(0, offset - 200), offset, ' ', ' ');
      const palabra = /(\S+)\s*$/.exec(antes)?.[1];
      if (!palabra) return;

      editor
        .chain()
        .focus()
        .deleteRange({
          from: $from.start() + offset - palabra.length,
          to: $from.start() + offset,
        })
        .run();
    },

    clear() {
      const editor = getEditor();
      if (!editor) return;
      editor.chain().focus().clearContent().run();
    },
  };
}

/**
 * Un campo de texto de la interfaz.
 *
 * `getElement` da el campo (para saber donde esta el cursor) y `apply`
 * guarda el valor nuevo, que en React es el estado del componente.
 */
export function createFieldTarget(
  getElement: () => HTMLInputElement | HTMLTextAreaElement | null,
  apply: (value: string) => void
): VoiceTarget {
  /** Escribe el valor y devuelve el cursor al sitio donde toca. */
  const escribir = (texto: string, cursor: number) => {
    const elemento = getElement();
    if (!elemento) return;

    apply(texto);

    // React vuelve a pintar el campo y eso mueve el cursor al final: se
    // devuelve a su sitio en cuanto el navegador haya pintado.
    window.requestAnimationFrame(() => {
      try {
        elemento.focus();
        elemento.setSelectionRange(cursor, cursor);
      } catch {
        // Algunos campos no admiten selección (por ejemplo, los de tipo
        // «email»): en ese caso se deja el cursor donde React lo dejo.
      }
    });
  };

  return {
    insertText(text) {
      const elemento = getElement();
      if (!elemento) return;

      const valor = elemento.value;
      const inicio = elemento.selectionStart ?? valor.length;
      const fin = elemento.selectionEnd ?? inicio;
      const cursor = inicio + text.length;

      escribir(valor.slice(0, inicio) + text + valor.slice(fin), cursor);
    },

    newParagraph() {
      const elemento = getElement();
      if (!elemento) return;

      // En un area de texto el salto es un salto de linea; en un campo de
      // una sola linea no cabe, asi que se escribe un espacio.
      const salto = elemento instanceof HTMLTextAreaElement ? '\n' : ' ';
      const valor = elemento.value;
      const inicio = elemento.selectionStart ?? valor.length;
      const fin = elemento.selectionEnd ?? inicio;

      escribir(
        valor.slice(0, inicio) + salto + valor.slice(fin),
        inicio + salto.length
      );
    },

    lineBreak() {
      const elemento = getElement();
      if (!elemento) return;

      const valor = elemento.value;
      const inicio = elemento.selectionStart ?? valor.length;
      const fin = elemento.selectionEnd ?? inicio;
      const salto = elemento instanceof HTMLTextAreaElement ? '\n' : ' ';

      escribir(valor.slice(0, inicio) + salto + valor.slice(fin), inicio + salto.length);
    },

    deleteLastChar() {
      const elemento = getElement();
      if (!elemento) return;

      const valor = elemento.value;
      const inicio = elemento.selectionStart ?? valor.length;
      if (inicio === 0) return;

      escribir(valor.slice(0, inicio - 1) + valor.slice(inicio), inicio - 1);
    },

    deleteLastWord() {
      const elemento = getElement();
      if (!elemento) return;

      const valor = elemento.value;
      const inicio = elemento.selectionStart ?? valor.length;
      if (inicio === 0) return;

      const antes = valor.slice(0, inicio);
      const palabra = /(\S+)\s*$/.exec(antes)?.[1];
      if (!palabra) return;

      const desde = inicio - palabra.length;
      escribir(valor.slice(0, desde) + valor.slice(inicio), desde);
    },

    clear() {
      escribir('', 0);
    },
  };
}
