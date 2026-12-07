// ─────────────────────────────────────────────────────────────────────────────
// WORLD CLOCKS: a slim side panel with the time in other cities.
// Each row: day/night dot, city, country code, local time (12/24 h like the main clock),
// "+1"/"-1" when its date differs from the main city, and the hour difference (e.g. -8h).
// "+" adds a city (same search box as Change city); the × on a row removes it. Up to 6 cities.
// The list is saved in the settings (main.js). Times update every minute with the main clock.
// ─────────────────────────────────────────────────────────────────────────────
(function () {
  const MAX = 6;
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
  function timeText(p) {
    if (use24h) return `${pad(p.h)}:${pad(p.min)}`;
    return `${p.h % 12 || 12}:${pad(p.min)} ${p.h < 12 ? 'AM' : 'PM'}`;
  }
  function diffText(mins) {
    if (mins === 0) return 'same';
    const sign = mins > 0 ? '+' : '-';
    const a = Math.abs(mins);
    return `${sign}${Math.floor(a / 60)}${a % 60 ? `:${pad(a % 60)}` : ''}h`;
  }

  function save() { window.flip.setWorldCities(cities); }

  // Builds the rows. Called when the list or settings change, and every minute.
  function render() {
    const list = document.getElementById('wc-list');
    if (!list) return;
    const now = new Date();
    const main = partsIn(mainZone, now);
    const mainOff = offsetMin(mainZone, now);
    const mainDay = Date.UTC(main.y, main.m - 1, main.d);
    // Re-use rows that are already there, so the time can do its little flip when it changes.
    const old = new Map([...list.children].map((r) => [r.dataset.key, r]));
    const rows = cities.map((c, i) => {
      const key = `${c.timezone}|${c.name}`;
      let row = old.get(key);
      if (!row) {
        row = document.createElement('div');
        row.className = 'wc-row';
        row.dataset.key = key;
        row.innerHTML = `<i class="wc-dot"></i><span class="wc-name"></span><span class="wc-cc"></span>
          <button type="button" class="wc-x" title="Remove">×</button>
          <span class="wc-time"></span><span class="wc-day"></span><span class="wc-diff"></span>`;
        row.querySelector('.wc-name').textContent = c.name;
        row.querySelector('.wc-cc').textContent = c.country || '';
        row.querySelector('.wc-x').addEventListener('click', () => remove(row.dataset.key));
      }
      let p;
      try { p = partsIn(c.timezone, now); } catch { p = null; } // unknown zone name
      const t = row.querySelector('.wc-time');
      const text = p ? timeText(p) : '--';
      if (t.textContent && t.textContent !== text) { // minute changed: mini flip
        t.classList.remove('tick'); void t.offsetWidth; t.classList.add('tick');
      }
      t.textContent = text;
      const dayDiff = p ? Math.round((Date.UTC(p.y, p.m - 1, p.d) - mainDay) / 86400000) : 0;
      row.querySelector('.wc-day').textContent = dayDiff ? (dayDiff > 0 ? `+${dayDiff}` : `${dayDiff}`) : '';
      row.querySelector('.wc-diff').textContent = p ? diffText(offsetMin(c.timezone, now) - mainOff) : '';
      const day = p && p.h >= 6 && p.h < 18;
      row.querySelector('.wc-dot').className = `wc-dot ${day ? 'day' : 'night'}`;
      row.title = `${c.name}${c.country ? `, ${c.country}` : ''} · ${c.timezone}`;
      return row;
    });
    list.replaceChildren(...rows);
    document.getElementById('wc-add').classList.toggle('hidden', cities.length >= MAX);
  }

  function remove(key) {
    cities = cities.filter((c) => `${c.timezone}|${c.name}` !== key);
    save();
    render();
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
