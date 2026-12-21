// ══ THEME ENGINE (PHOTO-TO-THEME & WALLPAPER) ════════════════
const THEME_STORAGE_KEY = 'fitdash_custom_theme';
const THEME_MEDIA_DB = 'fitdash_theme_media';
const THEME_MEDIA_DB_VERSION = 1;
const THEME_MEDIA_STORE = 'wallpapers';
const THEME_MEDIA_KEY = 'active';
const MAX_WALLPAPER_BYTES = 15 * 1024 * 1024;
const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;
const FALLBACK_SWATCHES = ['#6366f1', '#64748b', '#06b6d4'];

const THEME_INTENSITIES = ['subtle', 'balanced', 'vivid'];

const THEME_PRESETS = {
  reprix:  { id: 'reprix',  label: 'Reprix Volt',     accent: '#6366f1', accent2: '#06b6d4' },
  cyan:    { id: 'cyan',    label: 'Cyber Cyan',      accent: '#06b6d4', accent2: '#3b82f6' },
  emerald: { id: 'emerald', label: 'Pulse Emerald',   accent: '#10b981', accent2: '#06b6d4' },
  amber:   { id: 'amber',   label: 'Solar Amber',     accent: '#f59e0b', accent2: '#f97316' },
  crimson: { id: 'crimson', label: 'Classic Crimson', accent: '#e63946', accent2: '#ff6b35' },
};

const DEFAULT_CUSTOM_THEME = {
  preset: 'reprix',
  accent: '#6366f1',
  accent2: '#06b6d4',
  surfaceHex: null,
  intensity: 'balanced',
  swatches: [],
  hasWallpaper: false,
  scrimOpacity: 0.56,
};

// ── STATE NORMALIZATION & PERSISTENCE ────────────────────────
function normalizeHex(hex, fallback = THEME_PRESETS.reprix.accent) {
  if (typeof hex !== 'string') return fallback;
  const trimmed = hex.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed.toLowerCase() : fallback;
}

function clampScrimOpacity(val) {
  const n = Number(val);
  return Number.isFinite(n) ? Math.min(0.90, Math.max(0.25, n)) : 0.56;
}

function normalizeIntensity(val, preset) {
  if (THEME_INTENSITIES.includes(val)) return val;
  return preset === 'photo' ? 'vivid' : 'balanced';
}

function hueDistance(h1, h2) {
  const diff = Math.abs(h1 - h2) % 360;
  return Math.min(diff, 360 - diff);
}

function _surfaceHueSatFactor(h) {
  const hue = ((Number(h) || 0) % 360 + 360) % 360;
  // Yellow-olive-chartreuse band turns muddy on dark surfaces and garish on light surfaces
  const oliveDist = hueDistance(hue, 84);
  if (oliveDist < 58) {
    const t = oliveDist / 58;
    return 0.68 + 0.32 * (t * t);
  }
  const redDist = hueDistance(hue, 0);
  if (redDist < 28) {
    const t = redDist / 28;
    return 0.84 + 0.16 * t;
  }
  return 1.0;
}

function deriveAnalogousAccent2(accentHex) {
  const clean = normalizeHex(accentHex, THEME_PRESETS.reprix.accent);
  const { r, g, b } = hexToRgb(clean);
  const { h, s, l } = rgbToHsl(r, g, b);
  if (s < 0.08) {
    return hslToHex(205, 0.52, Math.min(0.60, Math.max(0.46, l || 0.52)));
  }
  let shift = 36;
  if (h >= 42 && h <= 88) shift = -28;       // yellow/amber -> warm coral-amber instead of chartreuse
  else if (h > 88 && h <= 145) shift = 42;   // green -> clean emerald-teal
  const targetH = (h + shift + 360) % 360;
  const targetS = Math.max(0.64, Math.min(0.88, s));
  const targetL = Math.min(0.60, Math.max(0.46, l));
  return hslToHex(targetH, targetS, targetL);
}

function pickSecondarySwatch(accentHex, swatches) {
  const cleanAccent = normalizeHex(accentHex, THEME_PRESETS.reprix.accent);
  const aRgb = hexToRgb(cleanAccent);
  const accentH = rgbToHsl(aRgb.r, aRgb.g, aRgb.b).h;

  let bestHex = null;
  let bestScore = -1;
  if (Array.isArray(swatches)) {
    for (let i = 0; i < swatches.length; i++) {
      const candidate = typeof swatches[i] === 'string' ? swatches[i].trim() : '';
      if (!HEX_COLOR_RE.test(candidate)) continue;
      const lower = candidate.toLowerCase();
      if (lower === cleanAccent) continue;
      const cRgb = hexToRgb(lower);
      const cHsl = rgbToHsl(cRgb.r, cRgb.g, cRgb.b);
      const dist = hueDistance(accentH, cHsl.h);
      if (dist < 40) continue;

      const orderWeight = Math.max(0.35, 1 - i * 0.14);
      const harmony = (dist >= 42 && dist <= 152) ? 1.0 : (dist > 165 ? 0.72 : 0.88);
      const clarity = (0.5 + 0.5 * Math.min(1, cHsl.s / 0.72)) * Math.max(0.45, 1 - Math.abs(cHsl.l - 0.52) * 0.55);
      const score = orderWeight * harmony * clarity;
      if (score > bestScore) {
        bestScore = score;
        bestHex = lower;
      }
    }
  }
  return bestHex || deriveAnalogousAccent2(cleanAccent);
}

function normalizeCustomTheme(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const preset = (src.preset === 'photo' || Object.prototype.hasOwnProperty.call(THEME_PRESETS, src.preset))
    ? src.preset
    : 'reprix';
  const presetFallbackAccent = preset !== 'photo' ? THEME_PRESETS[preset].accent : THEME_PRESETS.reprix.accent;
  const accent = normalizeHex(src.accent, presetFallbackAccent);

  const swatches = [];
  if (Array.isArray(src.swatches)) {
    for (let i = 0; i < src.swatches.length && swatches.length < 5; i++) {
      const candidate = typeof src.swatches[i] === 'string' ? src.swatches[i].trim() : '';
      if (HEX_COLOR_RE.test(candidate)) {
        const lower = candidate.toLowerCase();
        if (!swatches.includes(lower)) swatches.push(lower);
      }
    }
  }

  const rawAccent2 = typeof src.accent2 === 'string' ? src.accent2.trim() : '';
  const accent2 = HEX_COLOR_RE.test(rawAccent2)
    ? rawAccent2.toLowerCase()
    : preset !== 'photo'
      ? THEME_PRESETS[preset].accent2
      : pickSecondarySwatch(accent, swatches);

  const rawSurface = typeof src.surfaceHex === 'string' ? src.surfaceHex.trim() : '';
  const surfaceHex = HEX_COLOR_RE.test(rawSurface) ? rawSurface.toLowerCase() : null;
  const intensity = normalizeIntensity(src.intensity, preset);

  return {
    preset,
    accent,
    accent2,
    surfaceHex,
    intensity,
    swatches,
    hasWallpaper: Boolean(src.hasWallpaper),
    scrimOpacity: clampScrimOpacity(src.scrimOpacity),
  };
}

