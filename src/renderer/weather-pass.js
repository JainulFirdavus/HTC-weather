// ─────────────────────────────────────────────────────────────────────────────
// ONCE-A-MINUTE WEATHER PASS
// Right after the cards flip, the current weather plays across the whole widget
// for about 8 seconds, then fades away so the time stays easy to read.
// Uses the animation pictures from the downloaded widget (assets/htc/Animations):
//   cloudy → clouds drift across       clear day → the sun glows in
//   clear night → moon and stars       rain / drizzle → drops fall
//   thunderstorm → rain + lightning    snow → flakes fall      fog → mist drifts
//   hazy → haze drifts   hail / sleet → spinning pellets   windy → leaves blow   frost → ice glass
// Which recipe a weather type uses is set in weather-types.js (the "anim" column).
// ─────────────────────────────────────────────────────────────────────────────
(function () {
  const A = () => window.WeatherAssets.ROOT + 'htc/Animations/';
  const SHOW_MS = 6800; // fully visible, then a 1.4 s fade
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (n) => 1 + Math.floor(Math.random() * n);

  // Animations are created paused and only started once every picture is decoded,
  // so nothing pops in or stutters on the first frames.
  let pending = [];
  function sprite(box, src, css) {
    const img = document.createElement('img');
    img.decoding = 'async';
    img.src = src;
    img.alt = '';
    Object.assign(img.style, css);
    box.appendChild(img);
    const animate = img.animate.bind(img);
    img.animate = (...args) => { const a = animate(...args); a.pause(); pending.push(a); return a; };
    return img;
  }

  function sunName(h) {
    if (h < 6 || h > 18) return '12pm';
    if (h < 12) return `${h}am`;
    return h === 12 ? '12pm' : `${h - 12}pm`;
  }
  function moonName(h) {
    if (h >= 18) return `${h - 12}pm`;
    if (h === 0) return '12am';
    if (h <= 6) return `${h}am`;
    return '0';
  }

  const layers = {
    clouds(box, folder, n) {
      for (let i = 0; i < n; i++) {
        const w = rnd(38, 62);
        const img = sprite(box, `${A()}${folder}/cloud-${pick(15)}.png`, {
          width: `${w}%`, left: `${rnd(-45, 75)}%`, top: `${rnd(-12, 40)}%`,
        });
        const flip = Math.random() < 0.5 ? -1 : 1;
        img.animate([
          { transform: `translateX(0) scaleX(${flip}) rotate(-2deg)` },
          { transform: `translateX(${rnd(70, 110)}%) scaleX(${flip}) rotate(2deg)` },
        ], { duration: SHOW_MS + 1500, easing: 'linear', fill: 'forwards' });
      }
    },
    sun(box) {
      const img = sprite(box, `${A()}sun/sun-${sunName(new Date().getHours())}.png`, {
        width: '56%', right: '0%', top: '-8%',
      });
      img.animate([
        { opacity: 0, transform: 'translate(12%, -6%) scale(.9)' },
        { opacity: 1, transform: 'translate(0, 0) scale(1)', offset: 0.35 },
        { opacity: 0.85, transform: 'translate(-6%, 3%) scale(1.04)' },
      ], { duration: SHOW_MS + 1400, easing: 'ease-out', fill: 'forwards' });
    },
    moon(box) {
      const img = sprite(box, `${A()}moon/moon-${moonName(new Date().getHours())}.png`, {
        width: '58%', right: '-2%', top: '3%',
      });
      img.animate([{ opacity: 0 }, { opacity: 1, offset: 0.3 }, { opacity: 0.9 }],
        { duration: SHOW_MS + 1400, fill: 'forwards' });
    },
    stars(box, n) {
      for (let i = 0; i < n; i++) {
        const s = document.createElement('div');
        const size = rnd(1.5, 3);
        Object.assign(s.style, {
          position: 'absolute', left: `${rnd(0, 100)}%`, top: `${rnd(0, 60)}%`,
          width: `${size}px`, height: `${size}px`, borderRadius: '50%',
          background: '#fff', boxShadow: '0 0 4px #cde',
        });
        box.appendChild(s);
        pending.push(s.animate([{ opacity: 0.1 }, { opacity: 1 }, { opacity: 0.2 }],
          { duration: rnd(900, 2200), iterations: Infinity, delay: rnd(0, 1500) }));
        pending[pending.length - 1].pause();
      }
    },
    drops(box, n, slow) {
      for (let i = 0; i < n; i++) {
        const size = rnd(1.6, 2.6);
        const img = sprite(box, `${A()}rain/drop-${pick(3)}.png`, {
          width: `${size}%`, left: `${rnd(0, 100)}%`, top: '-6%',
        });
        img.animate([
          { transform: 'translateY(0)', opacity: 0 },
          { opacity: 1, offset: 0.1 },
          { transform: `translateY(${rnd(1700, 2200)}%)`, opacity: 0.9 },
        ], { duration: rnd(slow ? 1400 : 800, slow ? 2400 : 1500), delay: rnd(0, 1200), iterations: Infinity, easing: 'ease-in' });
      }
    },
    snow(box, n) {
      for (let i = 0; i < n; i++) {
        const size = rnd(2.2, 4);
        const img = sprite(box, `${A()}snow/snow-${pick(3)}.png`, {
          width: `${size}%`, left: `${rnd(-5, 100)}%`, top: '-6%',
        });
        const sway = rnd(-120, 120);
        img.animate([
          { transform: 'translate(0, 0) rotate(0deg)' },
          { transform: `translate(${sway}%, 1300%) rotate(${rnd(-90, 90)}deg)` },
          { transform: `translate(${-sway / 2}%, 2700%) rotate(${rnd(-180, 180)}deg)` },
        ], { duration: rnd(4000, 6500), delay: rnd(0, 2500), iterations: Infinity, easing: 'linear' });
      }
    },
    lightning(box) {
      [[1, 900, '0%', '4%'], [2, 3600, '-10%', '12%'], [1, 5600, '20%', '0%']].forEach(([n, at, left, top]) => {
        const img = sprite(box, `${A()}thunderstorms/lightning-${n}.png`, { width: '100%', left, top, opacity: 0 });
        img.animate([{ opacity: 0 }, { opacity: 1, offset: 0.05 }, { opacity: 0.2, offset: 0.15 },
          { opacity: 0.9, offset: 0.22 }, { opacity: 0 }], { duration: 900, delay: at, fill: 'forwards' });
      });
    },
    fog(box, n) {
      for (let i = 0; i < n; i++) {
        const img = sprite(box, `${A()}fog/fog-${pick(12)}.png`, {
          width: `${rnd(110, 150)}%`, left: `${rnd(-80, 10)}%`, top: `${rnd(-15, 55)}%`,
        });
        img.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${rnd(25, 45)}%)` }],
          { duration: SHOW_MS + 1500, fill: 'forwards' });
      }
    },
    haze(box, n) {
      for (let i = 0; i < n; i++) {
        const img = sprite(box, `${A()}hazy/haze-${3 + pick(9)}.png`, {
          width: `${rnd(90, 130)}%`, left: `${rnd(-70, 0)}%`, top: `${rnd(-25, 60)}%`,
        });
        img.animate([{ transform: 'translateX(0) rotate(0deg)' }, { transform: `translateX(${rnd(20, 40)}%) rotate(${rnd(-6, 6)}deg)` }],
          { duration: SHOW_MS + 1500, fill: 'forwards' });
      }
    },
    // Hail and sleet: small pellets that fall and spin, like the download's hail.js / sleet.js.
    pellets(box, folder, count, n, fast) {
      for (let i = 0; i < n; i++) {
        const size = rnd(1.8, 3);
        const img = sprite(box, `${A()}${folder}/drop-${pick(count)}.png`, {
          width: `${size}%`, left: `${rnd(0, 100)}%`, top: '-6%',
        });
        const spin = Math.random() < 0.5 ? 1 : -1;
        img.animate([
          { transform: 'translateY(0) rotate(0deg)', opacity: 0 },
          { opacity: 1, offset: 0.1 },
          { transform: `translateY(${rnd(1700, 2300)}%) rotate(${spin * rnd(300, 720)}deg)`, opacity: 0.9 },
        ], { duration: rnd(fast ? 700 : 1100, fast ? 1400 : 2200), delay: rnd(0, 1500), iterations: Infinity, easing: 'ease-in' });
      }
    },
    // Leaves blowing across, like the download's windy.js.
    leaves(box, n) {
      for (let i = 0; i < n; i++) {
        const img = sprite(box, `${A()}windy/leaf-${pick(8)}.png`, {
          width: `${rnd(5, 8)}%`, left: '-10%', top: `${rnd(0, 85)}%`,
        });
        const spin = Math.random() < 0.5 ? 1 : -1;
        img.animate([
          { transform: 'translate(0, 0) rotate(0deg)', opacity: 0 },
          { opacity: 1, offset: 0.1 },
          { transform: `translate(${rnd(700, 900)}%, ${rnd(-250, 250)}%) rotate(${spin * rnd(360, 900)}deg)`, opacity: 1, offset: 0.9 },
          { transform: `translate(${rnd(950, 1100)}%, ${rnd(-300, 300)}%) rotate(${spin * 1000}deg)`, opacity: 0 },
        ], { duration: rnd(2600, 4200), delay: rnd(0, 2800), iterations: Infinity, easing: 'ease-in-out' });
      }
    },
    // Ice on the glass, fading in and out, like the download's frost.css.
    frost(box) {
      const img = sprite(box, `${A()}frost/frost.png`, { width: '100%', height: '100%', left: '0', top: '0', objectFit: 'cover' });
      img.animate([{ opacity: 0 }, { opacity: 1, offset: 0.45 }, { opacity: 0.8 }], { duration: SHOW_MS + 1400, fill: 'forwards' });
    },
  };

  // One recipe per animation name (the "anim" column in weather-types.js).
  const sky = (box, day) => (day ? layers.sun(box) : (layers.stars(box, 28), layers.moon(box)));
  const RECIPES = {
    'clear':               (b) => sky(b, true),
    'clear-night':         (b) => sky(b, false),
    'partly-cloudy':       (b) => { layers.sun(b); layers.clouds(b, 'partly-cloudy', 5); },
    'partly-cloudy-night': (b) => { layers.stars(b, 18); layers.moon(b); layers.clouds(b, 'partly-cloudy-night', 5); },
    'mostly-cloudy':       (b) => layers.clouds(b, 'mostly-cloudy', 7),
    'mostly-cloudy-night': (b) => { layers.stars(b, 10); layers.clouds(b, 'mostly-cloudy-night', 7); },
    'cloudy':              (b) => layers.clouds(b, 'cloudy', 9),
    'cloudy-night':        (b) => layers.clouds(b, 'cloudy-night', 9),
    'fog':                 (b) => layers.fog(b, 4),
    'hazy':                (b) => layers.haze(b, 5),
    'showers':             (b) => { layers.clouds(b, 'showers', 5); layers.drops(b, 26, true); },
    'showers-night':       (b) => { layers.clouds(b, 'showers-night', 5); layers.drops(b, 26, true); },
    'rain':                (b) => { layers.clouds(b, 'cloudy-night', 7); layers.drops(b, 60, false); },
    'sleet':               (b) => { layers.clouds(b, 'cloudy', 5); layers.pellets(b, 'sleet', 6, 45, false); },
    'snow':                (b) => { layers.clouds(b, 'showers', 5); layers.snow(b, 45); },
    'flurries':            (b) => layers.snow(b, 18),
    'thunderstorms':       (b) => { layers.lightning(b); layers.clouds(b, 'cloudy-night', 8); layers.drops(b, 60, false); },
    'hail':                (b) => { layers.lightning(b); layers.clouds(b, 'cloudy-night', 6); layers.pellets(b, 'hail', 3, 55, true); },
    'windy':               (b) => { layers.clouds(b, 'mostly-cloudy', 3); layers.leaves(b, 12); },
    'frost':               (b) => layers.frost(b),
    'blank':               () => {},
  };

  let timer = null;
  let playing = 0;
  async function play(type) {
    const box = document.getElementById('fxpass');
    if (!box || document.hidden) return; // nothing to see: save the CPU
    const id = ++playing;
    clearTimeout(timer);
    box.replaceChildren();
    box.classList.remove('on', 'fading');
    pending = [];
    (RECIPES[WeatherTypes.info(type).anim] || RECIPES.blank)(box);
    const anims = pending;
    pending = [];
    await Promise.all([...box.querySelectorAll('img')].map((img) => img.decode().catch(() => {})));
    if (id !== playing) return; // a newer pass started meanwhile
    anims.forEach((a) => a.play());
    requestAnimationFrame(() => box.classList.add('on'));
    timer = setTimeout(() => {
      box.classList.add('fading');
      timer = setTimeout(() => { box.replaceChildren(); box.classList.remove('on', 'fading'); }, 1500);
    }, SHOW_MS);
  }

  window.WeatherPass = { play };
})();
