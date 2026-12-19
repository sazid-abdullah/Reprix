// ══ THEME ENGINE (PHOTO-TO-THEME & WALLPAPER) ════════════════
const THEME_STORAGE_KEY = 'fitdash_custom_theme';
const THEME_MEDIA_DB = 'fitdash_theme_media';
const THEME_MEDIA_DB_VERSION = 1;
const THEME_MEDIA_STORE = 'wallpapers';
const THEME_MEDIA_KEY = 'active';
const MAX_WALLPAPER_BYTES = 15 * 1024 * 1024;
const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;
const FALLBACK_SWATCHES = ['#6366f1', '#64748b', '#06b6d4'];

const THEME_PRESETS = {
  reprix:  { id: 'reprix',  label: 'Reprix Volt',     accent: '#6366f1' },
  cyan:    { id: 'cyan',    label: 'Cyber Cyan',      accent: '#06b6d4' },
  emerald: { id: 'emerald', label: 'Pulse Emerald',   accent: '#10b981' },
  amber:   { id: 'amber',   label: 'Solar Amber',     accent: '#f59e0b' },
  crimson: { id: 'crimson', label: 'Classic Crimson', accent: '#e63946' },
};

const DEFAULT_CUSTOM_THEME = {
  preset: 'reprix',
  accent: '#6366f1',
  swatches: [],
  hasWallpaper: false,
  scrimOpacity: 0.74,
};

// ── STATE NORMALIZATION & PERSISTENCE ────────────────────────
function normalizeHex(hex, fallback = THEME_PRESETS.reprix.accent) {
  if (typeof hex !== 'string') return fallback;
  const trimmed = hex.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed.toLowerCase() : fallback;
}