let customTheme = normalizeCustomTheme(
  typeof safeLoad === 'function' ? safeLoad(THEME_STORAGE_KEY, null) : null
);

function persistCustomTheme() {
  if (typeof save === 'function') save(THEME_STORAGE_KEY, customTheme);
}

// ── PURE COLOR & CONTRAST HELPERS ────────────────────────────
function hexToRgb(hex) {
  if (typeof hex === 'string') {
    const cleaned = hex.trim();
    if (/^#[0-9a-f]{6}$/i.test(cleaned)) {
      return {
        r: parseInt(cleaned.slice(1, 3), 16),
        g: parseInt(cleaned.slice(3, 5), 16),
        b: parseInt(cleaned.slice(5, 7), 16),
      };
    }
    if (/^#[0-9a-f]{3}$/i.test(cleaned)) {
      return {
        r: parseInt(cleaned[1] + cleaned[1], 16),
        g: parseInt(cleaned[2] + cleaned[2], 16),
        b: parseInt(cleaned[3] + cleaned[3], 16),
      };
    }
  }
  return { r: 99, g: 102, b: 241 };
}

function rgbToHex(r, g, b) {
  const toByte = v => Math.min(255, Math.max(0, Math.round(Number(v) || 0)));
  const hexByte = v => toByte(v).toString(16).padStart(2, '0');
  return `#${hexByte(r)}${hexByte(g)}${hexByte(b)}`;
}

function rgbToHsl(r, g, b) {
  const rn = Math.min(255, Math.max(0, Number(r) || 0)) / 255;
  const gn = Math.min(255, Math.max(0, Number(g) || 0)) / 255;
  const bn = Math.min(255, Math.max(0, Number(b) || 0)) / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const l = (max + min) / 2;

  let h = 0;
  let s = 0;
  if (delta !== 0) {
    s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
    if (max === rn) {
      h = ((gn - bn) / delta + (gn < bn ? 6 : 0)) * 60;
    } else if (max === gn) {
      h = ((bn - rn) / delta + 2) * 60;
    } else {
      h = ((rn - gn) / delta + 4) * 60;
    }
  }
  if (h >= 360) h -= 360;
  if (h < 0) h += 360;
  return { h, s, l };
}

function hslToRgb(h, s, l) {
  const hue = ((Number(h) || 0) % 360 + 360) % 360;
  const sat = Math.min(1, Math.max(0, Number(s) || 0));
  const lig = Math.min(1, Math.max(0, Number(l) || 0));

  if (sat === 0) {
    const v = Math.round(lig * 255);
    return { r: v, g: v, b: v };
  }

  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lig - c / 2;

  let rp = 0, gp = 0, bp = 0;
  if (hue < 60)       { rp = c; gp = x; bp = 0; }
  else if (hue < 120) { rp = x; gp = c; bp = 0; }
  else if (hue < 180) { rp = 0; gp = c; bp = x; }
  else if (hue < 240) { rp = 0; gp = x; bp = c; }
  else if (hue < 300) { rp = x; gp = 0; bp = c; }
  else                { rp = c; gp = 0; bp = x; }

  return {
    r: Math.round((rp + m) * 255),
    g: Math.round((gp + m) * 255),
    b: Math.round((bp + m) * 255),
  };
}

function hslToHex(h, s, l) {
  const { r, g, b } = hslToRgb(h, s, l);
  return rgbToHex(r, g, b);
}

function hexToRgba(hex, alpha) {
  const { r, g, b } = hexToRgb(hex);
  const a = Math.min(1, Math.max(0, Number(alpha) || 0));
  return `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(3))})`;
}

function _blendHexOver(fgHex, bgHex, alpha) {
  const fg = hexToRgb(fgHex);
  const bg = hexToRgb(bgHex);
  const a = Math.min(1, Math.max(0, Number(alpha) || 0));
  return rgbToHex(
    fg.r * a + bg.r * (1 - a),
    fg.g * a + bg.g * (1 - a),
    fg.b * a + bg.b * (1 - a)
  );
}

