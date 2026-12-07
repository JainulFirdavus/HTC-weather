// ─────────────────────────────────────────────────────────────────────────────
// MAIN PROCESS
// Creates the frameless, transparent widget window near the top-right corner,
// stores settings in a small JSON file, and shows the right-click menu.
// ─────────────────────────────────────────────────────────────────────────────
const { app, BrowserWindow, Menu, ipcMain, screen } = require('electron');
const fs = require('fs');
const path = require('path');

// Widget widths for the three sizes (the art scales with them).
const SIZES = { small: 280, medium: 360, large: 480 };
const widthFor = (size) => SIZES[size] || SIZES.medium;
const DEFAULTS = {
  unit: 'celsius', // 'celsius' | 'fahrenheit'
  use24h: false,
  showForecast: true,
  showExtras: true,   // sunrise / sunset / haze / air quality strip
  animateDays: true,  // small animations (forecast days, world clocks); menu: "Animations"
  alwaysOnTop: false,
  size: 'medium', // small | medium | large
  minuteFx: true, // play the weather animation across the widget every minute
  place: null, // { name, latitude, longitude }
  bounds: null, // remembered window position
  worldClocks: false, // world clock side panel
  worldCities: [],    // [{ name, country, timezone }], up to 6
  wcSide: 'left',     // which side the world clock panel sits on (chosen automatically)
};

// Cities the world clock panel starts with the first time it is turned on.
const WORLD_SEED = [
  { name: 'London', country: 'GB', timezone: 'Europe/London' },
  { name: 'New York', country: 'US', timezone: 'America/New_York' },
  { name: 'Tokyo', country: 'JP', timezone: 'Asia/Tokyo' },
];
const WORLD_MAX = 3; // the side panel shows at most 3 world clocks

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
let settings = { ...DEFAULTS };
let win = null;

function loadSettings() {
  try {
    settings = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) };
  } catch {
    settings = { ...DEFAULTS };
  }
  // Developer mode (black background, test tools): on when run from source (npm start / npm run dev)
  // unless you switched it off; "npm run dev" always turns it on; a packaged app starts see-through.
  if (Array.isArray(settings.worldCities)) settings.worldCities = settings.worldCities.slice(0, WORLD_MAX);
  if (process.argv.includes('--dev')) settings.devMode = true;
  else if (typeof settings.devMode !== 'boolean') settings.devMode = !app.isPackaged;
}

function saveSettings() {
  try {
    fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
    fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2));
  } catch (err) {
    console.error('Could not save settings:', err.message);
  }
}

// Height follows the panel's aspect ratio (same as the Flutter version).
// Matches the downloaded widget art: clock 640×372, forecast panel adds 125 (in art pixels).
// Height of the widget in art pixels (see style.css): clock 372, then each panel below adds a gap + its height.
// forecast: 21 gap + 132 panel, sun & air strip: 21 gap + 80 strip, plus 3 for the shadow.
// Developer mode adds a 44 px tool bar under the widget.
function artHeight() {
  let h = 372;
  if (settings.showForecast) h += 21 + 132;
  if (settings.showExtras !== false) h += 21 + 80;
  return h === 372 ? h : h + 3;
}
// World clock side panel, in art pixels (see world-clocks.js / style.css): 230 wide. No extra gap is
// needed: the clock picture already has about 21 px of empty edge, which makes the visible gap.
//
// at least as tall as the clock panel, and taller when it holds more cities (58 per row).
const WC_W = 230, WC_GAP = 0;
const wcArtHeight = () => Math.max(372, 24 + (settings.worldCities || []).length * 58 + 50);

