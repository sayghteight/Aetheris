import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import type { Mark, Node as ProseMirrorNode } from '@tiptap/pm/model';
import { foldText, lookupMention, type MentionIndex, type MentionTarget } from './mentionIndex';

export const autoMentionPluginKey = new PluginKey('autoMention');

export interface AutoMentionOptions {
  /** El indice de menciones vigente, o null si no hay universo cargado. */
  getIndex: () => MentionIndex | null;
  /** Si la deteccion esta activa. */
  enabled: () => boolean;
  /** Se pulsa un enlace de entidad. */
  onOpenEntity?: (entryId: string, target: MentionTarget) => void;
  /** El raton pasa por encima de un enlace de entidad, o lo deja. */
  onHoverEntity?: (target: MentionTarget | null, rect: DOMRect | null) => void;
}

/** Una coincidencia entre el texto escrito y algo del universo. */
interface Coincidencia {
  from: number;
  to: number;
  target: MentionTarget;
}

/**
 * Marca los nombres del universo que aparecen en el texto.
 *
 * La deteccion es en vivo: cuando el autor termina una palabra que es el
 * nombre de algo del universo —un personaje, un lugar, un objeto, el valor de
 * un dato de su ficha—, esa palabra queda enlazada. El texto no se cambia:
 * solo se marca, y al pulsarlo se abre la ficha en el Lore Master.
 *
 * La palabra tiene que estar terminada para que se marque. Si el cursor esta
 * justo detras, el nombre todavia puede estar growing ("Ana" puede ser
 * "Anastasio"), asi que se espera a que el autor lo deje.
 */
export const AutoMention = Extension.create<AutoMentionOptions>({
  name: 'autoMention',

  addOptions() {
    return {
      getIndex: () => null,
      enabled: () => true,
      onOpenEntity: undefined,
      onHoverEntity: undefined,
    };
  },

  addProseMirrorPlugins() {
    const options = this.options;

    return [
      new Plugin({
        key: autoMentionPluginKey,

        appendTransaction(transactions, _oldState, newState) {
          // Las transacciones que aplica esta misma extension no se vuelven
          // a revisar, o el editor entraria en un bucle.
          if (transactions.some((tr) => tr.getMeta('autoMention'))) return null;
          if (!options.enabled()) return null;
          if (!transactions.some((tr) => tr.docChanged)) return null;

          const index = options.getIndex();
          if (!index || !index.pattern) return null;

          const markType = newState.schema.marks.entityLink;
          if (!markType) return null;

          const rango = rangoAfectado(transactions, newState);
          const coincidencias = buscarMenciones(
            index,
            newState.doc,
            rango,
            newState.selection.head
          );

          if (coincidencias.length === 0) return null;

          const tr = newState.tr;
          for (const coincidencia of coincidencias) {
            tr.addMark(
              coincidencia.from,
              coincidencia.to,
              markType.create({
                id: coincidencia.target.entryId,
                name: coincidencia.target.entryName,
                type: coincidencia.target.entryType,
                label: coincidencia.target.label ?? null,
                source: coincidencia.target.source,
              })
            );
          }

          tr.setMeta('autoMention', true);
          return tr;
        },

        props: {
          handleClick(view, pos) {
            const marca = marcaEn(view.state.doc, pos, 'entityLink');
            if (!marca) return false;

            const index = options.getIndex();
            const nombre = marca.attrs.name ?? '';
            const target =
              (index && nombre ? lookupMention(index, nombre) : null) ??
              objetivoDesdeMarca(marca);

            if (marca.attrs.id) {
              options.onOpenEntity?.(marca.attrs.id, target);
            }

            return false;
          },

          handleDOMEvents: {
            mouseover(_view, event) {
              const elemento = (event.target as HTMLElement | null)?.closest?.(
                '[data-entity-link]'
              ) as HTMLElement | null;

              if (!elemento) {
                options.onHoverEntity?.(null, null);
                return false;
              }

              const index = options.getIndex();
              const nombre = elemento.getAttribute('data-name') || '';
              const target = index
                ? lookupMention(index, nombre)
                : null;

              const id = elemento.getAttribute('data-id') || '';
              const resolved = target ?? {
                entryId: id,
                entryName: nombre,
                entryType: elemento.getAttribute('data-type') || 'other',
                text: nombre,
                source: 'name' as const,
                label: elemento.getAttribute('data-label') || undefined,
              };

              options.onHoverEntity?.(resolved, elemento.getBoundingClientRect());
              return false;
            },

            mouseleave(_view, _event) {
              options.onHoverEntity?.(null, null);
              return false;
            },
          },
        },
      }),
    ];
  },
});

