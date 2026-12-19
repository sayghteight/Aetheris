// Mock temporal de la IPC de Tauri para la verificacion visual en el
// navegador. NO es parte de la aplicacion: se borra al terminar.
(function () {
  const N = (id, parent_id, title, type, sort_order, status, synopsis) => ({
    id,
    parent_id,
    title,
    type,
    sort_order,
    status,
    synopsis: synopsis ?? null,
    content: '',
    color: null,
    tags: null,
    writing_goals: null,
    author_notes: null,
    created_at: null,
    updated_at: null,
  });

  const mock = {
    nodes: [
      N('p1', null, 'Acto I', 'part', 1, 'draft'),
      N('c1', 'p1', 'Capítulo I', 'chapter', 1, 'draft'),
      N('e1', 'c1', 'La llegada', 'scene', 1, 'draft', 'Serena llega a la Ciudad.'),
      N('e2', 'c1', 'El mercado', 'scene', 2, 'review', 'La Ciudad huele a sal y a miedo.'),
      N('c2', 'p1', 'Capítulo II', 'chapter', 2, 'draft'),
      N('e3', 'c2', 'La huida', 'scene', 1, 'final', 'Serena escapa por el muelle.'),
    ],
    log: [],
  };
  window.__mock = mock;

  const metricas = {
    totalWords: 360,
    totalChapters: 2,
    totalScenes: 3,
    wordsToday: 0,
    words7d: 0,
    words14d: 0,
    words30d: 0,
    currentStreak: 0,
    bestStreak: 0,
    daysWritten: 0,
    averagePerDay: 0,
    totalSessions: 0,
    totalMinutes: 0,
    dailyGoal: 500,
    goalProgress: 0,
    days: [],
    chapters: [],
    topScenes: [],
    hasEstimatedHistory: false,
  };

  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = {
    unregisterListener: () => {},
  };

  window.__TAURI_INTERNALS__ = {
    transformCallback: (cb) => {
      const id = Math.floor(Math.random() * 1e9);
      window['__cb' + id] = cb;
      return id;
    },
    convertFileSrc: (p) => p,
    metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
    invoke: async (cmd, args) => {
      mock.log.push(cmd);
      switch (cmd) {
        case 'get_manuscript_nodes':
          return mock.nodes.map((n) => ({ ...n }));
        case 'set_node_status': {
          const n = mock.nodes.find((x) => x.id === args.nodeId);
          if (n) n.status = args.status;
          return null;
        }
        case 'list_scene_revisions':
          return [];
        case 'get_scene_content':
          return '';
        case 'auto_convert_mentions':
          return args && typeof args.content === 'string' ? args.content : '';
        case 'update_scene_content':
          return null;
        case 'get_lore_appearances':
          return { byEntity: {}, byScene: {} };
        case 'get_universe':
          return { categories: [], entries: [], entryTypes: [], relations: [], blocks: [] };
        case 'get_universe_data':
          return [];
        case 'get_personal_dictionary':
          return [];
        case 'get_writing_metrics':
          return metricas;
        case 'get_daily_goal_progress':
          return { dailyGoal: 500, wordsToday: 0, goalProgress: 0 };
        case 'get_project_settings':
          return { focus_mode: false };
        case 'get_workspace_state':
          return {
            sidebar_expanded: true,
            right_panel_expanded: true,
            sidebar_width: 260,
            right_panel_width: 320,
            active_view: 'manuscript',
            active_scene_id: 'e2',
            expanded_node_ids: ['p1', 'c1'],
            tree_scroll_position: 0,
            editor_scroll_position: 0,
          };
        case 'check_app_update':
          return { available: false, installable: false, version: '', notes: '' };
        case 'get_app_settings':
          if (args && args.key === 'app_settings') {
            return JSON.stringify({
              eulaAccepted: true,
              eulaAcceptedVersion: '1.0',
              spellCheckEnabled: false,
              openLastProjectOnStart: false,
            });
          }
          return null;
        case 'plugin:event|listen':
          return 1;
        case 'plugin:event|unlisten':
          return { unregisterListener: () => {} };
        case 'open_project':
          return {
            id: 'demo',
            title: 'La Ciudad de Sal',
            author: 'Darksoldiers',
            description: null,
            genre: 'Fantasía',
            synopsis: null,
            created_at: null,
            updated_at: null,
          };
        case 'get_recent_projects':
          return [
            {
              path: 'C:/demo/ultima.aer',
              title: 'La Ciudad de Sal',
              author: 'Darksoldiers',
              genre: 'Fantasía',
              last_opened: '2026-12-19T00:00:00Z',
            },
          ];
        case 'get_chapters_info':
          return [];
        case 'get_character_tracking':
          return [];
        default:
          return null;
      }
    },
  };
})();