function relativeLuminance(r, g, b) {
  const linearize = channel => {
    const v = Math.min(255, Math.max(0, Number(channel) || 0)) / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

function contrastRatio(hexA, hexB) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const l1 = relativeLuminance(a.r, a.g, a.b);
  const l2 = relativeLuminance(b.r, b.g, b.b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

// ── PALETTE EXTRACTION ───────────────────────────────────────
function extractPaletteFromPixels(rgba, width, height) {
  if (!rgba || !rgba.length || !(width > 0) || !(height > 0)) {
    return FALLBACK_SWATCHES.slice();
  }
  const availablePixels = Math.floor(rgba.length / 4);
  const dimPixels = Math.max(0, (width | 0) * (height | 0));
  const pixelCount = dimPixels > 0 ? Math.min(availablePixels, dimPixels) : availablePixels;
  if (pixelCount <= 0) return FALLBACK_SWATCHES.slice();

  const step = Math.max(1, Math.floor(pixelCount / 4096));
  const buckets = new Array(24);
  for (let i = 0; i < 24; i++) {
    buckets[i] = {
      rSum: 0, gSum: 0, bSum: 0, wSum: 0,
      hiRSum: 0, hiGSum: 0, hiBSum: 0, hiWSum: 0,
      midRSum: 0, midGSum: 0, midBSum: 0, midWSum: 0,
    };
  }

  for (let i = 0; i < pixelCount; i += step) {
    const off = i * 4;
    if (rgba[off + 3] < 128) continue;
    const r = rgba[off];
    const g = rgba[off + 1];
    const b = rgba[off + 2];
    const { h, s, l } = rgbToHsl(r, g, b);
    if (l < 0.10 || l > 0.92 || s < 0.22) continue;

    const bIdx = Math.floor((h / 360) * 24) % 24;
    const w = Math.max(0.01, Math.pow(s, 2.2) * (0.25 + 0.75 * (1 - Math.abs(l - 0.54) * 1.45)));
    const bucket = buckets[bIdx];
    bucket.rSum += r * w;
    bucket.gSum += g * w;
    bucket.bSum += b * w;
    bucket.wSum += w;
    if (s >= 0.45) {
      bucket.hiRSum += r * w;
      bucket.hiGSum += g * w;
      bucket.hiBSum += b * w;
      bucket.hiWSum += w;
      if (l >= 0.20 && l <= 0.80) {
        const mw = w * Math.max(0.25, 1 - Math.abs(l - 0.52) * 0.75);
        bucket.midRSum += r * mw;
        bucket.midGSum += g * mw;
        bucket.midBSum += b * mw;
        bucket.midWSum += mw;
      }
    }
  }

  const candidates = [];
  for (let i = 0; i < 24; i++) {
    const bucket = buckets[i];
    if (bucket.wSum <= 0) continue;
    let avgR, avgG, avgB;
    if (bucket.midWSum > 0) {
      avgR = bucket.midRSum / bucket.midWSum;
      avgG = bucket.midGSum / bucket.midWSum;
      avgB = bucket.midBSum / bucket.midWSum;
    } else if (bucket.hiWSum > 0) {
      avgR = bucket.hiRSum / bucket.hiWSum;
      avgG = bucket.hiGSum / bucket.hiWSum;
      avgB = bucket.hiBSum / bucket.hiWSum;
    } else {
      avgR = bucket.rSum / bucket.wSum;
      avgG = bucket.gSum / bucket.wSum;
      avgB = bucket.bSum / bucket.wSum;
    }
    const hex = rgbToHex(avgR, avgG, avgB);
    const { h } = rgbToHsl(avgR, avgG, avgB);
    candidates.push({ hex, hue: h, weight: bucket.wSum });
  }

  if (candidates.length === 0) return FALLBACK_SWATCHES.slice();
  candidates.sort((a, b) => b.weight - a.weight);

  const picked = [];
  const pickedHues = [];
  for (let i = 0; i < candidates.length && picked.length < 5; i++) {
    const cand = candidates[i];
    if (picked.includes(cand.hex)) continue;
    const tooClose = pickedHues.some(existingHue => hueDistance(cand.hue, existingHue) < 26);
    if (tooClose) continue;
    picked.push(cand.hex);
    pickedHues.push(cand.hue);
  }

  return picked.length > 0 ? picked : FALLBACK_SWATCHES.slice();
}

function analyzePaletteFromPixels(rgba, width, height) {
  const swatches = extractPaletteFromPixels(rgba, width, height);
  const accent = swatches[0] || FALLBACK_SWATCHES[0];
  const accent2 = pickSecondarySwatch(accent, swatches);

  let surfaceHex = accent;
  if (rgba && rgba.length && width > 0 && height > 0) {
    const availablePixels = Math.floor(rgba.length / 4);
    const dimPixels = Math.max(0, (width | 0) * (height | 0));
    const pixelCount = dimPixels > 0 ? Math.min(availablePixels, dimPixels) : availablePixels;
    if (pixelCount > 0) {
      const step = Math.max(1, Math.floor(pixelCount / 4096));
      const moodBuckets = new Array(24);
      const lightMoodBuckets = new Array(24);
      for (let i = 0; i < 24; i++) {
        moodBuckets[i] = { count: 0, rSum: 0, gSum: 0, bSum: 0 };
        lightMoodBuckets[i] = { count: 0, rSum: 0, gSum: 0, bSum: 0 };
      }

      let opaqueCount = 0;
      for (let i = 0; i < pixelCount; i += step) {
        const off = i * 4;
        if (rgba[off + 3] < 128) continue;
        opaqueCount++;
        const r = rgba[off];
        const g = rgba[off + 1];
        const b = rgba[off + 2];
        const { h, s, l } = rgbToHsl(r, g, b);
        const bIdx = Math.floor((h / 360) * 24) % 24;
        if (l >= 0.08 && l <= 0.55 && s >= 0.14) {
          const mb = moodBuckets[bIdx];
          mb.count++;
          mb.rSum += r;
          mb.gSum += g;
          mb.bSum += b;
        } else if (l > 0.55 && l <= 0.86 && s >= 0.10) {
          const lb = lightMoodBuckets[bIdx];
          lb.count++;
          lb.rSum += r;
          lb.gSum += g;
          lb.bSum += b;
        }
      }

      let best = null;
      let bestLight = null;
      for (let i = 0; i < 24; i++) {
        const mb = moodBuckets[i];
        if (mb.count > 0 && (!best || mb.count > best.count)) best = mb;
        const lb = lightMoodBuckets[i];
        if (lb.count > 0 && (!bestLight || lb.count > bestLight.count)) bestLight = lb;
      }
      const minDarkCount = Math.max(1, Math.floor(opaqueCount * 0.03));
      const chosen = (best && best.count >= minDarkCount) ? best : (bestLight || best);
      if (chosen) {
        surfaceHex = rgbToHex(chosen.rSum / chosen.count, chosen.gSum / chosen.count, chosen.bSum / chosen.count);
      }
    }
  }

  return { swatches, accent, accent2, surfaceHex };
}

// ── WCAG-SAFE TOKEN GENERATION ───────────────────────────────
function _refineAccentForIntensity(hex, intensity, isLight) {
  const { r, g, b } = hexToRgb(hex);
  const { h, s, l } = rgbToHsl(r, g, b);
  if (s < 0.10) return hex;
  let nextS = s;
  if (intensity === 'subtle') {
    nextS = Math.min(isLight ? 0.72 : 0.70, s);
  } else if (intensity === 'vivid') {
    const cap = isLight ? 0.92 : 0.94;
    nextS = s < 0.65 ? Math.min(0.78, s * 1.12) : Math.min(cap, s);
  } else {
    nextS = Math.min(isLight ? 0.86 : 0.88, s);
  }
  return hslToHex(h, nextS, l);
}

function _ensureContrastAgainstCard(hex, cardSolid, isLight, minContrast = 4.5) {
  const { r, g, b } = hexToRgb(hex);
  const { h, s, l } = rgbToHsl(r, g, b);
  let adjusted = hex;
  if (contrastRatio(adjusted, cardSolid) < minContrast) {
    let nextL = l;
    if (!isLight) {
      while (nextL < 0.98) {
        nextL = Math.min(0.98, Number((nextL + 0.01).toFixed(3)));
        const adjS = nextL > 0.74 ? Math.min(s, 0.88) : s;
        adjusted = hslToHex(h, adjS, nextL);
        if (contrastRatio(adjusted, cardSolid) >= minContrast) break;
      }
    } else {
      const isYellowOlive = h >= 42 && h <= 130;
      while (nextL > 0.04) {
        nextL = Math.max(0.04, Number((nextL - 0.01).toFixed(3)));
        const adjS = (isYellowOlive && nextL < 0.38) ? Math.min(s, 0.80) : s;
        adjusted = hslToHex(h, adjS, nextL);
        if (contrastRatio(adjusted, cardSolid) >= minContrast) break;
      }
    }
  }
  return adjusted;
}

function buildThemeTokens(accentHex, mode, opts = {}) {
  const cleanAccent = normalizeHex(accentHex, THEME_PRESETS.reprix.accent);
  const isLight = mode === 'light';
  const hasWallpaper = Boolean(opts && opts.hasWallpaper);
  const scrimOpacity = clampScrimOpacity(opts && opts.scrimOpacity);
  const cleanSurface = normalizeHex(opts && opts.surfaceHex, cleanAccent);
  const cleanSecondary = normalizeHex(opts && opts.secondaryHex, deriveAnalogousAccent2(cleanAccent));
  const intensity = THEME_INTENSITIES.includes(opts && opts.intensity) ? opts.intensity : 'balanced';

  const aRgb = hexToRgb(cleanAccent);
  const aHsl = rgbToHsl(aRgb.r, aRgb.g, aRgb.b);
  const accentH = aHsl.s >= 0.08 ? aHsl.h : 225;
  const sRgb = hexToRgb(cleanSurface);
  const sHsl = rgbToHsl(sRgb.r, sRgb.g, sRgb.b);
  const surfaceH = sHsl.s >= 0.08 ? sHsl.h : accentH;
  const a2Rgb = hexToRgb(cleanSecondary);
  const a2Hsl = rgbToHsl(a2Rgb.r, a2Rgb.g, a2Rgb.b);
  const accent2H = a2Hsl.s >= 0.08 ? a2Hsl.h : ((accentH + 34) % 360);

  const sf = _surfaceHueSatFactor(surfaceH);
  const sfA = _surfaceHueSatFactor(accentH);
  const sfA2 = _surfaceHueSatFactor(accent2H);

  let bgSolid, surfaceSolid, cardSolid, card2Solid, borderHex, border2Hex;
  let heroStart, heroEnd, textHex, mutedHex, muted2Hex;

  if (!isLight) {
    if (intensity === 'subtle') {
      bgSolid      = hslToHex(surfaceH, 0.13 * sf, 0.052);
      surfaceSolid = hslToHex(surfaceH, 0.14 * sf, 0.082);
      cardSolid    = hslToHex(surfaceH, 0.15 * sf, 0.112);
      card2Solid   = hslToHex(surfaceH, 0.17 * sf, 0.144);
      borderHex    = hslToHex(surfaceH, 0.18 * sf, hasWallpaper ? 0.255 : 0.22);
      border2Hex   = hslToHex(surfaceH, 0.20 * sf, hasWallpaper ? 0.325 : 0.285);
      heroStart    = hslToHex(surfaceH, 0.17 * sf, 0.102);
      heroEnd      = hslToHex(accentH,  0.19 * sfA, 0.138);
    } else if (intensity === 'vivid') {
      bgSolid      = hslToHex(surfaceH, 0.34 * sf, 0.048);
      surfaceSolid = hslToHex(surfaceH, 0.37 * sf, 0.076);
      cardSolid    = hslToHex(surfaceH, 0.40 * sf, 0.104);
      card2Solid   = hslToHex(surfaceH, 0.42 * sf, 0.136);
      borderHex    = hslToHex(surfaceH, 0.39 * sf, hasWallpaper ? 0.275 : 0.24);
      border2Hex   = hslToHex(surfaceH, 0.42 * sf, hasWallpaper ? 0.345 : 0.305);
      heroStart    = hslToHex(accentH,  0.38 * sfA, 0.114);
      heroEnd      = hslToHex(accent2H, 0.40 * sfA2, 0.144);
    } else {
      bgSolid      = hslToHex(surfaceH, 0.23 * sf, 0.052);
      surfaceSolid = hslToHex(surfaceH, 0.25 * sf, 0.080);
      cardSolid    = hslToHex(surfaceH, 0.27 * sf, 0.108);
      card2Solid   = hslToHex(surfaceH, 0.29 * sf, 0.140);
      borderHex    = hslToHex(surfaceH, 0.28 * sf, hasWallpaper ? 0.265 : 0.23);
      border2Hex   = hslToHex(surfaceH, 0.31 * sf, hasWallpaper ? 0.335 : 0.295);
      heroStart    = hslToHex(surfaceH, 0.27 * sf, 0.106);
      heroEnd      = hslToHex(accent2H, 0.30 * sfA2, 0.148);
    }
    textHex   = hslToHex(surfaceH, 0.12 * sf, hasWallpaper ? 0.96 : 0.94);
    mutedHex  = hslToHex(surfaceH, 0.15 * sf, hasWallpaper ? 0.69 : 0.64);
    muted2Hex = hslToHex(surfaceH, 0.14 * sf, hasWallpaper ? 0.79 : 0.75);
  } else {
    if (intensity === 'subtle') {
      bgSolid      = hslToHex(surfaceH, 0.15 * sf, 0.944);
      surfaceSolid = hslToHex(surfaceH, 0.13 * sf, 0.992);
      cardSolid    = hslToHex(surfaceH, 0.17 * sf, 0.972);
      card2Solid   = hslToHex(surfaceH, 0.18 * sf, 0.926);
      borderHex    = hslToHex(surfaceH, 0.17 * sf, hasWallpaper ? 0.80 : 0.84);
      border2Hex   = hslToHex(surfaceH, 0.21 * sf, hasWallpaper ? 0.71 : 0.75);
      heroStart    = hslToHex(surfaceH, 0.15 * sf, 0.988);
      heroEnd      = hslToHex(accentH,  0.19 * sfA, 0.946);
    } else if (intensity === 'vivid') {
      bgSolid      = hslToHex(surfaceH, 0.31 * sf, 0.934);
      surfaceSolid = hslToHex(surfaceH, 0.27 * sf, 0.988);
      cardSolid    = hslToHex(surfaceH, 0.42 * sf, 0.962);
      card2Solid   = hslToHex(surfaceH, 0.40 * sf, 0.914);
      borderHex    = hslToHex(surfaceH, 0.35 * sf, hasWallpaper ? 0.77 : 0.81);
      border2Hex   = hslToHex(surfaceH, 0.39 * sf, hasWallpaper ? 0.68 : 0.72);
      heroStart    = hslToHex(accentH,  0.32 * sfA, 0.980);
      heroEnd      = hslToHex(accent2H, 0.36 * sfA2, 0.926);
    } else {
      bgSolid      = hslToHex(surfaceH, 0.23 * sf, 0.938);
      surfaceSolid = hslToHex(surfaceH, 0.20 * sf, 0.990);
      cardSolid    = hslToHex(surfaceH, 0.29 * sf, 0.968);
      card2Solid   = hslToHex(surfaceH, 0.29 * sf, 0.920);
      borderHex    = hslToHex(surfaceH, 0.26 * sf, hasWallpaper ? 0.79 : 0.83);
      border2Hex   = hslToHex(surfaceH, 0.30 * sf, hasWallpaper ? 0.70 : 0.74);
      heroStart    = hslToHex(surfaceH, 0.24 * sf, 0.986);
      heroEnd      = hslToHex(accent2H, 0.28 * sfA2, 0.936);
    }
    textHex   = hslToHex(surfaceH, 0.24 * sf, hasWallpaper ? 0.11 : 0.14);
    mutedHex  = hslToHex(surfaceH, 0.18 * sf, hasWallpaper ? 0.32 : 0.37);
    muted2Hex = hslToHex(surfaceH, 0.20 * sf, hasWallpaper ? 0.23 : 0.28);
  }

  const darkCardAlpha = 0.85;
  const lightCardAlpha = 0.91;
  let contrastBase = cardSolid;
  if (hasWallpaper) {
    if (isLight) {
      contrastBase = _blendHexOver(cardSolid, '#0b0d13', lightCardAlpha);
    } else {
      const scrimmedBright = _blendHexOver(bgSolid, '#ffffff', scrimOpacity);
      contrastBase = _blendHexOver(cardSolid, scrimmedBright, darkCardAlpha);
    }
  }

  const refinedAccent = _refineAccentForIntensity(cleanAccent, intensity, isLight);
  const refinedSecondary = _refineAccentForIntensity(cleanSecondary, intensity, isLight);
  const adjustedAccent = _ensureContrastAgainstCard(refinedAccent, contrastBase, isLight, 4.5);
  const adjustedAccent2 = _ensureContrastAgainstCard(refinedSecondary, contrastBase, isLight, 4.5);

  const mutedContrastBase = hasWallpaper
    ? contrastBase
    : card2Solid;
  mutedHex  = _ensureContrastAgainstCard(mutedHex,  mutedContrastBase, isLight, 4.5);
  muted2Hex = _ensureContrastAgainstCard(muted2Hex, mutedContrastBase, isLight, 5.8);

  const adjRgb = hexToRgb(adjustedAccent);
  const { h: ah, s: as, l: al } = rgbToHsl(adjRgb.r, adjRgb.g, adjRgb.b);
  const accentHover = isLight
    ? hslToHex(ah, as, Math.max(0.10, al - 0.07))
    : hslToHex(ah, as, Math.min(0.92, al + 0.07));
  const dimAlpha        = intensity === 'subtle' ? (isLight ? 0.10 : 0.18) : (intensity === 'vivid' ? (isLight ? 0.14 : 0.26) : (isLight ? 0.12 : 0.22));
  const dim2Alpha       = intensity === 'subtle' ? (isLight ? 0.11 : 0.18) : (intensity === 'vivid' ? (isLight ? 0.15 : 0.26) : (isLight ? 0.13 : 0.22));
  const glowAlpha       = intensity === 'subtle' ? (isLight ? 0.16 : 0.24) : (intensity === 'vivid' ? (isLight ? 0.26 : 0.38) : (isLight ? 0.22 : 0.32));
  const accentDim       = hexToRgba(adjustedAccent, dimAlpha);
  const accent2Dim      = hexToRgba(adjustedAccent2, dim2Alpha);
  const accentGrad      = `linear-gradient(135deg, ${adjustedAccent}, ${adjustedAccent2})`;
  const accentGlow      = hexToRgba(adjustedAccent, glowAlpha);
  const cardBorderAlpha = intensity === 'vivid'
    ? (isLight ? (hasWallpaper ? 0.34 : 0.28) : (hasWallpaper ? 0.44 : 0.38))
    : (isLight ? (hasWallpaper ? 0.28 : 0.22) : (hasWallpaper ? 0.36 : 0.30));
  const cardBorder      = intensity === 'subtle'
    ? borderHex
    : hexToRgba(adjustedAccent, cardBorderAlpha);
  const accentBorderLow = hexToRgba(adjustedAccent, isLight ? 0.18 : 0.27);
  const accentBorderMid = hexToRgba(adjustedAccent, isLight ? 0.26 : 0.36);
  const accentBorderHi  = hexToRgba(adjustedAccent, isLight ? 0.36 : 0.46);
  const accentFg = contrastRatio(adjustedAccent, '#ffffff') >= contrastRatio(adjustedAccent, '#0b0d13')
    ? '#ffffff'
    : '#0b0d13';

  const wallpaperScrim = hasWallpaper
    ? (isLight
      ? hexToRgba(surfaceSolid, Number((scrimOpacity * 0.62).toFixed(3)))
      : hexToRgba(bgSolid, scrimOpacity))
    : 'transparent';
  const wallpaperScrimEnd = hasWallpaper
    ? (isLight
      ? hexToRgba(bgSolid, Number((scrimOpacity * 0.76).toFixed(3)))
      : hexToRgba(bgSolid, Math.min(0.95, Number((scrimOpacity + 0.12).toFixed(3)))))
    : 'transparent';
  const wallpaperVignette = hasWallpaper
    ? (isLight
      ? hexToRgba(bgSolid, Number(Math.min(0.52, scrimOpacity * 0.42).toFixed(3)))
      : hexToRgba(bgSolid, Number(Math.min(0.72, scrimOpacity * 0.52).toFixed(3))))
    : 'transparent';
  const cardHairline = isLight
    ? (hasWallpaper ? 'rgba(255, 255, 255, 0.94)' : 'rgba(255, 255, 255, 0.88)')
    : (hasWallpaper ? 'rgba(255, 255, 255, 0.11)' : 'rgba(255, 255, 255, 0.06)');

  const tokens = {
    '--bg':                  bgSolid,
    '--surface':             hasWallpaper ? hexToRgba(surfaceSolid, isLight ? 0.97 : 0.95) : surfaceSolid,
    '--card':                hasWallpaper ? hexToRgba(cardSolid, isLight ? lightCardAlpha : darkCardAlpha) : cardSolid,
    '--card2':               hasWallpaper ? hexToRgba(card2Solid, isLight ? 0.94 : 0.89) : card2Solid,
    '--border':              borderHex,
    '--border2':             border2Hex,
    '--card-border':         cardBorder,
    '--card-hairline':       cardHairline,
    '--nav-bg':              hasWallpaper ? (isLight ? hexToRgba(surfaceSolid, 0.96) : hexToRgba(bgSolid, 0.92)) : hexToRgba(bgSolid, isLight ? 0.97 : 0.96),
    '--hero-start':          hasWallpaper ? hexToRgba(heroStart, isLight ? 0.95 : 0.90) : heroStart,
    '--hero-end':            hasWallpaper ? hexToRgba(heroEnd, isLight ? 0.91 : 0.84) : heroEnd,
    '--text':                textHex,
    '--muted':               mutedHex,
    '--muted2':              muted2Hex,
    '--wallpaper-scrim':     wallpaperScrim,
    '--wallpaper-scrim-end': wallpaperScrimEnd,
    '--wallpaper-vignette':  wallpaperVignette,
    '--accent':              adjustedAccent,
    '--accent2':             adjustedAccent2,
    '--accent2-dim':         accent2Dim,
    '--accent-grad':         accentGrad,
    '--accent-glow':         accentGlow,
    '--accent-hover':        accentHover,
    '--accent-dim':          accentDim,
    '--accent-border-low':   accentBorderLow,
    '--accent-border-mid':   accentBorderMid,
    '--accent-border-hi':    accentBorderHi,
    '--accent-fg':           accentFg,
  };

  return { tokens, metaThemeColor: bgSolid, accent: adjustedAccent, accent2: adjustedAccent2, accentFg };
}

// ── INDEXEDDB WALLPAPER STORE ────────────────────────────────
let _themeMediaDbPromise = null;
let _themeMediaIdbUnavailable = false;
let _wallpaperObjectUrl = null;
let _activeThemeMetaColor = null;

function openThemeMediaDb() {
  if (_themeMediaIdbUnavailable || typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (_themeMediaDbPromise) return _themeMediaDbPromise;
  _themeMediaDbPromise = new Promise(resolve => {
    try {
      const req = indexedDB.open(THEME_MEDIA_DB, THEME_MEDIA_DB_VERSION);
      req.onupgradeneeded = event => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(THEME_MEDIA_STORE)) {
          db.createObjectStore(THEME_MEDIA_STORE);
        }
      };
      req.onblocked = () => {
        _themeMediaDbPromise = null;
        resolve(null);
      };
      req.onsuccess = event => {
        const db = event.target.result;
        db.onversionchange = () => {
          try { db.close(); } catch (_) {}
          _themeMediaDbPromise = null;
        };
        db.onclose = () => {
          _themeMediaDbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        _themeMediaIdbUnavailable = true;
        _themeMediaDbPromise = null;
        resolve(null);
      };
    } catch (_) {
      _themeMediaIdbUnavailable = true;
      _themeMediaDbPromise = null;
      resolve(null);
    }
  });
  return _themeMediaDbPromise;
}

async function saveWallpaperBlob(blob) {
  if (!blob) return false;
  const db = await openThemeMediaDb();
  if (!db) return false;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(THEME_MEDIA_STORE, 'readwrite');
      const store = tx.objectStore(THEME_MEDIA_STORE);
      store.put(blob, THEME_MEDIA_KEY);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch (_) {
      resolve(false);
    }
  });
}

async function loadWallpaperBlob() {
  const db = await openThemeMediaDb();
  if (!db) return null;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(THEME_MEDIA_STORE, 'readonly');
      const store = tx.objectStore(THEME_MEDIA_STORE);
      const req = store.get(THEME_MEDIA_KEY);
      let result = null;
      req.onsuccess = () => { result = req.result || null; };
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
    } catch (_) {
      resolve(null);
    }
  });
}

