# ALTITUDE — Outdoor Exploration Platform v2.0

ALTITUDE v2.0 extends the original GPS/elevation page into a mobile-first outdoor exploration platform while retaining the original live GPS, elevation chart, compass, map layers and GPX export.

## Included
- Live browser GPS position, accuracy, speed and device-reported GPS altitude
- Open-Meteo terrain elevation fallback (clearly labeled as terrain elevation, not live GPS altitude)
- Leaflet map with OpenStreetMap / OpenTopoMap layers
- Tap/click the map to query approximate terrain elevation via Open-Meteo
- Elevation profile, max/min elevation, ascent/descent estimates
- Device orientation compass when supported and permission is granted
- Outdoor weather: current conditions, apparent temperature, humidity, wind, hourly precipitation probability, sunrise and sunset
- Save up to 30 activity summaries locally in the current browser; GPX export
- PWA manifest and service worker for caching the app shell; external map tiles and live data still require connectivity

## Deploy with GitHub Pages
Upload **all files in this folder** to the repository root (not the ZIP file):
- `index.html`
- `manifest.webmanifest`
- `sw.js`
- `icon.svg`
- `README.md` (optional)

Keep GitHub Pages configured to branch `main`, folder `/(root)`.

## Permissions and limitations
- GPS requires HTTPS (GitHub Pages provides HTTPS) and explicit browser permission.
- Background GPS tracking is not guaranteed in mobile browsers; keep the page active during a recording.
- GPS altitude can be inaccurate or unavailable. Open-Meteo elevation is a terrain-model estimate and is not a substitute for a barometric altimeter.
- Compass support depends on the phone/browser and may require permission.
- Weather is model-based nearby forecast data, not a mountain weather-station measurement. Use official local warnings and forecasts for safety decisions.
- Activity history is stored in browser localStorage on this device only. Clearing site data can erase it. GPX export is the portable backup.
- The service worker caches the app shell only; map tiles and live weather/elevation data require internet. It does not cache map tiles for offline use.
- External services (OpenStreetMap, OpenTopoMap, Open-Meteo and Leaflet CDN) have their own availability, attribution and usage policies.

No API key is required for the included Open-Meteo endpoints.
