import {
  ALL_KARANAS,
  DAY_MS,
  MASA,
  NAKSHATRA,
  TITHI,
  YOGA,
} from './lib/constants.js';
import { PRESET_CITIES } from './lib/cities.js';
import {
  addLocalDays,
  fmtDate,
  fmtDateTime,
  fmtRelativeEnd,
  fmtTime,
  keyFromParts,
  localKey,
  localParts,
  partsFromKey,
  resolveLocalDateTime,
  safeTimeZone,
  zoneLabel,
  zonedToUTC,
} from './lib/timezone.js';
import {
  buildGpsLocation,
  formatCoords,
  getSupportedTimeZones,
  loadActiveLocation,
  loadLiveGpsPref,
  loadSavedLocations,
  requestCurrentPosition,
  resolveTimeZoneOffline,
  reverseGeocodeOnline,
  saveActiveLocation,
  saveLiveGpsPref,
  saveSavedLocations,
  shouldRecalculateForMove,
  watchDevicePosition,
} from './lib/location.js';
import { createPanchangaEngine, phaseName, tithiFull } from './lib/panchanga.js';
import { renderClock } from './lib/clock.js';

const $ = (id) => document.getElementById(id);

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

// App state
let activeLocation = loadActiveLocation();
let savedLocations = loadSavedLocations();
let liveGpsEnabled = loadLiveGpsPref();
let gpsWatchId = null;
let engine = createPanchangaEngine(activeLocation);
let clockMode = 'time';
let activeTab = 'identity';
let calTab = 'identity';
let timeOffset = 0;
let currentP = null;
let currentKey = '';
let calendarMonth = new Date();
let selectedCalendarDate = null;
let deferredInstallPrompt = null;
let swStatusText = 'Registering…';
let lastFocusedBeforeModal = null;
let tickInterval = null;

function effectiveNow() {
  const base = new Date();
  if (!timeOffset) return base;
  const tz = activeLocation.timeZone;
  const lp = localParts(base, tz);
  const shifted = partsFromKey(addLocalDays(keyFromParts(lp), timeOffset));
  const localWallClock = zonedToUTC(
    shifted.year,
    shifted.month,
    shifted.day,
    lp.hour,
    lp.minute,
    lp.second,
    tz,
  );
  return new Date(localWallClock.getTime() + base.getMilliseconds());
}

function showError(msg) {
  const box = $('appError');
  box.style.display = 'block';
  box.textContent = msg;
}

function clearError() {
  const box = $('appError');
  box.style.display = 'none';
  box.textContent = '';
}

function sourceBadgeLabel(source) {
  if (source === 'gps') return 'GPS';
  if (source === 'manual') return 'Custom';
  if (source === 'preset') return 'Preset';
  return 'Default';
}

function renderHeaderLocation() {
  const now = new Date();
  $('headerLocationLabel').textContent = activeLocation.label;
  $('headerZoneLabel').textContent = zoneLabel(now, activeLocation.timeZone);
  const tag = $('headerSourceTag');
  tag.textContent = sourceBadgeLabel(activeLocation.source);
  tag.classList.toggle('gps', activeLocation.source === 'gps');

  $('calendarDetailLocation').textContent = activeLocation.shortLabel || activeLocation.label;
  $('dateSearchIntro').textContent =
    `Enter a local date and time for ${activeLocation.label} to calculate Tithi, Nakshatra, Nitya Yoga and Karana at that exact instant. The transition panel reports when each limb changes. This is an astronomical moment lookup, not a standalone Vrata or festival-date decision.`;
  $('dateSearchZoneNote').textContent =
    `${activeLocation.shortLabel || activeLocation.label} · ${zoneLabel(now, activeLocation.timeZone)}`;
}

function renderMethodSection() {
  const loc = activeLocation;
  const now = new Date();
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const online = navigator.onLine;
  const badge = $('pwaStatusBadge');
  badge.textContent = isStandalone ? 'Installed App' : online ? 'Online · Cache Ready' : 'Offline Mode';
  badge.classList.toggle('ok', isStandalone || !online || swStatusText.includes('ready'));

  const detail = (label, value, hint = '') =>
    `<div class="detail"><div class="detail-label">${escapeHtml(label)}</div><div class="detail-value">${escapeHtml(value)}</div>${hint ? `<div class="detail-hint">${escapeHtml(hint)}</div>` : ''}</div>`;

  $('appStatusGrid').innerHTML = [
    detail('Service Worker', swStatusText, online ? 'App shell and calculations are cached for offline use.' : 'Running from offline cache.'),
    detail('Astronomy Engine', window.__astronomySource || 'loading', 'Geocentric apparent ecliptic ephemeris (2.1.19).'),
    detail('Active Location Source', sourceBadgeLabel(loc.source), loc.accuracy ? `GPS accuracy ±${loc.accuracy} m` : formatCoords(loc.latitude, loc.longitude)),
    detail('Installation', isStandalone ? 'Installed on device' : 'Browser mode', isStandalone ? 'Standalone display active.' : 'Installable from Chrome, Edge, or Safari.'),
  ].join('');

  const pctNote =
    loc.timeZone === 'America/Vancouver'
      ? ' Includes the permanent UTC−07:00 Pacific Time (PCT) rule from 1 Nov 2026 so older OS tzdata cannot revert to UTC−08:00.'
      : ' Uses the IANA time-zone rules built into your device.';

  const items = [
    [
      'Location',
      `${loc.label} (${formatCoords(loc.latitude, loc.longitude)}; elevation ${Math.round(Number(loc.elevation) || 0)} m). Tap the location pill in the header to switch to live device GPS, choose a preset city, or enter custom coordinates.`,
    ],
    [
      'Time zone',
      `${loc.timeZone} — currently ${zoneLabel(now, loc.timeZone)}.${pctNote}`,
    ],
    [
      'Sidereal reference',
      'Lahiri / Chitrapaksha mean ayanāṃśa using a J2000-anchored polynomial approximation (23°51′25.532″ at J2000.0; 24°13′13″ on 1 Jan 2026).',
    ],
    [
      'Ephemeris',
      'Astronomy Engine 2.1.19 running locally in the browser. Sun and Moon positions are geocentric apparent ecliptic positions (~1 arcminute typical accuracy).',
    ],
    [
      'Pañchāṅga limbs',
      'Tithi from 12° lunar elongation; Nakshatra from 27 equal sidereal divisions of the Moon; Nitya Yoga from the sum of sidereal Sun and Moon longitudes; Karana from 6° elongation; Vara from local civil weekday.',
    ],
    [
      'Lunar month',
      'Amānta month assignment by sidereal solar ingress (Saṅkrānti) within the New-Moon-to-New-Moon lunation. A lunation without an ingress is marked Adhika.',
    ],
    [
      'Samvatsara',
      'Chaitrādi 60-year cycle, anchored to Parābhava for the Chaitra cycle of 2026. Isolated in a calculation profile object so optional regional settings can be added later.',
    ],
    [
      'Daily calendar & finder',
      'Calendar values are calculated at local sunrise (falling back to local solar noon during polar day/night). The Finder matches Tithi at sunrise or anywhere during the local civil date.',
    ],
    [
      'Daily Muhurta',
      'Rāhu Kāla, Yamaghaṇḍa and Gulika Kāla use eight equal daylight segments and the standard weekday sequence. Abhijit uses the eighth of fifteen daytime muhurtas; Brahma Muhurta is 96–48 minutes before sunrise.',
    ],
    [
      'Eclipses',
      'Local eclipse events come from Astronomy Engine’s event-search functions. Visibility is evaluated against the Sun or Moon’s altitude above the active location’s horizon.',
    ],
  ];

  $('methodGrid').innerHTML = items
    .map(
      ([title, copy]) =>
        `<div class="method-item"><strong>${escapeHtml(title)}</strong><p>${escapeHtml(copy)}</p></div>`,
    )
    .join('');
}

