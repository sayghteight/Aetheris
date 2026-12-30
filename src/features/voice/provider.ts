import { isAndroid } from '../../utils/platform';
import { createWebSpeechProvider } from './webSpeech';
import { NativeSpeechProvider } from './nativeSpeech';
import type { VoiceProvider } from './types';

/**
 * El motor de voz de este dispositivo.
 *
 * En Android es el del sistema (`SpeechRecognizer`), que es el unico que
 * funciona dentro de la aplicacion: el WebView no trae la API de voz. En
 * cualquier otro sitio se usa la del navegador, que solo existe en el
 * Chrome de escritorio (en WebView2 no esta).
 *
 * Anadir otro motor (uno local, por ejemplo) es cambiar esta fabrica: el
 * resto de la aplicacion no cambia.
 */
export function createVoiceProvider(): VoiceProvider {
  if (isAndroid()) {
    return new NativeSpeechProvider();
  }

  return createWebSpeechProvider();
}
