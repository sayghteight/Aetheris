/**
 * Donde esta corriendo la aplicacion.
 *
 * Aetheria corre en el escritorio (Tauri sobre WebView2, WebKitGTK o
 * WKWebView) y en Android (Tauri sobre el WebView del sistema). No hay
 * ninguna otra plataforma, asi que mirar el user agent basta: en Android el
 * WebView siempre lleva "Android" en su user agent.
 */

/**
 * Dice si la aplicacion corre en Android.
 *
 * Sirve para las cosas que en un movil no existen o no funcionan: el menu
 * de la ventana, el explorador de archivos, el corrector del sistema.
 */
export function isAndroid(): boolean {
  return /android/i.test(navigator.userAgent);
}

/**
 * Dice si la aplicacion corre en un dispositivo movil.
 *
 * De momento solo hay Android, pero la funcion deja el sitio preparado para
 * que anadir iOS sea cambiar una linea.
 */
export function isMobile(): boolean {
  return isAndroid();
}

/**
 * Dice si la aplicacion corre en el escritorio.
 *
 * Lo contrario de {@link isMobile}, para cuando se lee mejor asi.
 */
export function isDesktop(): boolean {
  return !isMobile();
}

/**
 * Una ventana de 720px de ancho, o menos, se considera estrecha.
 *
 * Sirve para cosas que dependen del ancho y no de la plataforma: en una
 * ventana estrecha del escritorio tambien conviene el menu plegable.
 */
export function esPantallaEstrecha(): boolean {
  return window.innerWidth <= 720;
}

/**
 * Si se puede usar el dedo para arrastrar y soltar.
 *
 * En un movil el arrastre es con el dedo, y el navegador lo interpreta como
 * un desplazamiento de la pagina si el elemento no lo impide.
 */
export function esPantallaTactil(): boolean {
  return isMobile() || window.matchMedia('(pointer: coarse)').matches;
}