async function clearWallpaperBlob() {
  const db = await openThemeMediaDb();
  if (!db) return false;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(THEME_MEDIA_STORE, 'readwrite');
      const store = tx.objectStore(THEME_MEDIA_STORE);
      store.delete(THEME_MEDIA_KEY);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch (_) {
      resolve(false);
    }
  });
}

// ── IMAGE COMPRESSION & PALETTE EXTRACTION ───────────────────
function _loadImageFallback(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    let objectUrl = null;
    const finish = (err, val) => {
      if (objectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        try { URL.revokeObjectURL(objectUrl); } catch (_) {}
      }
      if (err) reject(err);
      else resolve(val);
    };
    img.onload = () => finish(null, img);
    img.onerror = () => finish(new Error('Could not decode image file.'));

    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      try {
        objectUrl = URL.createObjectURL(file);
        img.src = objectUrl;
        return;
      } catch (_) {}
    }

    if (typeof FileReader !== 'undefined') {
      const reader = new FileReader();
      reader.onload = () => { img.src = reader.result; };
      reader.onerror = () => finish(new Error('Could not read image file.'));
      reader.readAsDataURL(file);
    } else {
      finish(new Error('Image decoding is not supported in this environment.'));
    }
  });
}

function _canvasToBlob(canvas, mime, quality) {
  return new Promise(resolve => {
    try {
      canvas.toBlob(blob => resolve(blob || null), mime, quality);
    } catch (_) {
      resolve(null);
    }
  });
}