function transitionText(p, key, label) {
  const b = p.boundaries[key];
  if (!b?.end) return 'Not available';
  const next = engine.nextLimbName(b.end, key);
  return `${label} ends ${fmtDateTime(b.end, activeLocation.timeZone)}${next ? ` · then ${next}` : ''}`;
}

function detailHtml(p, tab, liveProgress = null) {
  const tz = activeLocation.timeZone;
  const t = p.timings;
  const d = (label, value, hint = '', extra = '') =>
    `<div class="detail"><div class="detail-label">${escapeHtml(label)}</div><div class="detail-value">${escapeHtml(value)}</div>${extra}${hint ? `<div class="detail-hint">${escapeHtml(hint)}</div>` : ''}</div>`;
  const progBar = (pct, id) =>
    `<div class="progress"><span ${id ? `id="${id}"` : ''} style="width:${(Math.max(0, Math.min(1, pct)) * 100).toFixed(1)}%"></span></div>`;

  if (tab === 'identity') {
    return [
      d('Samvatsara', p.samvatsara),
      d('Lunar month', p.masa, `Amanta · ${p.adhika ? 'Adhika lunation' : 'solar ingress based'}`),
      d('Paksha', `${p.paksha} Paksha`),
      d('Tithi', p.tithi),
      d('Vara', p.vara),
      d('Ritu', p.ritu),
      d('Ayana', p.ayana),
      d('Surya Rashi', p.sunRasiName),
      d('Chandra Rashi', p.moonRasiName),
      d(
        'Ashtama Chandra Rashi',
        p.ashtamaChandraRasi,
        'The natal Rashi for which today’s Moon is eighth; not a personal assessment.',
      ),
      d('Nakshatra Pada', `${p.nakshatra} · Pada ${p.pada}`),
    ].join('');
  }

  if (tab === 'transitions') {
    const lp = liveProgress || {
      tithi: p.tithiProgress,
      nakshatra: p.nakProgress,
      yoga: p.yogaProgress,
      karana: p.karanaProgress,
    };
    return [
      d(
        'Tithi',
        transitionText(p, 'tithi', 'Tithi'),
        `${(lp.tithi * 100).toFixed(1)}% elapsed`,
        progBar(lp.tithi, liveProgress ? 'prog-tithi' : ''),
      ),
      d(
        'Nakshatra',
        transitionText(p, 'nakshatra', 'Nakshatra'),
        `Pada ${p.pada} · ${(lp.nakshatra * 100).toFixed(1)}% through Nakshatra`,
        progBar(lp.nakshatra, liveProgress ? 'prog-nak' : ''),
      ),
      d(
        'Nitya Yoga',
        transitionText(p, 'yoga', 'Yoga'),
        `${(lp.yoga * 100).toFixed(1)}% elapsed`,
        progBar(lp.yoga, liveProgress ? 'prog-yoga' : ''),
      ),
      d(
        'Karana',
        transitionText(p, 'karana', 'Karana'),
        `${(lp.karana * 100).toFixed(1)}% elapsed`,
        progBar(lp.karana, liveProgress ? 'prog-karana' : ''),
      ),
    ].join('');
  }

  if (tab === 'muhurta') {
    const daylightHint = t.polar ? 'High-latitude solar cycle detected.' : '';
    return [
      d('Sunrise', t.sunrise, daylightHint),
      d('Sunset', t.sunset, daylightHint),
      d('Brahma Muhurta', t.brahma, t.polar ? 'Requires local sunrise' : 'Approx. 96 to 48 minutes before sunrise'),
      d('Abhijit Muhurta', t.abhijit, t.polar ? 'Requires local sunrise/sunset' : 'Eighth of fifteen equal daylight muhurtas'),
      d('Rahu Kala', t.rahu),
      d('Yamaghaṇḍa', t.yama),
      d('Gulika Kāla', t.gulika),
      d('Daylight duration', `${t.dayLengthHours.toFixed(2)} hours`),
    ].join('');
  }

  if (tab === 'astronomy') {
    return [
      d('Ayanāṃśa · Lahiri (approx.)', `${p.ayan.toFixed(4)}°`),
      d('Sun sidereal longitude', `${p.sunSid.toFixed(4)}° · ${p.sunRasiName}`),
      d('Moon sidereal longitude', `${p.moonSid.toFixed(4)}° · ${p.moonRasiName}`),
      d('Moon latitude', `${p.moonLat.toFixed(4)}°`),
      d('Mean Rahu · sidereal', `${p.rahuSid.toFixed(4)}°`),
      d('Lunar elongation', `${p.elong.toFixed(4)}°`),
      d('Julian date', `${(p.date.getTime() / DAY_MS + 2440587.5).toFixed(5)}`),
      d(
        'Moon phase',
        `${phaseName(p.elong)} · ${(100 * (1 - Math.cos((p.elong * Math.PI) / 180)) / 2).toFixed(1)}% illuminated`,
      ),
    ].join('');
  }
  return '';
}

