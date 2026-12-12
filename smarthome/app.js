const APP_VERSION_NUM = '1.1.2';
const APP_VERSION = `v${APP_VERSION_NUM}`;
const STORAGE_KEY = 'smarthome_dashboard_data_v2';
const UPDATED_AT_KEY = 'smarthome_dashboard_updated_at';
const CLOUD_URL_KEY = 'smarthome_dashboard_cloud_url';
const DEFAULT_CLOUD_URL = 'https://script.google.com/macros/s/AKfycbxS2DVrPYTQirhnF43CS89pkcI3DIKHfDXFWE53XlYMRR2nx30Mm7oI7jgmbAY0qxOy6Q/exec';
const CLOUD_SYNC_TOKEN = 'SH-2026-VJBACKHAUS';
const THEME_KEY = 'smarthome_dashboard_theme';
const LAYOUT_KEY = 'smarthome_dashboard_layout';

const HUB_OPTIONS = [
  'Direkt Alexa',
  'SwitchBot Hub 2',
  'SwitchBot Hub Mini',
  'Sonstiges'
];

const ROOMS = [
  { id: 'unassigned', name: 'Noch zuordnen', icon: '📥', defaultHub: 'Direkt Alexa', isInbox: true },
  { id: 'wohnung', name: 'Wohnung', icon: '🏠', defaultHub: 'Direkt Alexa' },
  { id: 'wohnzimmer', name: 'Wohnzimmer', icon: '🛋️', defaultHub: 'SwitchBot Hub 2' },
  { id: 'wohlfuehlzimmer', name: 'Wohlfühlzimmer', icon: '✨', defaultHub: 'SwitchBot Hub Mini' },
  { id: 'kueche', name: 'Küche', icon: '🍳', defaultHub: 'Direkt Alexa' },
  { id: 'bad', name: 'Bad', icon: '🛁', defaultHub: 'Direkt Alexa' },
  { id: 'schlafzimmer', name: 'Schlafzimmer', icon: '🛏️', defaultHub: 'Direkt Alexa' },
  { id: 'flur', name: 'Flur', icon: '🚪', defaultHub: 'Direkt Alexa' },
  { id: 'balkon', name: 'Balkon', icon: '🌿', defaultHub: 'Direkt Alexa' }
];

