// Uses Astronomy Engine loaded via local ./vendor/astronomy.browser.min.js
// or cached CDN fallback so the PWA runs with zero build step and works offline.
function getAstronomy() {
  if (!window.Astronomy) {
    throw new Error('Astronomy Engine is not loaded yet.');
  }
  return window.Astronomy;
}
import {
  DAY_MS,
  DEFAULT_CALC_PROFILE,
  GULIKA_SEGMENT,
  MASA,
  MOVABLE_KARANA,
  NAKSHATRA,
  RAHU_SEGMENT,
  RASI,
  RITU,
  SAMVATSARA,
  TITHI,
  VARA,
  YAMA_SEGMENT,
  YOGA,
} from './constants.js';
import {
  addLocalDays,
  fmtTime,
  localParts,
  partsFromKey,
  weekday,
  zonedToUTC,
} from './timezone.js';

function norm(x) {
  return ((x % 360) + 360) % 360;
}

export function tithiName(i) {
  if (i === 15) return 'Purnima';
  if (i === 30) return 'Amavasya';
  return TITHI[(i - 1) % 15];
}

export function tithiFull(i) {
  return `${i <= 15 ? 'Shukla' : 'Krishna'} ${tithiName(i)}`;
}

export function karanaName(k) {
  if (k === 0) return 'Kimstughna';
  if (k >= 1 && k <= 56) return MOVABLE_KARANA[(k - 1) % 7];
  if (k === 57) return 'Shakuni';
  if (k === 58) return 'Chatushpada';
  return 'Naga';
}

export function phaseName(e) {
  const x = norm(e);
  if (x < 22.5 || x >= 337.5) return 'New Moon';
  if (x < 67.5) return 'Waxing Crescent';
  if (x < 112.5) return 'First Quarter';
  if (x < 157.5) return 'Waxing Gibbous';
  if (x < 202.5) return 'Full Moon';
  if (x < 247.5) return 'Waning Gibbous';
  if (x < 292.5) return 'Last Quarter';
  return 'Waning Crescent';
}

