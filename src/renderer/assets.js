// ─────────────────────────────────────────────────────────────────────────────
// WEATHER PICTURES: which image file to show for each weather type (weather-types.js).
// Looks in this order and uses the first file that exists:
//   1. assets/weather/<type>.webp | .gif | .png   ← drop your own animated files here
//   2. assets/htc/Icons/<icon>.png                ← art from the downloaded widget
//   3. live drawing from weather-fx.js            ← always works
// <type> is a name such as clear, clear-night, partly-cloudy, rain, hail, windy (see weather-types.js).
// ─────────────────────────────────────────────────────────────────────────────
(function () {
  const ROOT = '../../assets/';

  function candidates(type) {
    const list = ['webp', 'gif', 'png'].map((ext) => `${ROOT}weather/${type}.${ext}`);
    list.push(`${ROOT}htc/Icons/${WeatherTypes.info(type).icon}.png`);
    return list;
  }

  // Remember which files exist so we only probe once.
  const found = new Map();
  function probe(url) {
    if (!found.has(url)) {
      found.set(url, new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(true);
        img.onerror = () => resolve(false);
        img.src = url;
      }));
    }
    return found.get(url);
  }

  // Fills `box` with the picture for this weather type: an <img> if a file exists, else a live canvas.
  async function show(box, type, mode) {
    if (box.dataset.key === type) return;
    box.dataset.key = type;
    for (const url of candidates(type)) {
      if (await probe(url)) {
        if (box.dataset.key !== type) return; // weather changed while we were looking
        const img = document.createElement('img');
        img.src = url;
        img.alt = '';
        box.replaceChildren(img);
        return;
      }
    }
    const canvas = document.createElement('canvas');
    box.replaceChildren(canvas);
    window.WeatherFX.mount(canvas, { kind: WeatherTypes.info(type).fx, isDay: WeatherTypes.isDay(type), mode });
  }

  window.WeatherAssets = { show, ROOT };
})();