const DEFAULT_DATA = {
  commands: [
    /* ===================== WOHNUNG INSGESAMT ===================== */
    {
      id: 'cmd-01',
      phrase: 'Alexa, guten Morgen',
      room: 'wohnung',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: 'Morgen-Routine'
    },
    {
      id: 'cmd-02',
      phrase: '⏰ Licht bei Sonnenuntergang',
      room: 'wohnung',
      hub: 'Direkt Alexa',
      scene: '',
      steps: 'Automatischer Zeitplan bei Sonnenuntergang',
      remotes: [],
      note: 'Zeitgesteuerte Routine (kein Sprachbefehl nötig)'
    },
    {
      id: 'cmd-03',
      phrase: '🏠 Morgen-Briefing',
      room: 'wohnung',
      hub: 'Direkt Alexa',
      scene: '',
      steps: 'Smart-Home-Auslöser',
      remotes: [],
      note: 'Ausgelöst durch Smart-Home-Ereignis'
    },
    {
      id: 'cmd-04',
      phrase: 'Alexa, schalte alle Lichter an',
      room: 'wohnung',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-05',
      phrase: 'Alexa, schalte alle Lichter aus',
      room: 'wohnung',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-06',
      phrase: 'Alexa, schalte alles aus',
      room: 'wohnung',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-07',
      phrase: 'Alexa, wir möchten ins Bett gehen',
      room: 'wohnung',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: 'Abend-/Schlafenszeit-Routine'
    },
    {
      id: 'cmd-08',
      phrase: 'Alexa, fahre zurück zur Station',
      room: 'wohnung',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: 'Saugroboter zurück zur Ladestation'
    },
    {
      id: 'cmd-09',
      phrase: 'Alexa, reinige den Flur',
      room: 'flur',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: 'Saugroboter: Flur'
    },

    /* ===================== WOHNZIMMER ===================== */
    {
      id: 'cmd-10',
      phrase: 'Alexa, schalte Apple TV an',
      room: 'wohnzimmer',
      hub: 'SwitchBot Hub 2',
      scene: 'Apple TV an',
      steps: 'Apple TV an → LG an → Quelle → Quelle → 3–4 Sek. warten (HDMI 3)',
      remotes: ['Apple TV', 'LG Apple', 'Samsung HW 5500'],
      note: 'Samsung HW 5500 Soundbar schaltet sich über den LG automatisch mit ein.'
    },
    {
      id: 'cmd-11',
      phrase: 'Alexa, schalte Apple TV aus',
      room: 'wohnzimmer',
      hub: 'SwitchBot Hub 2',
      scene: 'Apple TV aus',
      steps: 'Apple TV Menü → LG Apple Ein/Aus',
      remotes: ['Apple TV', 'LG Apple', 'Samsung HW 5500'],
      note: 'Soundbar geht mit dem LG aus; Apple TV schläft nach 15 Min. automatisch.'
    },
    {
      id: 'cmd-12',
      phrase: 'Alexa, schalte den Fernseher an',
      room: 'wohnzimmer',
      hub: 'SwitchBot Hub 2',
      scene: '',
      steps: '',
      remotes: ['LG', 'Samsung HW 5500', 'Sky Q'],
      note: ''
    },
    {
      id: 'cmd-13',
      phrase: 'Alexa, schalte den Fernseher aus',
      room: 'wohnzimmer',
      hub: 'SwitchBot Hub 2',
      scene: '',
      steps: '',
      remotes: ['LG', 'Samsung HW 5500'],
      note: ''
    },
    {
      id: 'cmd-14',
      phrase: 'Alexa, zurück zum Fernsehen',
      room: 'wohnzimmer',
      hub: 'SwitchBot Hub 2',
      scene: '',
      steps: '',
      remotes: ['LG', 'Sky Q'],
      note: ''
    },
    {
      id: 'cmd-15',
      phrase: 'Alexa, schalte Netflix an',
      room: 'wohnzimmer',
      hub: 'SwitchBot Hub 2',
      scene: '',
      steps: '',
      remotes: ['LG'],
      note: ''
    },
    {
      id: 'cmd-16',
      phrase: 'Alexa, schalte ARD ein',
      room: 'wohnzimmer',
      hub: 'SwitchBot Hub 2',
      scene: '',
      steps: '',
      remotes: ['Sky Sender'],
      note: 'TV-Senderwahl'
    },
    {
      id: 'cmd-17',
      phrase: 'Alexa, schalte ZDF an',
      room: 'wohnzimmer',
      hub: 'SwitchBot Hub 2',
      scene: '',
      steps: '',
      remotes: ['Sky Sender'],
      note: 'TV-Senderwahl'
    },
    {
      id: 'cmd-18',
      phrase: 'Alexa, schalte BR an',
      room: 'wohnzimmer',
      hub: 'SwitchBot Hub 2',
      scene: '',
      steps: '',
      remotes: ['Sky Sender'],
      note: 'TV-Senderwahl'
    },
    {
      id: 'cmd-19',
      phrase: 'Alexa, schalte NDR an',
      room: 'wohnzimmer',
      hub: 'SwitchBot Hub 2',
      scene: '',
      steps: '',
      remotes: ['Sky Sender'],
      note: 'TV-Senderwahl'
    },
    {
      id: 'cmd-20',
      phrase: 'Alexa, schalte Dreisat an',
      room: 'wohnzimmer',
      hub: 'SwitchBot Hub 2',
      scene: '',
      steps: '',
      remotes: ['Sky Sender'],
      note: 'TV-Senderwahl'
    },
    {
      id: 'cmd-21',
      phrase: 'Alexa, schalte RTL an',
      room: 'wohnzimmer',
      hub: 'SwitchBot Hub 2',
      scene: '',
      steps: '',
      remotes: ['Sky Sender'],
      note: 'TV-Senderwahl'
    },
    {
      id: 'cmd-22',
      phrase: 'Alexa, schalte Sat Eins an',
      room: 'wohnzimmer',
      hub: 'SwitchBot Hub 2',
      scene: '',
      steps: '',
      remotes: ['Sky Sender'],
      note: 'TV-Senderwahl'
    },
    {
      id: 'cmd-23',
      phrase: 'Alexa, schalte das Licht im Wohnzimmer hell an',
      room: 'wohnzimmer',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-24',
      phrase: 'Alexa, schalte das Licht im Wohnzimmer dunkel an',
      room: 'wohnzimmer',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-25',
      phrase: 'Alexa, schalte das Licht im Wohnzimmer aus',
      room: 'wohnzimmer',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-26',
      phrase: 'Alexa, schalte das Licht zum Fernsehen an',
      room: 'wohnzimmer',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-27',
      phrase: 'Alexa, schalte das Licht zum Fernsehen aus',
      room: 'wohnzimmer',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-28',
      phrase: 'Alexa, schalte das Licht zum Lesen an',
      room: 'wohnzimmer',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-29',
      phrase: 'Alexa, schalte das Licht zum Lesen aus',
      room: 'wohnzimmer',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-30',
      phrase: 'Alexa, schalte das Licht zum Essen an',
      room: 'wohnzimmer',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-31',
      phrase: 'Alexa, schalte das Licht zum Essen aus',
      room: 'wohnzimmer',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-32',
      phrase: 'Alexa, reinige das Wohnzimmer',
      room: 'wohnzimmer',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: 'Saugroboter: Wohnzimmer'
    },

    /* ===================== WOHLFÜHLZIMMER ===================== */
    {
      id: 'cmd-33',
      phrase: 'Alexa, schalte den Monitor an',
      room: 'wohlfuehlzimmer',
      hub: 'SwitchBot Hub Mini',
      scene: 'Bildschirm an',
      steps: 'PEAQ TV → Ein/Aus',
      remotes: ['PEAQ TV'],
      note: 'Zweiter Mac-Bildschirm (parkt immer auf dem Mac-Eingang).'
    },
    {
      id: 'cmd-34',
      phrase: 'Alexa, schalte den Monitor aus',
      room: 'wohlfuehlzimmer',
      hub: 'SwitchBot Hub Mini',
      scene: 'Bildschirm aus',
      steps: 'PEAQ TV → Ein/Aus',
      remotes: ['PEAQ TV'],
      note: ''
    },
    {
      id: 'cmd-35',
      phrase: 'Alexa, Monitor Eingang wechseln',
      room: 'wohlfuehlzimmer',
      hub: 'SwitchBot Hub Mini',
      scene: 'Quelle wechseln',
      steps: 'PEAQ TV → Quelle',
      remotes: ['PEAQ TV'],
      note: 'Wechselt direkt zwischen Apple TV und Mac-Eingang.'
    },
    {
      id: 'cmd-36',
      phrase: 'Alexa, schalte Netflix im Wohlfühlzimmer an',
      room: 'wohlfuehlzimmer',
      hub: 'SwitchBot Hub Mini',
      scene: '',
      steps: 'Remote Apple TV Wohlfühlzimmer → Menü (HDMI-CEC weckt PEAQ)',
      remotes: ['Remote Apple TV Wohlfühlzimmer', 'PEAQ TV'],
      note: 'Apple TV 4. Gen schaltet den PEAQ per HDMI-CEC automatisch mit ein.'
    },
    {
      id: 'cmd-37',
      phrase: 'Alexa, schalte Netflix im Wohlfühlzimmer aus',
      room: 'wohlfuehlzimmer',
      hub: 'SwitchBot Hub Mini',
      scene: '',
      steps: 'Apple TV Menü → PEAQ Quelle (zurück auf Mac) → PEAQ Ein/Aus',
      remotes: ['Remote Apple TV Wohlfühlzimmer', 'PEAQ TV'],
      note: 'Park-Trick: PEAQ parkt danach wieder auf dem Mac-Eingang.'
    },
    {
      id: 'cmd-38',
      phrase: 'Alexa, schalte die Deckenleuchte an',
      room: 'wohlfuehlzimmer',
      hub: 'SwitchBot Hub Mini',
      scene: '',
      steps: 'Fernbedienung Deckenleuchte → 100 %',
      remotes: ['Fernbedienung Deckenleuchte'],
      note: 'Eindeutiger Ein-Befehl (100 %).'
    },
    {
      id: 'cmd-39',
      phrase: 'Alexa, schalte die Deckenleuchte gedimmt an',
      room: 'wohlfuehlzimmer',
      hub: 'SwitchBot Hub Mini',
      scene: '',
      steps: 'Fernbedienung Deckenleuchte → 50 %',
      remotes: ['Fernbedienung Deckenleuchte'],
      note: 'Eindeutiger Ein-Befehl (50 %).'
    },
    {
      id: 'cmd-40',
      phrase: 'Alexa, schalte die Deckenleuchte aus',
      room: 'wohlfuehlzimmer',
      hub: 'SwitchBot Hub Mini',
      scene: '',
      steps: 'Fernbedienung Deckenleuchte → 50 % → Ein/Aus',
      remotes: ['Fernbedienung Deckenleuchte'],
      note: 'Garantiert immer aus.'
    },
    {
      id: 'cmd-41',
      phrase: 'Alexa, schalte das Licht im Wohlfühlzimmer an',
      room: 'wohlfuehlzimmer',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-42',
      phrase: 'Alexa, schalte das Licht im Wohlfühlzimmer aus',
      room: 'wohlfuehlzimmer',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-43',
      phrase: 'Alexa, schalte das Licht im Wohlfühlzimmer hell an',
      room: 'wohlfuehlzimmer',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-44',
      phrase: 'Alexa, schalte das Licht im Wohlfühlzimmer dunkel an',
      room: 'wohlfuehlzimmer',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-45',
      phrase: 'Alexa, schalte das Licht zum Lesen im Wohlfühlzimmer an',
      room: 'wohlfuehlzimmer',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-46',
      phrase: 'Alexa, schalte das Officelicht ein',
      room: 'wohlfuehlzimmer',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-47',
      phrase: 'Alexa, starte das Training',
      room: 'wohlfuehlzimmer',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-48',
      phrase: 'Alexa, starte das Training und den Monitor',
      room: 'wohlfuehlzimmer',
      hub: 'SwitchBot Hub Mini',
      scene: '',
      steps: '',
      remotes: ['PEAQ TV'],
      note: ''
    },
    {
      id: 'cmd-49',
      phrase: 'Alexa, beende das Training',
      room: 'wohlfuehlzimmer',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-50',
      phrase: 'Alexa, reinige das Wohlfühlzimmer',
      room: 'wohlfuehlzimmer',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: 'Saugroboter: Wohlfühlzimmer'
    },

    /* ===================== KÜCHE ===================== */
    {
      id: 'cmd-51',
      phrase: 'Alexa, schalte das Licht in der Küche an',
      room: 'kueche',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-52',
      phrase: 'Alexa, schalte das Licht in der Küche aus',
      room: 'kueche',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-53',
      phrase: 'Alexa, schalte alle Lichter in der Küche aus',
      room: 'kueche',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-54',
      phrase: 'Alexa, reinige die Küche',
      room: 'kueche',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: 'Saugroboter: Küche'
    },

    /* ===================== BAD ===================== */
    {
      id: 'cmd-55',
      phrase: 'Alexa, schalte das Licht im Bad an',
      room: 'bad',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-56',
      phrase: 'Alexa, schalte das Licht im Bad aus',
      room: 'bad',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-57',
      phrase: 'Alexa, schalte das Licht im Bad gedimmt an',
      room: 'bad',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-58',
      phrase: 'Alexa, schalte das Licht zum Baden an',
      room: 'bad',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-59',
      phrase: 'Alexa, reinige das Bad',
      room: 'bad',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: 'Saugroboter: Bad'
    },
    {
      id: 'cmd-60',
      phrase: 'Alexa, reinige die Toilette',
      room: 'bad',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: 'Saugroboter: Toilette'
    },

    /* ===================== SCHLAFZIMMER ===================== */
    {
      id: 'cmd-61',
      phrase: 'Alexa, schalte das Licht im Schlafzimmer an',
      room: 'schlafzimmer',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-62',
      phrase: 'Alexa, schalte das Licht im Schlafzimmer aus',
      room: 'schlafzimmer',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-63',
      phrase: 'Alexa, schalte das Licht im Schlafzimmer gedimmt an',
      room: 'schlafzimmer',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-64',
      phrase: 'Alexa, reinige das Schlafzimmer',
      room: 'schlafzimmer',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: 'Saugroboter: Schlafzimmer'
    },

    /* ===================== BALKON ===================== */
    {
      id: 'cmd-65',
      phrase: 'Alexa, schalte das Licht auf dem Balkon an',
      room: 'balkon',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-66',
      phrase: 'Alexa, schalte das Licht auf dem Balkon aus',
      room: 'balkon',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-67',
      phrase: 'Alexa, schalte das Licht auf dem Balkon gedimmt an',
      room: 'balkon',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-68',
      phrase: 'Alexa, schalte das Licht auf dem Balkon dunkel an',
      room: 'balkon',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: ''
    },
    {
      id: 'cmd-69',
      phrase: 'Alexa, reinige den Balkon',
      room: 'balkon',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: 'Saugroboter: Balkon'
    },

    /* ===================== NOCH ZUORDNEN (8 UNKLARE) ===================== */
    {
      id: 'cmd-70',
      phrase: 'Alexa, schalte das Arbeitslicht an',
      room: 'unassigned',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: 'Bitte per Dropdown dem passenden Raum zuordnen'
    },
    {
      id: 'cmd-71',
      phrase: 'Alexa, schalte das Arbeitslicht aus',
      room: 'unassigned',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: 'Bitte per Dropdown dem passenden Raum zuordnen'
    },
    {
      id: 'cmd-72',
      phrase: 'Alexa, schalte das Arbeitslicht rechts an',
      room: 'unassigned',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: 'Bitte per Dropdown dem passenden Raum zuordnen'
    },
    {
      id: 'cmd-73',
      phrase: 'Alexa, schalte das Arbeitslicht rechts aus',
      room: 'unassigned',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: 'Bitte per Dropdown dem passenden Raum zuordnen'
    },
    {
      id: 'cmd-74',
      phrase: 'Alexa, schalte das Schranklicht an',
      room: 'unassigned',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: 'Bitte per Dropdown dem passenden Raum zuordnen'
    },
    {
      id: 'cmd-75',
      phrase: 'Alexa, schalte das Schranklicht aus',
      room: 'unassigned',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: 'Bitte per Dropdown dem passenden Raum zuordnen'
    },
    {
      id: 'cmd-76',
      phrase: 'Alexa, schalte den Steam an',
      room: 'unassigned',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: 'Bitte per Dropdown dem passenden Raum zuordnen'
    },
    {
      id: 'cmd-77',
      phrase: 'Alexa, schalte den Steam aus',
      room: 'unassigned',
      hub: 'Direkt Alexa',
      scene: '',
      steps: '',
      remotes: [],
      note: 'Bitte per Dropdown dem passenden Raum zuordnen'
    }
  ],
  remotes: [
    {
      id: 'rem-lg',
      name: 'LG',
      room: 'wohnzimmer',
      hub: 'SwitchBot Hub 2',
      type: 'Infrarot (TV-Vorlage)',
      buttons: ['Ein/Aus', 'Lautstärke', 'Grundfunktionen'],
      note: 'Basis-Fernbedienung für den LG-Fernseher im Wohnzimmer.'
    },
    {
      id: 'rem-lg-apple',
      name: 'LG Apple',
      room: 'wohnzimmer',
      hub: 'SwitchBot Hub 2',
      type: 'Infrarot (LG OLED55C1-Vorlage)',
      buttons: ['Ein/Aus', 'Quelle / Input', 'Pfeile', 'OK'],
      note: 'Erweiterte LG-Vorlage mit funktionierender Quelle/Input-Taste für HDMI 3.'
    },
    {
      id: 'rem-apple-tv',
      name: 'Apple TV',
      room: 'wohnzimmer',
      hub: 'SwitchBot Hub 2',
      type: 'Infrarot (DVD-Dummy, am Apple TV angelernt)',
      buttons: ['Hoch', 'Runter', 'Links', 'Rechts', 'OK', 'Menü'],
      note: 'Älteres Apple TV ohne HDMI-CEC – Ruhezustand nach 15 Min. aktiv.'
    },
    {
      id: 'rem-samsung-5500',
      name: 'Samsung HW 5500',
      room: 'wohnzimmer',
      hub: 'SwitchBot Hub 2',
      type: 'Soundbar (IR / automatisch über LG)',
      buttons: ['Ein/Aus', 'Lautstärke', 'Quelle'],
      note: 'Schaltet sich automatisch mit dem LG-Fernseher ein und aus.'
    },
    {
      id: 'rem-sky-q',
      name: 'Sky Q',
      room: 'wohnzimmer',
      hub: 'SwitchBot Hub 2',
      type: 'Infrarot (Receiver)',
      buttons: ['Ein/Aus', 'Navigation', 'OK'],
      note: 'Sky Q Receiver im Wohnzimmer.'
    },
    {
      id: 'rem-sky-sender',
      name: 'Sky Sender',
      room: 'wohnzimmer',
      hub: 'SwitchBot Hub 2',
      type: 'Infrarot (Sender / Favoriten)',
      buttons: ['Senderwahl', 'Ziffern'],
      note: 'Sendersteuerung für Sky.'
    },
    {
      id: 'rem-peaq-tv',
      name: 'PEAQ TV',
      room: 'wohlfuehlzimmer',
      hub: 'SwitchBot Hub Mini',
      type: 'Infrarot (manuell angelernt)',
      buttons: ['Ein/Aus', 'Quelle'],
      note: 'Zweiter Bildschirm für den Mac + Anzeige für Apple TV 4. Gen.'
    },
    {
      id: 'rem-atv-wf',
      name: 'Remote Apple TV Wohlfühlzimmer',
      room: 'wohlfuehlzimmer',
      hub: 'SwitchBot Hub Mini',
      type: 'Infrarot (DVD-Dummy) + HDMI-CEC',
      buttons: ['Hoch', 'Runter', 'Links', 'Rechts', 'OK', 'Menü'],
      note: 'Apple TV 4. Gen – weckt den PEAQ per HDMI-CEC automatisch mit auf.'
    },
    {
      id: 'rem-deckenleuchte',
      name: 'Fernbedienung Deckenleuchte',
      room: 'wohlfuehlzimmer',
      hub: 'SwitchBot Hub Mini',
      type: 'Infrarot (manuell angelernt)',
      buttons: ['Ein/Aus', '50 %', '100 %'],
      note: '50 % und 100 % schalten die Leuchte auch aus dem Aus-Zustand direkt ein.'
    }
  ]
};

