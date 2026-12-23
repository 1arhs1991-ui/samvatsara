import { DEFAULT_LOCATION } from './constants.js';
import { PRESET_CITIES } from './cities.js';
import { safeTimeZone } from './timezone.js';

const STORAGE_KEY = 'samvatsara.location.v1';
const SAVED_KEY = 'samvatsara.savedLocations.v1';
const LIVE_GPS_KEY = 'samvatsara.liveGps.v1';

/**
 * Great-circle distance in kilometers between two lat/lon points.
 */
function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * Find the closest preset city within `maxKm`.
 */
export function nearestPresetCity(lat, lon, maxKm = 250) {
  let best = null;
  let bestDist = Infinity;
  for (const city of PRESET_CITIES) {
    const d = haversineKm(lat, lon, city.latitude, city.longitude);
    if (d < bestDist) {
      bestDist = d;
      best = city;
    }
  }
  return best && bestDist <= maxKm ? { city: best, distanceKm: bestDist } : null;
}

/**
 * Resolve the best offline IANA time zone for coordinates.
 * - For live device GPS, trust the device OS time zone directly (most accurate globally).
 * - For manual coordinates, prefer a close curated city or match longitude against built-in zones.
 */
export function resolveTimeZoneOffline(lat, lon, { isDeviceGps = false } = {}) {
  const deviceTz = safeTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  if (isDeviceGps) return deviceTz;

  const near = nearestPresetCity(lat, lon, 300);
  if (near) return safeTimeZone(near.city.timeZone);

  // Rough solar longitude fallback: pick a standard Etc/GMT fixed-offset zone if far from presets.
  const offsetHours = Math.max(-12, Math.min(14, Math.round(lon / 15)));
  if (offsetHours === 0) return 'UTC';
  // Note: POSIX Etc/GMT signs are inverted (UTC+5 is Etc/GMT-5).
  const etc = `Etc/GMT${offsetHours > 0 ? '-' : '+'}${Math.abs(offsetHours)}`;
  return safeTimeZone(etc);
}

/**
 * List available IANA time zones supported by the user's browser runtime.
 */
export function getSupportedTimeZones() {
  if (typeof Intl.supportedValuesOf === 'function') {
    try {
      return Intl.supportedValuesOf('timeZone');
    } catch {
      // fall through
    }
  }
  return Array.from(new Set([
    safeTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone),
    ...PRESET_CITIES.map((c) => c.timeZone),
    'UTC',
  ])).sort();
}

export function formatCoords(lat, lon) {
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(4)}° ${ns}, ${Math.abs(lon).toFixed(4)}° ${ew}`;
}

export function loadActiveLocation() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_LOCATION };
    const parsed = JSON.parse(raw);
    if (
      typeof parsed.latitude === 'number' &&
      typeof parsed.longitude === 'number' &&
      Number.isFinite(parsed.latitude) &&
      Number.isFinite(parsed.longitude)
    ) {
      return {
        ...DEFAULT_LOCATION,
        ...parsed,
        timeZone: safeTimeZone(parsed.timeZone),
      };
    }
  } catch {
    // ignore storage errors
  }
  return { ...DEFAULT_LOCATION };
}

export function saveActiveLocation(loc) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(loc));
  } catch {
    // ignore quota/private-mode errors
  }
}

export function loadSavedLocations() {
  try {
    const raw = localStorage.getItem(SAVED_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function saveSavedLocations(list) {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(list.slice(0, 20)));
  } catch {
    // ignore storage errors
  }
}

export function loadLiveGpsPref() {
  try {
    return localStorage.getItem(LIVE_GPS_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveLiveGpsPref(enabled) {
  try {
    localStorage.setItem(LIVE_GPS_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

/**
 * Optional online reverse geocoding via OpenStreetMap Nominatim.
 * Fails silently offline so GPS tracking never blocks on network availability.
 */
export async function reverseGeocodeOnline(lat, lon, timeoutMs = 4500) {
  if (!navigator.onLine) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      lat,
    )}&lon=${encodeURIComponent(lon)}&zoom=12&addressdetails=1`;
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const addr = data?.address || {};
    const primary =
      addr.suburb ||
      addr.neighbourhood ||
      addr.quarter ||
      addr.city_district ||
      addr.town ||
      addr.city ||
      addr.village ||
      addr.municipality ||
      addr.county;
    const secondary = addr.city && addr.city !== primary ? addr.city : addr.state || addr.province;
    const country = addr.country_code ? addr.country_code.toUpperCase() : '';
    const pieces = [primary, secondary, country].filter(Boolean);
    if (!pieces.length) return null;
    return {
      label: pieces.join(', '),
      shortLabel: primary || pieces[0],
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function buildGpsLocation(position, { geocodeResult = null } = {}) {
  const { latitude, longitude, altitude, accuracy } = position.coords;
  const near = nearestPresetCity(latitude, longitude, 35);
  const timeZone = resolveTimeZoneOffline(latitude, longitude, { isDeviceGps: true });
  const fallbackLabel = near
    ? `${near.city.label} (GPS)`
    : `Device GPS · ${formatCoords(latitude, longitude)}`;
  const fallbackShort = near ? near.city.shortLabel : formatCoords(latitude, longitude);
  return {
    id: 'device-gps',
    latitude,
    longitude,
    elevation: typeof altitude === 'number' && Number.isFinite(altitude) ? Math.round(altitude) : 0,
    timeZone,
    label: geocodeResult?.label || fallbackLabel,
    shortLabel: geocodeResult?.shortLabel || fallbackShort,
    source: 'gps',
    accuracy: typeof accuracy === 'number' && Number.isFinite(accuracy) ? Math.round(accuracy) : null,
    updatedAt: Date.now(),
  };
}

export function requestCurrentPosition(options = {}) {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('Geolocation is not supported on this device or browser.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      resolve,
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(new Error('Location permission was denied. Enable it in browser settings or pick a city manually.'));
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          reject(new Error('Device location is currently unavailable. Check GPS/Wi-Fi or pick a city manually.'));
        } else if (err.code === err.TIMEOUT) {
          reject(new Error('Location lookup timed out. Try again or pick a city manually.'));
        } else {
          reject(new Error(err.message || 'Could not determine device location.'));
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 60000,
        ...options,
      },
    );
  });
}

export function watchDevicePosition(onSuccess, onError) {
  if (!('geolocation' in navigator)) return null;
  return navigator.geolocation.watchPosition(onSuccess, onError, {
    enableHighAccuracy: true,
    timeout: 15000,
    maximumAge: 30000,
  });
}

export function shouldRecalculateForMove(prevLoc, nextCoords, thresholdMeters = 250) {
  if (!prevLoc || prevLoc.source !== 'gps') return true;
  const distKm = haversineKm(
    prevLoc.latitude,
    prevLoc.longitude,
    nextCoords.latitude,
    nextCoords.longitude,
  );
  return distKm * 1000 >= thresholdMeters;
}
