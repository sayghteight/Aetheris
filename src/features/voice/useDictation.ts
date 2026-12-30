import { useCallback, useEffect, useRef, useState } from 'react';
import { parseSpeech, type VoiceAction } from './commands';
import { createVoiceProvider } from './provider';
import type { VoiceErrorKind, VoicePermission, VoiceProvider, VoiceTarget } from './types';

/** Como usar el hook. */
export interface UseDictationOptions {
  /** Donde se escribe lo que se dice. */
  target: VoiceTarget | null;
  /** El idioma del dictado: «es-ES» o «en-US». */
  language?: string;
}

/** Lo que devuelve el hook. */
export interface UseDictationResult {
  /** Si este dispositivo puede dictar. */
  isSupported: boolean;
  /** Si el microfono esta escuchando. */
  isListening: boolean;
  /** Lo que se esta oiendo todavia. */
  interimText: string;
  /** Por que se ha parado, si se ha parado. */
  error: VoiceErrorKind | null;
  /** En que estado esta el permiso del microfono. */
  permission: VoicePermission;
  /** Si se esta pidiendo el permiso (se muestra la explicacion). */
  isAskingPermission: boolean;
  /** Empieza a dictar: pide el permiso si hace falta. */
  start: () => void;
  /** Deja de dictar. */
  stop: () => void;
  /** Empieza o deja, segun este escuchando o no. */
  toggle: () => void;
  /** Borra el aviso de error. */
  clearError: () => void;
  /** El usuario acepta: se pide el permiso del sistema. */
  confirmPermission: () => void;
  /** El usuario no acepta por ahora. */
  cancelPermission: () => void;
  /** Abre los ajustes del sistema para cambiar el permiso. */
  openSettings: () => void;
}

/**
 * Dice si hace falta un espacio entre lo que ya esta escrito y lo que
 * viene ahora.
 *
 * Entre dos palabras, si; entre una palabra y un signo, no; entre dos
 * signos, no.
 */
function haceFaltaEspacio(anterior: string, siguiente: string): boolean {
  if (!anterior || !siguiente) return false;
  return /[\p{L}\p{N}]/u.test(anterior) && /[\p{L}\p{N}]/u.test(siguiente);
}

/**
 * El dictado por voz.
 *
 * Escucha, entiende las ordenes y escribe en el destino. Es el unico
 * punto donde se mezcla lo que dice el motor con lo que hay que hacer:
 * el resto del modulo no sabe de React.
 *
 * Del permiso se ocupa tambien: en Android el microfono se pide cuando se
 * va a usar, nunca al instalar, y antes de pedirlo se explica, que es lo
 * que recomienda Android para el microfono.
 */