/**
 * El rango de texto que hay que revisar.
 *
 * Se toma el bloque donde esta el cursor y se amplia con lo que hayan
 * cambiado las transacciones, para no revisar la escena entera en cada
 * pulsacion de teclado.
 */
function rangoAfectado(
  transactions: readonly import('@tiptap/pm/state').Transaction[],
  state: import('@tiptap/pm/state').EditorState
): { from: number; to: number } {
  let from = state.selection.from;
  let to = state.selection.to;

  for (const tr of transactions) {
    if (!tr.docChanged) continue;
    tr.mapping.maps.forEach((map) => {
      map.forEach((oldFrom, oldTo) => {
        from = Math.min(from, oldFrom);
        to = Math.max(to, oldTo);
      });
    });
  }

  from = Math.max(0, Math.min(from, state.doc.content.size));
  to = Math.max(0, Math.min(to, state.doc.content.size));

  const inicio = state.doc.resolve(from);
  const fin = state.doc.resolve(to);
  const profundidad = Math.min(inicio.depth, fin.depth);

  return {
    from: inicio.start(profundidad),
    to: fin.end(profundidad),
  };
}

/**
 * Busca los nombres del universo dentro del texto del rango.
 *
 * Solo se mira el texto de verdad: lo que ya esta enlazado se deja como
 * esta, y las menciones antiguas (que son nodos, no texto) tampoco se tocan.
 */
function buscarMenciones(
  index: MentionIndex,
  doc: ProseMirrorNode,
  rango: { from: number; to: number },
  cursor: number
): Coincidencia[] {
  const coincidencias: Coincidencia[] = [];
  const patron = index.pattern;
  if (!patron) return coincidencias;

  doc.nodesBetween(rango.from, rango.to, (node, pos) => {
    if (!node.isText || !node.text) return true;
    if (node.marks.some((marca) => marca.type.name === 'entityLink')) return false;

    const texto = node.text;
    const plegado = foldText(texto);

    patron.lastIndex = 0;
    let encontrado = patron.exec(plegado);

    while (encontrado !== null) {
      const desde = pos + encontrado.index;
      const hasta = desde + encontrado[0].length;

      // La palabra puede no estar terminada todavia: si el cursor esta justo
      // detras, se espera a que el autor la deje.
      if (hasta !== cursor) {
        const target = lookupMention(index, encontrado[0]);
        if (target) {
          coincidencias.push({ from: desde, to: hasta, target });
        }
      }

      encontrado = patron.exec(plegado);
    }

    return true;
  });

  return coincidencias;
}

/** La marca de un tipo que hay en una posicion del documento. */
function marcaEn(
  doc: ProseMirrorNode,
  pos: number,
  tipo: string
): Mark | null {
  const resuelto = doc.resolve(Math.max(0, Math.min(pos, doc.content.size)));

  const despues = resuelto.nodeAfter?.marks || [];
  const encontrada = despues.find((marca) => marca.type.name === tipo);
  if (encontrada) return encontrada;

  const antes = resuelto.marks();
  return antes.find((marca) => marca.type.name === tipo) ?? null;
}

/** El objetivo de una mencion cuando el indice no sabe de ella. */
function objetivoDesdeMarca(marca: Mark): MentionTarget {
  return {
    entryId: marca.attrs.id ?? '',
    entryName: marca.attrs.name ?? '',
    entryType: marca.attrs.type ?? 'other',
    text: marca.attrs.name ?? '',
    source: (marca.attrs.source ?? 'name') as MentionTarget['source'],
    label: marca.attrs.label ?? undefined,
  };
}

export default AutoMention;
