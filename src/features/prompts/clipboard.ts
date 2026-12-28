/**
 * Copia un texto al portapapeles.
 *
 * La API asincrona del portapapeles es la que funciona en la ventana de la
 * aplicacion. Como respaldo se usa el metodo antiguo, que sigue funcionando en
 * WebView2: el texto se mete en un campo fuera de la pantalla, se selecciona y
 * se copia.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (!text) return false;

  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Sin API asincrona o sin permiso: probamos con el metodo antiguo.
  }

  try {
    const campo = document.createElement('textarea');
    campo.value = text;
    campo.setAttribute('readonly', '');
    campo.style.position = 'fixed';
    campo.style.top = '-1000px';
    campo.style.opacity = '0';
    document.body.appendChild(campo);
    campo.select();

    const copiado = document.execCommand('copy');
    document.body.removeChild(campo);
    return copiado;
  } catch {
    return false;
  }
}
