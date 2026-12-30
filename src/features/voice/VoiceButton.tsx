import React from 'react';
import { Mic, MicOff } from 'lucide-react';
import { isMobile } from '../../utils/platform';

interface VoiceButtonProps {
  /** Si este dispositivo puede dictar. */
  isSupported: boolean;
  /** Si el microfono esta escuchando. */
  isListening: boolean;
  /** Al pulsar, se empieza o se para. */
  onToggle: () => void;
  /** Lo que se ve al pasar el raton por encima. */
  title: string;
}

/**
 * El boton del microfono.
 *
 * En un movil tiene que poder pulsarse con el dedo, asi que mide lo mismo
 * que los demas botones tactiles de la aplicacion.
 *
 * Si el dispositivo no tiene motor de voz, el boton no aparece: no hay
 * nada que offer al autor.
 */
export const VoiceButton: React.FC<VoiceButtonProps> = ({
  isSupported,
  isListening,
  onToggle,
  title,
}) => {
  if (!isSupported) return null;

  const esMovil = isMobile();

  return (
    <span className="relative inline-flex shrink-0">
      {/* El anillo que late mientras se escucha. */}
      {isListening && (
        <span
          className="pointer-events-none absolute inset-0 animate-ping rounded-lg bg-red-500/40"
          aria-hidden="true"
        />
      )}

      <button
        type="button"
        onClick={onToggle}
        onMouseDown={(e) => e.preventDefault()}
        title={title}
        aria-label={title}
        aria-pressed={isListening}
        className={`${esMovil ? 'h-11 w-11' : 'p-2'} relative flex items-center justify-center rounded-lg transition-all ${
          isListening
            ? 'bg-red-500/20 text-red-400'
            : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-primary)]'
        }`}
      >
        {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
      </button>
    </span>
  );
};

export default VoiceButton;
