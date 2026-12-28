import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * Menu desplegable que se cierra al hacer click fuera o al pulsar Escape.
 */
interface PopoverProps {
  /** Contenido del boton que abre el menu. */
  trigger: React.ReactNode;
  /** Clase del boton. */
  buttonClassName?: string;
  /** Contenido del menu. Recibe la funcion para cerrarlo. */
  children: (close: () => void) => React.ReactNode;
  /** Alineacion del panel respecto al boton. */
  align?: 'left' | 'right';
}

/** Margen que se deja entre el menu y el borde de la pantalla, en pixeles. */
const MARGEN = 12;

/**
 * La caja que recorta lo que hay dentro.
 *
 * Es el contenedor con desplazamiento mas cercano (el panel donde se
 * desplaza el tablero) o, si no hay ninguno, la ventana. Un menu que se
 * sale de ahi queda cortado y su contenido es inalcanzable, asi que el alto
 * se mide contra esta caja.
 */
function cajaQueRecorta(elemento: HTMLElement): { top: number; bottom: number } {
  let padre = elemento.parentElement;

  while (padre && padre !== document.body) {
    const estilo = getComputedStyle(padre);
    if (['auto', 'scroll', 'hidden'].includes(estilo.overflowY)) {
      const r = padre.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom };
    }
    padre = padre.parentElement;
  }

  return { top: 0, bottom: window.innerHeight };
}

export const Popover: React.FC<PopoverProps> = ({
  trigger,
  buttonClassName = '',
  children,
  align = 'left',
}) => {
  const [open, setOpen] = useState(false);
  // Lado del boton al que se engancha el menu. Solo cambia si el menu no cabe.
  const [alineado, setAlineado] = useState<'left' | 'right'>(align);
  // Alto maximo del menu, cuando no cabe entero en la pantalla.
  const [altoMax, setAltoMax] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  /**
   * El menu tiene que caber en la pantalla.
   *
   * En una ventana ancha el menu cabe de sobra y no se mueve nunca: solo
   * cuando se sale por el borde (un movil, o un boton pegado al borde)
   * se engancha al otro lado del boton. Lo mismo en vertical: si no cabe
   * debajo, se limita al alto que queda y se desplaza por dentro.
   */
  useLayoutEffect(() => {
    if (!open) {
      setAlineado(align);
      setAltoMax(null);
      return;
    }

    const ajustar = () => {
      const contenedor = containerRef.current;
      const panel = panelRef.current;
      if (!contenedor || !panel) return;

      const ancho = document.documentElement.clientWidth;
      const delBoton = contenedor.getBoundingClientRect();
      const delMenu = panel.getBoundingClientRect();

      if (align === 'left') {
        // El menu arranca en el borde izquierdo del boton.
        setAlineado(delBoton.left + delMenu.width > ancho - MARGEN ? 'right' : 'left');
      } else {
        // El menu termina en el borde derecho del boton.
        setAlineado(delBoton.right - delMenu.width < MARGEN ? 'left' : 'right');
      }

      // El menu no puede salirse de la caja que lo recorta (el panel donde
      // se desplaza el tablero, o la ventana). Por eso el alto maximo se
      // mide contra esa caja y no contra la pantalla entera.
      const recorta = cajaQueRecorta(contenedor);
      const abajo = recorta.bottom - delBoton.bottom - MARGEN;

      setAltoMax(
        delMenu.height > abajo ? Math.max(80, Math.round(abajo)) : null
      );
    };

    ajustar();
    window.addEventListener('resize', ajustar);
    return () => window.removeEventListener('resize', ajustar);
  }, [open, align]);

  return (
    <div className="relative shrink-0" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={buttonClassName}
      >
        {trigger}
      </button>

      {open && (
        <div
          ref={panelRef}
          style={altoMax === null ? undefined : { maxHeight: altoMax }}
          className={`absolute z-40 mt-1.5 overflow-y-auto rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-elevated)] p-1.5 shadow-xl ${
            alineado === 'right' ? 'right-0' : 'left-0'
          } min-w-[200px] max-w-[calc(100vw-1.5rem)]`}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
};
