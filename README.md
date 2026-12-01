# ALTITUDE — Outdoor Exploration Platform v2.1 SOCIAL

Mobile-first outdoor GPS and elevation explorer with local activity history and no-account sharing.

## Included
- Live browser GPS location, accuracy, speed and device-reported GPS altitude
- Open-Meteo terrain elevation fallback, distinguished from GPS altitude
- Leaflet map with OpenStreetMap / OpenTopoMap layers
- Elevation chart, compass where supported, weather and GPX export
- Local activity history stored in the current browser
- Shareable activity URLs with a sampled GPS route and activity summary
- Downloadable ALTITUDE activity poster PNG
- Local-only activity feed (no login required)

## Important social-mode limitations
No account or backend is required. Saved activities and the activity feed remain on the current device/browser. A share URL carries one activity's data so anyone with the link can view that activity without signing in. This does not create a global cross-user feed, shared profiles, likes, comments, or cloud backups; those require a hosted database/API and privacy/abuse controls.

Share links include sampled GPS coordinates. Only share routes you are comfortable disclosing. Shared activities contain up to 240 route points to keep links manageable.

## Deploy
Upload all files in this folder to the root of the GitHub Pages repository.

GPS requires HTTPS and explicit browser permission. External map tiles and Open-Meteo data require network access and are subject to their service terms and availability.
