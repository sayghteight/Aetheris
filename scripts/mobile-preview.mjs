/**
 * Previsualizacion en movil.
 *
 * Abre la aplicacion en un Chrome sin ventana, con el tamano de un telefono,
 * y guarda capturas de como queda. El backend de Tauri se simula con un
 * mock: lo que se mira aqui es el diseno, no los datos.
 *
 * Sirve para iterar el diseno responsivo sin tener un telefono delante:
 *
 *   npm run dev                       (en otra terminal)
 *   node scripts/mobile-preview.mjs
 *
 * Opciones:
 *   --ancho 390      ancho del telefono en pixeles
 *   --alto 844       alto del telefono en pixeles
 *   --salida vista   carpeta donde se guardan las capturas
 *   --chrome "..."   ruta del ejecutable de Chrome
 */

import { spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const PUERTO_CDP = 9333;
const URL_APP = process.env.PREVIEW_URL ?? 'http://localhost:1420';

/**
 * User agent de un telefono con Android.
 *
 * Sin esto, la aplicacion cree que corre en un escritorio: por un lado no
 * cambia el dibujo, pero por otro deja de tomar el camino de movil (el
 * explorador de archivos del sistema, el corrector nativo...). Conviene
 * probarlo tal como se vera en el telefono.
 */
const UA_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) ' +
  'Chrome/125.0.0.0 Mobile Safari/537.36';

const CHROME_POR_DEFECTO = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];

/** Argumentos de la linea de comandos. */
function argumentos() {
  const args = process.argv.slice(2);
  const valor = (nombre, porDefecto) => {
    const i = args.indexOf(`--${nombre}`);
    return i >= 0 && args[i + 1] ? args[i + 1] : porDefecto;
  };
  return {
    ancho: Number(valor('ancho', 390)),
    alto: Number(valor('alto', 844)),
    salida: valor('salida', 'preview-mobile'),
    chrome: valor('chrome', null),
    // Cada instancia necesita su propio puerto: asi se pueden medir varios
    // sitios a la vez sin pelearse por el mismo.
    puerto: Number(valor('puerto', PUERTO_CDP)),
    // Que vistas se recorren. Por defecto, todas.
    secciones: valor('secciones', null),
    // 'android' simula un telefono de verdad; 'escritorio' deja el user agent
    // como esta, para ver como se comporta una ventana estrecha.
    ua: valor('ua', 'android'),
    // Con --eula se fuerza el dialogo de la licencia, que es lo primero que
    // aparece en una instalacion nueva.
    eula: args.includes('--eula'),
  };
}

/**
 * Backend de Tauri simulado.
 *
 * Se inyecta antes de que cargue la aplicacion, de modo que las llamadas a
 * `invoke` respondan con datos de ejemplo en vez de fallar. El objetivo es
 * ver como se coloca cada cosa, no comprobar la logica.
 */
