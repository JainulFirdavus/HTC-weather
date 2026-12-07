// ─────────────────────────────────────────────────────────────────────────────
// WEATHER TYPES: every condition from the downloaded widget's getName() table,
// and which download picture / animation each one uses.
//
// The ONE table below says, for each type:
//   label  words shown on the widget
//   icon   file in assets/htc/Icons/<icon>.png
//   anim   animation recipe in weather-pass.js (named after assets/htc/Animations folders)
//   fx     fallback drawing in weather-fx.js when no picture file exists
//   day    false for the night versions
// A comment marks every place where the download has no file of its own and the
// closest one is used instead. A file in assets/weather/<type>.webp|gif|png wins over all of this.
// ─────────────────────────────────────────────────────────────────────────────
(function () {
  const TYPES = {
    'clear':                   { label: 'Clear',              icon: 'clear',                   anim: 'clear',               fx: 'clear' },
    'clear-night':             { label: 'Clear',              icon: 'clear-night',             anim: 'clear-night',         fx: 'clear', day: false },
    'fair':                    { label: 'Fair',               icon: 'fair',                    anim: 'clear',               fx: 'clear' },               // as the download: fair plays the clear (sun) animation
    'partly-cloudy':           { label: 'Partly Cloudy',      icon: 'partly-cloudy',           anim: 'partly-cloudy',       fx: 'partlyCloudy' },
    'partly-cloudy-night':     { label: 'Partly Cloudy',      icon: 'partly-cloudy-night',     anim: 'partly-cloudy-night', fx: 'partlyCloudy', day: false },
    'mostly-cloudy':           { label: 'Mostly Cloudy',      icon: 'mostly-cloudy',           anim: 'mostly-cloudy',       fx: 'cloudy' },
    'mostly-cloudy-night':     { label: 'Mostly Cloudy',      icon: 'mostly-cloudy-night',     anim: 'mostly-cloudy-night', fx: 'cloudy', day: false },
    'cloudy':                  { label: 'Cloudy',             icon: 'cloudy',                  anim: 'cloudy',              fx: 'cloudy' },
    'cloudy-night':            { label: 'Cloudy',             icon: 'cloudy',                  anim: 'cloudy-night',        fx: 'cloudy', day: false },  // no cloudy-night icon: uses cloudy (as the download)
    'fog':                     { label: 'Fog',                icon: 'fog',                     anim: 'fog',                 fx: 'fog' },
    'hazy':                    { label: 'Hazy',               icon: 'hazy',                    anim: 'hazy',                fx: 'fog' },
    'hazy-night':              { label: 'Hazy',               icon: 'hazy-night',              anim: 'hazy',                fx: 'fog', day: false },     // no hazy-night animation: uses hazy
    'showers':                 { label: 'Showers',            icon: 'rain-showers',            anim: 'showers',             fx: 'drizzle' },
    'showers-night':           { label: 'Showers',            icon: 'rain',                    anim: 'showers-night',       fx: 'drizzle', day: false }, // no showers-night icon: uses rain (as the download)
    'rain':                    { label: 'Rain',               icon: 'rain',                    anim: 'rain',                fx: 'rain' },
    'freezing-rain':           { label: 'Freezing Rain',      icon: 'freezing-rain',           anim: 'rain',                fx: 'rain' },                // no freezing-rain animation: uses rain (as the download)
    'sleet':                   { label: 'Sleet',              icon: 'sleet',                   anim: 'sleet',               fx: 'snow' },
    'rain-snow-mix':           { label: 'Rain and Snow',      icon: 'rain-snow-mix',           anim: 'sleet',               fx: 'snow' },                // no rain-snow-mix animation: uses sleet (as the download)
    'snow':                    { label: 'Snow',               icon: 'snow',                    anim: 'snow',                fx: 'snow' },
    'snow-showers':            { label: 'Snow Showers',       icon: 'snow-showers',            anim: 'snow',                fx: 'snow' },                // no snow-showers animation: uses snow (as the download)
    'flurries':                { label: 'Flurries',           icon: 'flurries',                anim: 'flurries',            fx: 'snow' },                // no flurries folder: a lighter snow using the snow flakes
    'thunderstorms':           { label: 'Thunderstorms',      icon: 'thunderstorms',           anim: 'thunderstorms',       fx: 'thunder' },
    'scattered-thunderstorms': { label: 'Scattered Storms',   icon: 'scattered-thunderstorms', anim: 'thunderstorms',       fx: 'thunder' },             // uses the thunderstorms animation (as the download)
    'hail':                    { label: 'Hail',               icon: 'hail',                    anim: 'hail',                fx: 'thunder' },
    'windy':                   { label: 'Windy',              icon: 'windy',                   anim: 'windy',               fx: 'cloudy' },
    'frost':                   { label: 'Cold',               icon: 'cold',                    anim: 'frost',               fx: 'clear' },               // the download's "cold" icon with its frost animation
    'hot':                     { label: 'Hot',                icon: 'hot',                     anim: 'hazy',                fx: 'clear' },               // no hot animation: uses hazy (as the download)
    'tornado':                 { label: 'Tornado',            icon: 'tornado',                 anim: 'thunderstorms',       fx: 'thunder' },             // uses thunderstorms (as the download); Open-Meteo never reports a tornado
    'unknown':                 { label: 'Unknown',            icon: 'unknown',                 anim: 'blank',               fx: 'cloudy' },              // the download's "blank": no animation
  };

  // Open-Meteo gives Celsius or Fahrenheit depending on the setting; the rules below are in Celsius.
  const toC = (t, unit) => (unit === 'fahrenheit' ? (t - 32) * 5 / 9 : t);

  // WMO weather code + extra current readings → type name. Checked from top to bottom.
  // w = { code, isDay, temperature, unit, cloudCover, visibility (m), wind (km/h) }; extras may be missing.
  function typeFor(w) {
    const c = w.code;
    const day = w.isDay !== false;
    const dn = (d, n) => (day ? d : n);
    const t = typeof w.temperature === 'number' ? toC(w.temperature, w.unit) : null;
    const wet = (c >= 51 && c <= 55) || (c >= 61 && c <= 65) || (c >= 80 && c <= 82);
    if (c === 96 || c === 99) return 'hail';
    if (c === 95) return dn('scattered-thunderstorms', 'thunderstorms');
    if ([56, 57, 66, 67].includes(c)) return 'freezing-rain';
    if (wet && t !== null && t <= 2) return c === 63 || c === 65 ? 'sleet' : 'rain-snow-mix';
    if (c >= 51 && c <= 55) return dn('showers', 'showers-night');
    if (c >= 61 && c <= 65) return 'rain';
    if (c >= 80 && c <= 82) return dn('showers', 'showers-night');
    if (c === 77 || c === 71) return 'flurries';
    if (c === 73 || c === 75) return 'snow';
    if (c === 85 || c === 86) return 'snow-showers';
    if (c === 45 || c === 48) return 'fog';
    if (c >= 0 && c <= 3) {
      if (typeof w.visibility === 'number' && w.visibility < 5000) return dn('hazy', 'hazy-night');
      if (typeof w.wind === 'number' && w.wind > 40) return 'windy';
      if (t !== null && t <= 0) return 'frost';
      if (t !== null && t >= 35 && day) return 'hot';
      if (c === 0) return dn('clear', 'clear-night');
      if (c === 1) return dn('fair', 'clear-night');
      if (c === 2) return dn('partly-cloudy', 'partly-cloudy-night');
      const overcast = typeof w.cloudCover === 'number' && w.cloudCover >= 90;
      return overcast ? dn('cloudy', 'cloudy-night') : dn('mostly-cloudy', 'mostly-cloudy-night');
    }
    return 'unknown';
  }

  const info = (type) => TYPES[type] || TYPES.unknown;
  const isDay = (type) => info(type).day !== false;
  window.WeatherTypes = { TYPES, typeFor, info, isDay, list: Object.keys(TYPES) };
})();
