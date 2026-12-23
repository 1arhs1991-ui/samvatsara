import { fmtTime, localParts } from './timezone.js';

/**
 * Draw the illuminated lunar disc for Northern Hemisphere orientation.
 * Fixes the V5.2 bug where waxing gibbous and waning phases rendered incorrectly:
 * - Right semicircle is lit while waxing (0°..180°), left semicircle while waning.
 * - A centered full terminator ellipse either carves out the lit half (crescent,
 *   phase < 0.5) or extends light into the dark half (gibbous, phase >= 0.5).
 */
export function drawMoon(ctx, cx, cy, r, elong) {
  const normElong = ((elong % 360) + 360) % 360;
  const phase = (1 - Math.cos((normElong * Math.PI) / 180)) / 2;
  const waxing = normElong < 180;

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#141e33';
  ctx.fill();
  ctx.clip();

  if (phase > 0.002) {
    // Fill the primary lit semicircle (right = waxing, left = waning).
    ctx.fillStyle = '#eadfbf';
    ctx.beginPath();
    if (waxing) {
      ctx.arc(cx, cy, r, -Math.PI / 2, Math.PI / 2, false);
    } else {
      ctx.arc(cx, cy, r, Math.PI / 2, Math.PI * 1.5, false);
    }
    ctx.closePath();
    ctx.fill();

    // Draw the terminator ellipse over the center line.
    const rx = Math.abs(1 - 2 * phase) * r;
    if (rx > 0.25) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, r, 0, 0, Math.PI * 2);
      ctx.fillStyle = phase < 0.5 ? '#141e33' : '#eadfbf';
      ctx.fill();
    }
  }
  ctx.restore();

  // Subtle limb ring.
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(225, 213, 176, 0.52)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

/**
 * Resize the clock canvas backing store for sharp Retina/HiDPI rendering.
 */
export function ensureClockDPR(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cssSize = Math.round(canvas.getBoundingClientRect().width) || 400;
  const target = Math.round(cssSize * dpr);
  if (canvas.width !== target || canvas.height !== target) {
    canvas.width = target;
    canvas.height = target;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, size: cssSize };
}

export function renderClock(canvas, p, now, mode, timeZone, liveProgress) {
  if (!canvas || !p) return;
  const { ctx, size } = ensureClockDPR(canvas);
  const center = size / 2;
  const r = size * 0.365;
  ctx.clearRect(0, 0, size, size);

  // Soft radial ambient glow.
  const g = ctx.createRadialGradient(center, center, r * 0.1, center, center, r * 1.52);
  g.addColorStop(0, 'rgba(216, 182, 91, 0.09)');
  g.addColorStop(1, 'rgba(5, 8, 17, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // Dial ticks.
  for (let i = 0; i < 60; i++) {
    const a = (i * Math.PI) / 30 - Math.PI / 2;
    const major = i % 5 === 0;
    const rOuter = r * 1.22;
    const rInner = rOuter - (major ? 10 : 4.5);
    ctx.beginPath();
    ctx.moveTo(center + Math.cos(a) * rInner, center + Math.sin(a) * rInner);
    ctx.lineTo(center + Math.cos(a) * rOuter, center + Math.sin(a) * rOuter);
    ctx.strokeStyle = major ? 'rgba(216, 182, 91, 0.72)' : 'rgba(174, 187, 208, 0.24)';
    ctx.lineWidth = major ? 1.8 : 1;
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.arc(center, center, r * 1.09, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(174, 187, 208, 0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();

  if (mode === 'tithi') {
    const tithiPct = liveProgress?.tithi ?? p.tithiProgress;
    const nakPct = liveProgress?.nakshatra ?? p.nakProgress;

    // Background tracks.
    const rings = [
      { radius: r * 1.09, pct: tithiPct, color: '#d8b65b', width: 7 },
      { radius: r * 0.89, pct: nakPct, color: '#8fb8df', width: 5 },
    ];
    for (const ring of rings) {
      ctx.beginPath();
      ctx.arc(center, center, ring.radius, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(174, 187, 208, 0.12)';
      ctx.lineWidth = ring.width;
      ctx.stroke();

      const endAngle = -Math.PI / 2 + Math.max(0, Math.min(1, ring.pct)) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(center, center, ring.radius, -Math.PI / 2, endAngle);
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = ring.width;
      ctx.lineCap = 'round';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(
        center + Math.cos(endAngle) * ring.radius,
        center + Math.sin(endAngle) * ring.radius,
        4.5,
        0,
        Math.PI * 2,
      );
      ctx.fillStyle = ring.color;
      ctx.fill();
    }

    drawMoon(ctx, center, center, r * 0.4, p.elong);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#f2dfaa';
    ctx.font = '600 11px Inter, system-ui, sans-serif';
    ctx.fillText(`TITHI ${(tithiPct * 100).toFixed(1)}%`, center, center - r * 1.3);
    ctx.fillStyle = '#9bb5d4';
    ctx.font = '500 10.5px Inter, system-ui, sans-serif';
    ctx.fillText(`NAKSHATRA ${(nakPct * 100).toFixed(1)}%`, center, center + r * 1.34);
  } else {
    drawMoon(ctx, center, center, r * 0.31, p.elong);

    const lp = localParts(now, timeZone);
    const hour = (lp.hour % 12) + lp.minute / 60;
    const minute = lp.minute + lp.second / 60;
    const second = lp.second;

    ctx.save();
    ctx.translate(center, center);
    const hands = [
      [hour * 30, r * 0.47, 4.5, '#e8edf6'],
      [minute * 6, r * 0.72, 2.8, '#e8edf6'],
      [second * 6, r * 0.84, 1.3, '#d8b65b'],
    ];
    for (const [deg, len, w, col] of hands) {
      ctx.save();
      ctx.rotate((deg * Math.PI) / 180);
      ctx.beginPath();
      ctx.moveTo(0, 9);
      ctx.lineTo(0, -len);
      ctx.strokeStyle = col;
      ctx.lineWidth = w;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#f2dfaa';
    ctx.fill();
    ctx.restore();

    // Place the digital readout outside the second hand's sweep path.
    ctx.textAlign = 'center';
    ctx.fillStyle = '#aebbd0';
    ctx.font = '500 12.5px Inter, system-ui, sans-serif';
    ctx.fillText(
      fmtTime(now, timeZone, { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      center,
      center + r * 1.33,
    );
  }
}