function renderEclipsePanel() {
  if (!currentP || activeTab !== 'astronomy' || !window.Astronomy) return;
  const target = $('detailsContent');
  const locName = activeLocation.shortLabel || activeLocation.label;
  const tz = activeLocation.timeZone;
  const el = document.createElement('div');
  el.className = 'detail full';
  el.innerHTML = `<div class="detail-label">Upcoming eclipse events</div><div class="detail-value">Checking events for ${escapeHtml(locName)}…</div>`;
  target.appendChild(el);

  try {
    const info = engine.getUpcomingEclipses(effectiveNow());
    const { solar: s, lunar: l, lunarVisible, lunarVisibilityPhase, solarKindName, lunarKindName } = info;
    const parts = [];

    if (s?.peak?.time) {
      const solarEvents = [s.partial_begin, s.total_begin, s.peak, s.total_end, s.partial_end].filter(Boolean);
      const solarVisible = solarEvents.some((x) => Number(x.altitude) > 0);
      const visibility = solarVisible
        ? `At least part of the eclipse occurs while the Sun is above ${escapeHtml(locName)}’s horizon.`
        : `All calculated eclipse contacts occur while the Sun is below ${escapeHtml(locName)}’s horizon.`;
      const pStart = s.partial_begin?.time?.date;
      const pEnd = s.partial_end?.time?.date;
      const tStart = s.total_begin?.time?.date;
      const tEnd = s.total_end?.time?.date;
      const contacts =
        pStart && pEnd
          ? `Partial phase: ${escapeHtml(fmtTime(pStart, tz))} – ${escapeHtml(fmtTime(pEnd, tz))}${
              tStart && tEnd
                ? `<br>Total/annular phase: ${escapeHtml(fmtTime(tStart, tz))} – ${escapeHtml(fmtTime(tEnd, tz))}`
                : ''
            }`
          : '';
      parts.push(
        `<div style="margin-bottom:10px"><strong style="color:var(--gold2)">Local solar · ${escapeHtml(solarKindName)}</strong><br>Peak: ${escapeHtml(fmtDateTime(s.peak.time.date, tz))}<br>${contacts ? `${contacts}<br>` : ''}<span class="detail-hint">${visibility} · Peak obscuration ${(Number(s.obscuration || 0) * 100).toFixed(1)}%</span></div>`,
      );
    } else {
      parts.push('<div style="margin-bottom:10px"><strong style="color:var(--gold2)">Local solar</strong><br>No local solar eclipse result was returned.</div>');
    }

    if (l?.peak) {
      const phaseText = lunarVisibilityPhase === 'umbral (partial/total)' ? 'umbral phase' : 'penumbral phase';
      parts.push(
        `<div><strong style="color:var(--gold2)">Global lunar · ${escapeHtml(lunarKindName)}</strong><br>Peak: ${escapeHtml(fmtDateTime(l.peak.date, tz))}<br><span class="detail-hint">${
          lunarVisible
            ? `The Moon is above ${escapeHtml(locName)}’s horizon during part of the ${phaseText}.`
            : `The Moon remains below ${escapeHtml(locName)}’s horizon throughout the sampled ${phaseText}.`
        } · Peak umbral obscuration ${(Number(l.obscuration || 0) * 100).toFixed(1)}%</span></div>`,
      );
    } else {
      parts.push('<div><strong style="color:var(--gold2)">Global lunar</strong><br>No lunar eclipse result was returned.</div>');
    }
    el.querySelector('.detail-value').innerHTML = parts.join('');
  } catch (e) {
    el.querySelector('.detail-value').textContent = `Eclipse event lookup is unavailable: ${e.message}`;
  }
}

function updateClockCaption(liveProgress = null) {
  if (!currentP) return;
  const tp = liveProgress?.tithi ?? currentP.tithiProgress;
  const np = liveProgress?.nakshatra ?? currentP.nakProgress;
  $('clockCaption').textContent =
    clockMode === 'time'
      ? `Local civil time at ${activeLocation.label}. The lunar phase is shown at the centre.`
      : `Tithi ${(tp * 100).toFixed(1)}% complete · Nakshatra ${(np * 100).toFixed(1)}% complete. Progress updates live from calculated transition instants.`;
}

function updateLiveReadouts() {
  if (!currentP || !window.Astronomy) return;
  const now = effectiveNow();
  const tz = activeLocation.timeZone;
  $('homeDate').textContent = `${fmtDate(now, tz)} · ${fmtTime(now, tz)} · ${zoneLabel(now, tz)}`;
  const liveProgress = engine.computeLiveProgress(currentP, now);
  renderClock($('panchangaClock'), currentP, now, clockMode, tz, liveProgress);
  if (clockMode === 'tithi') updateClockCaption(liveProgress);

  if (activeTab === 'transitions') {
    const pt = $('prog-tithi');
    const pn = $('prog-nak');
    const py = $('prog-yoga');
    const pk = $('prog-karana');
    if (pt) {
      pt.style.width = `${(liveProgress.tithi * 100).toFixed(1)}%`;
      pt.parentElement.nextElementSibling.textContent = `${(liveProgress.tithi * 100).toFixed(1)}% elapsed`;
    }
    if (pn) {
      pn.style.width = `${(liveProgress.nakshatra * 100).toFixed(1)}%`;
      pn.parentElement.nextElementSibling.textContent = `Pada ${currentP.pada} · ${(liveProgress.nakshatra * 100).toFixed(1)}% through Nakshatra`;
    }
    if (py) {
      py.style.width = `${(liveProgress.yoga * 100).toFixed(1)}%`;
      py.parentElement.nextElementSibling.textContent = `${(liveProgress.yoga * 100).toFixed(1)}% elapsed`;
    }
    if (pk) {
      pk.style.width = `${(liveProgress.karana * 100).toFixed(1)}%`;
      pk.parentElement.nextElementSibling.textContent = `${(liveProgress.karana * 100).toFixed(1)}% elapsed`;
    }
  }
}