export function useDictation(options: UseDictationOptions): UseDictationResult {
  const { target, language = 'es-ES' } = options;

  const [isListening, setIsListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [error, setError] = useState<VoiceErrorKind | null>(null);
  const [permission, setPermission] = useState<VoicePermission>('unknown');
  const [isAskingPermission, setIsAskingPermission] = useState(false);

  // El destino y el motor se guardan en referencias para que los manejadores
  // que se crean al empezar el dictado usen siempre los valores de ahora.
  const targetRef = useRef<VoiceTarget | null>(target);
  targetRef.current = target;

  const providerRef = useRef<VoiceProvider | null>(null);
  if (!providerRef.current) {
    providerRef.current = createVoiceProvider();
  }

  /** El ultimo caracter escrito: sirve para poner espacios. */
  const ultimoCaracterRef = useRef('');

  /** Ejecuta una orden sobre el destino. */
  const aplicar = useCallback((accion: VoiceAction) => {
    const destino = targetRef.current;
    if (!destino) return;

    switch (accion.kind) {
      case 'text': {
        const texto = accion.text.trim();
        if (!texto) return;

        const conEspacio = haceFaltaEspacio(ultimoCaracterRef.current, texto[0]);
        destino.insertText(conEspacio ? ` ${texto}` : texto);
        ultimoCaracterRef.current = texto[texto.length - 1];
        break;
      }

      case 'paragraph': {
        destino.newParagraph?.();
        ultimoCaracterRef.current = '';
        break;
      }

      case 'lineBreak': {
        destino.lineBreak?.();
        ultimoCaracterRef.current = '';
        break;
      }

      case 'punctuation': {
        destino.insertText(accion.text);
        ultimoCaracterRef.current = accion.text.trimEnd().slice(-1) || ' ';
        break;
      }

      case 'deleteChar': {
        destino.deleteLastChar?.();
        ultimoCaracterRef.current = '';
        break;
      }

      case 'deleteWord': {
        destino.deleteLastWord?.();
        ultimoCaracterRef.current = '';
        break;
      }

      case 'clear': {
        destino.clear?.();
        ultimoCaracterRef.current = '';
        break;
      }
    }
  }, []);

  /** Pone el microfono a escuchar de verdad. */
  const escuchar = useCallback(() => {
    const provider = providerRef.current;
    if (!provider) return;

    provider.start(
      {
        onStart: () => setIsListening(true),
        onInterim: (texto) => setInterimText(texto),
        onFinal: (texto) => {
          setInterimText('');
          for (const accion of parseSpeech(texto)) {
            aplicar(accion);
          }
        },
        onError: (tipo) => {
          setError(tipo);
          if (tipo === 'permission' || tipo === 'unsupported' || tipo === 'busy') {
            setIsListening(false);
          }
        },
        onEnd: () => setIsListening(false),
      },
      language
    );
  }, [aplicar, language]);

  const start = useCallback(() => {
    const provider = providerRef.current;
    if (!provider) return;

    if (!provider.supported) {
      setError('unsupported');
      return;
    }

    setError(null);
    setInterimText('');
    ultimoCaracterRef.current = '';

    // Los motores que usan el microfono del sistema necesitan su permiso.
    // Se mira antes de nada: si el usuario lo denego, Android no vuelve a
    // mostrar el dialogo y hay que ir a los ajustes.
    if (!provider.permission) {
      escuchar();
      return;
    }

    void provider.permission().then((estado) => {
      setPermission(estado);

      if (estado === 'granted') {
        setIsAskingPermission(false);
        escuchar();
        return;
      }

      // Falta el permiso: se explica antes de pedirlo.
      setIsAskingPermission(true);
    });
  }, [escuchar]);

  const stop = useCallback(() => {
    providerRef.current?.stop();
    setIsListening(false);
    setInterimText('');
  }, []);

  const toggle = useCallback(() => {
    if (isListening) {
      stop();
    } else {
      start();
    }
  }, [isListening, start, stop]);

  const clearError = useCallback(() => setError(null), []);

  /** El autor acepta: se pide el permiso del sistema. */
  const confirmPermission = useCallback(() => {
    setIsAskingPermission(false);

    if (permission === 'denied') {
      // Pedirlo otra vez no serviria de nada: Android ya no muestra el
      // dialogo. Se le lleva a los ajustes.
      void providerRef.current?.openSettings?.();
      return;
    }

    escuchar();
  }, [escuchar, permission]);

  /** El autor no acepta por ahora. */
  const cancelPermission = useCallback(() => setIsAskingPermission(false), []);

  /** Abre los ajustes del sistema para cambiar el permiso. */
  const openSettings = useCallback(() => {
    void providerRef.current?.openSettings?.();
  }, []);

  // Al desmontar el componente, el microfono se cierra: si no, el motor
  // seguiria escuchando en el vacio.
  useEffect(() => {
    const provider = providerRef.current;
    return () => {
      provider?.stop();
    };
  }, []);

  return {
    isSupported: providerRef.current?.supported ?? false,
    isListening,
    interimText,
    error,
    permission,
    isAskingPermission,
    start,
    stop,
    toggle,
    clearError,
    confirmPermission,
    cancelPermission,
    openSettings,
  };
}