async function compressWallpaperImage(file, maxDim = 1440, quality = 0.82) {
  if (!file || typeof file !== 'object') {
    throw new Error('No image file selected.');
  }
  if (!file.type || !/^image\//i.test(file.type)) {
    throw new Error('Please select a valid image file.');
  }
  if (typeof file.size === 'number' && file.size > MAX_WALLPAPER_BYTES) {
    throw new Error('Image is too large (max 15 MB).');
  }

  let source = null;
  let bitmapToClose = null;
  try {
    if (typeof createImageBitmap === 'function') {
      try {
        bitmapToClose = await createImageBitmap(file);
        source = bitmapToClose;
      } catch (_) {
        source = await _loadImageFallback(file);
      }
    } else {
      source = await _loadImageFallback(file);
    }

    const srcW = source.width || source.naturalWidth || 0;
    const srcH = source.height || source.naturalHeight || 0;
    if (srcW <= 0 || srcH <= 0) {
      throw new Error('Image has invalid dimensions.');
    }

    const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context is unavailable.');
    ctx.drawImage(source, 0, 0, targetW, targetH);

    let blob = await _canvasToBlob(canvas, 'image/webp', quality);
    if (!blob || blob.type !== 'image/webp') {
      blob = await _canvasToBlob(canvas, 'image/jpeg', quality);
    }
    if (!blob) throw new Error('Could not encode compressed wallpaper image.');

    const sampleSize = 64;
    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = sampleSize;
    sampleCanvas.height = sampleSize;
    const sampleCtx = sampleCanvas.getContext('2d');
    let swatches = FALLBACK_SWATCHES.slice();
    let accent2 = THEME_PRESETS.reprix.accent2;
    let surfaceHex = swatches[0];
    if (sampleCtx) {
      sampleCtx.drawImage(source, 0, 0, sampleSize, sampleSize);
      const imageData = sampleCtx.getImageData(0, 0, sampleSize, sampleSize);
      const analyzed = analyzePaletteFromPixels(imageData.data, sampleSize, sampleSize);
      swatches = analyzed.swatches;
      accent2 = analyzed.accent2;
      surfaceHex = analyzed.surfaceHex;
    }

    return { blob, swatches, accent2, surfaceHex };
  } finally {
    if (bitmapToClose && typeof bitmapToClose.close === 'function') {
      try { bitmapToClose.close(); } catch (_) {}
    }
  }
}