export function createPanchangaEngine(location, profile = DEFAULT_CALC_PROFILE) {
  let loc = { ...location };
  const sunCache = new Map();
  const dailyCache = new Map();
  const masaCache = new Map(); // purely geocentric; safe to keep across location changes
  const samCache = new Map(); // depends on local year of New Moon; cleared on TZ change
  let eclipseCache = null;

  function observer() {
    return new getAstronomy().Observer(loc.latitude, loc.longitude, Number(loc.elevation) || 0);
  }

  function locCacheKey() {
    return `${loc.latitude.toFixed(4)},${loc.longitude.toFixed(4)},${Math.round(Number(loc.elevation) || 0)},${loc.timeZone}`;
  }

  function setLocation(nextLoc) {
    const prevTz = loc.timeZone;
    const prevKey = locCacheKey();
    loc = { ...nextLoc };
    if (locCacheKey() !== prevKey) {
      sunCache.clear();
      dailyCache.clear();
      eclipseCache = null;
      if (loc.timeZone !== prevTz) samCache.clear();
    }
  }

  function getLocation() {
    return loc;
  }

  function getAyanamsa(date) {
    const jd = date.getTime() / DAY_MS + 2440587.5;
    const T = (jd - 2451545.0) / 36525;
    return (
      profile.ayanamsaBaseDeg +
      profile.ayanamsaRateDegPerCentury * T +
      profile.ayanamsaQuadraticDegPerCentury2 * T * T
    );
  }

  function astroIndices(date) {
    const sun = getAstronomy().SunPosition(date);
    const moon = getAstronomy().EclipticGeoMoon(date);
    const ayan = getAyanamsa(date);
    const sunSid = norm(sun.elon - ayan);
    const moonSid = norm(moon.lon - ayan);
    const elong = norm(moon.lon - sun.elon);
    const tithiIndex = Math.floor(elong / 12) + 1;
    const nakIndex = Math.floor(moonSid / (360 / 27));
    const yogaIndex = Math.floor(norm(sunSid + moonSid) / (360 / 27));
    const karanaIndex = Math.min(59, Math.floor(elong / 6));
    const pada = Math.floor((moonSid % (360 / 27)) / (360 / 108)) + 1;
    const sunRasi = Math.floor(sunSid / 30);
    const moonRasi = Math.floor(moonSid / 30);
    const T = (date.getTime() / DAY_MS + 2440587.5 - 2451545.0) / 36525;
    const rahuTropical = norm(
      125.04452 - 1934.136261 * T + 0.0020708 * T * T + (T * T * T) / 450000,
    );
    return {
      sunTropical: norm(sun.elon),
      moonTropical: norm(moon.lon),
      sunSid,
      moonSid,
      moonLat: moon.lat,
      ayan,
      elong,
      tithiIndex,
      nakIndex,
      yogaIndex,
      karanaIndex,
      pada,
      sunRasi,
      moonRasi,
      rahuSid: norm(rahuTropical - ayan),
    };
  }

  function solarSign(date) {
    return Math.floor(norm(getAstronomy().SunPosition(date).elon - getAyanamsa(date)) / 30);
  }

  function getSunEvents(dateKey) {
    if (sunCache.has(dateKey)) return sunCache.get(dateKey);
    const p = partsFromKey(dateKey);
    const midnight = zonedToUTC(p.year, p.month, p.day, 0, 0, 0, loc.timeZone);
    const nextParts = partsFromKey(addLocalDays(dateKey, 1));
    const nextMidnight = zonedToUTC(
      nextParts.year,
      nextParts.month,
      nextParts.day,
      0,
      0,
      0,
      loc.timeZone,
    );
    const obs = observer();
    const rise = getAstronomy().SearchRiseSet(getAstronomy().Body.Sun, obs, +1, midnight, 1.2);
    const riseInDay = rise && rise.date >= midnight && rise.date < nextMidnight ? rise.date : null;
    const set = riseInDay
      ? getAstronomy().SearchRiseSet(getAstronomy().Body.Sun, obs, -1, riseInDay, 1.2)
      : getAstronomy().SearchRiseSet(getAstronomy().Body.Sun, obs, -1, midnight, 1.2);
    const setInDay =
      set && set.date >= midnight && (riseInDay ? set.date > riseInDay : set.date < nextMidnight)
        ? set.date
        : null;

    let value;
    if (riseInDay && setInDay) {
      value = { sunrise: riseInDay, sunset: setInDay, polar: null, referenceTime: riseInDay };
    } else {
      // Polar day or polar night above Arctic / Antarctic Circle.
      const noon = new Date((midnight.getTime() + nextMidnight.getTime()) / 2);
      const eq = getAstronomy().Equator(getAstronomy().Body.Sun, noon, obs, true, true);
      const alt = getAstronomy().Horizon(noon, obs, eq.ra, eq.dec, 'normal').altitude;
      value = {
        sunrise: riseInDay,
        sunset: setInDay,
        polar: alt >= 0 ? 'midnight-sun' : 'polar-night',
        referenceTime: noon,
      };
    }

    sunCache.set(dateKey, value);
    if (sunCache.size > 900) sunCache.delete(sunCache.keys().next().value);
    return value;
  }

  function lunationInfo(date) {
    const prev = getAstronomy().SearchMoonPhase(0, new Date(date.getTime() + 1000), -35);
    if (!prev) throw new Error('Could not locate the preceding New Moon.');
    const next = getAstronomy().SearchMoonPhase(0, new Date(prev.date.getTime() + 60000), 35);
    if (!next) throw new Error('Could not locate the following New Moon.');
    const key = String(Math.round(prev.date.getTime() / 1000));
    if (masaCache.has(key)) return masaCache.get(key);
    const s0 = solarSign(new Date(prev.date.getTime() + 60000));
    const s1 = solarSign(new Date(next.date.getTime() - 60000));
    const diff = (s1 - s0 + 12) % 12;
    let masaIndex;
    let adhika = false;
    let kshaya = false;
    if (diff === 1) {
      masaIndex = s1;
    } else if (diff === 0) {
      masaIndex = (s0 + 1) % 12;
      adhika = true;
    } else {
      masaIndex = s1;
      kshaya = diff > 1;
    }
    const info = {
      newMoon: prev.date,
      nextNewMoon: next.date,
      masaIndex,
      adhika,
      kshaya,
      sunSignAtStart: s0,
      sunSignAtEnd: s1,
    };
    masaCache.set(key, info);
    return info;
  }

  function samvatsaraFor(masaInfo) {
    const cacheKey = `${loc.timeZone}:${Math.round(masaInfo.newMoon.getTime() / 1000)}`;
    if (samCache.has(cacheKey)) return samCache.get(cacheKey);
    let info = masaInfo;
    let result = { name: '—', cycleYear: null };
    for (let n = 0; n < 15; n++) {
      if (info.masaIndex === 0 && !info.adhika) {
        const year = localParts(info.newMoon, loc.timeZone).year;
        const idx =
          (((profile.samvatsaraAnchorIndex + (year - profile.samvatsaraAnchorYear)) % 60) + 60) %
          60;
        result = { name: SAMVATSARA[idx], cycleYear: year };
        break;
      }
      const previous = getAstronomy().SearchMoonPhase(0, new Date(info.newMoon.getTime() - 60000), -35);
      if (!previous) break;
      info = lunationInfo(new Date(previous.date.getTime() + 60000));
    }
    samCache.set(cacheKey, result);
    return result;
  }

  function enrich(date, idx) {
    const m = lunationInfo(date);
    const sam = samvatsaraFor(m);
    const p = localParts(date, loc.timeZone);
    const wd = weekday(date, loc.timeZone);
    const paksha = idx.tithiIndex <= 15 ? 'Shukla' : 'Krishna';
    const lunarDay = idx.tithiIndex <= 15 ? idx.tithiIndex : idx.tithiIndex - 15;
    const monthName = `${m.adhika ? 'Adhika ' : ''}${MASA[m.masaIndex]}${m.kshaya ? ' · Kshaya' : ''}`;
    const ayana = idx.sunRasi >= 9 || idx.sunRasi <= 2 ? 'Uttarayana' : 'Dakshinayana';
    return {
      ...idx,
      date,
      localDateKey: `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`,
      weekday: wd,
      vara: VARA[wd],
      paksha,
      lunarDay,
      masa: monthName,
      masaIndex: m.masaIndex,
      adhika: m.adhika,
      kshaya: m.kshaya,
      samvatsara: sam.name,
      ritu: RITU[m.masaIndex],
      ayana,
      sunRasiName: RASI[idx.sunRasi],
      moonRasiName: RASI[idx.moonRasi],
      ashtamaChandraRasi: RASI[(idx.moonRasi + 5) % 12],
      tithi: tithiFull(idx.tithiIndex),
      tithiName: tithiName(idx.tithiIndex),
      nakshatra: NAKSHATRA[idx.nakIndex],
      yoga: YOGA[idx.yogaIndex],
      karana: karanaName(idx.karanaIndex),
      tithiProgress: (idx.elong % 12) / 12,
      nakProgress: (idx.moonSid % (360 / 27)) / (360 / 27),
      yogaProgress: (norm(idx.sunSid + idx.moonSid) % (360 / 27)) / (360 / 27),
      karanaProgress: (idx.elong % 6) / 6,
    };
  }

  function indexOf(date, type) {
    const a = astroIndices(date);
    if (type === 'tithi') return a.tithiIndex;
    if (type === 'nakshatra') return a.nakIndex;
    if (type === 'yoga') return a.yogaIndex;
    if (type === 'karana') return a.karanaIndex;
    throw new Error(`Unknown transition type: ${type}`);
  }

  function findBoundary(date, type, direction) {
    const initial = indexOf(date, type);
    let previous = new Date(date);
    let changed = null;
    const step = 30 * 60000;
    for (let i = 1; i <= 144; i++) {
      const probe = new Date(date.getTime() + direction * i * step);
      if (indexOf(probe, type) !== initial) {
        changed = probe;
        break;
      }
      previous = probe;
    }
    if (!changed) return null;
    let lo = direction > 0 ? previous : changed;
    let hi = direction > 0 ? changed : previous;
    while (hi - lo > 1000) {
      const mid = new Date((lo.getTime() + hi.getTime()) / 2);
      const idx = indexOf(mid, type);
      if (direction > 0) {
        if (idx === initial) lo = mid;
        else hi = mid;
      } else if (idx === initial) {
        hi = mid;
      } else {
        lo = mid;
      }
    }
    return direction > 0 ? hi : lo;
  }

  function calculateTimings(ev, wd) {
    if (!ev.sunrise || !ev.sunset) {
      const note =
        ev.polar === 'midnight-sun'
          ? 'Polar day (Sun stays above horizon)'
          : 'Polar night (Sun stays below horizon)';
      return {
        sunrise: ev.sunrise ? fmtTime(ev.sunrise, loc.timeZone) : note,
        sunset: ev.sunset ? fmtTime(ev.sunset, loc.timeZone) : note,
        brahma: '—',
        abhijit: '—',
        rahu: '—',
        yama: '—',
        gulika: '—',
        dayLengthHours: ev.polar === 'midnight-sun' ? 24 : 0,
        polar: ev.polar,
      };
    }
    const { sunrise, sunset } = ev;
    const dayLength = sunset - sunrise;
    const segment = dayLength / 8;
    const bounds = Array.from({ length: 9 }, (_, i) => new Date(sunrise.getTime() + i * segment));
    const interval = (i) =>
      `${fmtTime(bounds[i - 1], loc.timeZone)} – ${fmtTime(bounds[i], loc.timeZone)}`;
    const muh = dayLength / 15;
    const abStart = new Date(sunrise.getTime() + 7 * muh);
    const abEnd = new Date(sunrise.getTime() + 8 * muh);
    const brahmaStart = new Date(sunrise.getTime() - 96 * 60000);
    const brahmaEnd = new Date(sunrise.getTime() - 48 * 60000);
    return {
      sunrise: fmtTime(sunrise, loc.timeZone),
      sunset: fmtTime(sunset, loc.timeZone),
      brahmaStart,
      brahmaEnd,
      brahma: `${fmtTime(brahmaStart, loc.timeZone)} – ${fmtTime(brahmaEnd, loc.timeZone)}`,
      abhijit: `${fmtTime(abStart, loc.timeZone)} – ${fmtTime(abEnd, loc.timeZone)}`,
      rahu: interval(RAHU_SEGMENT[wd]),
      yama: interval(YAMA_SEGMENT[wd]),
      gulika: interval(GULIKA_SEGMENT[wd]),
      dayLengthHours: dayLength / 3600000,
      polar: null,
    };
  }

  function nextLimbName(boundaryEnd, key) {
    if (!boundaryEnd) return null;
    const dt = new Date(boundaryEnd.getTime() + 1500);
    const a = astroIndices(dt);
    if (key === 'tithi') return tithiFull(a.tithiIndex);
    if (key === 'nakshatra') return `${NAKSHATRA[a.nakIndex]} · Pada ${a.pada}`;
    if (key === 'yoga') return YOGA[a.yogaIndex];
    return karanaName(a.karanaIndex);
  }

  function fullPanchanga(date) {
    const p = enrich(date, astroIndices(date));
    const boundaries = {};
    for (const k of ['tithi', 'nakshatra', 'yoga', 'karana']) {
      boundaries[k] = {
        start: findBoundary(date, k, -1),
        end: findBoundary(date, k, +1),
      };
    }
    p.boundaries = boundaries;
    p.sunEvents = getSunEvents(p.localDateKey);
    p.timings = calculateTimings(p.sunEvents, p.weekday);
    p.nextBoundary = Math.min(
      ...Object.values(boundaries).map((b) => (b.end ? b.end.getTime() : Infinity)),
    );
    return p;
  }

  function computeLiveProgress(p, now) {
    const ratio = (b, fallback) => {
      if (!b?.start || !b?.end) return fallback;
      const span = b.end.getTime() - b.start.getTime();
      if (span <= 0) return fallback;
      return Math.max(0, Math.min(1, (now.getTime() - b.start.getTime()) / span));
    };
    return {
      tithi: ratio(p.boundaries?.tithi, p.tithiProgress),
      nakshatra: ratio(p.boundaries?.nakshatra, p.nakProgress),
      yoga: ratio(p.boundaries?.yoga, p.yogaProgress),
      karana: ratio(p.boundaries?.karana, p.karanaProgress),
    };
  }

  function dailyLite(dateKey) {
    if (dailyCache.has(dateKey)) return dailyCache.get(dateKey);
    const ev = getSunEvents(dateKey);
    const ref = ev.referenceTime;
    const p = enrich(ref, astroIndices(ref));
    p.sunEvents = ev;
    p.timings = calculateTimings(ev, p.weekday);
    dailyCache.set(dateKey, p);
    return p;
  }

  function dailyPanchanga(dateKey) {
    const ev = getSunEvents(dateKey);
    return fullPanchanga(ev.referenceTime);
  }

  function tithiIndexMatches(index, selectedTithi, selectedPaksha) {
    if (!selectedTithi) {
      if (selectedPaksha === 1) return index <= 15;
      if (selectedPaksha === 2) return index > 15;
      return true;
    }
    let allowed;
    if (selectedTithi === 30) allowed = [30];
    else if (selectedTithi === 15) allowed = [15];
    else allowed = [selectedTithi, selectedTithi + 15];
    if (selectedPaksha === 1) allowed = allowed.filter((x) => x <= 15);
    if (selectedPaksha === 2) allowed = allowed.filter((x) => x > 15);
    return allowed.includes(index);
  }

  function tithiOccurrenceOnLocalDate(dateKey, selectedTithi, selectedPaksha) {
    const p = partsFromKey(dateKey);
    const next = partsFromKey(addLocalDays(dateKey, 1));
    const dayStart = zonedToUTC(p.year, p.month, p.day, 0, 0, 0, loc.timeZone);
    const dayEnd = zonedToUTC(next.year, next.month, next.day, 0, 0, 0, loc.timeZone);
    let probe = new Date(dayStart.getTime() + 1000);
    for (let guard = 0; guard < 3 && probe < dayEnd; guard++) {
      const idx = astroIndices(probe).tithiIndex;
      if (tithiIndexMatches(idx, selectedTithi, selectedPaksha)) {
        const startBoundary = findBoundary(probe, 'tithi', -1) || dayStart;
        const endBoundary = findBoundary(probe, 'tithi', 1) || dayEnd;
        return { index: idx, start: startBoundary, end: endBoundary, dayStart, dayEnd };
      }
      const nextBoundary = findBoundary(probe, 'tithi', 1);
      if (!nextBoundary || nextBoundary >= dayEnd) break;
      probe = new Date(nextBoundary.getTime() + 1500);
    }
    return null;
  }

  function eclipseKindName(kind) {
    const names = ['Penumbral', 'Partial', 'Annular', 'Total'];
    const enums = getAstronomy().EclipseKind || {};
    for (const name of names) {
      if (enums[name] === kind) return name;
    }
    if (typeof kind === 'string') {
      return (
        { partial: 'Partial', annular: 'Annular', total: 'Total', penumbral: 'Penumbral' }[
          kind.toLowerCase()
        ] || kind
      );
    }
    return 'Eclipse';
  }

  function getUpcomingEclipses(now) {
    const cacheKey = `${locCacheKey()}:${Math.floor(now.getTime() / 3600000)}`;
    if (eclipseCache && eclipseCache.key === cacheKey) return eclipseCache;

    const obs = observer();
    const solar = getAstronomy().SearchLocalSolarEclipse(now, obs);
    const lunar = getAstronomy().SearchLunarEclipse(now);
    let lunarVisible = false;
    let lunarVisibilityPhase = 'penumbral';
    if (lunar?.peak && Number.isFinite(lunar.sd_penum)) {
      const semiDuration = lunar.sd_partial > 0 ? lunar.sd_partial : lunar.sd_penum;
      lunarVisibilityPhase = lunar.sd_partial > 0 ? 'umbral (partial/total)' : 'penumbral';
      const begin = new Date(lunar.peak.date.getTime() - semiDuration * 60000);
      const finish = new Date(lunar.peak.date.getTime() + semiDuration * 60000);
      for (let t = begin.getTime(); t <= finish.getTime(); t += 5 * 60000) {
        const dt = new Date(t);
        const eq = getAstronomy().Equator(getAstronomy().Body.Moon, dt, obs, true, true);
        if (getAstronomy().Horizon(dt, obs, eq.ra, eq.dec, 'normal').altitude > 0) {
          lunarVisible = true;
          break;
        }
      }
    }
    eclipseCache = {
      key: cacheKey,
      solar,
      lunar,
      lunarVisible,
      lunarVisibilityPhase,
      solarKindName: solar ? eclipseKindName(solar.kind) : null,
      lunarKindName: lunar ? eclipseKindName(lunar.kind) : null,
    };
    return eclipseCache;
  }

  return {
    setLocation,
    getLocation,
    getSunEvents,
    astroIndices,
    fullPanchanga,
    computeLiveProgress,
    dailyLite,
    dailyPanchanga,
    nextLimbName,
    tithiIndexMatches,
    tithiOccurrenceOnLocalDate,
    getUpcomingEclipses,
    clearEclipseCache: () => {
      eclipseCache = null;
    },
  };
}