const MOCK = `
(() => {
  let siguiente = 1;
  const callbacks = {};

  const proyecto = {
    id: 'demo',
    title: 'El faro de la Memoria',
    author: 'Carmen',
    description: '',
    genre: 'Fantasía',
    synopsis: 'Una novela de prueba para ver cómo queda el diseño.',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-02T00:00:00Z',
  };

  const escenas = [
    { id: 'cap1', type: 'chapter', title: 'Capítulo primero', parent_id: null, sort_order: 0, status: 'draft' },
    { id: 'esc1', type: 'scene', title: 'La llegada al puerto', parent_id: 'cap1', sort_order: 0, status: 'draft' },
    { id: 'esc2', type: 'scene', title: 'La carta que nunca llegó', parent_id: 'cap1', sort_order: 1, status: 'draft' },
    { id: 'cap2', type: 'chapter', title: 'Capítulo segundo', parent_id: null, sort_order: 1, status: 'draft' },
    { id: 'esc3', type: 'scene', title: 'El faro', parent_id: 'cap2', sort_order: 0, status: 'draft' },
  ];

  function datos(cmd, args) {
    switch (cmd) {
      case 'get_app_settings':
        // La licencia ya se da por aceptada: si no, el dialogo tapa la
        // aplicacion entera y no se puede ver nada mas. Con --eula se
        // fuerza lo contrario, para mirar esa pantalla, que es la primera
        // que ve quien instala la aplicacion.
        return JSON.stringify({
          theme: 'midnight',
          language: 'es',
          eulaAccepted: window.__EULA_ACEPTADA__ !== false,
          eulaAcceptedVersion: '1.0',
          showWordCount: true,
          openLastProjectOnStart: true,
          interfaceZoom: 1,
          fontFamily: 'sans',
          fontSize: 18,
          lineHeight: 1.75,
        });
      case 'get_recent_projects':
        return [{ path: '/data/user/0/com.aetheria.editor/files/projects/el-faro-de-la-memoria.aer',
                  title: 'El faro de la Memoria', author: 'Carmen', genre: 'Fantasía',
                  last_opened: '2026-01-02T00:00:00Z', kind: 'novel' }];
      case 'get_local_library': return [];
      case 'get_open_saga': return null;
      case 'open_project': return proyecto;
      case 'get_project_metadata': return proyecto;
      case 'get_project_settings':
        return { theme: 'midnight', focus_mode: 'standard', auto_save_enabled: true,
                 auto_save_interval_minutes: 5, language: 'es', writing_style: 'creative',
                 centered_writing_mode: false, centered_writing_position: 50 };
      case 'get_manuscript_nodes': return escenas;
      case 'get_scene_content': return '<p>La niebla cubría el puerto y apenas se veía la torre del faro.</p>';
      case 'get_scene_plain_text': return 'La niebla cubría el puerto.';
      // El autoguardado pasa por aqui: si no, el editor peta al guardar.
      case 'auto_convert_mentions': return args?.content ?? '';
      case 'update_scene_content': return null;
      case 'save_scene': return null;
      // El universo llega en camelCase: asi lo serializa Rust.
      case 'get_universe':
        return { entries: universo.entries, categories: universo.categories,
                 entryTypes: universo.entryTypes, relations: [], blocks: [] };
      // Esta otra devuelve solo las categorias.
      case 'get_universe_data': return universo.categories;
      case 'get_writing_metrics': return metricas();
      case 'get_daily_goal_progress':
        return { dailyGoal: 500, wordsToday: 480, goalProgress: 0.96 };
      case 'get_character_tracking':
        return [{ character_id: 'e1', character_name: 'Marina Vall', character_status: 'alive',
                  total_appearances: 3, chapter_ids: ['cap1'], scene_ids: ['esc1', 'esc2'],
                  first_chapter_index: 0, last_chapter_index: 0,
                  first_appearance: 'esc1', last_appearance: 'esc2',
                  appearance_percentage: 0.25 }];
      case 'get_style_report':
        return { totalWords: 12480, totalSentences: 690, averageSentenceLength: 18.1,
                 dialogueShare: 0.32, adverbCount: 210, sceneCount: 7,
                 repeatedPhrases: [], fillerWords: [], repeatedWords: [],
                 narrationVerbs: [], topWords: [] };
      case 'get_corkboard_data': return corkboard;
      case 'get_timeline_events': return [eventoLineaTiempo()];
      case 'get_calendars': return [calendario()];
      case 'get_tab_state': return null;
      case 'get_workspace_state':
        return { sidebar_expanded: true, right_panel_expanded: true, sidebar_width: 288,
                 right_panel_width: 384, active_view: 'manuscript', active_scene_id: 'esc1',
                 expanded_node_ids: ['cap1', 'cap2'], tree_scroll_position: 0,
                 editor_scroll_position: 0 };
      case 'get_backup_status': return { has_backup: true, pending: false };
      case 'list_snapshots': return [];
      case 'list_scene_revisions': return [];
      case 'list_project_scene_revisions': return [];
      case 'get_scene_revision': return null;
      case 'get_personal_dictionary': return [];
      case 'get_lore_appearances': return { byEntity: {}, byScene: {} };
      case 'get_chapters_info': return [];
      case 'get_scenes_for_character': return [];
      case 'get_project_progress':
        return { last_scene_title: 'El faro', scenes_total: 12, scenes_written: 7 };
      case 'get_project_migration_info':
        return { needed: false, from_version: 9, to_version: 9 };
      case 'check_app_update': return { available: false };
      default: return null;
    }
  }

  /** Un historial diario de escritura, para que el mapa de calor tenga algo. */
  function metricas() {
    const dias = [];
    const hoy = new Date('2026-01-20T00:00:00Z');
    for (let i = 60; i >= 0; i--) {
      const dia = new Date(hoy.getTime() - i * 86400000);
      const escrito = i % 7 === 3 ? 0 : 120 + ((i * 137) % 700);
      dias.push({
        day: dia.toISOString().slice(0, 10),
        wordsAdded: escrito,
        totalWords: 12480 - i * 40,
        sessions: escrito > 0 ? 1 + (i % 3) : 0,
        activeMinutes: escrito > 0 ? 20 + (i % 45) : 0,
        scenesTouched: escrito > 0 ? 1 + (i % 4) : 0,
        isEstimated: false,
      });
    }
    return {
      totalWords: 12480, totalChapters: 2, totalScenes: 12,
      wordsToday: 480, words7d: 3200, words14d: 6100, words30d: 9800,
      currentStreak: 5, bestStreak: 12, daysWritten: 23, averagePerDay: 542,
      totalSessions: 41, totalMinutes: 3200, dailyGoal: 500, goalProgress: 0.96,
      days: dias,
      chapters: [
        { id: 'cap1', title: 'Capítulo primero', words: 7200, scenes: 7, wordsLast30d: 3400 },
        { id: 'cap2', title: 'Capítulo segundo', words: 5280, scenes: 5, wordsLast30d: 2800 },
      ],
      topScenes: [
        { id: 'esc1', title: 'La llegada al puerto', words: 2140, chapterTitle: 'Capítulo primero' },
        { id: 'esc3', title: 'El faro', words: 1870, chapterTitle: 'Capítulo segundo' },
      ],
      hasEstimatedHistory: false,
    };
  }

  function eventoLineaTiempo() {
    return { id: 'ev1', scene_id: 'esc1', calendar_id: null, year: 2026, month: 1,
             day: 12, hour: 10, minute: 30, title: 'La llegada al puerto',
             description: 'La niebla cubre el puerto.' };
  }

  function calendario() {
    return { id: 'cal1', name: 'Del relato', months_json: '[]', days_per_week: 7,
             era_name: null };
  }

  const universo = {
    entries: [
      { id: 'e1', name: 'Marina Vall', entryType: 'character', categoryId: 'c1',
        briefDescription: 'La farera que llega al puerto.', aliases: ['Marina'],
        icon: 'user', isFeatured: true, tags: [], metadata: {},
        createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-02T00:00:00Z' },
      { id: 'e2', name: 'El faro', entryType: 'location', categoryId: 'c2',
        briefDescription: 'La torre de la costa.', aliases: ['La torre'],
        icon: 'map-pin', isFeatured: false, tags: [], metadata: {},
        createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-02T00:00:00Z' },
    ],
    categories: [
      { id: 'c1', name: 'Personajes', color: '#f0c040', icon: 'users', sortOrder: 0,
        createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' },
      { id: 'c2', name: 'Lugares', color: '#60a5fa', icon: 'map-pin', sortOrder: 1,
        createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' },
    ],
    entryTypes: [
      { id: 'character', nameEs: 'Personaje', nameEn: 'Character', icon: 'user', color: '#f0c040' },
      { id: 'location', nameEs: 'Lugar', nameEn: 'Location', icon: 'map-pin', color: '#60a5fa' },
    ],
    relations: [],
  };

  const corkboard = {
    cards: [
      { id: 'n1', title: 'La llegada al puerto', synopsis: 'Marina llega al puerto entre la niebla.',
        status: 'draft', words: 2140, number: '1', chapter_id: 'cap1',
        chapter_title: 'Capítulo primero', parent_id: 'cap1', order: 0,
        tags: [], entities: [], warnings: [] },
      { id: 'n2', title: 'La carta que nunca llegó', synopsis: 'Una carta sin destinatario.',
        status: 'draft', words: 980, number: '2', chapter_id: 'cap1',
        chapter_title: 'Capítulo primero', parent_id: 'cap1', order: 1,
        tags: [], entities: [], warnings: [] },
      { id: 'n3', title: 'El faro', synopsis: 'La torre encendida al amanecer.',
        status: 'draft', words: 1870, number: '3', chapter_id: 'cap2',
        chapter_title: 'Capítulo segundo', parent_id: 'cap2', order: 0,
        tags: [], entities: [], warnings: [] },
    ],
    total_words: 4990,
    total_scenes: 3,
    entity_types: [],
    tags: [],
    entities: [],
  };

  window.__TAURI_INTERNALS__ = {
    invoke: async (cmd, args) => datos(cmd, args),
    transformCallback: (cb) => { const id = siguiente++; callbacks[id] = cb; return id; },
    convertFileSrc: (p) => p,
    metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
    unregisterListener: () => {},
    plugins: {},
  };

  // El plugin de eventos de Tauri tiene sus propios internos.
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = {
    unregisterListener: () => {},
  };
})();
`;