// ── RUNTIME APPLICATION & USER ACTIONS ───────────────────────
function _revokeWallpaperObjectUrl() {
  if (_wallpaperObjectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    try { URL.revokeObjectURL(_wallpaperObjectUrl); } catch (_) {}
  }
  _wallpaperObjectUrl = null;
}

function _syncWallpaperBackground(url) {
  const el = document.getElementById('app-wallpaper');
  if (!el || !el.style) return;
  el.style.backgroundImage = url ? `url("${url}")` : 'none';
}

function getActiveThemeMetaColor(modeOverride) {
  const mode = modeOverride || (document.documentElement && document.documentElement.dataset && document.documentElement.dataset.theme) || 'dark';
  const built = buildThemeTokens(customTheme.accent, mode, {
    hasWallpaper: customTheme.hasWallpaper,
    scrimOpacity: customTheme.scrimOpacity,
    secondaryHex: customTheme.accent2,
    surfaceHex: customTheme.surfaceHex,
    intensity: customTheme.intensity,
  });
  _activeThemeMetaColor = built.metaThemeColor;
  return built.metaThemeColor;
}

function applyCustomTheme(modeOverride) {
  const root = document.documentElement;
  const mode = modeOverride || (root && root.dataset && root.dataset.theme) || 'dark';
  const built = buildThemeTokens(customTheme.accent, mode, {
    hasWallpaper: customTheme.hasWallpaper,
    scrimOpacity: customTheme.scrimOpacity,
    secondaryHex: customTheme.accent2,
    surfaceHex: customTheme.surfaceHex,
    intensity: customTheme.intensity,
  });
  _activeThemeMetaColor = built.metaThemeColor;

  if (root && root.style) {
    const entries = Object.entries(built.tokens);
    const hasSetProp = typeof root.style.setProperty === 'function';
    for (let i = 0; i < entries.length; i++) {
      const [key, val] = entries[i];
      if (hasSetProp) root.style.setProperty(key, val);
      else root.style[key] = val;
    }
  }

  if (root && root.dataset) {
    root.dataset.wallpaper = customTheme.hasWallpaper ? 'on' : 'off';
  }

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && typeof meta.setAttribute === 'function') {
    meta.setAttribute('content', built.metaThemeColor);
  }

  _syncWallpaperBackground(customTheme.hasWallpaper ? _wallpaperObjectUrl : null);

  if (typeof renderThemeStudioUI === 'function') renderThemeStudioUI();
  if (typeof renderAllVisibleCharts === 'function') renderAllVisibleCharts();
  return built;
}

