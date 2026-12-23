import React, { useCallback, useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { openUrl } from '@tauri-apps/plugin-opener';
import { Download, ExternalLink, FlaskConical, RefreshCw, ShieldCheck, CornerDownLeft } from 'lucide-react';
import { useI18n } from '../../i18n';
import { UpdateChannel, useAppSettingsStore } from '../../store/appSettingsStore';

/** Lo que devuelve el comando `check_app_update`. */
export interface AppUpdateInfo {
  channel: string;
  currentVersion: string;
  latestVersion: string | null;
  available: boolean;
  installable: boolean;
  prerelease: boolean;
  notes: string | null;
  publishedAt: string | null;
  releaseUrl: string | null;
  betaVersion: string | null;
  betaAvailable: boolean;
  stableVersion: string | null;
  revertAvailable: boolean;
  error: string | null;
}

/** Progreso de la descarga que manda el backend. */
export interface UpdateProgress {
  downloaded: number;
  total: number | null;
}

/**
 * Tarjeta con el estado de las actualizaciones del canal activo.
 *
 * Va separada del resto para poder comprobarla con los distintos estados:
 * al día, con version nueva y con una beta a la vista.
 */
export const UpdateStatusCard: React.FC<{
  info: AppUpdateInfo | null;
  error: string | null;
  comprobando: boolean;
  instalando: boolean;
  progreso: UpdateProgress | null;
  onCheck: () => void;
  onInstall: () => void;
  onSwitchToBeta: () => void;
  onRevertToStable: () => void;
}> = ({
  info,
  error,
  comprobando,
  instalando,
  progreso,
  onCheck,
  onInstall,
  onSwitchToBeta,
  onRevertToStable,
}) => {
  const { t } = useI18n();

  // El backend dice si hay una beta mas nueva que la version instalada: la
  // ultima beta publicada puede ser mas antigua (si la version actual es una
  // beta que todavia no se ha publicado) y entonces no hay nada que ofrecer.
  const hayBeta = Boolean(info?.betaAvailable);
  const porcentaje = progreso?.total
    ? Math.min(100, Math.round((progreso.downloaded / progreso.total) * 100))
    : null;

  return (
    <div className="mt-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-primary)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-[var(--color-text-muted)]">{t('appSettings.currentVersion')}</p>
          <p className="text-sm font-medium text-[var(--color-text-primary)]">
            {info?.currentVersion ?? '—'}
          </p>
        </div>
        <button
          type="button"
          onClick={onCheck}
          disabled={comprobando || instalando}
          className="lib-ring flex items-center gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-hover)] px-3 py-2 text-xs text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-bg-tertiary)] hover:text-[var(--color-text-primary)] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${comprobando ? 'animate-spin' : ''}`} />
          {comprobando ? t('appSettings.checking') : t('appSettings.checkNow')}
        </button>
      </div>

      {/* Que version hay en el canal. */}
      <div className="mt-3 border-t border-[var(--color-border)] pt-3">
        {error ? (
          <p className="text-xs text-red-400">{error}</p>
        ) : info?.available ? (
          <p className="text-xs text-[var(--color-text-secondary)]">
            <span className="font-medium text-[var(--color-text-primary)]">
              {t('appSettings.availableVersion', { version: info.latestVersion ?? '' })}
            </span>
            {info.publishedAt && (
              <span className="ml-2 text-[var(--color-text-muted)]">
                {t('appSettings.publishedOn', {
                  date: new Date(info.publishedAt).toLocaleDateString(),
                })}
              </span>
            )}
          </p>
        ) : info?.revertAvailable ? (
          <p className="text-xs text-[var(--color-text-secondary)]">
            {t('appSettings.newerThanStable', { version: info.currentVersion })}
          </p>
        ) : info?.latestVersion ? (
          <p className="text-xs text-[var(--color-text-secondary)]">{t('appSettings.upToDate')}</p>
        ) : info ? (
          <p className="text-xs text-[var(--color-text-muted)]">
            {info.channel === 'beta' ? t('appSettings.noBeta') : t('appSettings.noRelease')}
          </p>
        ) : (
          <p className="text-xs text-[var(--color-text-muted)]">{t('appSettings.checking')}</p>
        )}
      </div>

      {/* Aviso de que hay una beta disponible desde el canal estable. */}
      {info?.channel === 'stable' && hayBeta && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-violet-500/30 bg-violet-500/10 px-3 py-2">
          <p className="text-xs text-violet-300">
            {t('appSettings.betaAvailable', { version: info.betaVersion ?? '' })}
          </p>
          <button
            type="button"
            onClick={onSwitchToBeta}
            className="lib-ring rounded-lg border border-violet-500/40 px-3 py-1.5 text-xs text-violet-200 transition-colors hover:bg-violet-500/20"
          >
            {t('appSettings.switchToBeta')}
          </button>
        </div>
      )}

      {/* Aviso de que se puede volver a la version estable. */}
      {info?.revertAvailable && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2">
          <p className="text-xs text-amber-300">
            {t('appSettings.stableVersionAvailable', { version: info.stableVersion ?? '' })}
          </p>
          <button
            type="button"
            onClick={onRevertToStable}
            disabled={instalando}
            className="lib-ring flex items-center gap-2 rounded-lg border border-amber-500/40 px-3 py-1.5 text-xs text-amber-200 transition-colors hover:bg-amber-500/20 disabled:opacity-50"
          >
            <CornerDownLeft className="h-3.5 w-3.5" />
            {t('appSettings.revertToStable')}
          </button>
        </div>
      )}

      {/* Notas de la version. */}
      {info?.available && info.notes && (
        <div className="mt-3 max-h-32 overflow-y-auto rounded-lg bg-[var(--color-bg-tertiary)] p-3">
          <p className="whitespace-pre-wrap text-xs text-[var(--color-text-muted)]">{info.notes}</p>
        </div>
      )}

      {/* Descarga. */}
      {instalando && (
        <div className="mt-3">
          <div className="mb-1 flex justify-between text-xs text-[var(--color-text-muted)]">
            <span>{t('appSettings.downloading')}</span>
            {porcentaje !== null && <span>{porcentaje}%</span>}
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-[var(--color-bg-tertiary)]">
            <div
              className="h-full rounded-full bg-[var(--color-accent)] transition-all duration-200"
              style={{ width: `${porcentaje ?? 5}%` }}
            />
          </div>
          <p className="mt-1 text-xs text-[var(--color-text-muted)]">
            {t('appSettings.installRestart')}
          </p>
        </div>
      )}

      {/* Acciones. */}
      <div className="mt-3 flex flex-wrap gap-2">
        {info?.available && info.installable && !instalando && (
          <button
            type="button"
            onClick={onInstall}
            className="lib-ring flex items-center gap-2 rounded-lg bg-[var(--color-accent)] px-3 py-2 text-xs font-medium text-white transition-opacity hover:opacity-90"
          >
            <Download className="h-3.5 w-3.5" />
            {t('appSettings.installNow')}
          </button>
        )}
        {info?.releaseUrl && (
          <button
            type="button"
            onClick={() => void openUrl(info.releaseUrl as string)}
            className="lib-ring flex items-center gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-hover)] px-3 py-2 text-xs text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-bg-tertiary)] hover:text-[var(--color-text-primary)]"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            {t('appSettings.viewRelease')}
          </button>
        )}
      </div>
    </div>
  );
};