/** Cliente minimo del protocolo de DevTools. */
class Devtools {
  constructor(socket) {
    this.socket = socket;
    this.id = 0;
    this.pendientes = new Map();
    this.consola = [];
  }

  static async conectar(url) {
    const socket = new WebSocket(url);
    await new Promise((resolver, rechazar) => {
      socket.addEventListener('open', resolver, { once: true });
      socket.addEventListener('error', rechazar, { once: true });
    });

    const cliente = new Devtools(socket);
    socket.addEventListener('message', (evento) => {
      const mensaje = JSON.parse(evento.data);
      if (mensaje.id && cliente.pendientes.has(mensaje.id)) {
        const { resolver, rechazar } = cliente.pendientes.get(mensaje.id);
        cliente.pendientes.delete(mensaje.id);
        if (mensaje.error) rechazar(new Error(JSON.stringify(mensaje.error)));
        else resolver(mensaje.result);
      } else {
        cliente.consola.push(mensaje);
      }
    });

    return cliente;
  }

  enviar(metodo, parametros = {}) {
    const id = ++this.id;
    return new Promise((resolver, rechazar) => {
      this.pendientes.set(id, { resolver, rechazar });
      this.socket.send(JSON.stringify({ id, method: metodo, params: parametros }));
    });
  }

