import React, { useEffect, useRef, useState } from 'react';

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

export const Popover: React.FC<PopoverProps> = ({
  trigger,
  buttonClassName = '',
  children,
  align = 'left',
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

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
          className={`absolute z-40 mt-1.5 min-w-[200px] rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-elevated)] p-1.5 shadow-xl ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
};
