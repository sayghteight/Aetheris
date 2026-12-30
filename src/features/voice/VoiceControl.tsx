import React from 'react';
import { useI18n } from '../../i18n';
import { VoiceButton } from './VoiceButton';
import { VoiceOverlay } from './VoiceOverlay';
import { useDictation } from './useDictation';
import type { VoiceTarget } from './types';

interface VoiceControlProps {
  /** Donde se escribe lo que se dicta. */
  target: VoiceTarget | null;
}

/**
 * El control completo del dictado: el boton del microfono y el panel.
 *
 * Quien lo usa solo dice donde se escribe lo que se dicta; de los permisos,
 * del panel y del motor se ocupa aqui.
 */
export const VoiceControl: React.FC<VoiceControlProps> = ({ target }) => {
  const { t, language } = useI18n();

  const voz = useDictation({
    target,
    language: language === 'en' ? 'en-US' : 'es-ES',
  });

  return (
    <>
      <VoiceButton
        isSupported={voz.isSupported}
        isListening={voz.isListening}
        onToggle={voz.toggle}
        title={t('voice.start')}
      />

      <VoiceOverlay
        isListening={voz.isListening}
        interimText={voz.interimText}
        error={voz.error}
        isAskingPermission={voz.isAskingPermission}
        permission={voz.permission}
        onStop={voz.stop}
        onDismissError={voz.clearError}
        onConfirmPermission={voz.confirmPermission}
        onCancelPermission={voz.cancelPermission}
        onOpenSettings={voz.openSettings}
      />
    </>
  );
};

export default VoiceControl;
