# Samvatsara — Sanskrit Panchanga V5.3 (PWA)

An installable, offline-first Progressive Web App for Drik-style Sanskrit Panchanga with **live device GPS tracking**, curated offline city presets, manual coordinates with IANA time-zone selection, celestial Tithi/Time clock, sunrise calendar, and moment/date Finder.

## What changed from V5.2
- **Installable PWA & offline caching:** Added `manifest.webmanifest`, generated app icons (`icons/`), and an offline-first Service Worker (`sw.js`).
- **Live device GPS & multi-location support:** Tap the header location pill to lock onto device GPS, enable movement auto-tracking (`watchPosition`, ≥ 250 m threshold), search 30 offline world city presets, or save custom coordinates. Online reverse-geocoding (Nominatim) refines neighborhood names when available without ever blocking offline use.
- **Scoped B.C. permanent Pacific Time (`PCT`, UTC−07:00) rule:** The Nov 1, 2026 override now applies strictly to `America/Vancouver`, so other locations worldwide always use their own IANA time zone rules.
- **Fixed lunar phase rendering (`drawMoon`):** Corrected waxing gibbous, waning gibbous, and waning crescent geometry.
- **Live progress & HiDPI clock:** Tithi/Nakshatra/Yoga/Karana progress rings and bars now update live every second; the clock canvas scales cleanly for Retina/HiDPI displays and moves the digital readout clear of the second hand.
- **Global edge cases:** Graceful polar day/night handling (no crash above Arctic/Antarctic circles), fall-back DST ambiguity warning in Date & Time Finder, relative end labels (e.g., “tomorrow”), location-keyed cache invalidation, and XSS-safe escaping.

## Quick start (local)
```bash
cd samvatsara
python3 -m http.server 8080
```
Open `http://localhost:8080` in Chrome, Edge, or Safari.

## Day-1 air-gapped offline hosting (optional)
By default the app loads `vendor/astronomy.browser.min.js` if present, otherwise loads `astronomy-engine@2.1.19` from jsDelivr and caches it in the Service Worker for offline use after the first visit. To bundle it locally before deploying:
```bash
chmod +x scripts/vendor-offline.sh
./scripts/vendor-offline.sh
```
Make sure your host serves over **HTTPS** (required by browsers for Service Workers, PWA installation, and Geolocation).