// State
let state = loadData();
let activeRoom = 'wohnung';
let activeView = 'all';
let activeLayout = localStorage.getItem(LAYOUT_KEY) || 'cards';
let activeHub = 'all';
let searchQuery = '';

// DOM Refs
const roomBarEl = document.getElementById('room-bar');
const contentEl = document.getElementById('dashboard-content');
const searchInput = document.getElementById('search-input');
const toastEl = document.getElementById('toast');

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_DATA);
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.commands) || !Array.isArray(parsed.remotes)) {
      return structuredClone(DEFAULT_DATA);
    }
    return parsed;
  } catch {
    return structuredClone(DEFAULT_DATA);
  }
}

let cloudSyncBusy = false;
let cloudSyncStatus = 'local'; // 'local' | 'syncing' | 'synced' | 'error'

function getCloudUrl() {
  return (localStorage.getItem(CLOUD_URL_KEY) || DEFAULT_CLOUD_URL || '').trim();
}

function updateSyncBadge(status, detailText = '') {
  cloudSyncStatus = status;
  const pill = document.getElementById('btn-sync');
  const icon = document.getElementById('sync-icon');
  const label = document.getElementById('sync-label');
  const statusEl = document.getElementById('cloud-status-text');
  if (!pill) return;

  pill.classList.remove('synced', 'syncing', 'error');
  if (status === 'synced') {
    pill.classList.add('synced');
    icon.textContent = '☁️';
    label.textContent = 'Synchron';
    if (statusEl) statusEl.textContent = detailText || 'Status: Mit Cloud synchronisiert (Mac ↔ Freizeit-Board ↔ iPhone).';
  } else if (status === 'syncing') {
    pill.classList.add('syncing');
    icon.textContent = '🔄';
    label.textContent = 'Sync…';
    if (statusEl) statusEl.textContent = 'Status: Synchronisiere mit Cloud…';
  } else if (status === 'error') {
    pill.classList.add('error');
    icon.textContent = '⚠️';
    label.textContent = 'Sync-Fehler';
    if (statusEl) statusEl.textContent = detailText || 'Status: Cloud nicht erreichbar (lokal gespeichert).';
  } else {
    icon.textContent = '☁️';
    label.textContent = 'Lokal';
    if (statusEl) statusEl.textContent = 'Status: Noch keine Cloud-Sync-URL eingetragen (nur lokal gespeichert).';
  }
}

