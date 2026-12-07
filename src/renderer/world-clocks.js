// ─────────────────────────────────────────────────────────────────────────────
// WORLD CLOCKS: a slim side panel with the time in other cities.
// Each city is a small glass card: sun or moon icon (day or night there), city, country code,
// the local time (12/24 h like the main clock) and a pill with the hour difference (e.g. -8h)
// plus "+1"/"-1" when its date differs from the main city.
// Animations (CSS, in style.css): the panel slides out from behind the clock, the cards fade up
// one after another, the time flips when the minute changes, the sun/moon glows slowly,
// a new city slides in and a removed one fades and collapses.
// "+" adds a city (same search box as Change city); the × on a row removes it. Up to 3 cities.
// The list is saved in the settings (main.js). Times update every minute with the main clock.
// ─────────────────────────────────────────────────────────────────────────────
(function () {
  const MAX = 3; // at most 3 world clocks
  let cities = [];
  let use24h = false;
  let mainZone = Intl.DateTimeFormat().resolvedOptions().timeZone; // replaced by the weather city's zone
  let onAdd = () => {};

  // Pieces of a date as seen in a time zone: { y, m, d, h, min }.
  function partsIn(zone, date) {
    const f = new Intl.DateTimeFormat('en-US', {
      timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
    });
    const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]));
    return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour % 24, min: +p.minute };
  }
  // Minutes the zone is ahead of UTC right now.
  function offsetMin(zone, date) {
    const p = partsIn(zone, date);
    return Math.round((Date.UTC(p.y, p.m - 1, p.d, p.h, p.min) - Math.floor(date.getTime() / 60000) * 60000) / 60000);
  }
  const pad = (n) => String(n).padStart(2, '0');
  // { main: '4:08', ampm: 'PM' } (ampm is empty in 24-hour mode)
  function timeText(p) {
    if (use24h) return { main: `${pad(p.h)}:${pad(p.min)}`, ampm: '' };
    return { main: `${p.h % 12 || 12}:${pad(p.min)}`, ampm: p.h < 12 ? 'AM' : 'PM' };
  }
  // Small white line icons for day and night.
  const SUN = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/></svg>';
  const MOON = '<svg viewBox="0 0 24 24"><path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/></svg>';
  function diffText(mins) {
    if (mins === 0) return 'same';
    const sign = mins > 0 ? '+' : '-';
    const a = Math.abs(mins);
    return `${sign}${Math.floor(a / 60)}${a % 60 ? `:${pad(a % 60)}` : ''}h`;
  }

  function save() { window.flip.setWorldCities(cities); }

  // Builds or refreshes the cards. Called when the list or settings change, and every minute.
  // Existing cards are kept (not rebuilt), so their animations don't restart every minute.
  function render() {
    const list = document.getElementById('wc-list');
    if (!list) return;
    const now = new Date();
    const main = partsIn(mainZone, now);
    const mainOff = offsetMin(mainZone, now);
    const mainDay = Date.UTC(main.y, main.m - 1, main.d);
    const old = new Map([...list.children].filter((r) => !r.classList.contains('leaving')).map((r) => [r.dataset.key, r]));
    const keep = new Set();
    cities.forEach((c, i) => {
      const key = `${c.timezone}|${c.name}`;
      keep.add(key);
      let row = old.get(key);
      if (!row) {
        row = document.createElement('div');
        row.className = 'wc-row';
        row.dataset.key = key;
        row.style.setProperty('--i', i);
        row.innerHTML = `<div class="wc-top"><span class="wc-icon"></span><span class="wc-name"></span><span class="wc-cc"></span></div>
          <div class="wc-bottom"><span class="wc-time"><b></b><small></small></span><span class="wc-pill"></span></div>
          <button type="button" class="wc-x" title="Remove">×</button>`;
        row.querySelector('.wc-name').textContent = c.name;
        row.querySelector('.wc-cc').textContent = c.country || '';
        row.querySelector('.wc-x').addEventListener('click', () => remove(row));
      }
      let p;
      try { p = partsIn(c.timezone, now); } catch { p = null; } // unknown zone name
      const t = p ? timeText(p) : { main: '--', ampm: '' };
      const timeEl = row.querySelector('.wc-time');
      const big = timeEl.querySelector('b');
      if (big.textContent && big.textContent !== t.main) { // minute changed: mini flip
        timeEl.classList.remove('tick'); void timeEl.offsetWidth; timeEl.classList.add('tick');
      }
      big.textContent = t.main;
      timeEl.querySelector('small').textContent = t.ampm;
      const dayDiff = p ? Math.round((Date.UTC(p.y, p.m - 1, p.d) - mainDay) / 86400000) : 0;
      const pill = [p ? diffText(offsetMin(c.timezone, now) - mainOff) : '', dayDiff ? (dayDiff > 0 ? `+${dayDiff}` : `${dayDiff}`) : '']
        .filter(Boolean).join(' · ');
      row.querySelector('.wc-pill').textContent = pill;
      const day = !!(p && p.h >= 6 && p.h < 18);
      if (row.dataset.day !== String(day)) {
        row.dataset.day = String(day);
        row.classList.toggle('is-day', day); // not 'day': that name is taken by the forecast days
        row.classList.toggle('is-night', !day);
        row.querySelector('.wc-icon').innerHTML = day ? SUN : MOON;
      }
      row.title = `${c.name}${c.country ? `, ${c.country}` : ''} · ${c.timezone}${dayDiff ? (dayDiff > 0 ? ' · tomorrow' : ' · yesterday') : ''}`;
      // Put the card in place without re-inserting cards that are already in place.
      const at = [...list.children].filter((r) => !r.classList.contains('leaving'))[i];
      if (at !== row) list.insertBefore(row, at || null);
    });
    old.forEach((row, key) => { if (!keep.has(key)) row.remove(); });
    document.getElementById('wc-add').classList.toggle('hidden', cities.length >= MAX);
  }

  // Fade and collapse the card, then forget the city.
  function remove(row) {
    const key = row.dataset.key;
    cities = cities.filter((c) => `${c.timezone}|${c.name}` !== key);
    save();
    row.classList.add('leaving');
    const done = () => { row.remove(); render(); };
    const still = document.body.classList.contains('still-days') || matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (still) done(); else setTimeout(done, 380);
  }

  // place: a search result { name, countryCode, timezone }.
  function add(place) {
    if (cities.length >= MAX || !place.timezone) return false;
    if (!cities.some((c) => c.timezone === place.timezone && c.name === place.name)) {
      cities = [...cities, { name: place.name, country: place.countryCode || '', timezone: place.timezone }];
      save();
      render();
    }
    return true;
  }

  // Called by app.js whenever the settings or the main city's time zone change.
  function update(s, zone) {
    cities = Array.isArray(s.worldCities) ? s.worldCities.slice(0, MAX) : [];
    use24h = !!s.use24h;
    if (zone) mainZone = zone;
    const on = !!s.worldClocks;
    document.body.classList.toggle('wc-on', on);
    document.body.classList.toggle('wc-right', on && s.wcSide === 'right');
    if (on) render();
  }

  function init(opts) {
    onAdd = opts.onAdd;
    document.getElementById('wc-add').addEventListener('click', () => onAdd());
  }

  window.WorldClocks = { init, update, render, add, MAX, isFull: () => cities.length >= MAX };
})();