function renderHome() {
  if (!currentP) return;
  const p = currentP;
  const now = effectiveNow();
  const tz = activeLocation.timeZone;
  const liveProgress = engine.computeLiveProgress(p, now);

  $('homeDate').textContent = `${fmtDate(now, tz)} · ${fmtTime(now, tz)} · ${zoneLabel(now, tz)}`;
  $('homeTithi').textContent = p.tithi;
  $('homeSub').textContent = `${p.nakshatra} Nakshatra · ${p.yoga} Yoga · ${p.karana} Karana`;
  $('homeContext').innerHTML = [
    p.samvatsara + ' Samvatsara',
    p.masa,
    p.paksha + ' Paksha',
    p.vara,
  ]
    .map((x) => `<span class="chip">${escapeHtml(x)}</span>`)
    .join('');

  $('sunriseReference').textContent = timeOffset === 0 ? 'Live moment' : `${timeOffset > 0 ? '+' : ''}${timeOffset}d shift`;

  const cards = [
    ['Vara', p.vara, fmtDate(now, tz, { weekday: 'long' })],
    ['Tithi', p.tithi, fmtRelativeEnd(p.boundaries.tithi.end, now, tz)],
    ['Nakshatra', p.nakshatra, `Pada ${p.pada} · ${fmtRelativeEnd(p.boundaries.nakshatra.end, now, tz)}`],
    ['Yoga', p.yoga, fmtRelativeEnd(p.boundaries.yoga.end, now, tz)],
    ['Karana', p.karana, fmtRelativeEnd(p.boundaries.karana.end, now, tz)],
  ];
  $('angaCards').innerHTML = cards
    .map(
      ([label, val, sub]) =>
        `<div class="anga"><div class="label">${escapeHtml(label)}</div><div class="value">${escapeHtml(val)}</div><div class="sub">${escapeHtml(sub)}</div></div>`,
    )
    .join('');

  $('detailsContent').innerHTML = detailHtml(p, activeTab, liveProgress);
  if (activeTab === 'astronomy') renderEclipsePanel();
  renderClock($('panchangaClock'), p, now, clockMode, tz, liveProgress);
  updateClockCaption(liveProgress);
}

function setMode(value) {
  clockMode = value;
  $('mode-time').classList.toggle('active', clockMode === 'time');
  $('mode-tithi').classList.toggle('active', clockMode === 'tithi');
  updateLiveReadouts();
  updateClockCaption(currentP ? engine.computeLiveProgress(currentP, effectiveNow()) : null);
}

function setTab(tab) {
  activeTab = tab;
  document.querySelectorAll('[data-tab]').forEach((b) => {
    const on = b.dataset.tab === tab;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', String(on));
  });
  if (currentP) {
    const lp = engine.computeLiveProgress(currentP, effectiveNow());
    $('detailsContent').innerHTML = detailHtml(currentP, tab, lp);
    if (tab === 'astronomy') renderEclipsePanel();
  }
}

function setCalTab(tab) {
  calTab = tab;
  document.querySelectorAll('[data-cal-tab]').forEach((b) => {
    b.classList.toggle('active', b.dataset.calTab === tab);
  });
  if (selectedCalendarDate && window.Astronomy) {
    const p = engine.dailyPanchanga(selectedCalendarDate);
    $('calendarDetailContent').innerHTML = detailHtml(p, tab);
  }
}