function clampScrimOpacity(val) {
  const n = Number(val);
  return Number.isFinite(n) ? Math.min(0.92, Math.max(0.35, n)) : 0.74;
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

  return {
    preset,
    accent,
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
  if (!rgba || !rgba.length || width <= 0 || height <= 0) {
    return FALLBACK_SWATCHES.slice();
  }
  const availablePixels = Math.floor(rgba.length / 4);
  const dimPixels = Math.max(0, (width | 0) * (height | 0));
  const pixelCount = dimPixels > 0 ? Math.min(availablePixels, dimPixels) : availablePixels;
  if (pixelCount <= 0) return FALLBACK_SWATCHES.slice();

  const step = Math.max(1, Math.floor(pixelCount / 4096));
  const buckets = new Array(24);
  for (let i = 0; i < 24; i++) {
    buckets[i] = { rSum: 0, gSum: 0, bSum: 0, wSum: 0 };
  }

  for (let i = 0; i < pixelCount; i += step) {
    const off = i * 4;
    if (rgba[off + 3] < 128) continue;
    const r = rgba[off];
    const g = rgba[off + 1];
    const b = rgba[off + 2];
    const { h, s, l } = rgbToHsl(r, g, b);
    if (l < 0.12 || l > 0.90 || s < 0.16) continue;

    const bIdx = Math.floor((h / 360) * 24) % 24;
    const w = 0.4 + s * (1 - Math.abs(l - 0.52));
    const bucket = buckets[bIdx];
    bucket.rSum += r * w;
    bucket.gSum += g * w;
    bucket.bSum += b * w;
    bucket.wSum += w;
  }

  const candidates = [];
  for (let i = 0; i < 24; i++) {
    const bucket = buckets[i];
    if (bucket.wSum <= 0) continue;
    const avgR = bucket.rSum / bucket.wSum;
    const avgG = bucket.gSum / bucket.wSum;
    const avgB = bucket.bSum / bucket.wSum;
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
    const tooClose = pickedHues.some(existingHue => {
      const diff = Math.abs(cand.hue - existingHue);
      return Math.min(diff, 360 - diff) < 26;
    });
    if (tooClose) continue;
    picked.push(cand.hex);
    pickedHues.push(cand.hue);
  }

  return picked.length > 0 ? picked : FALLBACK_SWATCHES.slice();
}

// ── WCAG-SAFE TOKEN GENERATION ───────────────────────────────
function buildThemeTokens(accentHex, mode, opts = {}) {
  const cleanAccent = normalizeHex(accentHex, THEME_PRESETS.reprix.accent);
  const isLight = mode === 'light';
  const hasWallpaper = Boolean(opts && opts.hasWallpaper);
  const scrimOpacity = clampScrimOpacity(opts && opts.scrimOpacity);
  const { h, s, l } = rgbToHsl(...(() => {
    const c = hexToRgb(cleanAccent);
    return [c.r, c.g, c.b];
  })());

  let bgSolid, surfaceSolid, cardSolid, card2Solid, borderHex, border2Hex;
  let heroStart, heroEnd, textHex, mutedHex, muted2Hex;

  if (!isLight) {
    bgSolid      = hslToHex(h, 0.16, 0.055);
    surfaceSolid = hslToHex(h, 0.15, 0.085);
    cardSolid    = hslToHex(h, 0.15, 0.115);
    card2Solid   = hslToHex(h, 0.16, 0.15);
    borderHex    = hslToHex(h, 0.18, 0.22);
    border2Hex   = hslToHex(h, 0.18, 0.28);
    heroStart    = hslToHex(h, 0.18, 0.105);
    heroEnd      = hslToHex(h, 0.24, 0.145);
    textHex      = hslToHex(h, 0.14, 0.94);
    mutedHex     = hslToHex(h, 0.16, 0.58);
    muted2Hex    = hslToHex(h, 0.15, 0.70);
  } else {
    bgSolid      = hslToHex(h, 0.20, 0.965);
    surfaceSolid = hslToHex(h, 0.16, 0.99);
    cardSolid    = hslToHex(h, 0.22, 0.94);
    card2Solid   = hslToHex(h, 0.20, 0.905);
    borderHex    = hslToHex(h, 0.18, 0.83);
    border2Hex   = hslToHex(h, 0.18, 0.76);
    heroStart    = hslToHex(h, 0.18, 0.99);
    heroEnd      = hslToHex(h, 0.24, 0.93);
    textHex      = hslToHex(h, 0.24, 0.14);
    mutedHex     = hslToHex(h, 0.16, 0.40);
    muted2Hex    = hslToHex(h, 0.18, 0.32);
  }

  let adjustedAccent = cleanAccent;
  if (contrastRatio(adjustedAccent, cardSolid) < 4.5) {
    let nextL = l;
    if (!isLight) {
      while (nextL < 0.96) {
        nextL = Math.min(0.96, Number((nextL + 0.01).toFixed(3)));
        adjustedAccent = hslToHex(h, s, nextL);
        if (contrastRatio(adjustedAccent, cardSolid) >= 4.5) break;
      }
    } else {
      while (nextL > 0.06) {
        nextL = Math.max(0.06, Number((nextL - 0.01).toFixed(3)));
        adjustedAccent = hslToHex(h, s, nextL);
        if (contrastRatio(adjustedAccent, cardSolid) >= 4.5) break;
      }
    }
  }

  const adjRgb = hexToRgb(adjustedAccent);
  const { h: ah, s: as, l: al } = rgbToHsl(adjRgb.r, adjRgb.g, adjRgb.b);
  const accentHover = isLight
    ? hslToHex(ah, as, Math.max(0.10, al - 0.07))
    : hslToHex(ah, as, Math.min(0.92, al + 0.07));
  const accentDim       = hexToRgba(adjustedAccent, isLight ? 0.12 : 0.24);
  const accentBorderLow = hexToRgba(adjustedAccent, isLight ? 0.18 : 0.27);
  const accentBorderMid = hexToRgba(adjustedAccent, isLight ? 0.25 : 0.35);
  const accentBorderHi  = hexToRgba(adjustedAccent, isLight ? 0.34 : 0.45);
  const accentFg = contrastRatio(adjustedAccent, '#ffffff') >= contrastRatio(adjustedAccent, '#0b0d13')
    ? '#ffffff'
    : '#0b0d13';

  const tokens = {
    '--bg':                bgSolid,
    '--surface':           hasWallpaper ? hexToRgba(surfaceSolid, isLight ? 0.90 : 0.88) : surfaceSolid,
    '--card':              hasWallpaper ? hexToRgba(cardSolid, 0.86) : cardSolid,
    '--card2':             hasWallpaper ? hexToRgba(card2Solid, 0.90) : card2Solid,
    '--border':            borderHex,
    '--border2':           border2Hex,
    '--nav-bg':            hasWallpaper ? hexToRgba(bgSolid, 0.88) : hexToRgba(bgSolid, isLight ? 0.97 : 0.96),
    '--hero-start':        heroStart,
    '--hero-end':          heroEnd,
    '--text':              textHex,
    '--muted':             mutedHex,
    '--muted2':            muted2Hex,
    '--wallpaper-scrim':   hasWallpaper ? hexToRgba(bgSolid, scrimOpacity) : 'transparent',
    '--accent':            adjustedAccent,
    '--accent-hover':      accentHover,
    '--accent-dim':        accentDim,
    '--accent-border-low': accentBorderLow,
    '--accent-border-mid': accentBorderMid,
    '--accent-border-hi':  accentBorderHi,
    '--accent-fg':         accentFg,
  };

  return { tokens, metaThemeColor: bgSolid, accent: adjustedAccent, accentFg };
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
    if (sampleCtx) {
      sampleCtx.drawImage(source, 0, 0, sampleSize, sampleSize);
      const imageData = sampleCtx.getImageData(0, 0, sampleSize, sampleSize);
      swatches = extractPaletteFromPixels(imageData.data, sampleSize, sampleSize);
    }

    return { blob, swatches };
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
  persistCustomTheme();
  applyCustomTheme();
  return true;
}

function selectThemeAccent(hex) {
  if (typeof hex !== 'string' || !HEX_COLOR_RE.test(hex.trim())) return false;
  const clean = hex.trim().toLowerCase();
  customTheme.accent = clean;
  if (customTheme.preset !== 'photo') {
    const matchesPreset = Object.values(THEME_PRESETS).some(p => p.accent.toLowerCase() === clean);
    if (!matchesPreset) customTheme.preset = 'photo';
  }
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
  const { blob, swatches } = await compressWallpaperImage(file);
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
  customTheme.hasWallpaper = Boolean(saved);
  persistCustomTheme();
  applyCustomTheme();
  return {
    accent: customTheme.accent,
    swatches: customTheme.swatches.slice(),
    hasWallpaper: customTheme.hasWallpaper,
  };
}

async function removeWallpaperOnly() {
  await clearWallpaperBlob();
  _revokeWallpaperObjectUrl();
  customTheme.hasWallpaper = false;
  persistCustomTheme();
  applyCustomTheme();
  return true;
}

async function resetCustomTheme() {
  await clearWallpaperBlob();
  _revokeWallpaperObjectUrl();
  customTheme = normalizeCustomTheme(DEFAULT_CUSTOM_THEME);
  persistCustomTheme();
  applyCustomTheme();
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
      return `<button type="button" class="theme-preset-chip${isActive ? ' active' : ''}" data-preset="${safeId}" aria-pressed="${isActive ? 'true' : 'false'}" onclick="selectThemePreset(this.dataset.preset)"><span class="theme-preset-dot" style="background:${safeAccent}"></span>${safeLabel}</button>`;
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

  const pct = Math.round(clampScrimOpacity(customTheme.scrimOpacity) * 100);
  const slider = document.getElementById('theme-scrim-slider');
  if (slider) slider.value = String(pct);
  const valEl = document.getElementById('theme-scrim-val');
  if (valEl) valEl.textContent = `${pct}%`;
}

async function handleThemePhotoUpload(input) {
  const file = input && input.files && input.files[0];
  if (!file) return;
  const statusEl = document.getElementById('theme-studio-status');
  const setStatus = (msg, color) => {
    if (!statusEl) return;
    statusEl.textContent = msg;
    if (statusEl.style) statusEl.style.color = color || 'var(--muted)';
  };
  setStatus('Extracting colors...', 'var(--muted)');
  try {
    const res = await applyPhotoThemeFromFile(file);
    if (res && !res.hasWallpaper) {
      setStatus('Photo colors applied! (Wallpaper image could not be stored in this browser.)', 'var(--yellow)');
    } else {
      setStatus('Photo theme applied! Tap any swatch to fine-tune.', 'var(--green)');
    }
  } catch (err) {
    const message = err && err.message ? err.message : 'Could not apply photo theme.';
    setStatus(message, 'var(--red)');
  } finally {
    if (input) input.value = '';
  }
}

applyCustomTheme();
hydrateWallpaperFromDB();
if (typeof document !== 'undefined' && document.readyState === 'loading' && typeof document.addEventListener === 'function') {
  document.addEventListener('DOMContentLoaded', () => renderThemeStudioUI());
}