  async evaluar(expresion) {
    const resultado = await this.enviar('Runtime.evaluate', {
      expression: expresion,
      returnByValue: true,
      awaitPromise: true,
    });
    return resultado?.result?.value;
  }

  /** Los errores y avisos que ha escrito la pagina. */
  errores() {
    const salida = [];
    for (const mensaje of this.consola) {
      if (mensaje.method === 'Runtime.exceptionThrown') {
        const d = mensaje.params?.exceptionDetails;
        salida.push(`EXCEPCION: ${d?.exception?.description || d?.text}`);
      }
      if (mensaje.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(mensaje.params?.type)) {
        const texto = (mensaje.params.args || [])
          .map((a) => a.value ?? a.description ?? '')
          .join(' ');
        salida.push(`${mensaje.params.type.toUpperCase()}: ${texto}`);
      }
      if (mensaje.method === 'Log.entryAdded' && ['error'].includes(mensaje.params?.entry?.level)) {
        salida.push(`LOG: ${mensaje.params.entry.text}`);
      }
    }
    return salida;
  }
}

/** Busca el Chrome instalado. */
function buscarChrome(rutaIndicada) {
  if (rutaIndicada) return rutaIndicada;
  for (const ruta of CHROME_POR_DEFECTO) {
    if (existsSync(ruta)) return ruta;
  }
  throw new Error('No se encuentra Chrome. Indica la ruta con --chrome.');
}

/** Espera a que el puerto de DevTools responda. */
async function esperarDevtools(puerto, intentos = 120) {
  for (let i = 0; i < intentos; i++) {
    try {
      const respuesta = await fetch(`http://127.0.0.1:${puerto}/json/version`);
      if (respuesta.ok) return await respuesta.json();
    } catch {
      // todavia no esta listo
    }
    await sleep(500);
  }
  throw new Error('Chrome no abrio el puerto de DevTools.');
}

/**
 * Emula un telefono: tamano, escala y eventos tactiles.
 */
async function emularTelefono(devtools, ancho, alto, userAgent) {
  await devtools.enviar('Emulation.setDeviceMetricsOverride', {
    width: ancho,
    height: alto,
    deviceScaleFactor: 2,
    mobile: true,
  });

  await devtools.enviar('Emulation.setTouchEmulationEnabled', {
    enabled: true,
    maxTouchPoints: 5,
  });

  // El movil no tiene barra de direcciones: el contenido va de borde a borde.
  await devtools.enviar('Emulation.setEmitTouchEventsForMouse', {
    enabled: true,
    configuration: 'mobile',
  });

  if (userAgent) {
    await devtools.enviar('Emulation.setUserAgentOverride', {
      userAgent,
      platform: 'Linux armv8l',
    });
  }
}

