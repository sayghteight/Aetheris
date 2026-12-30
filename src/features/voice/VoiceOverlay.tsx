import React from 'react';
import { createPortal } from 'react-dom';
import { Mic, Settings, X } from 'lucide-react';
import { useI18n } from '../../i18n';
import { voiceCommandHints } from './commands';
import type { VoiceErrorKind, VoicePermission } from './types';

interface VoiceOverlayProps {
  /** Si el microfono esta escuchando. */
  isListening: boolean;
  /** Lo que se esta oiendo todavia. */
  interimText: string;
  /** Por que se ha parado, si se ha parado. */
  error: VoiceErrorKind | null;
  /** Si se esta pidiendo el permiso del microfono. */
  isAskingPermission?: boolean;
  /** En que estado esta el permiso del microfono. */
  permission?: VoicePermission;
  /** Para el dictado. */
  onStop: () => void;
  /** Para quitar el aviso de error. */
  onDismissError: () => void;
  /** El autor acepta usar el microfono. */
  onConfirmPermission?: () => void;
  /** El autor no acepta por ahora. */
  onCancelPermission?: () => void;
  /** Abre los ajustes de Android. */
  onOpenSettings?: () => void;
}

/**
 * El panel del dictado.
 *
 * Sale pegado al borde de abajo de la pantalla, por encima de todo lo
 * demas: mientras se dicta, el autor tiene que ver lo que se esta oiendo
 * y poder pararlo sin buscar el boton.
 *
 * Antes de pedir el microfono se explica lo que se va a hacer con el: en
 * Android los permisos se piden en el momento de usarlos, y el autor tiene
 * que saber que esta autorizando.
 */
export const VoiceOverlay: React.FC<VoiceOverlayProps> = ({
  isListening,
  interimText,
  error,
  isAskingPermission = false,
  permission = 'unknown',
  onStop,
  onDismissError,
  onConfirmPermission,
  onCancelPermission,
  onOpenSettings,
}) => {
  const { t, language } = useI18n();

  const denied = permission === 'denied';

  if (!isListening && !error && !isAskingPermission) return null;

  const idioma = language === 'en' ? 'en' : 'es';
  const comandos = voiceCommandHints(idioma);

  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[100] flex justify-center px-3 pb-4">
      <div
        className="pointer-events-auto flex w-full max-w-xl items-center gap-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-elevated)] px-4 py-3 shadow-2xl"
        role="status"
        aria-live="polite"
      >
        {isAskingPermission ? (
          <>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center">
              <Mic className="h-4 w-4 text-[var(--color-brand)]" />
            </span>

            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-[var(--color-text-primary)]">
                {denied ? t('voice.permission.denied') : t('voice.permission.title')}
              </p>
              <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">
                {denied
                  ? t('voice.permission.deniedHint')
                  : t('voice.permission.body')}
              </p>
            </div>

            {denied ? (
              <>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg bg-[var(--color-brand)] px-3 py-2 text-sm font-medium text-white transition hover:opacity-90"
                >
                  <Settings className="h-4 w-4" />
                  {t('voice.permission.openSettings')}
                </button>
                <button
                  type="button"
                  onClick={onCancelPermission}
                  aria-label={t('common.close')}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[var(--color-text-muted)] transition hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-primary)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onCancelPermission}
                  className="min-h-[44px] shrink-0 rounded-lg px-3 py-2 text-sm text-[var(--color-text-secondary)] transition hover:bg-[var(--color-bg-hover)]"
                >
                  {t('voice.permission.cancel')}
                </button>
                <button
                  type="button"
                  onClick={onConfirmPermission}
                  className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg bg-[var(--color-brand)] px-3 py-2 text-sm font-medium text-white transition hover:opacity-90"
                >
                  <Mic className="h-4 w-4" />
                  {t('voice.permission.accept')}
                </button>
              </>
            )}
          </>
        ) : isListening ? (
          <>
            <span className="relative flex h-9 w-9 shrink-0 items-center justify-center">
              <span className="absolute inset-0 animate-ping rounded-full bg-red-500/30" />
              <Mic className="relative h-4 w-4 text-red-400" />
            </span>

            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
                {t('voice.listening')}
              </p>
              <p className="truncate text-sm text-[var(--color-text-primary)]">
                {interimText || t('voice.waiting')}
              </p>
            </div>

            <button
              type="button"
              onClick={onStop}
              className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg bg-red-500/20 px-3 py-2 text-sm font-medium text-red-300 transition hover:bg-red-500/30"
            >
              <X className="h-4 w-4" />
              {t('voice.stop')}
            </button>
          </>
        ) : (
          <>
            <div className="min-w-0 flex-1">
              <p className="text-sm text-[var(--color-text-primary)]">
                {t(`voice.error.${error}`)}
              </p>
              <p className="mt-0.5 truncate text-xs text-[var(--color-text-muted)]">
                {t('voice.hint', { commands: comandos.join(' · ') })}
              </p>
            </div>

            {/* Si lo que falla es el permiso, la salida es los ajustes. */}
            {error === 'permission' && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg bg-[var(--color-brand)] px-3 py-2 text-sm font-medium text-white transition hover:opacity-90"
              >
                <Settings className="h-4 w-4" />
                {t('voice.permission.openSettings')}
              </button>
            )}

            <button
              type="button"
              onClick={onDismissError}
              aria-label={t('common.close')}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[var(--color-text-muted)] transition hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </>
        )}
      </div>
    </div>,
    document.body
  );
};

export default VoiceOverlay;