// Window size for the current settings, plus how many pixels the side panel takes on the left.
function windowSize() {
  const w = widthFor(settings.size);
  const u = w / 640;
  const panelPx = settings.worldClocks ? Math.round((WC_W + WC_GAP) * u) : 0;
  const art = Math.max(artHeight(), settings.worldClocks ? wcArtHeight() : 0);
  return {
    clockW: w,
    panelPx,
    width: w + panelPx + 24,
    height: Math.round(art * u) + 24 + (settings.devMode ? 44 : 0),
  };
}
// Pixels left of the clock taken by the side panel in the window as it is now.
let leftPx = 0;
let clockW = 0;

function createWindow() {
  const area = screen.getPrimaryDisplay().workArea;
  const size = windowSize();
  const { width, height } = size;
  clockW = size.clockW;
  leftPx = settings.worldClocks && settings.wcSide !== 'right' ? size.panelPx : 0;
  let x = area.x + area.width - width - 20;
  let y = area.y + 20;
  if (settings.bounds) {
    // Only reuse a saved position if it is still on some screen.
    const onScreen = screen.getAllDisplays().some(({ workArea: a }) =>
      settings.bounds.x >= a.x && settings.bounds.x < a.x + a.width &&
      settings.bounds.y >= a.y && settings.bounds.y < a.y + a.height);
    if (onScreen) ({ x, y } = settings.bounds);
  }

  win = new BrowserWindow({
    x, y, width, height,
    frame: false,
    transparent: true,
    resizable: false,
    hasShadow: false,
    skipTaskbar: true,
    alwaysOnTop: settings.alwaysOnTop,
    fullscreenable: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.setVisibleOnAllWorkspaces(true);
  // Copy the page's console output to the terminal / log file.
  win.webContents.on('console-message', (e) => console.log(`[page] ${e.message}`));
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  // Optional: FLIP_SNAPSHOT=/path/file.png saves a picture of the widget 6 s after start.
  if (process.env.FLIP_SNAPSHOT) {
    win.webContents.once('did-finish-load', () => setTimeout(async () => {
      const img = await win.capturePage();
      fs.writeFileSync(process.env.FLIP_SNAPSHOT, img.toPNG());
      console.log('Snapshot saved to', process.env.FLIP_SNAPSHOT);
    }, Number(process.env.FLIP_SNAPSHOT_DELAY) || 6000));
  }

  win.on('moved', () => {
    settings.bounds = win.getBounds();
    saveSettings();
  });
  win.on('closed', () => { win = null; });
}

function pushSettings() {
  if (win) win.webContents.send('settings', settings);
}

function update(patch) {
  settings = { ...settings, ...patch };
  saveSettings();
  const resizeKeys = ['showForecast', 'showExtras', 'size', 'devMode', 'worldClocks', 'worldCities'];
  if (win && resizeKeys.some((k) => k in patch)) resizeWindow();
  if (win && 'alwaysOnTop' in patch) win.setAlwaysOnTop(settings.alwaysOnTop);
  pushSettings();
}

// Resize after a setting changes. The clock's top-right corner stays where it is, so the widget
// grows toward the screen's centre. The world clock panel goes on the left of the clock, or on the
// right when there is no room on the left (widget near the left edge of the screen).
function resizeWindow() {
  const b = win.getBounds();
  const area = screen.getDisplayMatching(b).workArea;
  const clockRight = b.x + leftPx + 12 + clockW; // where the clock's right edge is now
  const size = windowSize();
  let side = 'left';
  let x = clockRight - 12 - size.clockW - size.panelPx;
  if (settings.worldClocks && x < area.x) { side = 'right'; x = clockRight - 12 - size.clockW; }
  win.setBounds({ x, y: b.y, width: size.width, height: size.height });
  clockW = size.clockW;
  leftPx = settings.worldClocks && side === 'left' ? size.panelPx : 0;
  settings.wcSide = side;
  settings.bounds = win.getBounds();
  saveSettings();
}

// Turn the world clock panel on or off; the first time, start it with London, New York and Tokyo.
function setWorldClocks(on) {
  const patch = { worldClocks: on };
  if (on && !(settings.worldCities || []).length) patch.worldCities = WORLD_SEED;
  update(patch);
}

ipcMain.handle('get-settings', () => settings);
ipcMain.handle('set-world-cities', (_e, list) => update({ worldCities: (list || []).slice(0, WORLD_MAX) }));
ipcMain.handle('set-place', (_e, place) => update({ place }));
// A frameless widget with no Dock icon must be made the active window before it can take typing.
function focusWidget() {
  if (!win) return;
  app.focus({ steal: true });
  win.focus();
  win.webContents.focus();
}
ipcMain.on('focus-window', focusWidget);
ipcMain.on('show-menu', () => {
  const menu = Menu.buildFromTemplate([
    { label: settings.place ? `📍 ${settings.place.name}` : 'Locating…', enabled: false },
    { label: 'Change city…', click: () => { focusWidget(); win && win.webContents.send('open-search'); } },
    { label: 'Use my time-zone city (automatic)', type: 'checkbox', checked: !settings.place || settings.place.auto === true,
      click: () => update({ place: null }) },
    { label: 'Refresh weather', click: () => win && win.webContents.send('refresh') },
    { type: 'separator' },
    { label: 'Size', submenu: ['small', 'medium', 'large'].map((size) => ({
      label: size[0].toUpperCase() + size.slice(1), type: 'radio', checked: (settings.size || 'medium') === size,
      click: () => update({ size }),
    })) },
    { type: 'separator' },
    { label: 'Fahrenheit (°F)', type: 'checkbox', checked: settings.unit === 'fahrenheit',
      click: (i) => update({ unit: i.checked ? 'fahrenheit' : 'celsius' }) },
    { label: '24-hour clock', type: 'checkbox', checked: settings.use24h,
      click: (i) => update({ use24h: i.checked }) },
    { label: 'Show 5-day forecast', type: 'checkbox', checked: settings.showForecast,
      click: (i) => update({ showForecast: i.checked }) },
    { label: 'Animations', type: 'checkbox', checked: settings.animateDays !== false,
      click: (i) => update({ animateDays: i.checked }) },
    { label: 'World clocks', type: 'checkbox', checked: !!settings.worldClocks,
      click: (i) => setWorldClocks(i.checked) },
    { label: 'Add world clock…', enabled: (settings.worldCities || []).length < WORLD_MAX, // greyed out once 3 cities are set
      click: () => {
        if (!settings.worldClocks) setWorldClocks(true);
        if ((settings.worldCities || []).length >= WORLD_MAX) return;
        focusWidget();
        win.webContents.send('add-world-clock');
      } },
    { label: 'Show sun and air quality', type: 'checkbox', checked: settings.showExtras !== false,
      click: (i) => update({ showExtras: i.checked }) },
    { label: 'Weather animation every minute', type: 'checkbox', checked: settings.minuteFx !== false,
      click: (i) => update({ minuteFx: i.checked }) },
    { label: 'Always on top', type: 'checkbox', checked: settings.alwaysOnTop,
      click: (i) => update({ alwaysOnTop: i.checked }) },
    { type: 'separator' },
    { label: 'Developer', submenu: [
      { label: 'Developer mode (black background)', type: 'checkbox', checked: settings.devMode,
        click: (i) => update({ devMode: i.checked }) },
      { label: 'Test all animations', enabled: settings.devMode,
        click: () => win && win.webContents.send('test-animations') },
      { label: 'Open DevTools', enabled: settings.devMode,
        click: () => win && win.webContents.openDevTools({ mode: 'detach' }) },
    ] },
    { type: 'separator' },
    { label: 'Quit Flip Weather', click: () => app.quit() },
  ]);
  menu.popup({ window: win });
});

app.whenReady().then(() => {
  if (process.platform === 'darwin' && app.dock) app.dock.hide();
  loadSettings();
  createWindow();
});

app.on('window-all-closed', () => app.quit());
