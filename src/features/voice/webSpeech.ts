import type { VoiceProvider, VoiceProviderHandlers } from './types';

/**
 * El motor de voz del WebView del sistema.
 *
 * Los navegadores de Android (y el Chrome del escritorio) traen la API de
 * voz del WebView: `SpeechRecognition`, con `webkit` delante en los motores
 * que laarten todavia. La usa el WebView de Aetheria en Android, asi que
 * no hace falta ningun componente nativo ni ninguna dependencia nueva.
 *
 * En el escritorio la API no esta disponible dentro de WebView2, de modo
 * que el motor se declara como no disponible y el boton del microfono no se
 * muestra. Cuando se quiera, se anade un motor mas en la fabrica
 * (`createVoiceProvider`) y el resto de la aplicacion no cambia.
 */

/** Los errores que puede dar la API de voz. */
const NO_SPEECH = 'no-speech';

/** Espera antes de volver a abrir la sesion cuando el navegador la cierra. */
const RESTART_DELAY_MS = 250;

/** Cuantas veces se puede reabrir la sesion seguidos sin oir nada. */
const MAX_RESTARTS = 8;

/** Como es la API de voz, que todavia no esta en los tipos de TypeScript. */
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: { transcript: string };
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

/** Busca el constructor de la API de voz, con prefijo o sin el. */
function getConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * Traduce los errores de la API de voz a los del modulo.
 *
 * Un error que no se lista devuelve `null`: no es un fallo que haya que
 * teachingle al autor, es ruido del navegador.
 */
function translateError(error: string): 'permission' | 'noSpeech' | 'network' | 'unsupported' | null {
  switch (error) {
    case 'not-allowed':
    case 'service-not-allowed':
    case 'audio-capture':
      return 'permission';
    case NO_SPEECH:
      return 'noSpeech';
    case 'network':
      return 'network';
    case 'language-not-supported':
      return 'unsupported';
    default:
      return null;
  }
}

/** El motor de voz del WebView. */
class WebSpeechProvider {
  private recognition: SpeechRecognitionLike | null = null;
  private handlers: VoiceProviderHandlers = {};
  private language = 'es-ES';
  private running = false;
  private restartTimer: number | null = null;
  private restarts = 0;

  get supported(): boolean {
    return getConstructor() !== null;
  }

  start(handlers: VoiceProviderHandlers, language: string): void {
    this.handlers = handlers;
    this.language = language;
    this.running = true;
    this.restarts = 0;
    this.openSession();
  }

  stop(): void {
    this.running = false;

    if (this.restartTimer !== null) {
      window.clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }

    if (this.recognition) {
      try {
        this.recognition.abort();
      } catch {
        // Si la sesion ya estaba cerrada, no hay nada que hacer.
      }
      this.recognition = null;
    }
  }

  /** Abre una sesion de reconocimiento. */
  private openSession(): void {
    const Constructor = getConstructor();
    if (!Constructor) {
      this.running = false;
      this.handlers.onError?.('unsupported');
      return;
    }

    const recognition = new Constructor();
    recognition.lang = this.language;
    // Continuo para que una frase larga no se corte: el navegador entrega
    // los resultados a medida que los reconoce.
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      this.handlers.onStart?.();
    };

    recognition.onresult = (event) => {
      this.restarts = 0;

      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result?.[0]?.transcript ?? '';
        if (!text) continue;

        if (result.isFinal) {
          this.handlers.onFinal?.(text);
        } else {
          interim += text;
        }
      }

      if (interim) this.handlers.onInterim?.(interim);
    };

    recognition.onerror = (event) => {
      const kind = translateError(event.error);
      if (!kind) return;

      // Un silencio no es un fallo: la sesion se vuelve a abrir sola.
      if (kind === 'noSpeech') return;

      if (kind === 'permission' || kind === 'unsupported') {
        this.running = false;
        if (this.recognition) {
          try {
            this.recognition.abort();
          } catch {
            // Nada que hacer.
          }
          this.recognition = null;
        }
      }

      this.handlers.onError?.(kind);
    };

    recognition.onend = () => {
      // El navegador cierra la sesion por su cuenta (tras un silencio largo,
      // por ejemplo). Si el autor sigue dictando, se vuelve a abrir.
      if (!this.running) {
        this.handlers.onEnd?.();
        return;
      }

      this.restarts += 1;
      if (this.restarts > MAX_RESTARTS) {
        this.stop();
        this.handlers.onError?.('unknown');
        return;
      }

      this.restartTimer = window.setTimeout(() => {
        this.restartTimer = null;
        this.openSession();
      }, RESTART_DELAY_MS);
    };

    try {
      recognition.start();
    } catch {
      // El navegador se niega a abrir una segunda sesion: hay otro dictado
      // en marcha.
      this.running = false;
      this.handlers.onError?.('busy');
      return;
    }

    this.recognition = recognition;
  }
}

/** El motor que corresponde a este dispositivo. */
export function createWebSpeechProvider(): VoiceProvider {
  return new WebSpeechProvider();
}
