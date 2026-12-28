import { useEffect, useState } from 'react';

/**
 * A partir de este ancho la interfaz se considera "estrecha": los paneles
 * laterales pasan a ocupar toda la pantalla, los dialogos dejan de ser
 * cajas flotantes y las rejillas se apilan.
 *
 * 720px es el punto en el que la barra lateral de 192px mas el panel de
 * 384px se comen la pantalla. En un movil (360-430px) y en una ventana
 * estrecha de escritorio la situacion es la misma, asi que el criterio es el
 * ancho y no la plataforma.
 */
export const ANCHO_ESTRECHO = 720;

/** A partir de este ancho hay sitio para dos columnas holgadas. */
export const ANCHO_MEDIO = 1024;

/**
 * Ancho actual de la ventana, en pixeles.
 *
 * Devuelve 0 durante el renderizado en el servidor, donde no hay ventana.
 */
export function anchoDeVentana(): number {
  if (typeof window === 'undefined') return 0;
  return window.innerWidth;
}

/**
 * Dice si la ventana es estrecha, y vuelve a calcularlo cuando cambia.
 *
 * A diferencia de `esPantallaEstrecha()` de `platform.ts`, esta version se
 * entera de los cambios de tamano: una ventana que se estrecha tiene que
 * recolocarse sola, sin recargar.
 */
export function useEsPantallaEstrecha(): boolean {
  const [estrecha, setEstrecha] = useState(() => anchoDeVentana() <= ANCHO_ESTRECHO);

  useEffect(() => {
    const alCambiar = () => setEstrecha(anchoDeVentana() <= ANCHO_ESTRECHO);

    window.addEventListener('resize', alCambiar);
    // En un movil, al girar el telefono cambia el ancho y el alto.
    window.addEventListener('orientationchange', alCambiar);

    return () => {
      window.removeEventListener('resize', alCambiar);
      window.removeEventListener('orientationchange', alCambiar);
    };
  }, []);

  return estrecha;
}

/**
 * Ancho actual de la ventana, actualizado cuando cambia.
 *
 * Para los componentes que tienen que elegir entre varias formas de
 * colocarse y no encajan en un simple "estrecho o no".
 */
export function useAnchoVentana(): number {
  const [ancho, setAncho] = useState(anchoDeVentana);

  useEffect(() => {
    const alCambiar = () => setAncho(anchoDeVentana());

    window.addEventListener('resize', alCambiar);
    window.addEventListener('orientationchange', alCambiar);

    return () => {
      window.removeEventListener('resize', alCambiar);
      window.removeEventListener('orientationchange', alCambiar);
    };
  }, []);

  return ancho;
}

/**
 * Si la pantalla es estrecha, el panel se dibuja a pantalla completa.
 *
 * Devuelve las clases de Tailwind para el panel: en una ventana ancha es la
 * columna de siempre; en una estrecha, ocupa todo el ancho y tapa el
 * contenido de detras.
 */
export function clasesDePanelLateral(estrecha: boolean, anchoNormal: string): string {
  if (!estrecha) return `${anchoNormal} shrink-0`;
  return 'absolute inset-0 z-30 w-full';
}
