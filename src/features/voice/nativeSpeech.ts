import { Channel, invoke } from '@tauri-apps/api/core';
import type { VoiceErrorKind, VoicePermission, VoiceProvider, VoiceProviderHandlers } from './types';

/**
 * El motor de voz nativo de Android.
 *
 * El WebView del sistema no trae la API de voz (Chromium la desactiva para
 * los WebView), asi que el reconocimiento se hace con el motor del sistema
 * de Android: una clase de Kotlin que usa `SpeechRecognizer` y devuelve lo
 * que oye. Aqui solo se habla con ella: se abre un canal, se pide empezar y
 * se van leyendo los trozos que llegan.
 */

/** Lo que manda el plugin de Android. */
interface NativeSpeechMessage {
  /** Que clase de aviso es. */
  type: 'started' | 'interim' | 'final' | 'stopped' | 'error';
  /** El texto, cuando lo hay. */
  text?: string;
  /** El tipo de error, cuando es un error. */
  kind?: string;
}

/** Traduce el tipo de error del plugin al del modulo. */
function traducirError(kind?: string): VoiceErrorKind {
  switch (kind) {
    case 'permission':
      return 'permission';
    case 'network':
      return 'network';
    case 'busy':
      return 'busy';
    case 'unsupported':
      return 'unsupported';
    default:
      return 'unknown';
  }
}

/**
 * En que estado esta el permiso del microfono.
 *
 * En Android lo dice el propio sistema: `granted` (concedido), `prompt`
 * (se puede pedir) o `denied` (rechazado, y Android ya no mostraria el
 * dialogo).
 */
export async function permisoDelMicrofono(): Promise<VoicePermission> {
  try {
    const estado = await invoke<string>('speech_status');
    if (estado === 'granted' || estado === 'denied' || estado === 'prompt') {
      return estado;
    }
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

/**
 * Abre los ajustes de la aplicacion en Android.
 *
 * Es la salida cuando el microfono esta denegado: Android deja de mostrar
 * el dialogo y solo se puede cambiar desde los ajustes.
 */
export async function abrirAjustes(): Promise<void> {
  try {
    await invoke('speech_open_settings');
  } catch {
    // Si no se pueden abrir, no hay nada mas que hacer.
  }
}

/** El motor de voz del sistema de Android. */
export class NativeSpeechProvider implements VoiceProvider {
  private handlers: VoiceProviderHandlers = {};
  private running = false;
  /** Si el microfono lo tiene este motor y no otro. */
  private active = false;

  /** El motor del sistema solo existe en Android. */
  get supported(): boolean {
    return true;
  }

  /** En que estado esta el permiso del microfono. */
  async permission(): Promise<VoicePermission> {
    return permisoDelMicrofono();
  }

  /** Abre los ajustes de la aplicacion. */
  async openSettings(): Promise<void> {
    return abrirAjustes();
  }

  start(handlers: VoiceProviderHandlers, language: string): void {
    this.handlers = handlers;
    this.running = true;

    const channel = new Channel<NativeSpeechMessage>();
    channel.onmessage = (message) => this.recibir(message);

    invoke('speech_start', { language, channel })
      .then(() => {
        // Si se pidio parar antes de que llegara la respuesta, el microfono
        // se suelta ahora.
        if (!this.running) {
          invoke('speech_stop').catch(() => {});
          return;
        }
        this.active = true;
      })
      .catch((error) => {
        this.running = false;
        this.handlers.onError?.(this.clasificarError(error));
      });
  }

  stop(): void {
    this.running = false;

    // El microfono es uno solo para toda la aplicacion: solo se suelta si
    // lo tiene este motor. Asi, un boton que se desmonta no corta el
    // dictado de otro.
    if (!this.active) return;
    this.active = false;

    invoke('speech_stop').catch(() => {
      // Si el motor ya estaba parado, no hay nada que avisar.
    });
  }

  /** Lo que llega del plugin de Android. */
  private recibir(message: NativeSpeechMessage): void {
    if (!this.running && message.type !== 'stopped') return;

    switch (message.type) {
      case 'started':
        this.handlers.onStart?.();
        break;
      case 'interim':
        this.handlers.onInterim?.(message.text ?? '');
        break;
      case 'final':
        this.handlers.onFinal?.(message.text ?? '');
        break;
      case 'stopped':
        this.handlers.onEnd?.();
        break;
      case 'error':
        this.handlers.onError?.(traducirError(message.kind));
        break;
    }
  }

  /** Un fallo al empezar: si el microfono esta ocupado, se dice. */
  private clasificarError(error: unknown): VoiceErrorKind {
    const texto = typeof error === 'string' ? error : String(error);
    if (/marcha|busy/i.test(texto)) return 'busy';
    if (/micrófono|microfono|permiso/i.test(texto)) return 'permission';
    if (/motor de voz/i.test(texto)) return 'unsupported';
    return 'unknown';
  }
}
