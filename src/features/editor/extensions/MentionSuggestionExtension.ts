import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';

/** Estado del desplegable de menciones. */
export interface MentionSuggestionState {
  /** El desplegable esta abierto. */
  active: boolean;
  /** Posicion del "@" en el documento. */
  from: number;
  /** Posicion del cursor (fin de la consulta). */
  to: number;
  /** Lo escrito despues del "@". */
  query: string;
  /** Coordenadas del cursor en la pantalla, para colocar el desplegable. */
  coords: { left: number; top: number; bottom: number };
}

export interface MentionSuggestionOptions {
  /** Avisa al frontend del estado del desplegable. */
  onStateChange: (state: MentionSuggestionState) => void;
  /** Devuelve true si la tecla se ha consumido (flechas, Enter, Tab, Escape). */
  onKeyDown: (event: KeyboardEvent) => boolean;
  /**
   * Dice si lo escrito sigue encajando con alguna entidad.
   *
   * La consulta puede llevar espacios —"La Sombra"—, asi que el desplegable
   * no se cierra por un espacio sino cuando ya no hay nada que ofrecer.
   */
  hasMatches: (query: string) => boolean;
}

interface MentionMeta {
  type: 'start' | 'exit';
  from?: number;
}

export const mentionSuggestionPluginKey = new PluginKey('mentionSuggestion');

const EMPTY_STATE: MentionSuggestionState = {
  active: false,
  from: 0,
  to: 0,
  query: '',
  coords: { left: 0, top: 0, bottom: 0 },
};

/**
 * Desplegable de menciones del editor.
 *
 * Se abre al escribir "@" al principio de una palabra y se cierra en cuanto
 * la consulta lleva un espacio o el cursor se va de rango. Solo se encarga de
 * saber que hay una mencion a punto de escribirse y de pasarle al frontend
 * las teclas: la lista y la insercion las lleva el componente de React.
 */
export const MentionSuggestionExtension = Extension.create<MentionSuggestionOptions>({
  name: 'mentionSuggestion',

  addOptions() {
    return {
      onStateChange: () => {},
      onKeyDown: () => false,
      hasMatches: () => false,
    };
  },

  addProseMirrorPlugins() {
    const options = this.options;

    return [
      new Plugin({
        key: mentionSuggestionPluginKey,
        state: {
          init: () => EMPTY_STATE,

          apply: (tr, value, _oldState, newState) => {
            const meta = tr.getMeta(mentionSuggestionPluginKey) as MentionMeta | undefined;

            if (meta?.type === 'exit') {
              return { ...EMPTY_STATE };
            }

            if (meta?.type === 'start' && typeof meta.from === 'number') {
              return {
                ...EMPTY_STATE,
                active: true,
                from: meta.from,
                to: newState.selection.head,
              };
            }

            if (!value.active) return value;

            const head = newState.selection.head;

            // El cursor ha vuelto antes de la "@": el desplegable se cierra.
            if (head < value.from) {
              return { ...EMPTY_STATE };
            }

            const text = newState.doc.textBetween(value.from, head, '\n', '\ufffc');

            if (!text.startsWith('@')) {
              return { ...EMPTY_STATE };
            }

            const consulta = text.slice(1);

            // La consulta puede llevar espacios ("La Sombra"): el desplegable
            // se cierra cuando ya no encaja con nada, no por un espacio.
            if (/\s/.test(consulta) && !options.hasMatches(consulta)) {
              return { ...EMPTY_STATE };
            }

            return { ...value, to: head, query: consulta };
          },
        },

        props: {
          handleTextInput: (view, from, _to, text) => {
            if (text !== '@') return false;

            // La "@" solo cuenta cuando empieza una palabra.
            const $from = view.state.doc.resolve(from);
            const before =
              $from.parentOffset > 0
                ? $from.parent.textBetween($from.parentOffset - 1, $from.parentOffset)
                : '';

            if (before && /[\p{L}\p{N}]/u.test(before)) return false;

            view.dispatch(
              view.state.tr.setMeta(mentionSuggestionPluginKey, { type: 'start', from })
            );

            // Se devuelve false para que el "@" se inserte con normalidad.
            return false;
          },

          handleKeyDown: (view, event) => {
            const state = mentionSuggestionPluginKey.getState(view.state);
            if (!state?.active) return false;
            return options.onKeyDown(event);
          },
        },

        view: () => ({
          update: (view, prevState) => {
            const state = mentionSuggestionPluginKey.getState(view.state);
            const previous = mentionSuggestionPluginKey.getState(prevState);

            if (!state) return;

            const unchanged =
              previous &&
              previous.active === state.active &&
              previous.from === state.from &&
              previous.to === state.to &&
              previous.query === state.query;

            if (unchanged) return;

            let coords = EMPTY_STATE.coords;

            if (state.active) {
              try {
                const caret = view.coordsAtPos(state.to);
                coords = { left: caret.left, top: caret.top, bottom: caret.bottom };
              } catch {
                coords = EMPTY_STATE.coords;
              }
            }

            options.onStateChange({ ...state, coords });
          },
        }),
      }),
    ];
  },
});

export default MentionSuggestionExtension;
