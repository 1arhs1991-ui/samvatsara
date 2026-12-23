// Scoped British Columbia permanent Pacific Time (PCT, UTC-07:00) cutover guard.
// Starting 1 November 2026, B.C. (America/Vancouver) stays on UTC-07:00 year-round.
// Older OS/browser tzdata can still try to revert to UTC-08:00; this override ONLY
// applies when the active time zone is America/Vancouver so every other location
// worldwide uses its own IANA time zone rules accurately.
const PCT_CUTOVER_UTC = Date.UTC(2026, 10, 1, 7, 0, 0);
const PCT_LOCAL_CUTOVER_MS = Date.UTC(2026, 10, 1);
const PCT_OFFSET_MS = 7 * 60 * 60 * 1000;

function usesPermanentBCPCT(timeZone, dateOrUtcMs) {
  if (timeZone !== 'America/Vancouver') return false;
  const ms = typeof dateOrUtcMs === 'number' ? dateOrUtcMs : dateOrUtcMs.getTime();
  return ms >= PCT_CUTOVER_UTC;
}

function usesPermanentBCPCTLocal(timeZone, y, m, d) {
  return timeZone === 'America/Vancouver' && Date.UTC(y, m - 1, d) >= PCT_LOCAL_CUTOVER_MS;
}

function fixedOffsetDate(date, offsetMs) {
  return new Date(date.getTime() - offsetMs);
}

export function safeTimeZone(tz) {
  if (!tz) return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
    return tz;
  } catch {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  }
}

export function localParts(date, timeZone) {
  if (usesPermanentBCPCT(timeZone, date)) {
    const d = fixedOffsetDate(date, PCT_OFFSET_MS);
    return {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      day: d.getUTCDate(),
      hour: d.getUTCHours(),
      minute: d.getUTCMinutes(),
      second: d.getUTCSeconds(),
    };
  }
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const o = {};
  for (const p of parts) {
    if (p.type !== 'literal') o[p.type] = Number(p.value);
  }
  // Guard against rare Intl implementations emitting 24 for midnight.
  if (o.hour === 24) o.hour = 0;
  return o;
}

export function keyFromParts(p) {
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

export function partsFromKey(key) {
  const [year, month, day] = key.split('-').map(Number);
  return { year, month, day };
}

export function localKey(date, timeZone) {
  return keyFromParts(localParts(date, timeZone));
}

export function addLocalDays(key, n) {
  const p = partsFromKey(key);
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day + n));
  return keyFromParts({
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  });
}

export function zonedToUTC(y, m, d, h = 0, min = 0, s = 0, timeZone = 'UTC') {
  const target = Date.UTC(y, m - 1, d, h, min, s);
  if (usesPermanentBCPCTLocal(timeZone, y, m, d)) {
    return new Date(target + PCT_OFFSET_MS);
  }
  let guess = target;
  for (let i = 0; i < 6; i++) {
    const q = localParts(new Date(guess), timeZone);
    const seen = Date.UTC(q.year, q.month - 1, q.day, q.hour, q.minute, q.second);
    const delta = target - seen;
    guess += delta;
    if (Math.abs(delta) < 1000) break;
  }
  return new Date(guess);
}

/**
 * Resolve a local wall-clock date/time in `timeZone` and report DST gaps or ambiguities.
 */
export function resolveLocalDateTime(dateKey, timeValue, timeZone) {
  const p = partsFromKey(dateKey);
  const [hh, mm] = (timeValue || '12:00').split(':').map(Number);
  const date = zonedToUTC(p.year, p.month, p.day, hh, mm, 0, timeZone);
  const actual = localParts(date, timeZone);
  const matches =
    actual.year === p.year &&
    actual.month === p.month &&
    actual.day === p.day &&
    actual.hour === hh &&
    actual.minute === mm;
  if (!matches) {
    return {
      date,
      gap: true,
      ambiguous: false,
      actual,
    };
  }
  // Check +/- 1 hour to detect repeated fall-back DST times.
  const earlier = localParts(new Date(date.getTime() - 3600000), timeZone);
  const later = localParts(new Date(date.getTime() + 3600000), timeZone);
  const sameWall = (q) =>
    q.year === p.year &&
    q.month === p.month &&
    q.day === p.day &&
    q.hour === hh &&
    q.minute === mm;
  return {
    date,
    gap: false,
    ambiguous: sameWall(earlier) || sameWall(later),
    actual,
  };
}

export function fmtDate(
  date,
  timeZone,
  opts = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' },
) {
  const fixed = usesPermanentBCPCT(timeZone, date);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: fixed ? 'UTC' : timeZone,
    ...opts,
  }).format(fixed ? fixedOffsetDate(date, PCT_OFFSET_MS) : date);
}

export function fmtTime(
  date,
  timeZone,
  opts = { hour: 'numeric', minute: '2-digit' },
) {
  if (!date || Number.isNaN(date.getTime())) return '—';
  const fixed = usesPermanentBCPCT(timeZone, date);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: fixed ? 'UTC' : timeZone,
    ...opts,
  }).format(fixed ? fixedOffsetDate(date, PCT_OFFSET_MS) : date);
}

export function fmtDateTime(date, timeZone) {
  if (!date || Number.isNaN(date.getTime())) return '—';
  return `${fmtDate(date, timeZone, { year: 'numeric', month: 'short', day: 'numeric' })} · ${fmtTime(date, timeZone)}`;
}

export function fmtRelativeEnd(endDate, referenceDate, timeZone) {
  if (!endDate || Number.isNaN(endDate.getTime())) return '—';
  const endKey = localKey(endDate, timeZone);
  const refKey = localKey(referenceDate, timeZone);
  const time = fmtTime(endDate, timeZone);
  if (endKey === refKey) return `Ends ${time}`;
  if (endKey === addLocalDays(refKey, 1)) return `Ends ${time} tomorrow`;
  if (endKey === addLocalDays(refKey, -1)) return `Ended ${time} yesterday`;
  return `Ends ${fmtDate(endDate, timeZone, { month: 'short', day: 'numeric' })}, ${time}`;
}

export function offsetString(date, timeZone) {
  if (usesPermanentBCPCT(timeZone, date)) return 'UTC−07:00';
  const lp = localParts(date, timeZone);
  const asUtcMs = Date.UTC(lp.year, lp.month - 1, lp.day, lp.hour, lp.minute, lp.second);
  const offsetMin = Math.round((asUtcMs - Math.floor(date.getTime() / 1000) * 1000) / 60000);
  const sign = offsetMin >= 0 ? '+' : '−';
  const abs = Math.abs(offsetMin);
  const h = String(Math.floor(abs / 60)).padStart(2, '0');
  const m = String(abs % 60).padStart(2, '0');
  return `UTC${sign}${h}:${m}`;
}

export function zoneLabel(date, timeZone) {
  if (usesPermanentBCPCT(timeZone, date)) return 'Pacific Time (PCT · UTC−07:00)';
  const part = new Intl.DateTimeFormat('en-US', {
    timeZone,
    timeZoneName: 'short',
  })
    .formatToParts(date)
    .find((x) => x.type === 'timeZoneName');
  const abbr = part?.value || timeZone;
  const off = offsetString(date, timeZone);
  const prettyTz = timeZone.replaceAll('_', ' ');
  return abbr.startsWith('GMT') ? `${prettyTz} (${off})` : `${abbr} · ${off}`;
}

export function weekday(date, timeZone) {
  const p = localParts(date, timeZone);
  return new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
}
