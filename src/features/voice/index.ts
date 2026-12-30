/**
 * El dictado por voz.
 *
 * Un solo sitio del que sale todo lo que tiene que ver con la voz: el
 * motor que escucha, los comandos que se pueden decir, los destinos donde
 * se escribe y los dos pedazos de interfaz (el boton y el panel).
 */
export { useDictation, type UseDictationOptions, type UseDictationResult } from './useDictation';
export { VoiceButton } from './VoiceButton';
export { VoiceControl } from './VoiceControl';
export { VoiceOverlay } from './VoiceOverlay';
export { createEditorTarget, createFieldTarget } from './targets';
export { createVoiceProvider } from './provider';
export { parseSpeech, voiceCommandHints, type VoiceAction } from './commands';
export type { VoiceErrorKind, VoicePermission, VoiceProvider, VoiceTarget } from './types';
