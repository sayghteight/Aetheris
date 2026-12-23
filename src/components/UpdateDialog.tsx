import React, { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { Download, FlaskConical, RefreshCw } from 'lucide-react';
import { useI18n } from '../i18n';
import { useAppSettingsStore } from '../store/appSettingsStore';

/** Lo que devuelve el comando `check_app_update`. */
interface AppUpdateInfo {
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
interface UpdateProgress {
  downloaded: number;
  total: number | null;
}

/**
 * Aviso de version nueva al arrancar.
 *
 * Mira el canal que haya elegido el usuario en los ajustes de la aplicacion:
 * en el estable solo aparecen las versiones que no son pre-release, y en el
 * beta tambien las marcadas como *Pre-release* en GitHub.
 */
export const UpdateDialog: React.FC = () => {
  const { t } = useI18n();
  const { settings, isLoaded, loadSettings } = useAppSettingsStore();
  const [update, setUpdate] = useState<AppUpdateInfo | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);

  useEffect(() => {
    if (!isLoaded) {
      void loadSettings();
    }
  }, [isLoaded, loadSettings]);

  useEffect(() => {
    if (!isLoaded) return;

    let cancelled = false;
    invoke<AppUpdateInfo>('check_app_update', { channel: settings.updateChannel })
      .then((resultado) => {
        if (cancelled) return;
        // Solo se avisa si la version se puede instalar desde la aplicacion.
        if (resultado.available && resultado.installable) {
          setUpdate(resultado);
        }
      })
      .catch((error) => {
        console.error('Update check failed:', error);
      });

    return () => {
      cancelled = true;
    };
  }, [isLoaded, settings.updateChannel]);

  // Progreso de la descarga.
  useEffect(() => {
    let cancelado = false;
    const listener = listen<UpdateProgress>('aetheria://update-progress', (evento) => {
      if (cancelado) return;
      const { downloaded, total } = evento.payload;
      setDownloadProgress(total ? Math.round((downloaded / total) * 100) : 0);
    });

    return () => {
      cancelado = true;
      void listener.then((quitar) => quitar());
    };
  }, []);

  const handleUpdate = async () => {
    if (!update) return;

    setIsDownloading(true);
    setDownloadProgress(0);

    try {
      // El backend descarga, instala y reinicia la aplicacion.
      // Sin version concreta se instala la del canal elegido.
      await invoke('install_app_update', { channel: update.channel, version: null });
    } catch (error) {
      console.error('Update failed:', error);
      setIsDownloading(false);
    }
  };

  const handleLater = () => {
    setUpdate(null);
  };

  if (!update) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-600/20">
            {update.prerelease ? (
              <FlaskConical className="h-5 w-5 text-violet-400" />
            ) : (
              <RefreshCw className="h-5 w-5 text-emerald-400" />
            )}
          </div>
          <div>
            <h3 className="text-lg font-bold text-white">
              {t('appSettings.newVersionAvailable')}
            </h3>
            <p className="text-sm text-slate-400">v{update.latestVersion}</p>
          </div>
        </div>

        <p className="mb-4 text-sm text-slate-300">{t('appSettings.newVersionBody')}</p>

        {update.prerelease && (
          <p className="mb-4 rounded-lg border border-violet-500/30 bg-violet-500/10 px-3 py-2 text-xs text-violet-300">
            {t('appSettings.betaWarning')}
          </p>
        )}

        {update.notes && (
          <div className="mb-4 max-h-32 overflow-auto rounded-lg bg-slate-800/50 p-3">
            <p className="whitespace-pre-wrap text-xs text-slate-400">{update.notes}</p>
          </div>
        )}

        {isDownloading && (
          <div className="mb-4">
            <div className="mb-1 flex justify-between text-xs text-slate-400">
              <span>{t('appSettings.downloading')}</span>
              <span>{downloadProgress}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-700">
              <div
                className="h-full bg-emerald-500 transition-all duration-200"
                style={{ width: `${downloadProgress}%` }}
              />
            </div>
            <p className="mt-1 text-xs text-slate-500">{t('appSettings.installRestart')}</p>
          </div>
        )}

        <div className="flex gap-3">
          <button
            onClick={handleLater}
            disabled={isDownloading}
            className="flex-1 rounded-lg bg-slate-700 px-4 py-2 font-medium text-slate-300 transition-colors hover:bg-slate-600 disabled:opacity-50"
          >
            {t('appSettings.later')}
          </button>
          <button
            onClick={handleUpdate}
            disabled={isDownloading}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50"
          >
            {isDownloading ? (
              <>
                <Download className="h-4 w-4 animate-pulse" />
                {t('appSettings.downloading')}
              </>
            ) : (
              <>
                <RefreshCw className="h-4 w-4" />
                {t('appSettings.installNow')}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
