# Flip Weather (desktop widget)

A frameless flip-clock weather widget for the desktop, built with Electron.

- Flip clock with a once-a-minute weather animation across the widget
- 29 weather types (clear, partly cloudy, rain, snow, thunderstorms, hail, haze, windy, …)
- 5-day forecast, sunrise / sunset, haze (visibility) and air quality (US AQI, PM2.5)
- World clocks side panel (right-click → World clocks)
- Small / Medium / Large sizes, °C / °F, 12 / 24 hour, always on top
- Weather from [Open-Meteo](https://open-meteo.com) (free, no account or API key)

## Run it

```bash
npm install
npm start        # or: npm run dev  (developer mode: black background and animation test buttons)
```

Right-click the widget for all options (city, size, forecast, world clocks, developer tools).

## Weather pictures (not included)

The widget is designed around the art of the HTC Weather Widget Reborn project. That art has no
licence, so **it is not in this repository**. To use it, put your own copy in `assets/htc/`
(folders `Animations`, `Icons`, `Images`, `Digits`).

You can also drop your own pictures (animated WebP, GIF or PNG) into `assets/weather/`, named after
the weather type, e.g. `rain.gif` or `clear-night.webp`. See `assets/README.txt` and
`src/renderer/weather-types.js` for the names.

Without any of these files the widget still works: weather icons are drawn live
(`src/renderer/weather-fx.js`) and the clock digits fall back to text.

## Files

- `src/main/main.js` – window, settings, right-click menu
- `src/renderer/app.js` – clock, weather, forecast, sun and air-quality strip, city search
- `src/renderer/weather-types.js` – weather code → type, icon and animation table
- `src/renderer/weather-pass.js` – the once-a-minute weather animation
- `src/renderer/world-clocks.js` – world clocks side panel
- `src/renderer/style.css` – layout and styles
