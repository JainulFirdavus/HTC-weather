// ─────────────────────────────────────────────────────────────────────────────
// WIDGET PAGE
// Clock: the computer's clock, cards flip every minute.
// Weather: Open-Meteo (https://open-meteo.com): free, no account, no API key.
// Refreshes every 15 minutes. Right-click for options.
// ─────────────────────────────────────────────────────────────────────────────
const $ = (id) => document.getElementById(id);
const REFRESH_MS = 15 * 60 * 1000;

let settings = { unit: 'celsius', use24h: false, showForecast: true, place: null };
let weather = null;
let air = null; // { aqi, pm25, pm10 } from the Open-Meteo air-quality API, or null if it failed
let digitImages = false; // true when the downloaded digit pictures are available
let firstPassDone = false;
let testing = false; // true while "Test all animations" runs

// ── Weather codes (WMO) → icon family + words ───────────────────────────────
// The type for each code (and the extra readings) is decided in weather-types.js.
const typeNow = (w) => WeatherTypes.typeFor({ ...w, unit: settings.unit });
const LABELS = {
  0: 'Clear', 1: 'Mostly Clear', 2: 'Partly Cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Rime Fog',
  51: 'Light Drizzle', 53: 'Drizzle', 55: 'Heavy Drizzle', 56: 'Freezing Drizzle', 57: 'Freezing Drizzle',
  61: 'Light Rain', 63: 'Rain', 65: 'Heavy Rain', 66: 'Freezing Rain', 67: 'Freezing Rain',
  71: 'Light Snow', 73: 'Snow', 75: 'Heavy Snow', 77: 'Snow Grains',
  80: 'Rain Showers', 81: 'Rain Showers', 82: 'Violent Showers', 85: 'Snow Showers', 86: 'Snow Showers',
  95: 'Thunderstorm', 96: 'Thunderstorm, Hail', 99: 'Thunderstorm, Hail',
};
// Words under the city: the WMO words, except for types decided from other readings (haze, wind, cold, heat).
const OWN_WORDS = ['hazy', 'hazy-night', 'windy', 'frost', 'hot'];
const conditionText = (type, code) => (OWN_WORDS.includes(type) ? WeatherTypes.info(type).label : LABELS[code] || WeatherTypes.info(type).label);

// ── Flip cards ──────────────────────────────────────────────────────────────
function buildCard(el) {
  el.innerHTML = `
    <div class="half top"><div class="digits"></div></div>
    <div class="half bottom"><div class="digits"></div></div>
    <div class="flap top"><div class="digits"></div></div>
    <div class="flap bottom"><div class="digits"></div></div>
    <div class="meridiem"></div>`;
  el.dataset.value = '';
}

// Digits are pictures from the downloaded widget (assets/htc/Digits), or plain text if they're missing.
const DIGITS = window.WeatherAssets.ROOT + 'htc/Digits/';
function paint(box, value) {
  if (!digitImages) { box.textContent = value; return; }
  box.innerHTML = [...value].map((d) => `<img src="${DIGITS}${d}.png" alt="${d}">`).join('');
}

function setCard(el, value, label = '') {
  const mer = el.querySelector('.meridiem');
  mer.className = 'meridiem' + (label && digitImages ? ' ' + label.toLowerCase() : '');
  mer.textContent = digitImages ? '' : label;
  const old = el.dataset.value;
  if (old === value) return;
  el.dataset.value = value;
  const [staticTop, staticBottom, flapTop, flapBottom] = el.querySelectorAll('.digits');
  if (!old) { // first paint: no animation
    paint(staticTop, value); paint(staticBottom, value);
    return;
  }
  // Static top shows the NEW top; static bottom keeps the OLD bottom until the new flap lands.
  paint(staticTop, value);
  paint(staticBottom, old);
  paint(flapTop, old);     // old top folds down
  paint(flapBottom, value); // new bottom drops into place
  el.classList.remove('flipping');
  void el.offsetWidth; // restart the animation
  el.classList.add('flipping');
  clearTimeout(el._t);
  el._t = setTimeout(() => {
    paint(staticBottom, value);
    el.classList.remove('flipping');
  }, 700);
}