async function hydrateWallpaperFromDB() {
  if (!customTheme.hasWallpaper) {
    _revokeWallpaperObjectUrl();
    _syncWallpaperBackground(null);
    return false;
  }
  const blob = await loadWallpaperBlob();
  if (!blob) {
    customTheme.hasWallpaper = false;
    persistCustomTheme();
    _revokeWallpaperObjectUrl();
    applyCustomTheme();
    return false;
  }
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return false;
  }
  _revokeWallpaperObjectUrl();
  _wallpaperObjectUrl = URL.createObjectURL(blob);
  _syncWallpaperBackground(_wallpaperObjectUrl);
  if (document.documentElement && document.documentElement.dataset) {
    document.documentElement.dataset.wallpaper = 'on';
  }
  if (typeof renderThemeStudioUI === 'function') renderThemeStudioUI();
  return true;
}

function selectThemePreset(presetId) {
  if (!Object.prototype.hasOwnProperty.call(THEME_PRESETS, presetId)) return false;
  customTheme.preset = presetId;
  customTheme.accent = THEME_PRESETS[presetId].accent;
  customTheme.accent2 = THEME_PRESETS[presetId].accent2;
  customTheme.surfaceHex = null;
  persistCustomTheme();
  applyCustomTheme();
  return true;
}

function selectThemeAccent(hex) {
  if (typeof hex !== 'string' || !HEX_COLOR_RE.test(hex.trim())) return false;
  const clean = hex.trim().toLowerCase();
  customTheme.accent = clean;
  customTheme.accent2 = pickSecondarySwatch(clean, customTheme.swatches);
  if (customTheme.preset !== 'photo') {
    const matchesPreset = Object.values(THEME_PRESETS).some(p => p.accent.toLowerCase() === clean);
    if (!matchesPreset) customTheme.preset = 'photo';
  }
  persistCustomTheme();
  applyCustomTheme();
  return true;
}

function setThemeIntensity(level) {
  if (!THEME_INTENSITIES.includes(level)) return false;
  customTheme.intensity = level;
  persistCustomTheme();
  applyCustomTheme();
  return true;
}

function setWallpaperScrim(opacity) {
  const clamped = clampScrimOpacity(opacity);
  customTheme.scrimOpacity = clamped;
  persistCustomTheme();
  applyCustomTheme();
  return clamped;
}