function showView(view) {
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${view}`));
  document.querySelectorAll('.nav button').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  if (view === 'calendar' && window.Astronomy) renderCalendar();
  if (view === 'method') renderMethodSection();
  if (view === 'home' && currentP) updateLiveReadouts();
}

function renderCalendar() {
  if (!window.Astronomy) return;
  const tz = activeLocation.timeZone;
  const todayKey = localKey(new Date(), tz);
  const y = calendarMonth.getFullYear();
  const m = calendarMonth.getMonth();
  $('calendarTitle').textContent = new Intl.DateTimeFormat('en-CA', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m, 1)));
  const first = new Date(Date.UTC(y, m, 1)).getUTCDay();
  const count = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const grid = $('calendarGrid');
  grid.innerHTML = '';

  for (let i = 0; i < first; i++) {
    const b = document.createElement('div');
    b.className = 'day empty';
    grid.appendChild(b);
  }

  for (let day = 1; day <= count; day++) {
    const dateKey = keyFromParts({ year: y, month: m + 1, day });
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'day';
    btn.setAttribute('role', 'gridcell');
    if (dateKey === todayKey) btn.classList.add('today');
    if (selectedCalendarDate === dateKey) btn.classList.add('selected');
    try {
      const p = engine.dailyLite(dateKey);
      if (p.tithiIndex === 15) btn.classList.add('fullmoon');
      if (p.tithiIndex === 30) btn.classList.add('newmoon');
      btn.innerHTML = `<span class="num">${day}</span><span class="day-tithi">${p.paksha === 'Shukla' ? 'Śu' : 'Kṛ'} ${escapeHtml(p.tithiName)}</span><span class="day-star">${escapeHtml(p.nakshatra)}</span>`;
      btn.setAttribute('aria-label', `${dateKey}: ${p.tithi}, ${p.nakshatra}, at sunrise`);
    } catch {
      btn.innerHTML = `<span class="num">${day}</span><span class="day-star">Unavailable</span>`;
    }
    btn.addEventListener('click', () => selectCalendarDate(dateKey));
    grid.appendChild(btn);
  }

  const todayEv = engine.getSunEvents(todayKey);
  const refNote = todayEv.sunrise
    ? `sunrise (${fmtTime(todayEv.sunrise, tz)} today)`
    : todayEv.polar === 'midnight-sun'
      ? 'solar noon (polar day)'
      : 'solar noon (polar night)';
  $('calendarStatus').textContent = `${activeLocation.label} · Panchanga values evaluated at local ${refNote}.`;
}

function selectCalendarDate(key) {
  selectedCalendarDate = key;
  renderCalendar();
  try {
    const tz = activeLocation.timeZone;
    const p = engine.dailyPanchanga(key);
    $('calendarDetail').style.display = 'block';
    $('calendarDetailDate').textContent = fmtDate(p.date, tz);
    $('calendarDetailLocation').textContent = activeLocation.shortLabel || activeLocation.label;
    const refChip = p.sunEvents.sunrise
      ? `Sunrise ${p.timings.sunrise}`
      : p.sunEvents.polar === 'midnight-sun'
        ? 'Polar day · Solar noon'
        : 'Polar night · Solar noon';
    $('calendarDetailSummary').innerHTML = `
      <div class="hero-tithi" style="font-size:1.8rem;margin:0 0 5px">${escapeHtml(p.tithi)}</div>
      <div class="hero-sub">${escapeHtml(p.nakshatra)} · ${escapeHtml(p.yoga)} · ${escapeHtml(p.karana)}</div>
      <div class="hero-context">
        <span class="chip">${escapeHtml(p.samvatsara)}</span>
        <span class="chip">${escapeHtml(p.masa)}</span>
        <span class="chip">${escapeHtml(p.paksha)}</span>
        <span class="chip">${escapeHtml(refChip)}</span>
      </div>`;
    $('calendarDetailContent').innerHTML = detailHtml(p, calTab);
    $('calendarDetail').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) {
    showError(e.message);
  }
}

function setMonth(delta) {
  calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + delta, 1);
  renderCalendar();
}

function populateFilters() {
  MASA.forEach((x, i) => $('filterMasa').add(new Option(x, String(i + 1))));
  TITHI.forEach((x, i) => $('filterTithi').add(new Option(x, String(i + 1))));
  $('filterTithi').add(new Option('Amavasya', '30'));
  NAKSHATRA.forEach((x, i) => $('filterNakshatra').add(new Option(x, String(i + 1))));
  YOGA.forEach((x, i) => $('filterYoga').add(new Option(x, String(i + 1))));
  [...new Set(ALL_KARANAS)].forEach((x) => $('filterKarana').add(new Option(x, x)));
  $('filterKarana').value = '';
}

function fillDefaultDates() {
  const tz = activeLocation.timeZone;
  const key = localKey(new Date(), tz);
  const lp = localParts(new Date(), tz);
  $('searchDate').value = key;
  $('rangeStart').value = key;
  $('rangeEnd').value = `${lp.year + 1}-12-31`;
}

function runDateSearch() {
  if (!window.Astronomy) return;
  const tz = activeLocation.timeZone;
  const locName = activeLocation.shortLabel || activeLocation.label;
  const key = $('searchDate').value;
  const time = $('searchTime').value || '12:00';
  const status = $('dateSearchStatus');
  const target = $('dateSearchResult');
  status.classList.remove('error');
  target.innerHTML = '';
  target.classList.remove('show');
  if (!key) {
    status.textContent = 'Choose a date first.';
    status.classList.add('error');
    return;
  }
  try {
    status.textContent = 'Calculating the selected local moment…';
    const resolved = resolveLocalDateTime(key, time, tz);
    if (resolved.gap) {
      throw new Error(
        `That local clock time does not exist in ${locName} (${tz}) because it falls inside a skipped daylight-saving transition. Choose another time.`,
      );
    }
    const p = engine.fullPanchanga(resolved.date);
    target.classList.add('show');

    const card = document.createElement('div');
    card.className = 'result-card';
    card.innerHTML = `<div class="result-date">Exact local moment · ${escapeHtml(fmtDateTime(p.date, tz))} · ${escapeHtml(zoneLabel(p.date, tz))}</div>
      <div class="result-text"><strong>${escapeHtml(p.tithi)}</strong> · ${escapeHtml(p.nakshatra)} (Pada ${p.pada})<br>${escapeHtml(p.yoga)} Yoga · ${escapeHtml(p.karana)} Karana<br>${escapeHtml(p.masa)} · ${escapeHtml(p.samvatsara)} · ${escapeHtml(p.vara)}<br>Sunrise ${escapeHtml(p.timings.sunrise)} · Sunset ${escapeHtml(p.timings.sunset)}</div>`;
    target.appendChild(card);

    const blocks = [
      ['Panchanga identity', detailHtml(p, 'identity')],
      ['Limb transitions', detailHtml(p, 'transitions')],
      ['Daily Muhurta', detailHtml(p, 'muhurta')],
      ['Astronomical details', detailHtml(p, 'astronomy')],
    ];
    for (const [heading, html] of blocks) {
      const section = document.createElement('section');
      section.style.gridColumn = '1 / -1';
      section.innerHTML = `<h3 style="margin:15px 0 9px">${escapeHtml(heading)}</h3><div class="details-grid">${html}</div>`;
      target.appendChild(section);
    }

    const ambigNote = resolved.ambiguous
      ? ' Note: this local clock time occurs twice during a daylight-saving fall-back transition; showing the first occurrence.'
      : '';
    status.textContent = `Calculated for ${locName} local time (${tz}). Limb values are instant-based; sunrise/sunset and Muhurta refer to the local civil date.${ambigNote}`;
  } catch (e) {
    status.textContent = e.message;
    status.classList.add('error');
  }
}

async function runAdvancedSearch() {
  if (!window.Astronomy) return;
  const tz = activeLocation.timeZone;
  const locName = activeLocation.shortLabel || activeLocation.label;
  const start = $('rangeStart').value;
  const end = $('rangeEnd').value;
  const status = $('advancedStatus');
  const out = $('advancedResults');
  const btn = $('runAdvancedSearch');
  status.classList.remove('error');
  out.innerHTML = '';
  out.classList.remove('show');
  if (!start || !end) {
    status.textContent = 'Choose both dates.';
    status.classList.add('error');
    return;
  }
  const a = partsFromKey(start);
  const b = partsFromKey(end);
  const startDay = Date.UTC(a.year, a.month - 1, a.day);
  const endDay = Date.UTC(b.year, b.month - 1, b.day);
  const count = Math.floor((endDay - startDay) / DAY_MS);
  if (count < 0 || count > 730) {
    status.textContent = 'The date range must be valid and no longer than two years.';
    status.classList.add('error');
    return;
  }
  const karanaValue = $('filterKarana').value;
  const f = {
    masa: Number($('filterMasa').value) || 0,
    paksha: Number($('filterPaksha').value) || 0,
    tithi: Number($('filterTithi').value) || 0,
    nak: Number($('filterNakshatra').value) || 0,
    yoga: Number($('filterYoga').value) || 0,
    karana: karanaValue && karanaValue !== '0' ? karanaValue : '',
  };
  const tithiMode = $('filterTithiMode').value || 'sunrise';
  if (!f.masa && !f.paksha && !f.tithi && !f.nak && !f.yoga && !f.karana) {
    status.textContent = 'Choose at least one search criterion.';
    status.classList.add('error');
    return;
  }
  const overlapMode = tithiMode === 'overlap' && f.tithi !== 0;
  btn.disabled = true;
  btn.setAttribute('aria-busy', 'true');
  out.classList.add('show');
  status.textContent = `Searching ${locName} sunrise Panchanga values…`;
  let found = 0;
  let checked = 0;
  const maxResults = 100;

  try {
    for (let i = 0; i <= count; i++) {
      const dt = new Date(startDay + i * DAY_MS);
      const key = keyFromParts({
        year: dt.getUTCFullYear(),
        month: dt.getUTCMonth() + 1,
        day: dt.getUTCDate(),
      });
      const p = engine.dailyLite(key);
      let occurrence = null;
      let ok = true;
      if (overlapMode) {
        occurrence = engine.tithiOccurrenceOnLocalDate(key, f.tithi, f.paksha);
        if (!occurrence) ok = false;
      } else if (!engine.tithiIndexMatches(p.tithiIndex, f.tithi, f.paksha)) {
        ok = false;
      }
      if (f.masa && p.masaIndex !== f.masa - 1) ok = false;
      if (f.nak && p.nakIndex !== f.nak - 1) ok = false;
      if (f.yoga && p.yogaIndex !== f.yoga - 1) ok = false;
      if (f.karana && p.karana !== f.karana) ok = false;

      if (ok) {
        const row = document.createElement('div');
        row.className = 'result-card';
        const tithiSummary = occurrence
          ? `<strong>${escapeHtml(tithiFull(occurrence.index))}</strong> window: ${escapeHtml(fmtDateTime(occurrence.start, tz))} → ${escapeHtml(fmtDateTime(occurrence.end, tz))}`
          : `<strong>${escapeHtml(p.tithi)}</strong> at local sunrise`;
        row.innerHTML = `<button type="button"><div class="result-date">${escapeHtml(fmtDate(p.date, tz))} · ${escapeHtml(p.vara)}</div><div class="result-text">${tithiSummary}<br>Sunrise Pañchāṅga: ${escapeHtml(p.tithi)} · ${escapeHtml(p.nakshatra)}<br>${escapeHtml(p.masa)} · ${escapeHtml(p.yoga)} · ${escapeHtml(p.karana)} · Sunrise ${escapeHtml(p.timings.sunrise)}</div></button>`;
        row.querySelector('button').addEventListener('click', () => {
          showView('calendar');
          calendarMonth = new Date(dt.getUTCFullYear(), dt.getUTCMonth(), 1);
          selectCalendarDate(key);
        });
        out.appendChild(row);
        found++;
      }
      checked++;
      if (checked % 8 === 0) {
        status.textContent = `Checked ${checked} of ${count + 1} dates… · ${found} match${found === 1 ? '' : 'es'} found`;
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      if (found >= maxResults) break;
    }

    if (found) {
      status.textContent = `${found} matching date${found === 1 ? '' : 's'} found${found >= maxResults ? ' (display limit reached)' : ''}. ${overlapMode ? 'The selected Tithi occurs during the local date; the other selected limbs are evaluated at sunrise.' : 'All selected values are evaluated at local sunrise.'}`;
    } else {
      const empty = document.createElement('div');
      empty.className = 'result-card';
      empty.innerHTML = `<div class="result-text">No dates matched all selected criteria across ${checked} checked local dates. ${overlapMode ? 'Try widening the date range or removing another filter.' : 'For a Tithi that starts and ends between sunrises, switch Tithi Matching to “Occurs during the local date”.'}</div>`;
      out.appendChild(empty);
      status.textContent = `Search completed: ${checked} dates checked; no matches.`;
    }
  } catch (e) {
    status.textContent = `Search stopped: ${e.message}`;
    status.classList.add('error');
  } finally {
    btn.disabled = false;
    btn.removeAttribute('aria-busy');
  }
}

function setTimeOffset(value) {
  timeOffset = Number(value) || 0;
  engine.clearEclipseCache();
  $('timeSlider').value = String(timeOffset);
  const label =
    timeOffset === 0
      ? 'Live'
      : `${timeOffset > 0 ? '+' : ''}${timeOffset} day${Math.abs(timeOffset) === 1 ? '' : 's'}`;
  $('timeMachineValue').textContent = label;
  $('timeMachineLabel').textContent = label === 'Live' ? 'Today' : label;
  if (!window.Astronomy) return;
  try {
    const now = effectiveNow();
    currentP = engine.fullPanchanga(now);
    currentKey = localKey(now, activeLocation.timeZone);
    renderHome();
  } catch (e) {
    showError(e.message);
  }
}

// Location & GPS management
function applyLocation(nextLoc, { persist = true, stopGpsWatch = false } = {}) {
  clearError();
  activeLocation = {
    ...nextLoc,
    timeZone: safeTimeZone(nextLoc.timeZone),
  };
  if (persist) saveActiveLocation(activeLocation);
  if (stopGpsWatch && liveGpsEnabled) {
    liveGpsEnabled = false;
    saveLiveGpsPref(false);
    stopLiveGpsWatch();
    $('liveGpsToggle').checked = false;
  }

  engine.setLocation(activeLocation);
  const initialLocal = localParts(new Date(), activeLocation.timeZone);
  calendarMonth = new Date(initialLocal.year, initialLocal.month - 1, 1);
  selectedCalendarDate = null;
  $('calendarDetail').style.display = 'none';

  renderHeaderLocation();
  renderModalCurrentSummary();
  renderPresetCityList($('citySearchInput').value);
  renderSavedLocations();
  renderMethodSection();

  if (window.Astronomy) {
    const now = effectiveNow();
    currentP = engine.fullPanchanga(now);
    currentKey = localKey(now, activeLocation.timeZone);
    renderHome();
    renderCalendar();
  }
}

function renderModalCurrentSummary() {
  const loc = activeLocation;
  const acc = loc.accuracy ? ` · Accuracy ±${loc.accuracy} m` : '';
  const elev = ` · Elev. ${Math.round(Number(loc.elevation) || 0)} m`;
  $('modalCurrentSummary').innerHTML = `
    <div><strong>${escapeHtml(loc.label)}</strong></div>
    <div class="small" style="margin-top:3px">${escapeHtml(formatCoords(loc.latitude, loc.longitude))}${escapeHtml(elev)}${escapeHtml(acc)}</div>
    <div class="small" style="margin-top:2px">Time zone: ${escapeHtml(loc.timeZone)} (${escapeHtml(zoneLabel(new Date(), loc.timeZone))})</div>`;
}

function renderPresetCityList(query = '') {
  const q = query.trim().toLowerCase();
  const list = q
    ? PRESET_CITIES.filter(
        (c) =>
          c.label.toLowerCase().includes(q) ||
          c.region.toLowerCase().includes(q) ||
          c.timeZone.toLowerCase().includes(q),
      )
    : PRESET_CITIES;
  const container = $('presetCityList');
  if (!list.length) {
    container.innerHTML = '<div class="small" style="padding:8px 2px">No preset cities matched. Try entering coordinates below or tap “Use Device GPS”.</div>';
    return;
  }
  container.innerHTML = list
    .map((city) => {
      const active =
        activeLocation.source !== 'gps' &&
        Math.abs(activeLocation.latitude - city.latitude) < 0.002 &&
        Math.abs(activeLocation.longitude - city.longitude) < 0.002;
      return `<div class="city-row ${active ? 'active' : ''}">
        <button class="city-select" type="button" data-preset-id="${escapeHtml(city.id)}">
          <div class="city-name">${escapeHtml(city.label)}</div>
          <div class="city-meta">${escapeHtml(city.region)} · ${escapeHtml(city.timeZone)}</div>
        </button>
      </div>`;
    })
    .join('');

  container.querySelectorAll('[data-preset-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const city = PRESET_CITIES.find((c) => c.id === btn.dataset.presetId);
      if (!city) return;
      applyLocation(
        { ...city, source: 'preset', accuracy: null, updatedAt: Date.now() },
        { stopGpsWatch: true },
      );
      closeLocationModal();
    });
  });
}

function renderSavedLocations() {
  const section = $('savedLocationsSection');
  const container = $('savedLocationsList');
  if (!savedLocations.length) {
    section.hidden = true;
    container.innerHTML = '';
    return;
  }
  section.hidden = false;
  container.innerHTML = savedLocations
    .map((loc) => {
      const active = activeLocation.id === loc.id;
      return `<div class="city-row ${active ? 'active' : ''}">
        <button class="city-select" type="button" data-saved-id="${escapeHtml(loc.id)}">
          <div class="city-name">${escapeHtml(loc.label)}</div>
          <div class="city-meta">${escapeHtml(formatCoords(loc.latitude, loc.longitude))} · ${escapeHtml(loc.timeZone)}</div>
        </button>
        <button class="city-del" type="button" data-delete-id="${escapeHtml(loc.id)}" aria-label="Remove ${escapeHtml(loc.label)}">✕</button>
      </div>`;
    })
    .join('');

  container.querySelectorAll('[data-saved-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const found = savedLocations.find((s) => s.id === btn.dataset.savedId);
      if (!found) return;
      applyLocation({ ...found, updatedAt: Date.now() }, { stopGpsWatch: true });
      closeLocationModal();
    });
  });
  container.querySelectorAll('[data-delete-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      savedLocations = savedLocations.filter((s) => s.id !== btn.dataset.deleteId);
      saveSavedLocations(savedLocations);
      renderSavedLocations();
    });
  });
}

function populateTimeZoneSelect() {
  const sel = $('manualTz');
  sel.innerHTML = '';
  for (const tz of getSupportedTimeZones()) {
    sel.add(new Option(tz, tz));
  }
  sel.value = safeTimeZone(activeLocation.timeZone);
}

function openLocationModal() {
  lastFocusedBeforeModal = document.activeElement;
  $('gpsStatus').textContent = '';
  $('gpsStatus').className = 'status';
  $('manualStatus').textContent = '';
  $('manualStatus').className = 'status';
  $('liveGpsToggle').checked = liveGpsEnabled;
  $('manualLabel').value = '';
  $('manualLat').value = activeLocation.latitude.toFixed(4);
  $('manualLon').value = activeLocation.longitude.toFixed(4);
  $('manualElev').value = String(Math.round(Number(activeLocation.elevation) || 0));
  if ($('manualTz').options.length === 0) populateTimeZoneSelect();
  $('manualTz').value = safeTimeZone(activeLocation.timeZone);
  renderModalCurrentSummary();
  renderPresetCityList($('citySearchInput').value);
  renderSavedLocations();
  $('locationModal').hidden = false;
  $('useGpsBtn').focus();
}

function closeLocationModal() {
  $('locationModal').hidden = true;
  if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
    lastFocusedBeforeModal.focus();
  }
}

async function locateViaGps({ closeOnSuccess = false } = {}) {
  const btn = $('useGpsBtn');
  const status = $('gpsStatus');
  status.className = 'status';
  status.textContent = 'Requesting precise device location…';
  btn.disabled = true;

  try {
    const pos = await requestCurrentPosition();
    const initialLoc = buildGpsLocation(pos);
    applyLocation(initialLoc);
    status.className = 'status ok';
    status.textContent = `Locked to device GPS${initialLoc.accuracy ? ` (±${initialLoc.accuracy} m)` : ''}. ${navigator.onLine ? 'Resolving neighborhood name…' : 'Offline mode: showing coordinates & OS time zone.'}`;

    // Refine name asynchronously when online without blocking the UI.
    reverseGeocodeOnline(pos.coords.latitude, pos.coords.longitude).then((geo) => {
      if (geo && activeLocation.source === 'gps') {
        const updated = buildGpsLocation(pos, { geocodeResult: geo });
        applyLocation(updated);
        if (!$('locationModal').hidden) {
          status.textContent = `Tracking ${updated.label}${updated.accuracy ? ` (±${updated.accuracy} m)` : ''}.`;
        }
      }
    });

    if (closeOnSuccess) setTimeout(closeLocationModal, 450);
  } catch (e) {
    status.className = 'status error';
    status.textContent = e.message;
  } finally {
    btn.disabled = false;
  }
}

function startLiveGpsWatch() {
  stopLiveGpsWatch();
  gpsWatchId = watchDevicePosition(
    (pos) => {
      if (!shouldRecalculateForMove(activeLocation, pos.coords, 250)) return;
      const loc = buildGpsLocation(pos);
      applyLocation(loc);
      reverseGeocodeOnline(pos.coords.latitude, pos.coords.longitude).then((geo) => {
        if (geo && activeLocation.source === 'gps') {
          applyLocation(buildGpsLocation(pos, { geocodeResult: geo }));
        }
      });
    },
    (err) => {
      const status = $('gpsStatus');
      if (status && !$('locationModal').hidden) {
        status.className = 'status error';
        status.textContent = `Live GPS tracking paused: ${err.message}`;
      }
    },
  );
}

function stopLiveGpsWatch() {
  if (gpsWatchId !== null && 'geolocation' in navigator) {
    navigator.geolocation.clearWatch(gpsWatchId);
    gpsWatchId = null;
  }
}

function applyManualCoordinates({ save = false } = {}) {
  const status = $('manualStatus');
  status.className = 'status';
  const lat = Number($('manualLat').value);
  const lon = Number($('manualLon').value);
  const elev = Number($('manualElev').value) || 0;
  const labelInput = $('manualLabel').value.trim();
  const tzSelect = $('manualTz').value;

  if (!Number.isFinite(lat) || lat < -89.9 || lat > 89.9) {
    status.className = 'status error';
    status.textContent = 'Enter a valid latitude between −89.9 and 89.9.';
    return;
  }
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
    status.className = 'status error';
    status.textContent = 'Enter a valid longitude between −180 and 180.';
    return;
  }

  const timeZone = safeTimeZone(tzSelect || resolveTimeZoneOffline(lat, lon));
  const label = labelInput || formatCoords(lat, lon);
  const newLoc = {
    id: `manual-${Date.now()}`,
    latitude: lat,
    longitude: lon,
    elevation: Math.round(elev),
    timeZone,
    label,
    shortLabel: label.split(',')[0].trim() || label,
    source: 'manual',
    accuracy: null,
    updatedAt: Date.now(),
  };

  if (save) {
    savedLocations = [newLoc, ...savedLocations.filter((s) => s.label !== newLoc.label)];
    saveSavedLocations(savedLocations);
  }
  applyLocation(newLoc, { stopGpsWatch: true });
  closeLocationModal();
}

function setupStars() {
  const starCanvas = $('starfield');
  const starCtx = starCanvas.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  starCanvas.width = innerWidth * dpr;
  starCanvas.height = innerHeight * dpr;
  starCanvas.style.width = `${innerWidth}px`;
  starCanvas.style.height = `${innerHeight}px`;
  starCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const count = innerWidth < 600 ? 90 : 150;
  starCtx.clearRect(0, 0, innerWidth, innerHeight);
  for (let i = 0; i < count; i++) {
    const x = Math.random() * innerWidth;
    const y = Math.random() * innerHeight;
    const r = Math.random() * 1.2 + 0.2;
    const a = Math.random() * 0.55 + 0.15;
    starCtx.beginPath();
    starCtx.arc(x, y, r, 0, Math.PI * 2);
    starCtx.fillStyle = `rgba(229,235,246,${a})`;
    starCtx.fill();
  }
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) {
    swStatusText = 'Not supported in this browser';
    return;
  }
  const isSecure = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (!isSecure) {
    swStatusText = 'Requires HTTPS or localhost';
    return;
  }
  navigator.serviceWorker
    .register('./sw.js')
    .then((reg) => {
      swStatusText = reg.active ? 'Active · Offline ready' : 'Installed · Offline ready';
      renderMethodSection();
      reg.addEventListener('updatefound', () => {
        swStatusText = 'Updating offline cache…';
        renderMethodSection();
      });
    })
    .catch(() => {
      swStatusText = 'Registration failed';
      renderMethodSection();
    });
}

function setupInstallPrompt() {
  const showInstallButtons = (visible) => {
    $('installAppBtn').hidden = !visible;
    $('methodInstallBtn').hidden = !visible;
  };
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    showInstallButtons(true);
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    showInstallButtons(false);
    $('installHint').textContent = 'Samvatsara is installed on your device and ready for offline use.';
    renderMethodSection();
  });

  const triggerInstall = async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    try {
      await deferredInstallPrompt.userChoice;
    } finally {
      deferredInstallPrompt = null;
      showInstallButtons(false);
    }
  };
  $('installAppBtn').addEventListener('click', triggerInstall);
  $('methodInstallBtn').addEventListener('click', triggerInstall);
}

function startAstronomy() {
  if (!window.Astronomy) return;
  try {
    clearError();
    const tz = activeLocation.timeZone;
    const initialLocal = localParts(new Date(), tz);
    calendarMonth = new Date(initialLocal.year, initialLocal.month - 1, 1);
    const now = effectiveNow();
    currentP = engine.fullPanchanga(now);
    currentKey = localKey(now, tz);
    renderHome();
    renderCalendar();
    renderMethodSection();

    if (tickInterval) clearInterval(tickInterval);
    tickInterval = setInterval(() => {
      if (!window.Astronomy) return;
      const eff = effectiveNow();
      const key = localKey(eff, activeLocation.timeZone);
      if (!currentP || key !== currentKey || eff.getTime() >= currentP.nextBoundary) {
        currentP = engine.fullPanchanga(eff);
        currentKey = key;
        renderHome();
      } else {
        updateLiveReadouts();
      }
    }, 1000);
  } catch (e) {
    showError(`Initialisation failed: ${e.message}`);
    console.error(e);
  }
}

function bindEvents() {
  $('mode-time').addEventListener('click', () => setMode('time'));
  $('mode-tithi').addEventListener('click', () => setMode('tithi'));
  document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));
  document.querySelectorAll('[data-cal-tab]').forEach((b) => b.addEventListener('click', () => setCalTab(b.dataset.calTab)));
  document.querySelectorAll('.nav button').forEach((b) => b.addEventListener('click', () => showView(b.dataset.view)));

  $('prevMonth').addEventListener('click', () => setMonth(-1));
  $('nextMonth').addEventListener('click', () => setMonth(1));
  $('calendarToday').addEventListener('click', () => {
    const tz = activeLocation.timeZone;
    const p = localParts(new Date(), tz);
    calendarMonth = new Date(p.year, p.month - 1, 1);
    selectedCalendarDate = localKey(new Date(), tz);
    renderCalendar();
    selectCalendarDate(selectedCalendarDate);
  });

  $('runDateSearch').addEventListener('click', runDateSearch);
  $('runAdvancedSearch').addEventListener('click', runAdvancedSearch);
  $('timeSlider').addEventListener('input', (e) => setTimeOffset(e.target.value));
  $('resetTime').addEventListener('click', () => setTimeOffset(0));

  // Location & GPS modal events
  $('openLocationBtn').addEventListener('click', openLocationModal);
  $('methodLocationBtn').addEventListener('click', openLocationModal);
  $('closeLocationBtn').addEventListener('click', closeLocationModal);
  $('locationModal').addEventListener('click', (e) => {
    if (e.target === $('locationModal')) closeLocationModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('locationModal').hidden) closeLocationModal();
  });
  $('useGpsBtn').addEventListener('click', () => locateViaGps());
  $('liveGpsToggle').addEventListener('change', (e) => {
    liveGpsEnabled = e.target.checked;
    saveLiveGpsPref(liveGpsEnabled);
    if (liveGpsEnabled) {
      startLiveGpsWatch();
      locateViaGps();
    } else {
      stopLiveGpsWatch();
      $('gpsStatus').className = 'status';
      $('gpsStatus').textContent = 'Auto-tracking disabled. Location stays pinned.';
    }
  });
  $('citySearchInput').addEventListener('input', (e) => renderPresetCityList(e.target.value));
  $('applyManualBtn').addEventListener('click', () => applyManualCoordinates({ save: false }));
  $('saveManualBtn').addEventListener('click', () => applyManualCoordinates({ save: true }));

  window.addEventListener('resize', () => {
    setupStars();
    if (currentP && window.Astronomy) updateLiveReadouts();
  });
  window.addEventListener('online', renderMethodSection);
  window.addEventListener('offline', renderMethodSection);
  window.addEventListener('samvatsara:astronomy-ready', startAstronomy);
}

function init() {
  setupStars();
  populateFilters();
  fillDefaultDates();
  renderHeaderLocation();
  renderMethodSection();
  bindEvents();
  setupInstallPrompt();
  registerServiceWorker();

  if (liveGpsEnabled) {
    startLiveGpsWatch();
  }
  if (window.Astronomy) {
    startAstronomy();
  }
}

document.addEventListener('DOMContentLoaded', init);
