import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Database, RefreshCw, Wand2 } from 'lucide-react';
import { useI18n } from '../../i18n';
import {
  CATEGORIAS,
  GENRES,
  LANGUAGES,
  LENGTHS,
  PANELES_POR_TIPO,
  PANELES_UNIVERSO,
  POINTS_OF_VIEW,
  TONES,
  WORK_TYPES,
  WORK_TYPES_UNIVERSO,
  type CategoriaPromptId,
} from './promptCatalog';
import {
  buildPrompt,
  canBuild,
  emptyForm,
  type ModoPrompt,
  type PromptFormData,
} from './promptBuilder';
import {
  construirContexto,
  todasLasEscenas,
  type ContextoAetheria,
  type EntidadAetheria,
} from './aetheriaContext';
import { leerProyectoAbierto } from './aetheriaLoader';
import { opcionesPorDefecto, type OpcionesContexto } from './aetheriaSections';
import { copyToClipboard } from './clipboard';

/** Un desplegable con su etiqueta. */
const Campo: React.FC<{
  id: string;
  etiqueta: string;
  children: React.ReactNode;
}> = ({ id, etiqueta, children }) => (
  <div className="flex flex-col gap-1.5">
    <label
      htmlFor={id}
      className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-text-muted)]"
    >
      {etiqueta}
    </label>
    {children}
  </div>
);

const CLASE_SELECT =
  'w-full appearance-none rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-2 text-sm text-[var(--color-text-primary)] outline-none transition-colors hover:bg-[var(--color-bg-hover)] focus:border-[var(--color-accent)]';

const CLASE_INPUT =
  'w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-2 text-sm text-[var(--color-text-primary)] outline-none transition-colors placeholder:text-[var(--color-text-muted)] hover:bg-[var(--color-bg-hover)] focus:border-[var(--color-accent)]';

/** Una casilla con su etiqueta. */
const Casilla: React.FC<{
  id: string;
  etiqueta: string;
  marcada: boolean;
  onChange: (marcada: boolean) => void;
}> = ({ id, etiqueta, marcada, onChange }) => (
  <label
    htmlFor={id}
    className="flex items-center gap-2 text-xs text-[var(--color-text-secondary)] cursor-pointer hover:text-[var(--color-text-primary)] transition-colors"
  >
    <input
      id={id}
      type="checkbox"
      checked={marcada}
      onChange={(e) => onChange(e.target.checked)}
      className="h-3.5 w-3.5 accent-[var(--color-accent)]"
    />
    {etiqueta}
  </label>
);