async function applyPhotoThemeFromFile(file) {
  const { blob, swatches, accent2, surfaceHex } = await compressWallpaperImage(file);
  const saved = await saveWallpaperBlob(blob);
  if (saved && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    _revokeWallpaperObjectUrl();
    _wallpaperObjectUrl = URL.createObjectURL(blob);
  } else if (!saved) {
    _revokeWallpaperObjectUrl();
  }
  const safeSwatches = Array.isArray(swatches) && swatches.length > 0
    ? swatches.slice(0, 5)
    : FALLBACK_SWATCHES.slice();
  customTheme.preset = 'photo';
  customTheme.swatches = safeSwatches;
  customTheme.accent = normalizeHex(safeSwatches[0], THEME_PRESETS.reprix.accent);
  customTheme.accent2 = normalizeHex(accent2, pickSecondarySwatch(customTheme.accent, safeSwatches));
  customTheme.surfaceHex = typeof surfaceHex === 'string' && HEX_COLOR_RE.test(surfaceHex.trim())
    ? surfaceHex.trim().toLowerCase()
    : customTheme.accent;
  customTheme.intensity = 'vivid';
  if (customTheme.scrimOpacity === 0.74) customTheme.scrimOpacity = 0.56;
  customTheme.hasWallpaper = Boolean(saved);
  persistCustomTheme();
  applyCustomTheme();
  return {
    accent: customTheme.accent,
    accent2: customTheme.accent2,
    surfaceHex: customTheme.surfaceHex,
    intensity: customTheme.intensity,
    swatches: customTheme.swatches.slice(),
    hasWallpaper: customTheme.hasWallpaper,
  };
}

function _setThemeStudioStatus(msg, color) {
  const statusEl = document.getElementById('theme-studio-status');
  if (!statusEl) return;
  statusEl.textContent = msg || '';
  if (statusEl.style) statusEl.style.color = color || 'var(--muted2)';
}

async function removeWallpaperOnly() {
  await clearWallpaperBlob();
  _revokeWallpaperObjectUrl();
  customTheme.hasWallpaper = false;
  persistCustomTheme();
  applyCustomTheme();
  _setThemeStudioStatus('Wallpaper removed. Custom palette kept.', 'var(--muted2)');
  return true;
}

async function resetCustomTheme() {
  await clearWallpaperBlob();
  _revokeWallpaperObjectUrl();
  customTheme = normalizeCustomTheme(DEFAULT_CUSTOM_THEME);
  persistCustomTheme();
  applyCustomTheme();
  _setThemeStudioStatus('Default Reprix theme restored.', 'var(--muted2)');
  return true;
}

function renderThemeStudioUI() {
  const esc = typeof escapeHtml === 'function'
    ? escapeHtml
    : (s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'));

  const presetGrid = document.getElementById('theme-preset-grid');
  if (presetGrid) {
    presetGrid.innerHTML = Object.values(THEME_PRESETS).map(preset => {
      const isActive = customTheme.preset === preset.id;
      const safeId = esc(preset.id);
      const safeLabel = esc(preset.label);
      const safeAccent = esc(normalizeHex(preset.accent));
      const safeAccent2 = esc(normalizeHex(preset.accent2, safeAccent));
      return `<button type="button" class="theme-preset-chip${isActive ? ' active' : ''}" data-preset="${safeId}" aria-pressed="${isActive ? 'true' : 'false'}" onclick="selectThemePreset(this.dataset.preset)"><span class="theme-preset-dot" style="background:linear-gradient(135deg,${safeAccent},${safeAccent2})"></span><span class="theme-preset-label">${safeLabel}</span></button>`;
    }).join('');
  }

  const swatchesWrap = document.getElementById('theme-photo-swatches-wrap');
  const swatchesRow = document.getElementById('theme-photo-swatches');
  const hasSwatches = Array.isArray(customTheme.swatches) && customTheme.swatches.length > 0;
  if (swatchesWrap) swatchesWrap.hidden = !hasSwatches;
  if (swatchesRow) {
    swatchesRow.innerHTML = hasSwatches
      ? customTheme.swatches.map(hex => {
          const clean = normalizeHex(hex);
          const isActive = customTheme.accent.toLowerCase() === clean;
          const safeHex = esc(clean);
          return `<button type="button" class="theme-swatch-btn${isActive ? ' active' : ''}" data-swatch="${safeHex}" title="${safeHex}" aria-label="Use color ${safeHex}" aria-pressed="${isActive ? 'true' : 'false'}" style="background:${safeHex}" onclick="selectThemeAccent(this.dataset.swatch)"></button>`;
        }).join('')
      : '';
  }

  const wpControls = document.getElementById('theme-wallpaper-controls');
  if (wpControls) wpControls.hidden = !customTheme.hasWallpaper;

  const intensityGroup = document.getElementById('theme-intensity-group');
  if (intensityGroup && typeof intensityGroup.querySelectorAll === 'function') {
    const activeIntensity = normalizeIntensity(customTheme.intensity, customTheme.preset);
    const buttons = intensityGroup.querySelectorAll('[data-intensity]');
    for (let i = 0; i < buttons.length; i++) {
      const btn = buttons[i];
      const isActive = Boolean(btn && btn.dataset && btn.dataset.intensity === activeIntensity);
      if (btn && btn.classList && typeof btn.classList.toggle === 'function') {
        btn.classList.toggle('active', isActive);
      }
      if (btn && typeof btn.setAttribute === 'function') {
        btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
      }
    }
  }

  const pct = Math.round(clampScrimOpacity(customTheme.scrimOpacity) * 100);
  const slider = document.getElementById('theme-scrim-slider');
  if (slider) slider.value = String(pct);
  const valEl = document.getElementById('theme-scrim-val');
  if (valEl) valEl.textContent = `${pct}%`;
}

async function handleThemePhotoUpload(input) {
  const file = input && input.files && input.files[0];
  if (!file) return;
  _setThemeStudioStatus('Extracting colors...', 'var(--muted2)');
  try {
    const res = await applyPhotoThemeFromFile(file);
    if (res && !res.hasWallpaper) {
      _setThemeStudioStatus('Photo colors applied! (Wallpaper image could not be stored in this browser.)', 'var(--yellow)');
    } else {
      _setThemeStudioStatus('Photo theme applied! Tap any swatch to fine-tune.', 'var(--green)');
    }
  } catch (err) {
    const message = err && err.message ? err.message : 'Could not apply photo theme.';
    _setThemeStudioStatus(message, 'var(--red)');
  } finally {
    if (input) input.value = '';
  }
}

applyCustomTheme();
hydrateWallpaperFromDB();
if (typeof document !== 'undefined' && document.readyState === 'loading' && typeof document.addEventListener === 'function') {
  document.addEventListener('DOMContentLoaded', () => renderThemeStudioUI());
}
