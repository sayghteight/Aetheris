import React, { useMemo, useState } from 'react';
import { Database, ShieldCheck, TriangleAlert } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useProjectStore } from '../../store/projectStore';

/**
 * Lo que cambia en cada version del esquema.
 *
 * El modal solo enseña los pasos que le faltan a la novela: si viene de la
 * version 4 y va a la 5, sale el de la 5; si viene de la 2, salen todos.
 */
const CAMBIOS_POR_VERSION: Record<number, string[]> = {
  3: ['migration.changeUniverse'],
  4: ['migration.changeTracking'],
  5: [
    'migration.changeAppearances',
    'migration.changeAliases',
    'migration.changeMentions',
  ],
  6: ['migration.changeBlocks'],
  7: ['migration.changeHierarchy'],
  9: ['migration.changeBlockTitles'],
};

/**
 * Aviso de migracion de la base de datos.
 *
 * Aparece al abrir una novela guardada con una version antigua del esquema.
 * No migra nada por su cuenta: el backend guarda una copia de la novela antes
 * de tocarla, y la migracion solo corre cuando la novelist acepta.
 */
export const ProjectMigrationDialog: React.FC = () => {
  const { t } = useI18n();
  const pendingMigration = useProjectStore((state) => state.pendingMigration);
  const confirmMigration = useProjectStore((state) => state.confirmMigration);
  const cancelMigration = useProjectStore((state) => state.cancelMigration);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cambios = useMemo(() => {
    if (!pendingMigration) return [];
    const { fromVersion, toVersion } = pendingMigration.info;
    const claves: string[] = [];
    for (let version = fromVersion + 1; version <= toVersion; version++) {
      claves.push(...(CAMBIOS_POR_VERSION[version] ?? []));
    }
    return claves;
  }, [pendingMigration]);

  if (!pendingMigration) return null;

  const { info } = pendingMigration;
  const detalle = info.characters + info.locations + info.plotlines;

  const handleConfirm = async () => {
    setWorking(true);
    setError(null);
    try {
      await confirmMigration();
    } catch (e) {
      const mensaje = typeof e === 'string' ? e : (e as Error)?.message || '';
      setError(mensaje ? t('migration.error', { error: mensaje }) : t('migration.errorPlain'));
      setWorking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[200] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="lib-ring flex max-h-[92dvh] w-full min-w-0 max-w-full flex-col overflow-hidden rounded-t-2xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] shadow-2xl sm:max-w-2xl sm:rounded-2xl">
        {/* Cabecera */}
        <div className="flex items-start gap-3 border-b border-[var(--color-border)] px-4 sm:px-6 py-4 sm:py-5">
          <Database className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-accent)]" />
          <div className="min-w-0">
            <h2 className="lib-serif text-xl font-semibold text-[var(--color-text-primary)]">
              {t('migration.title')}
            </h2>
            <p className="mt-1 text-sm text-[var(--color-text-muted)]">
              {t('migration.version', { from: info.fromVersion, to: info.toVersion })}
            </p>
          </div>
        </div>

        {/* Contenido */}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 sm:px-6 py-4 sm:py-5">
          <p className="text-sm leading-relaxed text-[var(--color-text-secondary)]">
            {t('migration.description')}
          </p>

          {/* Que va a cambiar */}
          {cambios.length > 0 && (
            <section className="mt-5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
                {t('migration.changesTitle')}
              </h3>
              <ul className="mt-2 space-y-2">
                {cambios.map((clave) => (
                  <li key={clave} className="flex gap-2 text-sm text-[var(--color-text-secondary)]">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--color-accent)]" />
                    <span>{t(clave)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Cuantos datos hay */}
          <section className="mt-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
              {t('migration.dataTitle')}
            </h3>
            <div className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-2">
              <Dato etiqueta={t('migration.entries')} valor={info.entries} />
              <Dato etiqueta={t('migration.scenes')} valor={info.scenes} />
              <Dato etiqueta={t('migration.appearances')} valor={info.appearances} />
            </div>
            {detalle > 0 && (
              <div className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-2">
                <Dato etiqueta={t('migration.characters')} valor={info.characters} />
                <Dato etiqueta={t('migration.locations')} valor={info.locations} />
                <Dato etiqueta={t('migration.plotlines')} valor={info.plotlines} />
              </div>
            )}
          </section>

          {/* La copia de seguridad */}
          <div className="mt-5 flex gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-primary)] px-4 py-3">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-accent)]" />
            <p className="text-xs leading-relaxed text-[var(--color-text-muted)]">
              {t('migration.backup')}
            </p>
          </div>

          {error && (
            <div className="mt-4 flex gap-3 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <p className="text-xs leading-relaxed text-red-300">{error}</p>
            </div>
          )}
        </div>

        {/* Pie */}
        <div className="flex flex-col-reverse sm:flex-row flex-wrap items-stretch sm:items-center justify-end gap-2 sm:gap-3 border-t border-[var(--color-border)] px-4 sm:px-6 py-3 sm:py-4">
          <button
            type="button"
            disabled={working}
            onClick={cancelMigration}
            className="lib-ring rounded-lg px-3 py-2 text-sm font-medium text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-primary)] disabled:opacity-50"
          >
            {t('migration.cancel')}
          </button>
          <button
            type="button"
            disabled={working}
            onClick={() => void handleConfirm()}
            className="lib-ring rounded-lg bg-[var(--color-accent)] px-4 py-2 text-sm font-semibold text-white transition-colors hover:opacity-90 disabled:opacity-60"
          >
            {working ? t('migration.working') : t('migration.confirm')}
          </button>
        </div>
      </div>
    </div>
  );
};

/** Un dato del recuento de la migracion. */
const Dato: React.FC<{ etiqueta: string; valor: number }> = ({ etiqueta, valor }) => (
  <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-primary)] px-3 py-2">
    <p className="lib-serif text-lg font-semibold text-[var(--color-text-primary)]">{valor}</p>
    <p className="text-[11px] leading-tight text-[var(--color-text-muted)]">{etiqueta}</p>
  </div>
);