async function pushToCloud(ts) {
  const baseUrl = getCloudUrl();
  if (!baseUrl) {
    updateSyncBadge('local');
    return;
  }
  updateSyncBadge('syncing');
  try {
    const url = `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}token=${encodeURIComponent(CLOUD_SYNC_TOKEN)}&t=${Date.now()}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        updatedAt: ts,
        commands: state.commands,
        remotes: state.remotes
      })
    });
    const data = await res.json();
    if (!data || !data.ok) throw new Error(data?.error || 'push_failed');
    localStorage.setItem(UPDATED_AT_KEY, String(data.updatedAt || ts));
    updateSyncBadge('synced', `Status: Synchronisiert (${new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr).`);
  } catch {
    updateSyncBadge('error');
  }
}

async function syncFromCloud(manual = false) {
  const baseUrl = getCloudUrl();
  if (!baseUrl) {
    updateSyncBadge('local');
    if (manual) openModal('modal-backup');
    return;
  }
  if (cloudSyncBusy) return;
  cloudSyncBusy = true;
  updateSyncBadge('syncing');
  try {
    const url = `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}token=${encodeURIComponent(CLOUD_SYNC_TOKEN)}&t=${Date.now()}`;
    const res = await fetch(url, { cache: 'no-store' });
    const data = await res.json();
    if (!data || !data.ok) throw new Error(data?.error || 'fetch_failed');

    const cloudTs = Number(data.updatedAt || 0);
    const localTs = Number(localStorage.getItem(UPDATED_AT_KEY) || 0);
    const hasCloudData = Array.isArray(data.commands) && Array.isArray(data.remotes);

    if (hasCloudData && cloudTs > localTs) {
      state = { commands: data.commands, remotes: data.remotes };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      localStorage.setItem(UPDATED_AT_KEY, String(cloudTs));
      renderDashboard();
      updateSyncBadge('synced', `Status: Aus Cloud aktualisiert (${new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr).`);
      if (manual) showToast('☁️ Aus Cloud aktualisiert');
    } else if (!hasCloudData || localTs > cloudTs) {
      const ts = localTs || Date.now();
      localStorage.setItem(UPDATED_AT_KEY, String(ts));
      cloudSyncBusy = false;
      await pushToCloud(ts);
      if (manual) showToast('☁️ Stand in die Cloud gespeichert');
      return;
    } else {
      updateSyncBadge('synced', `Status: Bereits aktuell (${new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr).`);
      if (manual) showToast('☁️ Bereits auf dem neuesten Stand');
    }
  } catch {
    updateSyncBadge('error');
    if (manual) showToast('⚠️ Cloud-Sync fehlgeschlagen');
  } finally {
    cloudSyncBusy = false;
  }
}

function saveData() {
  const ts = Date.now();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  localStorage.setItem(UPDATED_AT_KEY, String(ts));
  pushToCloud(ts);
}

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => toastEl.classList.add('hidden'), 2400);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getHubBadgeClass(hub) {
  if (hub === 'SwitchBot Hub 2') return 'badge-hub2';
  if (hub === 'SwitchBot Hub Mini') return 'badge-mini';
  if (hub === 'Direkt Alexa') return 'badge-alexa';
  return 'badge-neutral';
}

function matchesSearch(item, isRemote) {
  if (!searchQuery) return true;
  const q = searchQuery.toLowerCase();
  const roomObj = ROOMS.find((r) => r.id === item.room);
  const haystack = isRemote
    ? [item.name, item.hub, item.type, (item.buttons || []).join(' '), item.note, roomObj?.name]
    : [item.phrase, item.hub, item.scene, item.steps, (item.remotes || []).join(' '), item.note, roomObj?.name];
  return haystack.join(' ').toLowerCase().includes(q);
}

function matchesHub(item) {
  if (activeHub === 'all') return true;
  return item.hub === activeHub;
}

function renderRoomBar() {
  let html = '';

  for (const room of ROOMS) {
    const cmdCount = activeView !== 'remotes'
      ? state.commands.filter((c) => c.room === room.id && matchesHub(c) && matchesSearch(c, false)).length
      : 0;
    const remCount = activeView !== 'commands'
      ? state.remotes.filter((r) => r.room === room.id && matchesHub(r) && matchesSearch(r, true)).length
      : 0;
    const count = cmdCount + remCount;

    if (room.isInbox && count === 0 && activeRoom !== 'unassigned') continue;

    html += `
      <button class="room-pill ${room.isInbox ? 'inbox-pill' : ''} ${activeRoom === room.id ? 'active' : ''}" data-room="${room.id}">
        <span>${room.icon} ${escapeHtml(room.name)}</span>
        <span class="room-count">${count}</span>
      </button>
    `;
  }

  roomBarEl.innerHTML = html;
}

function renderCommandCard(cmd) {
  const remoteTags = (cmd.remotes || [])
    .filter(Boolean)
    .map((r) => `<span class="mini-tag">📱 ${escapeHtml(r)}</span>`)
    .join('');

  const roomOptions = ROOMS.map(
    (r) => `<option value="${r.id}" ${cmd.room === r.id ? 'selected' : ''}>${r.icon} ${escapeHtml(r.name)}</option>`
  ).join('');

  const hubOptions = HUB_OPTIONS.map(
    (h) => `<option value="${escapeHtml(h)}" ${cmd.hub === h ? 'selected' : ''}>${escapeHtml(h)}</option>`
  ).join('');

  return `
    <article class="card">
      <div class="card-top">
        <div class="voice-phrase" data-copy="${escapeHtml(cmd.phrase)}" title="Antippen zum Kopieren">
          „${escapeHtml(cmd.phrase)}“
        </div>
        <button class="card-edit-btn" data-edit-cmd="${cmd.id}">Bearbeiten</button>
      </div>
      <div class="badges">
        <span class="badge ${getHubBadgeClass(cmd.hub)}">${escapeHtml(cmd.hub)}</span>
        ${cmd.scene ? `<span class="badge badge-scene">⚡ Szene: ${escapeHtml(cmd.scene)}</span>` : ''}
      </div>
      ${cmd.steps ? `<div class="card-steps">${escapeHtml(cmd.steps)}</div>` : ''}
      ${remoteTags ? `<div class="tag-list">${remoteTags}</div>` : ''}
      ${cmd.note ? `<p class="card-note">${escapeHtml(cmd.note)}</p>` : ''}
      <div class="card-assign-bar">
        <label class="assign-select-wrap">
          <span class="assign-label">Raum zuordnen</span>
          <select class="assign-select" data-assign-room="${cmd.id}">${roomOptions}</select>
        </label>
        <label class="assign-select-wrap">
          <span class="assign-label">Quelle / Hub</span>
          <select class="assign-select" data-assign-hub="${cmd.id}">${hubOptions}</select>
        </label>
      </div>
    </article>
  `;
}

function renderRemoteCard(rem) {
  const btnTags = (rem.buttons || [])
    .filter(Boolean)
    .map((b) => `<span class="mini-tag">${escapeHtml(b)}</span>`)
    .join('');

  return `
    <article class="card">
      <div class="card-top">
        <div class="remote-name">📱 ${escapeHtml(rem.name)}</div>
        <button class="card-edit-btn" data-edit-rem="${rem.id}">Bearbeiten</button>
      </div>
      <div class="badges">
        <span class="badge ${getHubBadgeClass(rem.hub)}">${escapeHtml(rem.hub)}</span>
        ${rem.type ? `<span class="badge badge-neutral">${escapeHtml(rem.type)}</span>` : ''}
      </div>
      ${btnTags ? `<div class="tag-list">${btnTags}</div>` : ''}
      ${rem.note ? `<p class="card-note">${escapeHtml(rem.note)}</p>` : ''}
    </article>
  `;
}

function renderCommandListRow(cmd) {
  const roomOptions = ROOMS.map(
    (r) => `<option value="${r.id}" ${cmd.room === r.id ? 'selected' : ''}>${r.icon} ${escapeHtml(r.name)}</option>`
  ).join('');

  const hubOptions = HUB_OPTIONS.map(
    (h) => `<option value="${escapeHtml(h)}" ${cmd.hub === h ? 'selected' : ''}>${escapeHtml(h)}</option>`
  ).join('');

  const metaParts = [];
  if (cmd.scene) metaParts.push(`<span class="badge badge-scene">⚡ ${escapeHtml(cmd.scene)}</span>`);
  if ((cmd.remotes || []).length > 0) {
    metaParts.push(...cmd.remotes.map((r) => `<span class="mini-tag">📱 ${escapeHtml(r)}</span>`));
  }
  if (cmd.steps) metaParts.push(`<span class="list-steps-inline">${escapeHtml(cmd.steps)}</span>`);

  return `
    <div class="list-row">
      <div class="list-main">
        <div class="list-title" data-copy="${escapeHtml(cmd.phrase)}" title="Antippen zum Kopieren">
          „${escapeHtml(cmd.phrase)}“
        </div>
        ${metaParts.length > 0 ? `<div class="list-sub">${metaParts.join('')}</div>` : ''}
      </div>
      <div class="list-controls">
        <select class="assign-select" data-assign-room="${cmd.id}" aria-label="Raum zuordnen">${roomOptions}</select>
        <select class="assign-select" data-assign-hub="${cmd.id}" aria-label="Quelle zuordnen">${hubOptions}</select>
        <button class="card-edit-btn" data-edit-cmd="${cmd.id}">Bearbeiten</button>
      </div>
    </div>
  `;
}

function renderRemoteListRow(rem) {
  const btnTags = (rem.buttons || [])
    .filter(Boolean)
    .map((b) => `<span class="mini-tag">${escapeHtml(b)}</span>`)
    .join('');

  return `
    <div class="list-row">
      <div class="list-main">
        <div class="list-title">📱 ${escapeHtml(rem.name)}</div>
        <div class="list-sub">
          <span class="badge ${getHubBadgeClass(rem.hub)}">${escapeHtml(rem.hub)}</span>
          ${rem.type ? `<span>${escapeHtml(rem.type)}</span>` : ''}
          ${btnTags}
        </div>
      </div>
      <div class="list-controls">
        <button class="card-edit-btn" data-edit-rem="${rem.id}">Bearbeiten</button>
      </div>
    </div>
  `;
}

function renderDashboard() {
  renderRoomBar();

  const roomsToShow = searchQuery ? ROOMS : ROOMS.filter((r) => r.id === activeRoom);
  let html = '';

  for (const room of roomsToShow) {
    const cmds = activeView !== 'remotes'
      ? state.commands.filter((c) => c.room === room.id && matchesHub(c) && matchesSearch(c, false))
      : [];
    const rems = activeView !== 'commands'
      ? state.remotes.filter((r) => r.room === room.id && matchesHub(r) && matchesSearch(r, true))
      : [];

    // Hide empty rooms when searching across all rooms
    if (searchQuery && cmds.length === 0 && rems.length === 0) {
      continue;
    }

    html += `
      <section class="room-section">
        <div class="room-section-header">
          <div class="room-section-title">
            <span>${room.icon} ${escapeHtml(room.name)}</span>
            ${room.defaultHub !== 'Direkt Alexa' ? `<span class="room-hub-tag">${escapeHtml(room.defaultHub)}</span>` : ''}
          </div>
          <button class="quick-add-link" data-quick-room="${room.id}">+ Befehl in ${escapeHtml(room.name)}</button>
        </div>
    `;

    if (cmds.length === 0 && rems.length === 0) {
      html += `
        <div class="empty-room">
          <span>Noch keine Einträge für <strong>${escapeHtml(room.name)}</strong> hinterlegt.</span>
          <button class="secondary-btn" data-quick-room="${room.id}">+ Sprachbefehl anlegen</button>
        </div>
      `;
    } else {
      if (cmds.length > 0) {
        html += `<div class="subsection-label">🗣️ Alexa-Sprachbefehle (${cmds.length})</div>`;
        html += activeLayout === 'list'
          ? `<div class="list-container">${cmds.map(renderCommandListRow).join('')}</div>`
          : `<div class="cards-grid">${cmds.map(renderCommandCard).join('')}</div>`;
      }
      if (rems.length > 0) {
        html += `<div class="subsection-label">📱 Hinterlegte Fernbedienungen (${rems.length})</div>`;
        html += activeLayout === 'list'
          ? `<div class="list-container">${rems.map(renderRemoteListRow).join('')}</div>`
          : `<div class="cards-grid">${rems.map(renderRemoteCard).join('')}</div>`;
      }
    }

    html += `</section>`;
  }

  if (!html) {
    html = `
      <div class="empty-room">
        <span>Keine Treffer für deine aktuelle Suche oder Filterauswahl.</span>
      </div>
    `;
  }

  contentEl.innerHTML = html;
}

// Populate Room Select Dropdowns
function populateRoomSelects() {
  const options = ROOMS.map((r) => `<option value="${r.id}">${r.icon} ${escapeHtml(r.name)}</option>`).join('');
  document.getElementById('cmd-room').innerHTML = options;
  document.getElementById('rem-room').innerHTML = ROOMS.filter((r) => !r.isInbox)
    .map((r) => `<option value="${r.id}">${r.icon} ${escapeHtml(r.name)}</option>`)
    .join('');
  document.getElementById('bulk-room').innerHTML = options;
}

function renderRemotePicker(selectedRemotes = []) {
  const pickerEl = document.getElementById('cmd-remotes-picker');
  const selectedSet = new Set(selectedRemotes);
  const allRemoteNames = state.remotes.map((r) => r.name);
  pickerEl.innerHTML = allRemoteNames
    .map(
      (name) =>
        `<button type="button" class="picker-chip ${selectedSet.has(name) ? 'selected' : ''}" data-pick-remote="${escapeHtml(name)}">📱 ${escapeHtml(name)}</button>`
    )
    .join('');
  const extraRemotes = selectedRemotes.filter((n) => !allRemoteNames.includes(n));
  document.getElementById('cmd-remotes').value = extraRemotes.join(', ');
}

// Modals
function openModal(id) {
  document.getElementById(id).classList.remove('hidden');
}

function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
}

function openCommandModal(cmd = null, presetRoom = null) {
  const titleEl = document.getElementById('modal-command-title');
  const delBtn = document.getElementById('btn-delete-command');

  if (cmd) {
    titleEl.textContent = 'Sprachbefehl bearbeiten';
    document.getElementById('cmd-id').value = cmd.id;
    document.getElementById('cmd-phrase').value = cmd.phrase || '';
    document.getElementById('cmd-room').value = cmd.room || 'wohnzimmer';
    document.getElementById('cmd-hub').value = cmd.hub || 'SwitchBot Hub 2';
    document.getElementById('cmd-scene').value = cmd.scene || '';
    document.getElementById('cmd-steps').value = cmd.steps || '';
    renderRemotePicker(cmd.remotes || []);
    document.getElementById('cmd-note').value = cmd.note || '';
    delBtn.classList.remove('hidden');
  } else {
    titleEl.textContent = 'Sprachbefehl hinzufügen';
    document.getElementById('form-command').reset();
    document.getElementById('cmd-id').value = '';
    const roomId = presetRoom || (activeRoom !== 'all' ? activeRoom : 'wohnzimmer');
    document.getElementById('cmd-room').value = roomId;
    const roomObj = ROOMS.find((r) => r.id === roomId);
    document.getElementById('cmd-hub').value = roomObj?.defaultHub || 'Direkt Alexa';
    renderRemotePicker([]);
    delBtn.classList.add('hidden');
  }
  openModal('modal-command');
  setTimeout(() => document.getElementById('cmd-phrase').focus(), 50);
}

function openRemoteModal(rem = null) {
  const titleEl = document.getElementById('modal-remote-title');
  const delBtn = document.getElementById('btn-delete-remote');

  if (rem) {
    titleEl.textContent = 'Fernbedienung bearbeiten';
    document.getElementById('rem-id').value = rem.id;
    document.getElementById('rem-name').value = rem.name || '';
    document.getElementById('rem-room').value = rem.room || 'wohnzimmer';
    document.getElementById('rem-hub').value = rem.hub || 'SwitchBot Hub 2';
    document.getElementById('rem-type').value = rem.type || '';
    document.getElementById('rem-buttons').value = (rem.buttons || []).join(', ');
    document.getElementById('rem-note').value = rem.note || '';
    delBtn.classList.remove('hidden');
  } else {
    titleEl.textContent = 'Fernbedienung hinzufügen';
    document.getElementById('form-remote').reset();
    document.getElementById('rem-id').value = '';
    const roomId = activeRoom !== 'all' ? activeRoom : 'wohnzimmer';
    document.getElementById('rem-room').value = roomId;
    const roomObj = ROOMS.find((r) => r.id === roomId);
    document.getElementById('rem-hub').value = roomObj?.defaultHub === 'Direkt Alexa' ? 'SwitchBot Hub 2' : (roomObj?.defaultHub || 'SwitchBot Hub 2');
    delBtn.classList.add('hidden');
  }
  openModal('modal-remote');
  setTimeout(() => document.getElementById('rem-name').focus(), 50);
}

// Theme
function initTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  const prefersLight = window.matchMedia('(prefers-color-scheme: light)').matches;
  const theme = saved || (prefersLight ? 'light' : 'dark');
  applyTheme(theme);
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  document.getElementById('theme-icon').textContent = theme === 'light' ? '🌙' : '☀️';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'light' ? '#f4f6fb' : '#07090f');
}

// Event Listeners
function bindEvents() {
  document.getElementById('btn-theme').addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme') || 'dark';
    const next = current === 'dark' ? 'light' : 'dark';
    localStorage.setItem(THEME_KEY, next);
    applyTheme(next);
  });

  document.getElementById('btn-sync').addEventListener('click', () => syncFromCloud(true));
  document.getElementById('btn-backup').addEventListener('click', () => {
    document.getElementById('cloud-url-input').value = getCloudUrl();
    openModal('modal-backup');
  });

  document.getElementById('form-cloud-sync').addEventListener('submit', async (e) => {
    e.preventDefault();
    const url = document.getElementById('cloud-url-input').value.trim();
    if (url) {
      localStorage.setItem(CLOUD_URL_KEY, url);
      await syncFromCloud(true);
    } else {
      localStorage.removeItem(CLOUD_URL_KEY);
      updateSyncBadge('local');
      showToast('Cloud-Sync getrennt');
    }
  });

  document.getElementById('btn-sync-now').addEventListener('click', () => syncFromCloud(true));

  window.addEventListener('focus', () => {
    if (getCloudUrl()) syncFromCloud(false);
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && getCloudUrl()) syncFromCloud(false);
  });
  document.getElementById('btn-add-command').addEventListener('click', () => openCommandModal());
  document.getElementById('btn-bulk-import').addEventListener('click', () => {
    document.getElementById('form-bulk').reset();
    document.getElementById('bulk-room').value = activeRoom !== 'all' ? activeRoom : 'unassigned';
    openModal('modal-bulk');
    setTimeout(() => document.getElementById('bulk-lines').focus(), 50);
  });
  document.getElementById('btn-add-remote').addEventListener('click', () => openRemoteModal());

  document.getElementById('cmd-remotes-picker').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-pick-remote]');
    if (!chip) return;
    chip.classList.toggle('selected');
  });

  contentEl.addEventListener('change', (e) => {
    const roomSel = e.target.closest('[data-assign-room]');
    if (roomSel) {
      const cmd = state.commands.find((c) => c.id === roomSel.dataset.assignRoom);
      if (cmd) {
        cmd.room = roomSel.value;
        saveData();
        renderDashboard();
        const rObj = ROOMS.find((r) => r.id === cmd.room);
        showToast(`Zugeordnet: ${rObj?.icon || ''} ${rObj?.name || cmd.room}`);
      }
      return;
    }

    const hubSel = e.target.closest('[data-assign-hub]');
    if (hubSel) {
      const cmd = state.commands.find((c) => c.id === hubSel.dataset.assignHub);
      if (cmd) {
        cmd.hub = hubSel.value;
        saveData();
        renderDashboard();
        showToast(`Quelle geändert: ${cmd.hub}`);
      }
    }
  });

  document.getElementById('form-bulk').addEventListener('submit', (e) => {
    e.preventDefault();
    const lines = document.getElementById('bulk-lines').value
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const targetRoom = document.getElementById('bulk-room').value;
    const targetHub = document.getElementById('bulk-hub').value;
    const now = Date.now();

    lines.forEach((line, i) => {
      const phrase = /^alexa\b/i.test(line) ? line : `Alexa, ${line}`;
      state.commands.push({
        id: `cmd-bulk-${now}-${i}`,
        phrase,
        room: targetRoom,
        hub: targetHub,
        scene: '',
        steps: '',
        remotes: [],
        note: ''
      });
    });

    saveData();
    activeRoom = targetRoom;
    renderDashboard();
    closeModal('modal-bulk');
    showToast(`${lines.length} Sprachbefehl${lines.length === 1 ? '' : 'e'} importiert`);
  });

  searchInput.addEventListener('input', (e) => {
    searchQuery = e.target.value.trim();
    renderDashboard();
  });

  document.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activeView = btn.dataset.view;
      renderDashboard();
    });
  });

  document.querySelectorAll('.layout-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.layout === activeLayout);
    btn.addEventListener('click', () => {
      document.querySelectorAll('.layout-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activeLayout = btn.dataset.layout;
      localStorage.setItem(LAYOUT_KEY, activeLayout);
      renderDashboard();
    });
  });

  document.getElementById('hub-filter').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    document.querySelectorAll('#hub-filter .chip').forEach((c) => c.classList.remove('active'));
    chip.classList.add('active');
    activeHub = chip.dataset.hub;
    renderDashboard();
  });

  roomBarEl.addEventListener('click', (e) => {
    const pill = e.target.closest('.room-pill');
    if (!pill) return;
    activeRoom = pill.dataset.room;
    renderDashboard();
  });

  contentEl.addEventListener('click', (e) => {
    const editCmd = e.target.closest('[data-edit-cmd]');
    if (editCmd) {
      const cmd = state.commands.find((c) => c.id === editCmd.dataset.editCmd);
      if (cmd) openCommandModal(cmd);
      return;
    }

    const editRem = e.target.closest('[data-edit-rem]');
    if (editRem) {
      const rem = state.remotes.find((r) => r.id === editRem.dataset.editRem);
      if (rem) openRemoteModal(rem);
      return;
    }

    const quickRoom = e.target.closest('[data-quick-room]');
    if (quickRoom) {
      openCommandModal(null, quickRoom.dataset.quickRoom);
      return;
    }

    const copyEl = e.target.closest('[data-copy]');
    if (copyEl) {
      const text = copyEl.dataset.copy;
      navigator.clipboard?.writeText(text).then(() => {
        showToast(`Kopiert: „${text}“`);
      }).catch(() => {});
    }
  });

  // Close modals
  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.close));
  });

  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.classList.add('hidden');
    });
  });

  // Save Command
  document.getElementById('form-command').addEventListener('submit', (e) => {
    e.preventDefault();
    const id = document.getElementById('cmd-id').value;
    const item = {
      id: id || `cmd-${Date.now()}`,
      phrase: document.getElementById('cmd-phrase').value.trim(),
      room: document.getElementById('cmd-room').value,
      hub: document.getElementById('cmd-hub').value,
      scene: document.getElementById('cmd-scene').value.trim(),
      steps: document.getElementById('cmd-steps').value.trim(),
      remotes: [
        ...Array.from(document.querySelectorAll('#cmd-remotes-picker .picker-chip.selected')).map(
          (el) => el.dataset.pickRemote
        ),
        ...document.getElementById('cmd-remotes').value
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      ],
      note: document.getElementById('cmd-note').value.trim()
    };

    if (id) {
      const idx = state.commands.findIndex((c) => c.id === id);
      if (idx !== -1) state.commands[idx] = item;
    } else {
      state.commands.push(item);
    }

    saveData();
    renderDashboard();
    closeModal('modal-command');
    showToast('Sprachbefehl gespeichert');
  });

  document.getElementById('btn-delete-command').addEventListener('click', () => {
    const id = document.getElementById('cmd-id').value;
    if (!id) return;
    state.commands = state.commands.filter((c) => c.id !== id);
    saveData();
    renderDashboard();
    closeModal('modal-command');
    showToast('Sprachbefehl gelöscht');
  });

  // Save Remote
  document.getElementById('form-remote').addEventListener('submit', (e) => {
    e.preventDefault();
    const id = document.getElementById('rem-id').value;
    const item = {
      id: id || `rem-${Date.now()}`,
      name: document.getElementById('rem-name').value.trim(),
      room: document.getElementById('rem-room').value,
      hub: document.getElementById('rem-hub').value,
      type: document.getElementById('rem-type').value.trim(),
      buttons: document.getElementById('rem-buttons').value
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      note: document.getElementById('rem-note').value.trim()
    };

    if (id) {
      const idx = state.remotes.findIndex((r) => r.id === id);
      if (idx !== -1) state.remotes[idx] = item;
    } else {
      state.remotes.push(item);
    }

    saveData();
    renderDashboard();
    closeModal('modal-remote');
    showToast('Fernbedienung gespeichert');
  });

  document.getElementById('btn-delete-remote').addEventListener('click', () => {
    const id = document.getElementById('rem-id').value;
    if (!id) return;
    state.remotes = state.remotes.filter((r) => r.id !== id);
    saveData();
    renderDashboard();
    closeModal('modal-remote');
    showToast('Fernbedienung gelöscht');
  });

  // Backup Export / Import / Reset
  document.getElementById('btn-export-json').addEventListener('click', () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      version: APP_VERSION,
      ...state
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smarthome-dashboard-backup.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup heruntergeladen');
  });

  document.getElementById('input-import-json').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!Array.isArray(parsed.commands) || !Array.isArray(parsed.remotes)) {
          throw new Error('Ungültiges Format');
        }
        state = { commands: parsed.commands, remotes: parsed.remotes };
        saveData();
        renderDashboard();
        closeModal('modal-backup');
        showToast('Backup erfolgreich importiert');
      } catch {
        showToast('Fehler: Ungültige Backup-Datei');
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  });

  document.getElementById('btn-reset-defaults').addEventListener('click', () => {
    if (!confirm('Wirklich alle eigenen Änderungen verwerfen und auf Standarddaten zurücksetzen?')) return;
    state = structuredClone(DEFAULT_DATA);
    saveData();
    renderDashboard();
    closeModal('modal-backup');
    showToast('Standarddaten wiederhergestellt');
  });
}

// Version Update Check (matches Projekt-Atlas)
async function applyUpdateAndReload() {
  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.update().catch(() => {})));
    }
  } catch {}
  const u = new URL(window.location.href);
  u.searchParams.set('_r', String(Date.now()));
  window.location.replace(u.toString());
}

async function checkForUpdate(manual = false) {
  try {
    const res = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const info = await res.json();
    const remoteVer = info && typeof info.version === 'string' ? info.version.trim() : '';
    if (remoteVer && remoteVer !== APP_VERSION_NUM) {
      showToast(`Neue Version v${remoteVer} gefunden – wird geladen…`);
      setTimeout(applyUpdateAndReload, 500);
    } else if (manual) {
      showToast(`✓ SmartHome Dashboard ${APP_VERSION} ist aktuell!`);
    }
  } catch {
    if (manual) showToast(`Installiert: ${APP_VERSION} (Update-Check offline nicht möglich)`);
  }
}

// Register Service Worker
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// Init
const headerVerEl = document.getElementById('header-version');
const footerVerEl = document.getElementById('footer-version');
[headerVerEl, footerVerEl].forEach((node) => {
  if (!node) return;
  node.textContent = APP_VERSION;
  node.style.cursor = 'pointer';
  node.addEventListener('click', () => checkForUpdate(true));
  node.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      checkForUpdate(true);
    }
  });
});
initTheme();
populateRoomSelects();
bindEvents();
renderDashboard();
updateSyncBadge(getCloudUrl() ? 'syncing' : 'local');
if (getCloudUrl()) syncFromCloud(false);
setTimeout(() => checkForUpdate(false), 2500);