/**
 * Seccion de actualizaciones de los ajustes de la aplicacion.
 *
 * Aqui se elige el canal por el que se buscan versiones: el estable, que solo
 * mira las releases que no son pre-release, y el beta, que mira las marcadas
 * como *Pre-release* en GitHub.
 */
export const UpdateSettingsSection: React.FC = () => {
  const { t } = useI18n();
  const { settings, updateSettings } = useAppSettingsStore();
  const canal = settings.updateChannel;

  const [info, setInfo] = useState<AppUpdateInfo | null>(null);
  const [comprobando, setComprobando] = useState(false);
  const [instalando, setInstalando] = useState(false);
  const [progreso, setProgreso] = useState<UpdateProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Se anula la comprobacion en curso cuando el canal cambia. */
  const comprobacionActual = useRef(0);

  const comprobar = useCallback(async (canalActivo: UpdateChannel) => {
    const numero = comprobacionActual.current + 1;
    comprobacionActual.current = numero;

    setComprobando(true);
    setError(null);
    try {
      const resultado = await invoke<AppUpdateInfo>('check_app_update', { channel: canalActivo });
      // Si el canal cambio mientras se consultaba, el resultado ya no vale.
      if (comprobacionActual.current !== numero) return;
      setInfo(resultado);
    } catch (fallo) {
      if (comprobacionActual.current !== numero) return;
      setError(fallo instanceof Error ? fallo.message : String(fallo));
    } finally {
      if (comprobacionActual.current === numero) setComprobando(false);
    }
  }, []);

  // Al abrir los ajustes se comprueba el canal activo, y se vuelve a comprobar
  // cada vez que el usuario lo cambia.
  useEffect(() => {
    void comprobar(canal);
  }, [canal, comprobar]);

  // Progreso de la descarga.
  useEffect(() => {
    let cancelado = false;
    const listener = listen<UpdateProgress>('aetheria://update-progress', (evento) => {
      if (cancelado) return;
      setProgreso(evento.payload);
    });

    return () => {
      cancelado = true;
      void listener.then((quitar) => quitar());
    };
  }, []);

  const cambiarCanal = (nuevo: UpdateChannel) => {
    if (nuevo === canal) return;
    void updateSettings({ updateChannel: nuevo });
  };

  const instalar = async () => {
    await instalarVersion(canal, null);
  };

  /**
   * Instala una version concreta.
   *
   * Con `version` vacia se instala la del canal; con ella se instala esa
   * version aunque sea mas antigua que la que hay puesta, que es lo que
   * permite volver a la estable desde una beta.
   */
  const instalarVersion = async (canalActivo: UpdateChannel, version: string | null) => {
    setInstalando(true);
    setError(null);
    setProgreso(null);
    try {
      // El backend descarga, instala y reinicia la aplicacion.
      await invoke('install_app_update', { channel: canalActivo, version });
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : String(fallo));
      setInstalando(false);
    }
  };

  /** Vuelve a la ultima version estable, abandoning la beta. */
  const volverAEstable = async () => {
    if (!info?.stableVersion) return;
    // Al volver a la estable, el canal vuelve a ser el estable.
    await updateSettings({ updateChannel: 'stable' });
    await instalarVersion('stable', info.stableVersion);
  };

  return (
    <div>
      {/* ── Selector de canal ── */}
      <div className="grid gap-3 sm:grid-cols-2">
        {(['stable', 'beta'] as UpdateChannel[]).map((opcion) => {
          const activo = opcion === canal;
          return (
            <button
              key={opcion}
              type="button"
              onClick={() => cambiarCanal(opcion)}
              className={`lib-ring flex items-start gap-3 rounded-xl border p-4 text-left transition-colors ${
                activo
                  ? 'border-[var(--color-accent)] bg-[var(--color-bg-hover)]'
                  : 'border-[var(--color-border)] bg-[var(--color-bg-primary)] hover:bg-[var(--color-bg-hover)]'
              }`}
            >
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                  activo
                    ? 'bg-[var(--color-accent)]/20 text-[var(--color-accent)]'
                    : 'bg-[var(--color-bg-tertiary)] text-[var(--color-text-muted)]'
                }`}
              >
                {opcion === 'stable' ? (
                  <ShieldCheck className="h-4 w-4" />
                ) : (
                  <FlaskConical className="h-4 w-4" />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-[var(--color-text-primary)]">
                  {opcion === 'stable'
                    ? t('appSettings.channelStable')
                    : t('appSettings.channelBeta')}
                </span>
                <span className="mt-0.5 block text-xs text-[var(--color-text-muted)]">
                  {opcion === 'stable'
                    ? t('appSettings.channelStableDesc')
                    : t('appSettings.channelBetaDesc')}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {/* ── Aviso de la beta ── */}
      {canal === 'beta' && (
        <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
          {t('appSettings.betaWarning')}
        </p>
      )}

      {/* ── Estado ── */}
      <UpdateStatusCard
        info={info}
        error={error}
        comprobando={comprobando}
        instalando={instalando}
        progreso={progreso}
        onCheck={() => void comprobar(canal)}
        onInstall={() => void instalar()}
        onSwitchToBeta={() => cambiarCanal('beta')}
        onRevertToStable={() => void volverAEstable()}
      />
    </div>
  );
};
