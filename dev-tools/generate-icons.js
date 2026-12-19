const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const ICON_DIR = path.join(__dirname, '../icons');

function buildIconSvg({ maskable }) {
  const bgRect = maskable
    ? `<rect width="512" height="512" fill="#0b0d13"/>`
    : `<rect width="512" height="512" rx="112" fill="#0b0d13"/>`;
  const innerTransform = maskable
    ? ` transform="translate(256 256) scale(0.72) translate(-256 -256)"`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="rx-glow" cx="76%" cy="22%" r="62%">
      <stop offset="0%" stop-color="#6366f1" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="#0b0d13" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="rx-volt" x1="128" y1="108" x2="384" y2="404" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#6366f1"/>
      <stop offset="100%" stop-color="#818cf8"/>
    </linearGradient>
    <linearGradient id="rx-edge" x1="256" y1="280" x2="378" y2="400" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#06b6d4"/>
      <stop offset="100%" stop-color="#818cf8"/>
    </linearGradient>
  </defs>
  ${bgRect}
  <rect width="512" height="512"${maskable ? '' : ' rx="112"'} fill="url(#rx-glow)"/>
  <g${innerTransform}>
    <path fill="url(#rx-volt)" fill-rule="evenodd" d="M140 112 H278 A84 84 0 0 1 278 280 L378 400 H300 L216 284 H204 V400 H140 Z M204 166 H274 A30 30 0 0 1 274 226 H204 Z"/>
    <path fill="url(#rx-edge)" opacity="0.9" d="M278 280 L378 400 H352 L256 280 Z"/>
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

main().catch(err => {
  console.error(err);
  process.exit(1);
});