/** Un boton que se elige entre varios (categoria o modo). */
const Boton: React.FC<{
  activo: boolean;
  deshabilitado?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}> = ({ activo, deshabilitado, onClick, children }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={deshabilitado}
    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
      activo
        ? 'border-[var(--color-accent)] bg-[var(--color-accent-bg)] text-[var(--color-accent)]'
        : 'border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-primary)]'
    } ${deshabilitado ? 'cursor-not-allowed opacity-45' : ''}`}
  >
    {children}
  </button>
);

/**
 * El generador de prompts.
 *
 * El prompt se elige primero por categoria (que tipo de encargo es) y luego
 * se llena. Hoy solo hay una categoria lista: el manuscrito, que se puede
 * continuar sobre lo ya escrito o escribir desde cero.
 *
 * El prompt que sale no es generico: se arma con los datos del proyecto
 * abierto. La escena que se continua lleva como esta escrita y como
 * termina, y las entradas del mundo son las que el escritor ha elegido.
 */
export const PromptGeneratorPanel: React.FC = () => {
  const { t, language } = useI18n();
  const [categoria, setCategoria] = useState<CategoriaPromptId>('manuscrito');
  const [form, setForm] = useState<PromptFormData>(() => emptyForm(language, 'manuscrito'));
  const [prompt, setPrompt] = useState('');
  const [editado, setEditado] = useState(false);
  const [copiado, setCopiado] = useState(false);

  // El contexto del proyecto abierto.
  const [contexto, setContexto] = useState<ContextoAetheria | null>(null);
  const [cargando, setCargando] = useState(false);
  const [errorContexto, setErrorContexto] = useState<string | null>(null);
  const [opciones, setOpciones] = useState<OpcionesContexto>(opcionesPorDefecto);
  const [busquedaItems, setBusquedaItems] = useState('');

  const cambiar = <K extends keyof PromptFormData>(
    campo: K,
    valor: PromptFormData[K]
  ) => {
    setForm((previo) => ({ ...previo, [campo]: valor }));
  };

  /**
   * Marca o desmarca una entrada del mundo.
   *
   * Se calcula sobre el estado anterior y no sobre el que cierra esta
   * funcion: si se marcan dos entradas seguidas, la segunda no puede pisar a la
   * primera. Marcar una entrada que ya estaba marcada no la duplica.
   */
  const cambiarItem = (id: string, marcado: boolean) => {
    setForm((previo) => ({
      ...previo,
      items: marcado
        ? [...previo.items.filter((otro) => otro !== id), id]
        : previo.items.filter((otro) => otro !== id),
    }));
  };

  /**
   * Cambiar de categoria.
   *
   * Cada categoria tiene su propio formulario, asi que al cambiarla se rehace:
   * se conserva lo que da igual en las dos (la idea, las entradas elegidas, el
   * idioma y las instrucciones de mas) y se cambia todo lo demas.
   */
  const cambiarCategoria = (nueva: CategoriaPromptId) => {
    setCategoria(nueva);
    setForm((previo) => ({
      ...emptyForm(language, nueva),
      idea: previo.idea,
      items: previo.items,
      language: previo.language,
      customLanguage: previo.customLanguage,
      extraInstructions: previo.extraInstructions,
    }));
    // El prompt que hay en pantalla es del encargo anterior: se quita.
    setPrompt('');
    setEditado(false);
    setCopiado(false);
  };

  /** Cambiar de modo: se ajusta el tipo de trabajo y lo que depende de el. */
  const cambiarModo = (modo: ModoPrompt) => {
    setForm((previo) => {
      if (categoria === 'universo') {
        return {
          ...previo,
          modo,
          workType: modo === 'existente' ? 'develop-entity' : 'create-entity',
        };
      }

      return {
        ...emptyForm(language, 'manuscrito'),
        idea: previo.idea,
        items: previo.items,
        genre: previo.genre,
        customGenre: previo.customGenre,
        tone: previo.tone,
        pointOfView: previo.pointOfView,
        length: previo.length,
        language: previo.language,
        customLanguage: previo.customLanguage,
        extraInstructions: previo.extraInstructions,
        puntoPartida: previo.puntoPartida,
        workType: modo === 'existente' ? 'continue-scene' : 'create-scene',
      };
    });
  };

  /**
   * Cambiar el tipo de entidad.
   *
   * Al cambiar, se proponen los paneles que le tocan a ese tipo: es una
   * ayuda, no una imposicion, y el escritor puede marcarlos como quiera.
   */
  const cambiarTipoEntidad = (tipo: string) => {
    setForm((previo) => ({
      ...previo,
      tipoEntidad: tipo,
      paneles: [...(PANELES_POR_TIPO[tipo] ?? PANELES_POR_TIPO.other)],
    }));
  };

  /**
   * Marcar o desmarcar un panel del worldbuilding.
   *
   * Igual que con las entradas: se calcula sobre el estado anterior, para que
   * dos marcas seguidas no se pisen.
   */
  const cambiarPanel = (id: string, marcado: boolean) => {
    setForm((previo) => ({
      ...previo,
      paneles: marcado
        ? [...previo.paneles.filter((otro) => otro !== id), id]
        : previo.paneles.filter((otro) => otro !== id),
    }));
  };

  /**
   * Lee el proyecto abierto y prepara su contexto.
   *
   * Solo lee. Si no hay proyecto abierto, no es un error: el prompt se
   * generara sin los datos del proyecto, que es como funcionaba antes.
   */
  const cargarContexto = async () => {
    setCargando(true);
    setErrorContexto(null);
    try {
      const datos = await leerProyectoAbierto();
      const contextoLeido = construirContexto(datos);
      setContexto(contextoLeido);

      // Si no se ha elegido punto de partida, se propone el ultimo texto
      // escrito: es de donde se suele seguir.
      setForm((previo) => {
        if (previo.puntoPartida) return previo;
        const escritas = todasLasEscenas(contextoLeido).filter((escena) => escena.words > 0);
        const ultima = escritas[escritas.length - 1];
        if (!ultima) return previo;
        return { ...previo, puntoPartida: `escena:${ultima.id}` };
      });
    } catch (error) {
      setContexto(null);
      setErrorContexto(error instanceof Error ? error.message : String(error));
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    void cargarContexto();
  }, []);

  /**
   * Monta el prompt con la configuracion actual.
   *
   * Solo se llama desde el boton de generar o el de regenerar: cambiar una
   * opcion del formulario no toca el prompt que ya esta escrito.
   */
  const generar = () => {
    setPrompt(buildPrompt(form, contexto, { ...opciones, etiquetaPaneles }));
    setEditado(false);
    setCopiado(false);
  };

  const copiar = async () => {
    if (!prompt) return;
    const ok = await copyToClipboard(prompt);
    setCopiado(ok);
  };

  /** Las entradas del mundo, filtradas por lo que se esta buscando. */
  const itemsFiltrados = useMemo<EntidadAetheria[]>(() => {
    const todas = contexto?.entities ?? [];
    const texto = busquedaItems.trim().toLowerCase();
    if (!texto) return todas;
    return todas.filter((entidad) =>
      `${entidad.name} ${entidad.typeLabel} ${entidad.description}`
        .toLowerCase()
        .includes(texto)
    );
  }, [contexto, busquedaItems]);

  /**
   * El nombre de cada panel en el idioma del escritor.
   *
   * Va al prompt para que la otra IA nombre el panel como lo nombra la app.
   */
  const etiquetaPaneles = useMemo(() => {
    const mapa: Record<string, string> = {};
    for (const panel of PANELES_UNIVERSO) {
      mapa[panel.id] = t(panel.labelKey);
    }
    return mapa;
  }, [t]);

  /** El punto de partida, como opciones agrupadas por capitulo. */
  const opcionesPuntoPartida = useMemo(() => {
    if (!contexto) return [];

    return contexto.chapters
      .filter((capitulo) => capitulo.scenes.length || capitulo.title)
      .map((capitulo) => ({
        capitulo: capitulo.title || t('prompts.fields.ungroupedScenes'),
        opciones: [
          ...(capitulo.scenes.length
            ? [
                {
                  valor: `capitulo:${capitulo.id}`,
                  etiqueta: t('prompts.fields.wholeChapter'),
                },
              ]
            : []),
          ...capitulo.scenes.map((escena) => ({
            valor: `escena:${escena.id}`,
            etiqueta: `${escena.title}${escena.words ? ` · ${escena.words} w` : ''}`,
          })),
        ],
      }))
      .filter((grupo) => grupo.opciones.length);
  }, [contexto, t]);

  const hayPrompt = prompt.length > 0;
  /** Si el encargo es una ficha del mundo y no un texto del manuscrito. */
  const esUniverso = categoria === 'universo';

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      {/* Cabecera */}
      <div className="shrink-0 border-b border-[var(--color-border)] px-5 py-4">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 bg-gradient-to-br from-violet-500 to-purple-600 rounded-lg flex items-center justify-center">
            <Wand2 className="w-4 h-4 text-white" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">
              {t('prompts.title')}
            </h2>
            <p className="text-xs text-[var(--color-text-muted)]">
              {esUniverso ? t('prompts.subtitleUniverse') : t('prompts.subtitle')}
            </p>
          </div>
        </div>
      </div>

      {/* Formulario y resultado */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 p-5">
          {/* ── Formulario ─────────────────────────────────────────────── */}
          <div className="flex flex-col gap-4">
            {/* Categorias del prompt */}
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-text-muted)]">
                {t('prompts.categories.title')}
              </span>
              <div className="flex flex-wrap gap-2">
                {CATEGORIAS.map((cat) => (
                  <Boton
                    key={cat.id}
                    activo={categoria === cat.id}
                    deshabilitado={!cat.disponible}
                    onClick={() => cambiarCategoria(cat.id)}
                  >
                    {t(cat.labelKey)}
                    {!cat.disponible && (
                      <span className="ml-1.5 text-[10px] opacity-70">
                        {t('prompts.categories.soon')}
                      </span>
                    )}
                  </Boton>
                ))}
              </div>
            </div>

            {/* Modo */}
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-text-muted)]">
                {categoria === 'universo'
                  ? t('prompts.universeModes.title')
                  : t('prompts.modes.existing')}
              </span>
              <div className="flex flex-wrap gap-2">
                <Boton
                  activo={form.modo === 'existente'}
                  onClick={() => cambiarModo('existente')}
                >
                  {categoria === 'universo'
                    ? t('prompts.universeModes.existing')
                    : t('prompts.modes.existing')}
                </Boton>
                <Boton activo={form.modo === 'nuevo'} onClick={() => cambiarModo('nuevo')}>
                  {categoria === 'universo'
                    ? t('prompts.universeModes.new')
                    : t('prompts.modes.new')}
                </Boton>
              </div>
            </div>

            {/* Punto de partida: solo tiene sentido en el manuscrito */}
            {categoria === 'manuscrito' && (
              <Campo
                id="prompts-start-point"
                etiqueta={
                  form.modo === 'existente'
                    ? t('prompts.fields.startPoint')
                    : t('prompts.fields.startPointNew')
                }
              >
                <select
                  id="prompts-start-point"
                  value={form.puntoPartida}
                  onChange={(e) => cambiar('puntoPartida', e.target.value)}
                  className={CLASE_SELECT}
                >
                  <option value="">{t('prompts.fields.startPointNone')}</option>
                  {opcionesPuntoPartida.map((grupo) => (
                    <optgroup key={grupo.capitulo} label={grupo.capitulo}>
                      {grupo.opciones.map((opcion) => (
                        <option key={opcion.valor} value={opcion.valor}>
                          {opcion.etiqueta}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <p className="text-[11px] text-[var(--color-text-muted)]">
                  {t('prompts.fields.startPointHint')}
                </p>
              </Campo>
            )}

            {/* La ficha que se amplia: solo en el universo */}
            {categoria === 'universo' && form.modo === 'existente' && (
              <Campo
                id="prompts-base-entry"
                etiqueta={t('prompts.fields.baseEntry')}
              >
                <select
                  id="prompts-base-entry"
                  value={form.entidadBase}
                  onChange={(e) => cambiar('entidadBase', e.target.value)}
                  className={CLASE_SELECT}
                >
                  <option value="">{t('prompts.fields.baseEntryNone')}</option>
                  {(contexto?.entities ?? []).map((entidad) => (
                    <option key={entidad.id} value={entidad.id}>
                      {entidad.name} · {entidad.typeLabel}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-[var(--color-text-muted)]">
                  {t('prompts.fields.baseEntryHint')}
                </p>
              </Campo>
            )}

            {/* Tipo y categoria de la ficha */}
            {categoria === 'universo' && (
              <>
                <Campo
                  id="prompts-entity-type"
                  etiqueta={t('prompts.fields.entityType')}
                >
                  <select
                    id="prompts-entity-type"
                    value={form.tipoEntidad}
                    onChange={(e) => cambiarTipoEntidad(e.target.value)}
                    className={CLASE_SELECT}
                  >
                    <option value="">{t('prompts.none')}</option>
                    {(contexto?.entryTypes ?? []).map((tipo) => (
                      <option key={tipo.id} value={tipo.id}>
                        {language === 'en' ? tipo.nameEn : tipo.nameEs}
                      </option>
                    ))}
                  </select>
                </Campo>

                <Campo
                  id="prompts-entity-category"
                  etiqueta={t('prompts.fields.entityCategory')}
                >
                  <select
                    id="prompts-entity-category"
                    value={form.categoriaEntidad}
                    onChange={(e) => cambiar('categoriaEntidad', e.target.value)}
                    className={CLASE_SELECT}
                  >
                    <option value="">{t('prompts.none')}</option>
                    {(contexto?.categories ?? []).map((categoria) => (
                      <option key={categoria.id} value={categoria.id}>
                        {categoria.name}
                      </option>
                    ))}
                  </select>
                </Campo>
              </>
            )}

            {/* Los paneles del worldbuilding que se rellenan */}
            {categoria === 'universo' && (
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-text-muted)]">
                  {t('prompts.fields.panels')}
                </span>
                <div className="max-h-52 overflow-y-auto rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-2 flex flex-col gap-1.5">
                  {PANELES_UNIVERSO.map((panel) => (
                    <Casilla
                      key={panel.id}
                      id={`prompts-panel-${panel.id}`}
                      etiqueta={t(panel.labelKey)}
                      marcada={form.paneles.includes(panel.id)}
                      onChange={(marcada) =>
                        cambiarPanel(panel.id, marcada)
                      }
                    />
                  ))}
                </div>
                <p className="text-[11px] text-[var(--color-text-muted)]">
                  {t('prompts.fields.panelsHint')}
                </p>
              </div>
            )}

            {/* Qué tiene que pasar */}
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="prompts-idea"
                className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-text-muted)]"
              >
                {esUniverso ? t('prompts.fields.whatToCreate') : t('prompts.fields.whatHappens')}
              </label>
              <textarea
                id="prompts-idea"
                value={form.idea}
                onChange={(e) => cambiar('idea', e.target.value)}
                placeholder={
                  esUniverso
                    ? t('prompts.fields.whatToCreatePlaceholder')
                    : t('prompts.fields.whatHappensPlaceholder')
                }
                rows={6}
                className={`${CLASE_INPUT} resize-y leading-relaxed`}
              />
              <p className="text-[11px] text-[var(--color-text-muted)]">
                {esUniverso
                  ? t('prompts.fields.whatToCreateHint')
                  : t('prompts.fields.whatHappensHint')}
              </p>
            </div>

            {/* Items del mundo */}
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="prompts-items-search"
                className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-text-muted)]"
              >
                {esUniverso ? t('prompts.fields.relatedEntries') : t('prompts.fields.items')}
              </label>
              <input
                id="prompts-items-search"
                type="search"
                value={busquedaItems}
                onChange={(e) => setBusquedaItems(e.target.value)}
                placeholder={t('prompts.fields.itemsSearch')}
                className={CLASE_INPUT}
              />
              <div className="max-h-44 overflow-y-auto rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-2 flex flex-col gap-1.5">
                {itemsFiltrados.length === 0 && (
                  <p className="text-[11px] text-[var(--color-text-muted)]">
                    {t('prompts.fields.itemsEmpty')}
                  </p>
                )}
                {itemsFiltrados.map((entidad) => (
                  <Casilla
                    key={entidad.id}
                    id={`prompts-item-${entidad.id}`}
                    etiqueta={`${entidad.name} · ${entidad.typeLabel}`}
                    marcada={form.items.includes(entidad.id)}
                    onChange={(marcada) => cambiarItem(entidad.id, marcada)}
                  />
                ))}
              </div>
              <p className="text-[11px] text-[var(--color-text-muted)]">
                {esUniverso
                  ? t('prompts.fields.relatedEntriesHint')
                  : t('prompts.fields.itemsHint')}
              </p>
            </div>

            <Campo id="prompts-work-type" etiqueta={t('prompts.fields.workType')}>
              <select
                id="prompts-work-type"
                value={form.workType}
                onChange={(e) =>
                  cambiar('workType', e.target.value as PromptFormData['workType'])
                }
                className={CLASE_SELECT}
              >
                {(esUniverso ? WORK_TYPES_UNIVERSO : WORK_TYPES).map((tipo) => (
                  <option key={tipo.id} value={tipo.id}>
                    {t(tipo.labelKey)}
                  </option>
                ))}
              </select>
            </Campo>

            <Campo id="prompts-genre" etiqueta={t('prompts.fields.genre')}>
              <select
                id="prompts-genre"
                value={form.genre}
                onChange={(e) =>
                  cambiar('genre', e.target.value as PromptFormData['genre'])
                }
                className={CLASE_SELECT}
              >
                <option value="">{t('prompts.none')}</option>
                {GENRES.map((genero) => (
                  <option key={genero.id} value={genero.id}>
                    {t(genero.labelKey)}
                  </option>
                ))}
              </select>
            </Campo>

            {form.genre === 'other' && (
              <Campo
                id="prompts-custom-genre"
                etiqueta={t('prompts.fields.customGenre')}
              >
                <input
                  id="prompts-custom-genre"
                  type="text"
                  value={form.customGenre}
                  onChange={(e) => cambiar('customGenre', e.target.value)}
                  placeholder={t('prompts.fields.customGenrePlaceholder')}
                  className={CLASE_INPUT}
                />
              </Campo>
            )}

            <Campo id="prompts-tone" etiqueta={t('prompts.fields.tone')}>
              <select
                id="prompts-tone"
                value={form.tone}
                onChange={(e) =>
                  cambiar('tone', e.target.value as PromptFormData['tone'])
                }
                className={CLASE_SELECT}
              >
                <option value="">{t('prompts.none')}</option>
                {TONES.map((tono) => (
                  <option key={tono.id} value={tono.id}>
                    {t(tono.labelKey)}
                  </option>
                ))}
              </select>
            </Campo>

            {/* El punto de vista y la extension son del manuscrito: una ficha
                del mundo no tiene ninguno de los dos. */}
            {!esUniverso && (
              <>
                <Campo
                  id="prompts-point-of-view"
                  etiqueta={t('prompts.fields.pointOfView')}
                >
                  <select
                    id="prompts-point-of-view"
                    value={form.pointOfView}
                    onChange={(e) =>
                      cambiar(
                        'pointOfView',
                        e.target.value as PromptFormData['pointOfView']
                      )
                    }
                    className={CLASE_SELECT}
                  >
                    <option value="">{t('prompts.none')}</option>
                    {POINTS_OF_VIEW.map((punto) => (
                      <option key={punto.id} value={punto.id}>
                        {t(punto.labelKey)}
                      </option>
                    ))}
                  </select>
                </Campo>

                <Campo id="prompts-length" etiqueta={t('prompts.fields.length')}>
                  <select
                    id="prompts-length"
                    value={form.length}
                    onChange={(e) =>
                      cambiar('length', e.target.value as PromptFormData['length'])
                    }
                    className={CLASE_SELECT}
                  >
                    <option value="">{t('prompts.none')}</option>
                    {LENGTHS.map((longitud) => (
                      <option key={longitud.id} value={longitud.id}>
                        {t(longitud.labelKey)}
                      </option>
                    ))}
                  </select>
                </Campo>
              </>
            )}

            <Campo id="prompts-language" etiqueta={t('prompts.fields.language')}>
              <select
                id="prompts-language"
                value={form.language}
                onChange={(e) =>
                  cambiar('language', e.target.value as PromptFormData['language'])
                }
                className={CLASE_SELECT}
              >
                {LANGUAGES.map((idioma) => (
                  <option key={idioma.id} value={idioma.id}>
                    {t(idioma.labelKey)}
                  </option>
                ))}
              </select>
            </Campo>

            {form.language === 'other' && (
              <Campo
                id="prompts-custom-language"
                etiqueta={t('prompts.fields.customLanguage')}
              >
                <input
                  id="prompts-custom-language"
                  type="text"
                  value={form.customLanguage}
                  onChange={(e) => cambiar('customLanguage', e.target.value)}
                  placeholder={t('prompts.fields.customLanguagePlaceholder')}
                  className={CLASE_INPUT}
                />
              </Campo>
            )}

            {/* El estilo medido del manuscrito */}
            <Casilla
              id="prompts-style"
              etiqueta={t('prompts.fields.style')}
              marcada={opciones.estilo}
              onChange={(marcada) => setOpciones((previo) => ({ ...previo, estilo: marcada }))}
            />

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="prompts-extra"
                className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-text-muted)]"
              >
                {t('prompts.fields.extra')}
              </label>
              <textarea
                id="prompts-extra"
                value={form.extraInstructions}
                onChange={(e) => cambiar('extraInstructions', e.target.value)}
                placeholder={t('prompts.fields.extraPlaceholder')}
                rows={4}
                className={`${CLASE_INPUT} resize-y leading-relaxed`}
              />
            </div>

            {/* ── Contexto del proyecto ─────────────────────────────────── */}
            <div className="flex flex-col gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <Database className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-accent)]" />
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
                      {t('prompts.context.title')}
                    </h3>
                    <p className="text-[11px] text-[var(--color-text-muted)]">
                      {t('prompts.context.subtitle')}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void cargarContexto()}
                  disabled={cargando}
                  title={t('prompts.context.reload')}
                  className="rounded-lg border border-[var(--color-border)] p-1.5 text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-primary)] disabled:opacity-40"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${cargando ? 'animate-spin' : ''}`}
                  />
                </button>
              </div>

              {cargando && (
                <p className="text-[11px] text-[var(--color-text-muted)]">
                  {t('prompts.context.loading')}
                </p>
              )}

              {!cargando && errorContexto && (
                <p className="text-[11px] text-amber-500/90">
                  {t('prompts.context.error', { error: errorContexto })}
                </p>
              )}

              {!cargando && !errorContexto && !contexto && (
                <p className="text-[11px] text-[var(--color-text-muted)]">
                  {t('prompts.context.noProject')}
                </p>
              )}

              {contexto && (
                <p className="text-[11px] text-[var(--color-text-muted)]">
                  {t('prompts.context.stats', {
                    entities: contexto.entities.length,
                    scenes: contexto.writtenScenes,
                    words: contexto.totalWords,
                  })}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={generar}
              disabled={!canBuild(form)}
              className="flex items-center justify-center gap-2 rounded-lg bg-violet-500/90 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-violet-500 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Wand2 className="w-4 h-4" />
              {t('prompts.actions.generate')}
            </button>

            {!canBuild(form) && (
              <p className="text-[11px] text-[var(--color-text-muted)]">
                {t('prompts.hints.noIdea')}
              </p>
            )}
          </div>

          {/* ── Resultado ──────────────────────────────────────────────── */}
          <div className="flex flex-col gap-3 min-h-0">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
                  {t('prompts.result.title')}
                </h3>
                {editado && (
                  <span className="rounded-full border border-[var(--color-accent-border)] bg-[var(--color-accent-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--color-accent)]">
                    {t('prompts.result.edited')}
                  </span>
                )}
                {hayPrompt && (
                  <span className="text-[10px] text-[var(--color-text-muted)]">
                    {t('prompts.result.characterCount', { count: prompt.length })}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={generar}
                  disabled={!canBuild(form)}
                  className="flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-xs text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-primary)] disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {t('prompts.actions.regenerate')}
                </button>

                <button
                  type="button"
                  onClick={copiar}
                  disabled={!hayPrompt}
                  className="flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-xs text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-primary)] disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {copiado ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiado ? t('prompts.actions.copied') : t('prompts.actions.copy')}
                </button>
              </div>
            </div>

            {hayPrompt ? (
              <>
                <textarea
                  id="prompts-result"
                  aria-label={t('prompts.result.title')}
                  value={prompt}
                  onChange={(e) => {
                    setPrompt(e.target.value);
                    setEditado(true);
                    setCopiado(false);
                  }}
                  spellCheck={false}
                  className={`${CLASE_INPUT} min-h-[320px] resize-y font-mono text-[12px] leading-relaxed`}
                />
                {editado && (
                  <p className="text-[11px] text-[var(--color-text-muted)]">
                    {t('prompts.result.editedHint')}
                  </p>
                )}
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-[var(--color-border)] p-8 text-center">
                <p className="max-w-sm text-xs text-[var(--color-text-muted)]">
                  {t('prompts.result.empty')}
                </p>
              </div>
            )}

            <p className="text-[11px] text-[var(--color-text-muted)]">
              {t('prompts.hints.english')}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PromptGeneratorPanel;
