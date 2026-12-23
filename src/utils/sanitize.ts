import DOMPurify from 'dompurify';

/**
 * Sanitizes HTML coming from the project database before it reaches the DOM.
 *
 * The content of scenes, universe entries and lore entries is HTML written by
 * the author. A project file can come from someone else, so the markup is
 * treated as untrusted before rendering it.
 *
 * The allowlist keeps what the editor and the markdown renderer produce:
 * - the tags of the TipTap editor (paragraphs, headings, lists, quotes, code,
 *   links and the mentions, whose `data-*` attributes are needed to identify
 *   the character that is mentioned),
 * - `<img>` with its `src` and `alt` for the image blocks,
 * - `<mark>`, which the backend search uses to highlight the matches.
 *
 * The protocols of the URI attributes are the ones of DOMPurify plus `blob:`,
 * which is the scheme of the URLs that the image blocks create for the
 * assets of the project. `javascript:` and `data:` in a link stay blocked.
 */

/**
 * CSS declarations that survive the sanitization.
 *
 * The only inline style the editor writes is the alignment of a paragraph or
 * a heading, from the `TextAlign` extension. DOMPurify does not look inside
 * the `style` attribute: once the attribute is allowed, its value goes into
 * the DOM untouched. Allowing it as it is would let a project file place a
 * full-window overlay (`position: fixed`) on top of the application, so only
 * the declarations below are kept and the rest of the attribute is dropped.
 */
const DECLARACIONES_PERMITIDAS: Record<string, RegExp> = {
  'text-align': /^(left|center|right|justify)$/i,
};

function limpiarEstilos(node: Element): void {
  const estilo = node.getAttribute('style');
  if (!estilo) return;

  const conservadas: string[] = [];
  for (const declaracion of estilo.split(';')) {
    const separador = declaracion.indexOf(':');
    if (separador === -1) continue;

    const propiedad = declaracion.slice(0, separador).trim().toLowerCase();
    const valor = declaracion.slice(separador + 1).trim();
    const regla = DECLARACIONES_PERMITIDAS[propiedad];
    if (regla && regla.test(valor)) {
      conservadas.push(`${propiedad}: ${valor}`);
    }
  }

  if (conservadas.length > 0) {
    node.setAttribute('style', conservadas.join('; '));
  } else {
    node.removeAttribute('style');
  }
}

export function sanitizeHtml(html: string): string {
  if (!html) return '';

  // Se pide el fragmento y no la cadena para poder limpiar el atributo
  // `style` sobre el DOM ya saneado: DOMPurify no mira dentro de ese
  // atributo y en la version 3.5 ya no admite hooks por llamada.
  const fragment = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ['p','br','strong','em','u','s','h1','h2','h3','h4','blockquote','ul','ol','li','code','pre','a','span','mark','img','table','thead','tbody','tr','td','th','hr','del'],
    ALLOWED_ATTR: ['href','src','alt','title','class','style','data-character-mention','data-id','data-name','data-type','colspan','rowspan'],
    ALLOW_DATA_ATTR: true,
    FORBID_TAGS: ['script','style','iframe','object','embed','form','input'],
    FORBID_ATTR: ['onerror','onload','onclick','onmouseover','formaction'],
    ALLOWED_URI_REGEXP: /^(?:(?:(?:f|ht)tps?|mailto|tel|callto|sms|cid|xmpp|matrix|blob):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
    RETURN_DOM_FRAGMENT: true,
  });

  if (!fragment) return '';

  fragment.querySelectorAll('[style]').forEach((nodo) => limpiarEstilos(nodo));

  const contenedor = document.createElement('div');
  contenedor.appendChild(fragment);
  return contenedor.innerHTML;
}
