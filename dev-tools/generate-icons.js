const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const ICON_DIR = path.join(__dirname, '../icons');

function buildIconSvg({ maskable = false } = {}) {
  const bgRect = maskable
    ? `<rect width="512" height="512" fill="#0A0E1A"/>`
    : `<rect width="512" height="512" rx="112" fill="#0A0E1A"/>`;
  const clipRx = maskable ? '' : ' rx="112"';
  const rimFrame = maskable
    ? ''
    : `\n  <rect x="10" y="10" width="492" height="492" rx="102" fill="none" stroke="url(#rx-rim)" stroke-width="3" opacity="0.28"/>`;
  const innerTransform = maskable
    ? ` transform="translate(256 256) scale(0.72) translate(-256 -256)"`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="rx-glow-top" cx="76%" cy="20%" r="64%">
      <stop offset="0%" stop-color="#00F2FE" stop-opacity="0.2"/>
      <stop offset="45%" stop-color="#2979FF" stop-opacity="0.12"/>
      <stop offset="100%" stop-color="#0A0E1A" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="rx-glow-peak" cx="26%" cy="84%" r="54%">
      <stop offset="0%" stop-color="#00FF87" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="#0A0E1A" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="rx-rim" x1="64" y1="64" x2="448" y2="448" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#00F2FE"/>
      <stop offset="52%" stop-color="#2979FF"/>
      <stop offset="100%" stop-color="#00FF87"/>
    </linearGradient>
    <linearGradient id="rx-brand" x1="120" y1="116" x2="362" y2="398" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#00F2FE"/>
      <stop offset="56%" stop-color="#2979FF"/>
      <stop offset="100%" stop-color="#1D4ED8"/>
    </linearGradient>
    <linearGradient id="rx-facet" x1="120" y1="116" x2="276" y2="280" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#00F2FE" stop-opacity="0.46"/>
      <stop offset="100%" stop-color="#2979FF" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="rx-leg-edge" x1="230" y1="280" x2="362" y2="398" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#00F2FE"/>
      <stop offset="100%" stop-color="#2979FF"/>
    </linearGradient>
    <linearGradient id="rx-surge" x1="197" y1="351" x2="404" y2="108" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#00F2FE"/>
      <stop offset="44%" stop-color="#00F2FE"/>
      <stop offset="100%" stop-color="#00FF87"/>
    </linearGradient>
    <linearGradient id="rx-surge-hi" x1="240" y1="300" x2="404" y2="108" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#F8FAFC" stop-opacity="0.32"/>
      <stop offset="100%" stop-color="#00FF87" stop-opacity="0.65"/>
    </linearGradient>
    <mask id="rx-cut" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512">
      <rect width="512" height="512" fill="#FFFFFF"/>
      <path fill="#000000" stroke="#000000" stroke-width="24" stroke-linejoin="round" d="M197 337 L358 137 L318 130 L404 108 L398 197 L384 159 L215 351 Z"/>
    </mask>
  </defs>
  ${bgRect}
  <rect width="512" height="512"${clipRx} fill="url(#rx-glow-top)"/>
  <rect width="512" height="512"${clipRx} fill="url(#rx-glow-peak)"/>${rimFrame}
  <g${innerTransform}>
    <path d="M67 205 A196 196 0 0 1 263 60" fill="none" stroke="#00F2FE" stroke-width="3.5" stroke-linecap="round" opacity="0.24"/>
    <path d="M444 310 A196 196 0 0 1 236 451" fill="none" stroke="#00FF87" stroke-width="3.5" stroke-linecap="round" opacity="0.24"/>
    <circle cx="67" cy="205" r="4.5" fill="#00F2FE" opacity="0.5"/>
    <circle cx="444" cy="310" r="4.5" fill="#00FF87" opacity="0.5"/>
    <g mask="url(#rx-cut)">
      <path fill="url(#rx-brand)" fill-rule="evenodd" d="M138 116 H254 A82 82 0 0 1 254 280 L362 398 H286 L194 280 H184 V398 H120 V134 Z M184 160 H250 A38 38 0 0 1 250 236 H184 Z"/>
      <path fill="url(#rx-facet)" d="M138 116 H254 L232 140 H156 V398 H120 V134 Z"/>
      <path fill="url(#rx-leg-edge)" opacity="0.88" d="M254 280 L362 398 H334 L230 280 Z"/>
    </g>
    <path fill="url(#rx-surge)" d="M197 337 L358 137 L318 130 L404 108 L398 197 L384 159 L215 351 Z"/>
    <path fill="url(#rx-surge-hi)" d="M197 337 L358 137 L318 130 L404 108 L371 148 L206 344 Z"/>
    <path fill="#00F2FE" opacity="0.28" d="M232 166 Q237 193 264 198 Q237 203 232 230 Q227 203 200 198 Q227 193 232 166 Z"/>
    <path fill="#F8FAFC" d="M232 171 Q236 194 259 198 Q236 202 232 225 Q228 202 205 198 Q228 194 232 171 Z"/>
  </g>
</svg>`;
}

async function main() {
  if (!fs.existsSync(ICON_DIR)) {
    fs.mkdirSync(ICON_DIR, { recursive: true });
  }

  const logoSvg = buildIconSvg({ maskable: false });
  const maskableSvg = buildIconSvg({ maskable: true });

  fs.writeFileSync(path.join(ICON_DIR, 'logo.svg'), logoSvg, 'utf8');
  fs.writeFileSync(path.join(ICON_DIR, 'icon.svg'), logoSvg, 'utf8');
  fs.writeFileSync(path.join(ICON_DIR, 'favicon.svg'), logoSvg, 'utf8');
  fs.writeFileSync(path.join(ICON_DIR, 'logo-maskable.svg'), maskableSvg, 'utf8');

  const logoBuf = Buffer.from(logoSvg, 'utf8');
  const maskableBuf = Buffer.from(maskableSvg, 'utf8');

  await Promise.all([
    sharp(logoBuf).resize(192, 192).png().toFile(path.join(ICON_DIR, 'icon-192.png')),
    sharp(logoBuf).resize(512, 512).png().toFile(path.join(ICON_DIR, 'icon-512.png')),
    sharp(maskableBuf).resize(512, 512).png().toFile(path.join(ICON_DIR, 'icon-maskable-512.png')),
    sharp(maskableBuf).resize(180, 180).png().toFile(path.join(ICON_DIR, 'apple-touch-icon.png')),
    sharp(logoBuf).resize(32, 32).png().toFile(path.join(ICON_DIR, 'favicon-32.png')),
  ]);

  console.log('Successfully generated Reprix monogram SVGs and PNG icons.');
}

module.exports = { buildIconSvg, main };

if (require.main === module) {
  main().catch(err => {
    console.error(err);
    process.exit(1);
  });
}