/** Guarda una captura. */
async function capturar(devtools, ruta) {
  const { data } = await devtools.enviar('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: false,
  });
  writeFileSync(ruta, Buffer.from(data, 'base64'));
  console.log(`  ${ruta}`);
}

/** Pulsa un boton del menu lateral por su texto. */
async function irA(devtools, texto) {
  return devtools.evaluar(`
    (() => {
      const nav = document.querySelector('nav');
      if (!nav) return 'sin menu';
      const b = Array.from(nav.querySelectorAll('button')).find(
        (x) => (x.textContent || '').trim() === ${JSON.stringify(texto)}
      );
      if (!b) return 'no encontrado';
      b.click();
      return 'ok';
    })()
  `);
}

/**
 * Espera a que la aplicacion este en pie.
 *
 * Devuelve true si el menu lateral ha aparecido. Da margen porque la
 * primera vez el servidor de desarrollo tiene que compilar los modulos.
 */
async function esperarApp(devtools, intentos = 60) {
  for (let i = 0; i < intentos; i++) {
    const lista = await devtools.evaluar(
      `!!document.querySelector('nav') || !!document.querySelector('main')`
    );
    if (lista) {
      // Un respiro para que la primera vista termine de pintar.
      await sleep(1500);
      return true;
    }
    await sleep(1000);
  }
  return false;
}

/**
 * Botones dentro de botones.
 *
 * En HTML no se puede anidar un boton dentro de otro: el navegador lo
 * corrige solo, y en un movil el toque puede acabar en el boton de dentro
 * cuando se queria pulsar el de fuera.
 */
async function buscarNidosInvalidos(devtools) {
  return devtools.evaluar(`
    (() => {
      const malos = [];
      document.querySelectorAll('button button, button a, a button').forEach((el) => {
        const padre = el.closest('button, a');
        if (!padre) return;
        const describir = (x) =>
          x.tagName.toLowerCase() +
          (x.className && typeof x.className === 'string'
            ? '.' + x.className.split(' ').slice(0, 4).join('.')
            : '');
        malos.push({
          dentro: describir(el),
          fuera: describir(padre),
          texto: (padre.textContent || '').trim().slice(0, 30),
        });
      });
      return malos.slice(0, 6);
    })()
  `);
}

/**
 * Los elementos que se salen de la pantalla.
 *
 * Es el sintoma principal de una interfaz que no cabe: el contenido no se
 * ve, y ademas la pagina entera se puede desplazar en horizontal.
 *
 * Los elementos que viven dentro de un contenedor con scroll horizontal no
 * cuentan: una tabla ancha dentro de un `overflow-x-auto` se puede desplazar
 * con el dedo, y eso es lo que se quiere. Lo que no vale es que el documento
 * entero se desplace, o que un bloque que deberia caber se salga.
 */
async function medirDesbordamiento(devtools) {
  return devtools.evaluar(`
    (() => {
      const limite = document.documentElement.clientWidth;
      const pagina = document.documentElement;

      const estaDentroDeUnScroll = (el) => {
        let padre = el.parentElement;
        while (padre && padre !== document.body) {
          const estilo = getComputedStyle(padre);
          if (['auto', 'scroll', 'hidden'].includes(estilo.overflowX)) return true;
          padre = padre.parentElement;
        }
        return false;
      };

      const fuera = [];
      document.querySelectorAll('*').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.right <= limite + 1) return;
        if (estaDentroDeUnScroll(el)) return;
        fuera.push({
          etiqueta: el.tagName.toLowerCase() + (el.className && typeof el.className === 'string'
            ? '.' + el.className.split(' ').slice(0, 4).join('.') : ''),
          ancho: Math.round(r.width),
          derecha: Math.round(r.right),
        });
      });

      // Que la pagina entera se desplace en horizontal es el fallo grave:
      // significa que el cuerpo del documento es mas ancho que la pantalla.
      const documentoSeDesplaza = pagina.scrollWidth > pagina.clientWidth + 1;

      return {
        limite,
        documentoSeDesplaza,
        anchoDocumento: pagina.scrollWidth,
        fuera: fuera.slice(0, 12),
      };
    })()
  `);
}

