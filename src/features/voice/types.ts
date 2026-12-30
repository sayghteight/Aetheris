/**
 * Dictado por voz: los tipos que comparte el modulo.
 *
 * El modulo esta pensado para que el motor de reconocimiento se pueda
 * cambiar sin tocar los sitios donde se dicta. Hoy solo hay uno —la API de
 * voz del WebView del sistema—, pero el contrato (`VoiceProvider`) es el
 * mismo que usaria un reconocedor nativo o un motor local, de modo que
 * anadirlo despues es cambiar la fabrica y nada mas.
 */

/**
 * Donde se escribe lo que se dicta.
 *
 * Cada sitio que admite voz (el editor del manuscrito, los campos de la
 * linea de tiempo, los de las entradas del universo) implementa este
 * contrato. El modulo de voz no sabe nada de como es cada sitio: solo
 * llama a estos metodos.
 */
export interface VoiceTarget {
  /** Escribe texto plano donde este el cursor. */
  insertText(text: string): void;
  /** Cierra el parrafo actual y abre otro. */
  newParagraph?(): void;
  /** Salta de linea dentro del mismo parrafo. */
  lineBreak?(): void;
  /** Borra el ultimo caracter. */
  deleteLastChar?(): void;
  /** Borra la ultima palabra. */
  deleteLastWord?(): void;
  /** Borra todo lo escrito. */
  clear?(): void;
}

/** Por que se ha parado el dictado. */
export type VoiceErrorKind =
  /** El dispositivo no tiene motor de voz (o el navegador no lo expone). */
  | 'unsupported'
  /** El usuario no ha dado permiso para usar el microfono. */
  | 'permission'
  /** No se ha oido nada en un rato. */
  | 'noSpeech'
  /** El servicio de voz no esta disponible. */
  | 'network'
  /** Ya hay un dictado en marcha. */
  | 'busy'
  /** Cualquier otra cosa. */
  | 'unknown';

/**
 * En que estado esta el permiso del microfono.
 *
 * - `granted`: concedido, se puede dictar.
 * - `prompt`: se puede pedir (es la primera vez, o el usuario lo anulo).
 * - `denied`: el usuario lo rechazo y Android ya no muestra el dialogo:
 *   solo se puede cambiar desde los ajustes de la aplicacion.
 * - `unknown`: todavia no se ha mirado.
 */
export type VoicePermission = 'granted' | 'prompt' | 'denied' | 'unknown';

/** Lo que le cuenta el motor de voz al modulo. */
export interface VoiceProviderHandlers {
  /** El microfono ya esta escuchando. */
  onStart?(): void;
  /** Lo que se esta oyendo todavia (aun puede cambiar). */
  onInterim?(text: string): void;
  /** Un trozo ya definitivo: se escribe en el destino. */
  onFinal?(text: string): void;
  /** Ha ido mal. */
  onError?(error: VoiceErrorKind): void;
  /** Se ha terminado la sesion. */
  onEnd?(): void;
}

/**
 * Un motor de reconocimiento de voz.
 *
 * La fabrica (`createVoiceProvider`) devuelve el que corresponde a este
 * dispositivo. Ningun otro sitio del codigo crea un motor.
 */
export interface VoiceProvider {
  /** Si este motor se puede usar en el dispositivo actual. */
  readonly supported: boolean;
  /**
   * En que estado esta el permiso del microfono.
   *
   * Solo lo implementan los motores que usan el microfono del sistema: el
   * permiso se pide en el momento de usarlo, no al instalar.
   */
  permission?(): Promise<VoicePermission>;
  /** Abre los ajustes del sistema, para cambiar un permiso denegado. */
  openSettings?(): Promise<void>;
  /** Empieza a escuchar. */
  start(handlers: VoiceProviderHandlers, language: string): void;
  /** Deja de escuchar. */
  stop(): void;
}