// ── Text helpers ────────────────────────────────────────────────────────────
const pad = (n) => String(n).padStart(2, '0');
function hourText(d) {
  if (settings.use24h) return pad(d.getHours());
  const h = d.getHours() % 12 || 12;
  return pad(h);
}
const meridiem = (d) => (settings.use24h ? '' : d.getHours() < 12 ? 'AM' : 'PM');
const dateLine = (d) => d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const temp = (t) => `${Math.round(t)}°`;
// Day names for the forecast. The forecast starts on "today" in the chosen city's own time zone,
// which can differ from this computer's date, so the labels go by position in the list.
function dayLabel(dateStr, index) {
  if (index === 0) return 'Today';
  if (index === 1) return 'Tomorrow';
  return new Date(dateStr + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short' });
}

// ── Rendering ───────────────────────────────────────────────────────────────
function renderClock() {
  const now = new Date();
  setCard($('hours'), hourText(now), meridiem(now));
  setCard($('minutes'), pad(now.getMinutes()));
  $('date').textContent = dateLine(now);
}

function renderWeather() {
  const now = new Date();
  $('panel').classList.toggle('no-forecast', !settings.showForecast);
  $('panel').classList.toggle('no-extras', settings.showExtras === false);
  if (!weather) {
    $('city').textContent = settings.place ? settings.place.name : 'Locating…';
    return;
  }
  $('city').textContent = weather.placeName;
  const type = typeNow(weather);
  $('condition').textContent = conditionText(type, weather.code);
  $('temp').textContent = temp(weather.temperature);
  WeatherAssets.show($('icon'), type, 'hero');

  renderDays(now);
  renderExtras();
  WorldClocks.update(settings, weather.timezone);

  // Show the weather pass once as soon as the first weather arrives.
  if (!firstPassDone) { firstPassDone = true; setTimeout(playPass, 1200); }
}

// ── Forecast days ───────────────────────────────────────────────────────────
// The 5 days rise in one after another when the forecast loads or refreshes,
// and flip down like the clock cards when the date rolls over to a new set of days.
let shownDays = '';   // what the days currently show, so we only animate real changes
let shownFirst = '';  // first date shown, to spot the midnight roll-over
function renderDays(now) {
  const days = weather.forecast.slice(0, 5);
  const key = JSON.stringify(days.map((d, i) => [d.date, d.code, temp(d.high), temp(d.low), dayLabel(d.date, i)]));
  if (key === shownDays) return; // nothing changed: leave them (and their float) alone
  const rolledOver = shownFirst && days[0] && days[0].date !== shownFirst;
  shownDays = key;
  shownFirst = days[0] ? days[0].date : '';
  const box = $('days');
  box.classList.remove('rise', 'flip');
  box.innerHTML = '';
  days.forEach((d, i) => {
    const el = document.createElement('div');
    el.className = 'day';
    el.style.setProperty('--i', i);
    const dayType = WeatherTypes.typeFor({ code: d.code, isDay: true });
    el.innerHTML = `<div class="ic"></div>
      <div class="tip"></div>
      <div class="hl">${temp(d.high)}/${temp(d.low)}</div>
      <div class="lbl">${dayLabel(d.date, i)}</div>`;
    box.appendChild(el);
    // Daily forecast has only the code, so these use the daytime type for that code.
    WeatherAssets.show(el.querySelector('.ic'), dayType, 'small');
    // Little label shown above the icon on hover, e.g. "Light Rain · 31°/24°".
    el.querySelector('.tip').textContent = `${conditionText(dayType, d.code)} · ${temp(d.high)}/${temp(d.low)}`;
  });
  void box.offsetWidth; // restart the CSS animation
  box.classList.add(rolledOver ? 'flip' : 'rise');
}

// ── Sunrise / sunset / haze / air quality strip ─────────────────────────────
// Open-Meteo gives sunrise/sunset as the city's own local time, e.g. "2026-12-07T07:14".
function clockText(iso) {
  if (!iso) return '--';
  const [h, m] = iso.slice(11, 16).split(':').map(Number);
  if (settings.use24h) return `${pad(h)}:${pad(m)}`;
  return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;
}
function hazeLevel(metres) {
  if (typeof metres !== 'number') return null;
  const km = metres / 1000;
  const label = km >= 10 ? 'Clear' : km >= 5 ? 'Light haze' : km >= 2 ? 'Haze' : 'Heavy haze';
  return { km, label };
}
// US AQI bands and colours.
const AQI_BANDS = [
  [50, 'Good', '#3ccf4e'], [100, 'Moderate', '#f2d13a'], [150, 'Unhealthy for some', '#ff8c2a'] /* unhealthy for sensitive groups */,
  [200, 'Unhealthy', '#ef3b3b'], [300, 'Very unhealthy', '#9b4dca'], [Infinity, 'Hazardous', '#7e0023'],
];
const aqiBand = (n) => AQI_BANDS.find(([max]) => n <= max);
function setItem(id, value, label, title) {
  const el = $(id);
  el.querySelector('.val span').textContent = value;
  el.querySelector('.lbl').textContent = label;
  el.title = title || `${label}: ${value}`;
}
function renderExtras() {
  setItem('x-sunrise', clockText(weather.sunrise), 'Sunrise');
  setItem('x-sunset', clockText(weather.sunset), 'Sunset');
  const haze = hazeLevel(weather.visibility);
  setItem('x-haze', haze ? `${haze.km >= 10 ? Math.round(haze.km) : haze.km.toFixed(1)} km` : '--',
    haze ? haze.label : 'Haze', haze ? `Visibility ${haze.km.toFixed(1)} km — ${haze.label}` : '');
  const aqi = $('x-aqi');
  aqi.classList.toggle('hidden', !air); // the air-quality call failed: hide just this item
  if (air) {
    const [, name, color] = aqiBand(air.aqi);
    const pm = Math.round(air.pm25);
    setItem('x-aqi', String(Math.round(air.aqi)), `AQI ${name}`,
      `US AQI ${Math.round(air.aqi)} (${name}) · PM2.5 ${pm} µg/m³ · PM10 ${Math.round(air.pm10)} µg/m³`);
    aqi.querySelector('.pm').textContent = `PM2.5 ${pm} µg/m³`; // small, next to the AQI number
    const dot = aqi.querySelector('.dot');
    dot.style.background = color;
    dot.style.color = color;
  }
}

// The once-a-minute weather animation over the whole widget (weather-pass.js).
function playPass() {
  if (testing || !weather || settings.minuteFx === false || !$('search').classList.contains('hidden')) return;
  WeatherPass.play(typeNow(weather));
}

// ── Network ─────────────────────────────────────────────────────────────────
async function getJson(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`Server answered ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function searchCities(name) {
  const url = `https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&format=json&name=${encodeURIComponent(name)}`;
  const body = await getJson(url);
  return (body.results || []).map((r) => ({
    name: r.name,
    label: [r.name, r.admin1, r.country].filter(Boolean).join(', '),
    latitude: r.latitude,
    longitude: r.longitude,
    timezone: r.timezone,           // used by world clocks
    countryCode: r.country_code,
  }));
}

// First run: guess the city from the computer's time zone (e.g. "Asia/Kolkata" → Kolkata).
async function guessPlace() {
  const ALIASES = { Calcutta: 'Kolkata', Saigon: 'Ho Chi Minh City', Kiev: 'Kyiv', Rangoon: 'Yangon' };
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  let city = tz.split('/').pop().replace(/_/g, ' ');
  city = ALIASES[city] || city;
  if (city && city !== 'UTC') {
    try {
      const [first] = await searchCities(city);
      if (first) return { name: first.name, latitude: first.latitude, longitude: first.longitude, auto: true };
    } catch { /* fall through */ }
  }
  return { name: 'London', latitude: 51.5085, longitude: -0.1257, auto: true };
}

async function refresh() {
  try {
    if (!settings.place) {
      settings.place = await guessPlace();
      await window.flip.setPlace(settings.place);
    }
    const p = settings.place;
    const url = 'https://api.open-meteo.com/v1/forecast?' + new URLSearchParams({
      latitude: p.latitude, longitude: p.longitude,
      current: 'temperature_2m,weather_code,is_day,cloud_cover,visibility,wind_speed_10m,relative_humidity_2m',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset',
      temperature_unit: settings.unit, timezone: 'auto', forecast_days: '5',
    });
    const airUrl = 'https://air-quality-api.open-meteo.com/v1/air-quality?' + new URLSearchParams({
      latitude: p.latitude, longitude: p.longitude, current: 'us_aqi,pm2_5,pm10', timezone: 'auto',
    });
    // Air quality is a separate call; if it fails only the AQI item is hidden.
    const airJob = getJson(airUrl).then((a) => {
      air = { aqi: a.current.us_aqi, pm25: a.current.pm2_5, pm10: a.current.pm10 };
      if (typeof air.aqi !== 'number') throw new Error('no AQI in the answer');
      console.log(`Air quality: US AQI ${air.aqi}, PM2.5 ${air.pm25} µg/m³, PM10 ${air.pm10} µg/m³`);
    }).catch((err) => { air = null; console.error('Air quality refresh failed:', err.message); });
    const b = await getJson(url);
    await airJob;
    weather = {
      placeName: p.name,
      temperature: b.current.temperature_2m,
      code: b.current.weather_code,
      isDay: b.current.is_day === 1,
      cloudCover: b.current.cloud_cover,
      visibility: b.current.visibility, // metres
      wind: b.current.wind_speed_10m, // km/h
      humidity: b.current.relative_humidity_2m,
      timezone: b.timezone, // the city's time zone, for the world clock differences
      sunrise: b.daily.sunrise[0], // today, city's local time
      sunset: b.daily.sunset[0],
      forecast: b.daily.time.map((date, i) => ({
        date, code: b.daily.weather_code[i],
        high: b.daily.temperature_2m_max[i], low: b.daily.temperature_2m_min[i],
      })),
    };
    console.log(`Weather: ${p.name} ${weather.temperature}° code ${weather.code} cloud ${weather.cloudCover}% vis ${weather.visibility} m wind ${weather.wind} km/h → ${typeNow(weather)}`);
  } catch (err) {
    console.error('Weather refresh failed:', err.message);
    if (!weather) $('condition').textContent = 'Weather unavailable — retrying';
  }
  renderWeather();
}

// ── City search overlay ─────────────────────────────────────────────────────
// The search box sits over the draggable widget, so it is marked "no-drag" in style.css;
// otherwise macOS treats clicks on it as "move the window" and you can't type or pick a city.
// The search box is used for two things: changing the main city, and adding a world clock.
let searchMode = 'place';
function openSearch(mode = 'place') {
  searchMode = mode === 'world' ? 'world' : 'place';
  $('search-input').placeholder = searchMode === 'world' ? 'Add a world clock: type a city' : 'Search a city and press Enter';
  window.flip.focusWindow();
  $('search').classList.remove('hidden');
  $('results').innerHTML = '<div class="msg">Type a city name, e.g. Chennai or Paris</div>';
  $('search-input').value = '';
  setTimeout(() => $('search-input').focus(), 50);
}
const closeSearch = () => $('search').classList.add('hidden');

async function choosePlace(place) {
  closeSearch();
  if (searchMode === 'world') { WorldClocks.add(place); return; }
  settings.place = { name: place.name, latitude: place.latitude, longitude: place.longitude };
  weather = null;
  renderWeather();
  await window.flip.setPlace(settings.place); // saved, so it survives a restart
  refresh();
}

let searchSeq = 0;
let lastResults = [];
async function runSearch() {
  const q = $('search-input').value.trim();
  const seq = ++searchSeq;
  if (q.length < 2) { lastResults = []; $('results').innerHTML = ''; return; }
  $('results').innerHTML = '<div class="msg">Searching…</div>';
  try {
    const found = await searchCities(q);
    if (seq !== searchSeq) return; // a newer search is already running
    lastResults = found;
    $('results').innerHTML = found.length ? '' : '<div class="msg">No city found</div>';
    found.forEach((place) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = place.label;
      b.addEventListener('click', () => choosePlace(place));
      $('results').appendChild(b);
    });
  } catch (err) {
    if (seq === searchSeq) $('results').innerHTML = `<div class="msg">Search failed: ${err.message}</div>`;
  }
}

let searchTimer = null;
$('search-input').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(runSearch, 300); });
$('search').addEventListener('submit', async (e) => {
  e.preventDefault();
  clearTimeout(searchTimer);
  if (!lastResults.length) await runSearch();
  if (lastResults[0]) choosePlace(lastResults[0]); // Enter picks the top match
});
$('search-close').onclick = closeSearch;
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSearch(); });

// ── Start ───────────────────────────────────────────────────────────────────
window.addEventListener('contextmenu', (e) => { e.preventDefault(); window.flip.showMenu(); });

const SIZES = { small: 280, medium: 360, large: 480 };
function applySize() {
  WorldClocks.update(settings, weather && weather.timezone);
  document.documentElement.style.setProperty('--w', `${SIZES[settings.size] || SIZES.medium}px`);
  document.body.classList.toggle('dev', !!settings.devMode);
  $('devbar').classList.toggle('hidden', !settings.devMode);
  document.body.classList.toggle('still-days', settings.animateDays === false);
  if (!settings.devMode && testing) stopTest();
}

// Developer tool: play every weather type's icon and minute animation in turn, then go back.
// Every weather type, in the order of weather-types.js.
const TEST_SEQUENCE = WeatherTypes.list.map((t) => [t, `${t}${WeatherTypes.isDay(t) ? '' : ' (night)'}`.replace('-night (night)', ' (night)')]);
let testRun = 0;
let testIndex = 0;
function showTest(i) {
  testIndex = (i + TEST_SEQUENCE.length) % TEST_SEQUENCE.length;
  const [type, name] = TEST_SEQUENCE[testIndex];
  testing = true;
  $('test-label').textContent = `Test ${testIndex + 1}/${TEST_SEQUENCE.length}: ${name}`;
  $('test-label').classList.remove('hidden');
  $('dev-pick').value = String(testIndex);
  $('condition').textContent = WeatherTypes.info(type).label;
  WeatherAssets.show($('icon'), type, 'hero');
  WeatherPass.play(type);
}
// Plays every weather type in turn, then goes back to the real weather.
async function testAllAnimations() {
  const run = ++testRun; // pressing it again restarts the sequence
  for (let i = 0; i < TEST_SEQUENCE.length; i++) {
    showTest(i);
    await new Promise((r) => setTimeout(r, 8600));
    if (run !== testRun) return;
  }
  stopTest();
}
// Plays one animation and keeps its icon showing until Stop.
function testOne(i) {
  testRun++; // ends a running "Test all"
  showTest(i);
}
function stopTest() {
  testRun++;
  testing = false;
  $('test-label').classList.add('hidden');
  renderWeather(); // back to the real weather
}
(function setUpDevBar() {
  const pick = $('dev-pick');
  TEST_SEQUENCE.forEach(([, name], i) => pick.add(new Option(`${i + 1}. ${name}`, String(i))));
  $('dev-all').addEventListener('click', testAllAnimations);
  $('dev-prev').addEventListener('click', () => testOne(testing ? testIndex - 1 : TEST_SEQUENCE.length - 1));
  $('dev-next').addEventListener('click', () => testOne(testing ? testIndex + 1 : 0));
  pick.addEventListener('change', () => testOne(Number(pick.value)));
  $('dev-stop').addEventListener('click', stopTest);
})();

window.flip.onSettings((s) => {
  const unitChanged = s.unit !== settings.unit;
  const placeChanged = JSON.stringify(s.place) !== JSON.stringify(settings.place);
  settings = s;
  applySize();
  if (placeChanged) shownFirst = ''; // a new city: days rise in, not flip
  if (placeChanged && !s.place) weather = null; // back to automatic: look the city up again
  renderClock();
  renderWeather();
  if (unitChanged || placeChanged) refresh();
});
window.flip.onOpenSearch(() => openSearch('place'));
window.flip.onAddWorldClock(() => openSearch('world'));
WorldClocks.init({ onAdd: () => openSearch('world') });
window.flip.onRefresh(refresh);
window.flip.onTestAnimations(testAllAnimations);

(async function start() {
  digitImages = await new Promise((ok) => {
    const img = new Image();
    img.onload = () => ok(true);
    img.onerror = () => ok(false);
    img.src = DIGITS + '0.png';
  });
  buildCard($('hours'));
  buildCard($('minutes'));
  settings = await window.flip.getSettings();
  applySize();
  renderClock();
  renderWeather();
  refresh();
  // Tick on the minute boundary so the flip lands exactly when the minute changes.
  let today = new Date().toDateString();
  const tick = () => {
    renderClock();
    WorldClocks.render();
    // A new day: fetch the new forecast so the days flip over to the new set.
    if (new Date().toDateString() !== today) { today = new Date().toDateString(); setTimeout(refresh, 3000); }
    setTimeout(playPass, 900); // weather plays across the widget just after the flip
    setTimeout(tick, 60000 - (Date.now() % 60000) + 20);
  };
  setTimeout(tick, 60000 - (Date.now() % 60000) + 20);
  setInterval(refresh, REFRESH_MS);
})();