async function principal() {
  const { ancho, alto, salida, chrome, puerto, secciones: filtro, ua, eula } = argumentos();
  const rutaChrome = buscarChrome(chrome);

  // Chrome necesita una ruta absoluta para el perfil: con una relativa no
  // llega a abrir el puerto de DevTools.
  const carpeta = resolve(salida);
  mkdirSync(carpeta, { recursive: true });

  const perfil = mkdtempSync(join(tmpdir(), 'aetheria-chrome-'));
  const registro = join(carpeta, 'chrome.log');

  const salidaChrome = openSync(registro, 'w');

  const proceso = spawn(
    rutaChrome,
    [
      '--headless=new',
      `--remote-debugging-port=${puerto}`,
      `--user-data-dir=${perfil}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      '--hide-scrollbars',
      'about:blank',
    ],
    { stdio: ['ignore', salidaChrome, salidaChrome] },
  );
  proceso.on('error', (e) => console.error('No se pudo lanzar Chrome:', e.message));

  try {
    const version = await esperarDevtools(puerto);

    // Se cierra el navegador por el protocolo, para no tocar el Chrome que
    // tenga abierto la persona.
    const navegador = await Devtools.conectar(version.webSocketDebuggerUrl);

    const destinos = await (await fetch(`http://127.0.0.1:${puerto}/json/list`)).json();
    const pagina = destinos.find((d) => d.type === 'page');
    if (!pagina) throw new Error('No hay ninguna pagina en Chrome.');

    const devtools = await Devtools.conectar(pagina.webSocketDebuggerUrl);

    await devtools.enviar('Page.enable');
    await devtools.enviar('Runtime.enable');
    await devtools.enviar('Log.enable');
    await emularTelefono(devtools, ancho, alto, ua === 'android' ? UA_ANDROID : null);

    // El mock se inyecta antes de que cargue la aplicacion.
    await devtools.enviar('Page.addScriptToEvaluateOnNewDocument', {
      source: `window.__EULA_ACEPTADA__ = ${eula ? 'false' : 'true'};`,
    });
    await devtools.enviar('Page.addScriptToEvaluateOnNewDocument', { source: MOCK });

    console.log(`\n▸ ${ancho}x${alto}`);

    await devtools.enviar('Page.navigate', { url: URL_APP });

    // No basta con esperar unos segundos: si la maquina esta ocupada
    // compilando, la aplicacion puede tardar mas en aparecer. Se espera a
    // que el menu lateral exista de verdad.
    const lista = await esperarApp(devtools);
    if (!lista) {
      throw new Error('La aplicacion no cargo: no aparece el menu lateral.');
    }

    const etiqueta = `${ancho}x${alto}`;

    // La biblioteca.
    await capturar(devtools, join(carpeta, `00-biblioteca-${etiqueta}.png`));

    // Cada seccion de la aplicacion. Los botones del menu lateral estan en
    // el DOM aunque el cajon este cerrado, asi que se pueden pulsar sin
    // abrirlo.
    const TODAS = [
      ['Métricas', '01-metricas'],
      ['Estilo', '02-estilo'],
      ['Corkboard', '03-corkboard'],
      ['Manuscrito', '04-manuscrito'],
      ['Universo', '05-universo'],
      ['Línea Temporal', '06-linea-temporal'],
      ['Calendarios', '07-calendarios'],
      ['Exportar', '08-exportar'],
      ['Configuración', '09-configuracion'],
    ];

    // Con --secciones se recorren solo algunas: asi cada parte del trabajo
    // se puede medir por separado, sin repetir todo.
    const secciones = filtro
      ? TODAS.filter(([titulo]) => filtro.split(',').map((s) => s.trim()).includes(titulo))
      : TODAS;

    const problemas = [];

    for (const [titulo, nombre] of secciones) {
      const clic = await irA(devtools, titulo);
      if (clic !== 'ok') {
        problemas.push(`No se pudo ir a "${titulo}" (${clic})`);
        continue;
      }

      await sleep(1400);
      await capturar(devtools, join(carpeta, `${nombre}-${etiqueta}.png`));

      const desbordamiento = await medirDesbordamiento(devtools);
      if (desbordamiento.documentoSeDesplaza) {
        problemas.push(
          `${titulo}: la pagina entera se desplaza en horizontal ` +
            `(${desbordamiento.anchoDocumento}px en ${desbordamiento.limite}px)`
        );
      }
      if (desbordamiento.fuera.length > 0) {
        problemas.push(
          `${titulo}: ${desbordamiento.fuera.length} elementos se salen ` +
            `(${desbordamiento.fuera.slice(0, 3).map((e) => e.etiqueta).join(', ')})`
        );
      }

      const nidos = await buscarNidosInvalidos(devtools);
      if (nidos.length > 0) {
        problemas.push(
          `${titulo}: ${nidos.length} botones dentro de otros botones ` +
            `(${nidos.slice(0, 2).map((n) => `${n.dentro} EN ${n.fuera}`).join(', ')})`
        );
      }
    }

    // El menu lateral desplegado.
    await devtools.evaluar(`
      (() => {
        const b = Array.from(document.querySelectorAll('button')).find(
          (x) => (x.getAttribute('aria-label') || '') === 'Menú'
        );
        if (b) { b.click(); return 'ok'; }
        return 'no encontrado';
      })()
    `);
    await sleep(900);
    await capturar(devtools, join(carpeta, `10-menu-${etiqueta}.png`));

    // El editor de una escena, que es donde mas se escribe.
    await irA(devtools, 'Manuscrito');
    await sleep(1600);

    // Para ver el editor hay que abrir una escena del arbol: si no, sale el
    // cartel de "ninguna escena seleccionada" y no se ve nada.
    const escena = await devtools.evaluar(`
      (() => {
        const texto = 'La llegada al puerto';
        const candidatos = Array.from(document.querySelectorAll('button, [role="treeitem"], li, div'));
        const el = candidatos.find((x) => {
          if (x.querySelector('button, [role="treeitem"]')) return false;
          return (x.textContent || '').trim() === texto;
        });
        if (!el) return 'no encontrada';
        el.click();
        return 'ok';
      })()
    `);
    if (escena === 'ok') {
      await sleep(1800);
    } else {
      // Si el arbol esta cerrado, se abre con el boton del movil.
      await devtools.evaluar(`
        (() => {
          const b = Array.from(document.querySelectorAll('button')).find(
            (x) => (x.textContent || '').trim() === 'Manuscrito'
          );
          if (b) { b.click(); return 'ok'; }
          return 'no encontrado';
        })()
      `);
      await sleep(1200);
      await devtools.evaluar(`
        (() => {
          const texto = 'La llegada al puerto';
          const candidatos = Array.from(document.querySelectorAll('button, li, div'));
          const el = candidatos.find((x) => {
            if (x.querySelector('button')) return false;
            return (x.textContent || '').trim() === texto;
          });
          if (el) { el.click(); return 'ok'; }
          return 'no encontrada';
        })()
      `);
      await sleep(1800);
    }

    await capturar(devtools, join(carpeta, `11-editor-${etiqueta}.png`));

    const desbordamientoEditor = await medirDesbordamiento(devtools);
    if (desbordamientoEditor.documentoSeDesplaza) {
      problemas.push(
        `Editor: la pagina se desplaza en horizontal ` +
          `(${desbordamientoEditor.anchoDocumento}px en ${desbordamientoEditor.limite}px)`
      );
    }
    if (desbordamientoEditor.fuera.length > 0) {
      problemas.push(
        `Editor: ${desbordamientoEditor.fuera.length} elementos se salen ` +
          `(${desbordamientoEditor.fuera.slice(0, 3).map((e) => e.etiqueta).join(', ')})`
      );
    }

    if (problemas.length > 0) {
      console.log('\n  Problemas de la disposicion:');
      for (const problema of problemas) console.log(`    - ${problema}`);
    } else {
      console.log('\n  Ninguna seccion se sale de la pantalla.');
    }

    const errores = devtools.errores();
    if (errores.length > 0) {
      console.log(`\n  ${errores.length} errores en la pagina:`);
      for (const error of errores.slice(0, 6)) {
        console.log(`    ${error.split('\n').slice(0, 5).join('\n      ')}`);
      }
    }

    console.log('');
    await navegador.enviar('Browser.close').catch(() => {});
  } catch (error) {
    console.error('Fallo la previsualizacion:', error.message);
    try {
      console.error('--- chrome.log ---\n' + readFileSync(registro, 'utf8').slice(-2000));
    } catch {
      // no hay registro
    }
    process.exitCode = 1;
  } finally {
    closeSync(salidaChrome);
    try {
      proceso.kill();
    } catch {
      // ya estaba cerrado
    }
  }
}

principal().catch((error) => {
  console.error('Fallo la previsualizacion:', error.message);
  process.exitCode = 1;
});
