import { Mark } from '@tiptap/core';

/**
 * Enlace a una cosa del universo.
 *
 * A diferencia de la mencion con "@", esta marca no cambia el texto: el
 * nombre se queda tal y como lo ha escrito el autor y solo se marca como
 * enlace. Asi el texto es normal y editable, y se puede quitar el enlace
 * seleccionando las palabras.
 *
 * En el HTML se guarda como `<span data-entity-link ...>`: es lo que leen
 * tanto el editor como el conversor del backend.
 */
export const EntityLink = Mark.create({
  name: 'entityLink',

  // Escribir justo despues del enlace no lo extiende: el texto nuevo es del
  // autor, no de la entidad.
  inclusive: false,

  addAttributes() {
    return {
      /** Id de la entrada del universo. */
      id: { default: null },
      /** Nombre canonico de la entrada. */
      name: { default: null },
      /** Tipo de la entrada: character, location, item... */
      type: { default: null },
      /** La columna del dato o el titulo del hito, si el enlace viene de un bloque. */
      label: { default: null },
      /** De donde sale el texto enlazado. */
      source: { default: null },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'span[data-entity-link]',
        getAttrs: (element) => {
          const el = element as HTMLElement;
          return {
            id: el.getAttribute('data-id'),
            name: el.getAttribute('data-name'),
            type: el.getAttribute('data-type'),
            label: el.getAttribute('data-label'),
            source: el.getAttribute('data-source'),
          };
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'span',
      {
        'data-entity-link': '',
        'data-id': HTMLAttributes.id,
        'data-name': HTMLAttributes.name,
        'data-type': HTMLAttributes.type,
        'data-label': HTMLAttributes.label,
        'data-source': HTMLAttributes.source,
        class: 'entity-link',
      },
      0,
    ];
  },
});

export default EntityLink;
