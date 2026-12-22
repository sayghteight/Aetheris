import React, { useState, useMemo } from 'react';
import { FileText, Search, X, BookOpen, Plus } from 'lucide-react';
import type {
  UniverseBlock,
  BlockContent,
  UniverseEntry,
  EntryReferenceItem,
} from '../../types';
import { normalizarReferencias } from '../../types';
import { useUniverseStore } from '../../store/universeStore';
import { useManuscriptStore, ManuscriptNode } from '../../../../store/manuscriptStore';
import { useI18n } from '../../../../i18n';

interface EntryReferenceBlockProps {
  block: UniverseBlock;
  onUpdate: (content: BlockContent) => void;
  isEditing: boolean;
}

type ReferenceType = 'entry' | 'chapter';

/**
 * Un bloque de referencias.
 *
 * Puede contener varias: cada una apunta a una entrada del universo o a un
 * capitulo o escena del manuscrito, y puede llevar su propia nota.
 */
export const EntryReferenceBlock: React.FC<EntryReferenceBlockProps> = ({
  block,
  onUpdate,
  isEditing,
}) => {
  const { t } = useI18n();
  const contenido = normalizarReferencias(block.content);
  const referencias = contenido.references;

  const { entries, entryTypes } = useUniverseStore();
  const { nodes: manuscriptNodes } = useManuscriptStore();

  /** La referencia que se esta buscando ahora mismo, si alguna. */
  const [buscando, setBuscando] = useState<string | null>(null);
  const [searchTab, setSearchTab] = useState<ReferenceType>('entry');
  const [searchQuery, setSearchQuery] = useState('');

  const guardar = (nuevas: EntryReferenceItem[], displayMode = contenido.displayMode) => {
    onUpdate({ type: 'entry-reference', references: nuevas, displayMode });
  };

  const cambiar = (id: string, cambios: Partial<EntryReferenceItem>) => {
    guardar(referencias.map((ref) => (ref.id === id ? { ...ref, ...cambios } : ref)));
  };

  const quitar = (id: string) => {
    guardar(referencias.filter((ref) => ref.id !== id));
    if (buscando === id) setBuscando(null);
  };

  const anadir = () => {
    const nueva: EntryReferenceItem = {
      id: crypto.randomUUID(),
      referenceType: 'entry',
      referenceId: '',
      note: '',
    };
    guardar([...referencias, nueva]);
    setBuscando(nueva.id);
    setSearchTab('entry');
    setSearchQuery('');
  };

  const buscarEntrada = (entrada: UniverseEntry) => {
    if (!buscando) return;
    cambiar(buscando, { referenceType: 'entry', referenceId: entrada.id });
    setBuscando(null);
    setSearchQuery('');
  };

  const buscarCapitulo = (nodo: ManuscriptNode) => {
    if (!buscando) return;
    cambiar(buscando, { referenceType: 'chapter', referenceId: nodo.id });
    setBuscando(null);
    setSearchQuery('');
  };

  const entradasFiltradas = useMemo(() => {
    if (!searchQuery.trim()) return entries.slice(0, 10);
    const q = searchQuery.toLowerCase();
    return entries.filter((e) => e.name.toLowerCase().includes(q)).slice(0, 10);
  }, [entries, searchQuery]);

  const capitulosFiltrados = useMemo(() => {
    const capitulosYEscenas = manuscriptNodes.filter(
      (n) => n.type === 'chapter' || n.type === 'scene'
    );
    if (!searchQuery.trim()) return capitulosYEscenas.slice(0, 10);
    const q = searchQuery.toLowerCase();
    return capitulosYEscenas.filter((n) => n.title.toLowerCase().includes(q)).slice(0, 10);
  }, [manuscriptNodes, searchQuery]);

  const nombreDelTipo = (entryTypeId: string) => {
    return entryTypes.find((tipo) => tipo.id === entryTypeId)?.nameEs || entryTypeId;
  };

  /** Lo que se ve de una referencia: su nombre y de que tipo es. */
  const datosDe = (referencia: EntryReferenceItem) => {
    if (referencia.referenceType === 'chapter') {
      const capitulo = manuscriptNodes.find((n) => n.id === referencia.referenceId);
      return {
        nombre: capitulo?.title || referencia.referenceId,
        subtipo: capitulo?.type === 'chapter' ? t('universe.blocks.chapter') : t('universe.blocks.scene'),
        esCapitulo: true,
      };
    }

    const entrada = entries.find((e) => e.id === referencia.referenceId);
    return {
      nombre: entrada?.name || referencia.referenceId,
      subtipo: entrada ? nombreDelTipo(entrada.entryType) : '',
      esCapitulo: false,
    };
  };

  if (!isEditing) {
    // Las referencias a medio hacer —sin elegir nada todavia— no se teach.
    const lasQueSi = referencias.filter((referencia) => referencia.referenceId);

    if (lasQueSi.length === 0) {
      return (
        <div className="flex items-center justify-center rounded-lg border border-slate-700/50 bg-slate-800/30 py-8 text-center">
          <div className="text-slate-500">
            <FileText className="mx-auto mb-2 h-8 w-8 opacity-50" />
            <p className="text-sm">{t('universe.blocks.noReference')}</p>
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-2">
        {lasQueSi.map((referencia) => {
          const { nombre, subtipo, esCapitulo } = datosDe(referencia);
          const color = esCapitulo ? '#f59e0b' : '#8b5cf6';
          const Icon = esCapitulo ? BookOpen : FileText;

          if (contenido.displayMode === 'badge') {
            return (
              <div key={referencia.id} className="flex items-center gap-2">
                <span
                  className="inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs"
                  style={{ backgroundColor: `${color}20`, color, borderColor: `${color}50` }}
                >
                  <Icon className="h-3 w-3" />
                  {nombre}
                </span>
                {subtipo && <span className="text-xs text-slate-500">({subtipo})</span>}
                {referencia.note && (
                  <span className="text-xs italic text-slate-600">- {referencia.note}</span>
                )}
              </div>
            );
          }

          if (contenido.displayMode === 'inline') {
            return (
              <div key={referencia.id} className="flex items-center gap-2">
                <span className="cursor-pointer underline" style={{ color }}>
                  → {nombre}
                </span>
                {subtipo && <span className="text-xs text-slate-500">({subtipo})</span>}
                {referencia.note && (
                  <span className="text-xs italic text-slate-600">- {referencia.note}</span>
                )}
              </div>
            );
          }

          return (
            <div key={referencia.id} className="space-y-2">
              <div
                className="flex items-center gap-3 rounded-lg border px-4 py-3"
                style={{ borderColor: `${color}30`, backgroundColor: `${color}10` }}
              >
                <Icon className="h-5 w-5" style={{ color }} />
                <div>
                  <span className="text-sm" style={{ color }}>
                    {nombre}
                  </span>
                  {subtipo && <span className="ml-2 text-xs text-slate-500">({subtipo})</span>}
                </div>
              </div>
              {referencia.note && (
                <p className="pl-2 text-xs italic text-slate-500">Nota: {referencia.note}</p>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  // Modo de edicion
  return (
    <div className="space-y-3">
      {referencias.length > 0 && (
        <div className="flex items-center gap-2">
          <FileText className="h-5 w-5 text-slate-500" />
          <span className="text-sm text-slate-400">{t('universe.blocks.entryReference')}</span>
        </div>
      )}

      {referencias.map((referencia) => {
        const { nombre, subtipo, esCapitulo } = datosDe(referencia);
        const color = esCapitulo ? '#f59e0b' : '#8b5cf6';
        const Icon = esCapitulo ? BookOpen : FileText;
        const estaBuscando = buscando === referencia.id;

        return (
          <div
            key={referencia.id}
            className="space-y-2 rounded-lg border border-slate-700/50 bg-slate-800/20 p-3"
          >
            {/* La referencia que ya esta chose */}
            {referencia.referenceId ? (
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Icon className="h-4 w-4" style={{ color }} />
                  <span className="text-sm" style={{ color }}>
                    {nombre}
                  </span>
                  {subtipo && <span className="text-xs text-slate-500">({subtipo})</span>}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setBuscando(referencia.id);
                    setSearchTab(referencia.referenceType);
                    setSearchQuery('');
                  }}
                  className="text-xs text-slate-500 transition-colors hover:text-violet-300"
                >
                  {t('universe.blocks.changeReference')}
                </button>
              </div>
            ) : null}

            {/* Buscar la referencia */}
            {!estaBuscando ? (
              <button
                type="button"
                onClick={() => {
                  setBuscando(referencia.id);
                  setSearchTab(referencia.referenceType);
                  setSearchQuery('');
                }}
                className={`w-full rounded-lg border border-dashed bg-slate-800/30 px-4 py-3 text-sm transition-colors ${
                  referencia.referenceId
                    ? 'border-slate-700/50 text-slate-400 hover:border-violet-500/50 hover:text-violet-300'
                    : 'border-slate-700/50 text-slate-400 hover:border-violet-500/50 hover:text-violet-300'
                }`}
              >
                {referencia.referenceId
                  ? t('universe.blocks.changeReference')
                  : t('universe.blocks.selectReference')}
              </button>
            ) : (
              <div className="space-y-2 rounded-lg border border-slate-700/50 bg-slate-900/95 p-3">
                {/* Pestanas */}
                <div className="flex border-b border-slate-700/50">
                  <button
                    type="button"
                    onClick={() => setSearchTab('entry')}
                    className={`flex items-center gap-2 border-b-2 px-3 py-2 text-xs transition-colors ${
                      searchTab === 'entry'
                        ? '-mb-px border-violet-500 text-violet-300'
                        : 'border-transparent text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    <FileText className="h-3 w-3" />
                    {t('universe.blocks.entries')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSearchTab('chapter')}
                    className={`flex items-center gap-2 border-b-2 px-3 py-2 text-xs transition-colors ${
                      searchTab === 'chapter'
                        ? '-mb-px border-amber-500 text-amber-300'
                        : 'border-transparent text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    <BookOpen className="h-3 w-3" />
                    {t('universe.blocks.chaptersScenes')}
                  </button>
                </div>

                {/* Buscador */}
                <div className="flex items-center gap-2">
                  <Search className="h-4 w-4 text-slate-500" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      searchTab === 'entry'
                        ? t('universe.blocks.searchEntryPlaceholder')
                        : t('universe.blocks.searchChapterPlaceholder')
                    }
                    className="flex-1 bg-transparent text-sm text-slate-200 outline-none placeholder-slate-500"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setBuscando(null);
                      setSearchQuery('');
                    }}
                    className="text-slate-500 hover:text-slate-300"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Resultados */}
                <div className="max-h-48 space-y-1 overflow-y-auto">
                  {searchTab === 'entry' && entradasFiltradas.length === 0 && (
                    <p className="py-2 text-center text-xs text-slate-500">
                      {t('universe.blocks.noEntriesFound')}
                    </p>
                  )}
                  {searchTab === 'entry' &&
                    entradasFiltradas.map((entrada) => (
                      <button
                        key={entrada.id}
                        type="button"
                        onClick={() => buscarEntrada(entrada)}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition-colors hover:bg-slate-800"
                      >
                        <FileText className="h-4 w-4 shrink-0 text-slate-500" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm text-slate-200">{entrada.name}</p>
                          <p className="text-xs text-slate-500">{nombreDelTipo(entrada.entryType)}</p>
                        </div>
                      </button>
                    ))}

                  {searchTab === 'chapter' && capitulosFiltrados.length === 0 && (
                    <p className="py-2 text-center text-xs text-slate-500">
                      {t('universe.blocks.noChaptersScenesFound')}
                    </p>
                  )}
                  {searchTab === 'chapter' &&
                    capitulosFiltrados.map((nodo) => (
                      <button
                        key={nodo.id}
                        type="button"
                        onClick={() => buscarCapitulo(nodo)}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition-colors hover:bg-slate-800"
                      >
                        <BookOpen className="h-4 w-4 shrink-0 text-amber-500" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm text-slate-200">{nodo.title}</p>
                          <p className="text-xs text-slate-500">
                            {nodo.type === 'chapter'
                              ? t('universe.blocks.chapter')
                              : t('universe.blocks.scene')}
                          </p>
                        </div>
                      </button>
                    ))}
                </div>
              </div>
            )}

            {/* Nota de la referencia */}
            <input
              type="text"
              value={referencia.note || ''}
              onChange={(e) => cambiar(referencia.id, { note: e.target.value })}
              placeholder={t('universe.blocks.referenceNote')}
              className="w-full rounded border border-slate-700/50 bg-slate-800/50 px-3 py-2 text-sm text-slate-300 outline-none focus:border-violet-500/50"
            />

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => quitar(referencia.id)}
                className="flex items-center gap-1 rounded px-2 py-1 text-xs text-slate-500 transition-colors hover:bg-red-500/10 hover:text-red-400"
              >
                <X className="h-3.5 w-3.5" />
                {t('universe.blocks.removeReference')}
              </button>
            </div>
          </div>
        );
      })}

      {/* Añadir una referencia */}
      <button
        type="button"
        onClick={anadir}
        className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-slate-700/50 bg-slate-800/20 px-3 py-2 text-xs text-slate-400 transition-colors hover:border-violet-500/50 hover:text-violet-300"
      >
        <Plus className="h-3.5 w-3.5" />
        {t('universe.blocks.addReference')}
      </button>

      {/* Como se muestran */}
      <div className="flex gap-2">
        {(['card', 'inline', 'badge'] as const).map((mode) => (
          <button
            key={mode}
            type="button"
            onClick={() => onUpdate({ ...contenido, displayMode: mode })}
            className={`rounded border px-3 py-1 text-xs ${
              contenido.displayMode === mode
                ? 'border-violet-500/50 bg-violet-600/30 text-violet-300'
                : 'border-slate-700/50 bg-slate-800/50 text-slate-400 hover:border-slate-600'
            }`}
          >
            {mode.charAt(0).toUpperCase() + mode.slice(1)}
          </button>
        ))}
      </div>
    </div>
  );
};

export default EntryReferenceBlock;
