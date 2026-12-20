// ══ ANATOMY SVG ══════════════════════════════════════════════
// Anterior / posterior athletic-telemetry muscle map built from cubic Bézier <path> contours.
// Each view is 200×400 with the centre line at x=100. Paired muscles are drawn for the
// viewer's left side and mirrored (x → 200 − x); centre shapes are built from a left half.

const ANATOMY_EXTRA_NAMES = {
  serratus: 'Serratus Anterior',
  neck: 'Neck / Sternocleidomastoid',
  tibialis: 'Tibialis Anterior',
};

let _anatomySvgUid = 0;

function _anatomyEscape(val) {
  const s = val == null ? '' : String(val);
  if (typeof escapeHtml === 'function') return escapeHtml(s);
  return s.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

// Closed path symmetric about x=100: `start` and the last segment end lie on the centre line.
function anatomySymPath(start, segs) {
  const m = x => +(200 - x).toFixed(2);
  let d = `M${start[0]},${start[1]}` + segs.map(s => ` C${s[0]},${s[1]} ${s[2]},${s[3]} ${s[4]},${s[5]}`).join('');
  for (let i = segs.length - 1; i >= 0; i--) {
    const s = segs[i], prev = i ? segs[i - 1].slice(4, 6) : start;
    d += ` C${m(s[2])},${s[3]} ${m(s[0])},${s[1]} ${m(prev[0])},${prev[1]}`;
  }
  return d + ' Z';
}

// One sculpted six-pack block: outer edge at xo, linea alba edge at xi.
function anatomyAbBlock(xo, xi, y0, y1) {
  return `M${xi},${y0} C${xi - 2.8},${y0 - 1} ${xo + 2.2},${y0 - 0.5} ${xo},${y0 + 2} C${xo - 0.9},${y0 + 5} ${xo - 0.9},${y1 - 5} ${xo + 0.5},${y1 - 1.6} ` +
    `C${xo + 2.8},${y1 + 0.5} ${xi - 2.8},${y1 + 1} ${xi},${y1} C${xi + 0.45},${y1 - 3.8} ${xi + 0.45},${y0 + 3.8} ${xi},${y0} Z`;
}

const ANATOMY_SILHOUETTE = anatomySymPath([100, 5.5], [
  [89,5.5, 82.5,13, 82.2,25], [81.8,32.5, 83.2,39.5, 86.2,45.5], [88,49.5, 90.2,52.2, 91.2,54.8], [91.6,58.8, 91.2,62.8, 89.8,65.8],
  [83,69.5, 73,71.5, 63.5,74.2], [54.5,76.5, 47.2,84.5, 45.8,95.5], [45.2,103.5, 45.2,110.5, 46,117.5], [44.4,127.5, 43.2,139.5, 42.6,150],
  [40.2,160, 37.6,172.5, 38.4,185], [39,194, 40.4,200, 41.6,205.5], [38.4,214.5, 38.4,226.5, 41.4,236.5], [43.4,241.5, 48.6,242, 51.2,236.5],
  [53.4,230.5, 55,221.5, 53.2,211.5], [53.6,196, 56.2,180, 58,167.5], [59,159.5, 58.2,153.5, 58.2,149], [59.2,135, 61,117.5, 62,104],
  [63.2,112.5, 66,124.5, 68,138.5], [69.8,150, 72.5,158, 72.4,166.5], [72.2,176.5, 68.5,184.5, 66.2,194.5], [63.5,210.5, 63,232.5, 66,253],
  [68.2,268.5, 71.8,280.5, 72.8,292], [72.8,302, 68.6,310.5, 69.6,323.5], [70.8,340.5, 76.5,356.5, 79.5,372], [78.5,380, 71.8,386, 72.8,391.5],
  [74,395.5, 88,395.5, 93,392], [92,386, 92,378, 91,370.5], [91,355, 95.6,340, 95.8,324.5], [95.8,311.5, 93.2,300, 94.2,290],
  [96.4,265, 98.2,232, 99,214], [99.5,210, 100,207, 100,206],
]);

// [id, d, fibres[]] — left side, mirrored at render time.
const ANATOMY_FRONT = [
  ['neck', 'M90.5,51 C92.5,58 95.2,65.5 98.5,72.5 C96.8,73.2 95.2,73 94,71.8 C91.8,65 89.8,59 89,53.5 Z',
    ['M90.2,54.5 C92.2,61 94.8,67 97,71.5']],
  ['traps', 'M90.5,56.5 C86.5,64 77.5,69.5 65.5,73.5 C74.5,74.8 83.5,73.2 91,70.2 C91.2,65.5 91,61 90.5,56.5 Z',
    ['M88.8,61 C83.5,66.2 76.5,69.8 69.5,72.4', 'M89.8,65.5 C84.5,69.5 78.5,71.8 73,73']],
  ['chest', 'M98.5,77.5 C88.5,74.5 76.5,75.5 68.5,79.2 C66.8,83.8 65.8,88.8 65,93.5 C74,91.2 86,89.8 98.5,92.8 Z',
    ['M95.5,81.5 C86,81.2 76,83.8 67.5,88.5', 'M95.5,86.5 C86.5,86 76.5,87.5 67.2,91.2']],
  ['chest', 'M98.5,94.2 C86,91.2 74,92.8 64.8,95.8 C64.2,102.5 66,109 70.5,115.2 C76.8,122.5 88.5,125.8 98.5,121.2 Z',
    ['M96.2,99.5 C86,97.5 75.5,96.8 66.8,97.2', 'M96.2,107.5 C86,105.5 76,102.2 67.2,99.2', 'M94.8,115.5 C86,114.5 76.5,109.5 69.2,102.5']],
  ['front_delts', 'M67,75.8 C60.5,74.2 55.2,77 53.2,84.5 C51.8,94.5 52.8,105.5 55,115.5 C58.2,106.5 61.8,97.5 65,91.5 C66.2,86 67,81 67,75.8 Z',
    ['M63.5,78.8 C59.8,88 57.2,98.5 55.8,109.5', 'M60,78 C57,86.5 55.2,96.5 54.6,106']],
  ['side_delts', 'M54.8,76.5 C49.5,79.5 46,87.5 45.8,96.8 C45.8,105.5 48.2,113 53.6,118.5 C52.4,107.5 51.4,95.5 52.8,84.8 C53.4,81 54,78.5 54.8,76.5 Z',
    ['M50.8,82.5 C48.4,91 48.2,101.5 50.6,112', 'M52.5,85 C50.5,93.5 50.5,103 52,112.5']],
  ['triceps', 'M46.8,111.5 C44.5,121 43.4,132 43.5,143.5 C45.2,136.5 47.4,128.5 49.4,121.5 Z',
    ['M45.8,118 C44.8,125 44.5,132 44.8,138']],
  ['biceps', 'M55.8,112.5 C50.5,118.5 47.5,128 47.6,137.5 C47.8,144.5 50,149 53.2,150.5 C57.2,147.2 60,139.8 60.2,130 C60.2,122 58.8,116 55.8,112.5 Z',
    ['M55.2,116.5 C52.2,126.5 51.2,137.5 53,147.5', 'M57.6,120 C56.2,129 55.5,138 55.4,145']],
  ['forearms', 'M45.8,142.5 C40.8,150.5 38.2,162.5 38.2,175.5 C38.5,188 40,198 42.2,204.5 C45.2,191.5 47.5,177.5 50,164.5 C51,155.5 49.8,148 45.8,142.5 Z',
    ['M43.8,150 C41.2,165 40.8,181.5 42.4,198.5', 'M46.5,152 C44.8,164 43.8,176 43.8,188']],
  ['forearms', 'M52.2,151.5 C56.2,157.5 57.6,166.5 56.6,178.5 C55.4,190 54,199.5 52.2,205 C49,195 48,183.5 49.2,169.5 C50,161.5 51,155.5 52.2,151.5 Z',
    ['M53,159 C54,171.5 53.8,185.5 52.4,199.5']],
  ['lats', 'M62.5,105.5 C63.5,114.5 65.5,123.5 68,132.5 C69.8,125 69.8,116.5 67.2,107.8 Z',
    ['M65,111 C66.2,117.5 67.2,123.5 67.8,128.5']],
  ['serratus', 'M68,108.5 C71.2,108.5 74.2,110.2 76.4,113.2 C73.8,114.6 71.2,114.6 68.6,114.2 C72.2,115.2 75.2,117.2 77.2,120.8 C74.6,121.8 71.6,121.8 69.2,121.2 C72.6,122.4 75.6,124.4 77.2,127.8 C74.2,128.8 71.6,128.8 69.6,128.2 C69.1,121.2 68.6,114.2 68,108.5 Z'],
  ['obliques', 'M87.2,130.5 C86.5,149.5 86.5,168 89.2,187.5 C83,186.2 77,185.2 71,189.2 C71.2,178.5 72.5,168 72,157 C71.5,147 70.2,139 69.5,131.2 C72,129.8 74.2,130.8 76.8,128.8 C78.8,131.2 81.2,131.2 83.2,129.2 C84.8,131.2 86.2,131 87.2,130.5 Z',
    ['M74.5,137 C78,142.5 81.5,147.5 85.2,151.5', 'M73.2,150.5 C77,155.5 81.2,160.5 85.5,164.5', 'M73,164.5 C77,169.5 81.2,174 86.5,178']],
  ['abs', anatomyAbBlock(88.2, 98.7, 124.5, 138.2), ['M91,131.5 C93.5,131 96,131 97.6,131.5']],
  ['abs', anatomyAbBlock(87.2, 98.7, 141.2, 155.5), ['M90,148.5 C92.8,148 95.8,148 97.6,148.5']],
  ['abs', anatomyAbBlock(87.6, 98.7, 158.2, 172), ['M90.5,165 C93,164.6 95.8,164.6 97.6,165']],
  ['abs', 'M98.7,175 C95,174.2 91,174.8 89,176.8 C88.5,186 91.2,196 97,204.2 C98,205.2 98.7,205 98.7,204 C99.2,194.8 99.2,184 98.7,175 Z',
    ['M93,182 C93.8,189 95.5,195.5 97.5,200.5']],
  ['abductors', 'M66.8,190 C65.4,197.5 65.4,205.5 67.6,213 C70.4,206.5 72.5,199.5 74.6,192.2 C72,190.5 69.2,190 66.8,190 Z',
    ['M69.2,194 C68.4,199.5 68.4,204.5 68.8,208.5']],
  ['quads', 'M68.8,206.5 C64,225.5 63.8,250 66.6,268.5 C68.8,278.5 72,284.5 76,288.5 C76,270 77,250 77,232 C77,220 74.4,211 68.8,206.5 Z',
    ['M71.2,215 C69,240 69.8,262 74,283.5', 'M68.2,226 C66.8,244 67.8,261 71.2,276']],
  ['quads', 'M84,199.5 C78,212 76,232 77,252 C78,268 80,280 83,288.5 C87,280.5 90,266.5 90,250 C90,230 88,211.5 84,199.5 Z',
    ['M84,206.5 C81.5,230 81.5,258 83.4,283.5', 'M86.5,214 C85.8,234 85.8,256 85.2,275']],
  ['quads', 'M90.6,249.5 C94.4,256 96.4,266 95.4,276.5 C94.2,284.5 90,290.5 85.4,292.2 C83.4,284 84,274 86,266 C87.2,259.5 88.8,254 90.6,249.5 Z',
    ['M91.4,257 C91.6,267.5 89.8,280 87,289.2', 'M93.5,263 C93.5,271 91.8,280 89.2,286.5']],
  ['adductors', 'M98.6,211.5 C94.4,213.8 91.4,222 90.8,235 C90.4,244 90.4,250 91,255.5 C94.2,246.5 97.2,236.5 98.6,226 Z',
    ['M96.5,218 C94.5,230 93.4,242 92.4,251.5']],
  ['tibialis', 'M80,301 C77.8,318 79,340 84,366.5 C86.6,350 86.6,330 85.5,312 C84.5,306 82.5,302 80,301 Z',
    ['M82.4,308 C81.5,324 82.2,342 84,358']],
  ['calves', 'M94.2,298 C97.2,310 97.2,322.5 95.2,334.5 C93.2,344.5 91.2,350.5 89,354.5 C88,342 88,326 89,312 C90.2,305 92.2,300 94.2,298 Z',
    ['M92.6,305 C91.6,320 91.6,336 90.4,349']],
  ['calves', 'M72,302 C68.8,312 68.8,326.5 71,340.5 C73.2,334 75.2,322 76.6,312 C75.6,307 74,304 72,302 Z',
    ['M72.6,308 C71.6,318 71.8,328 72.5,335']],
];

const ANATOMY_FRONT_DETAIL = [
  'M86,40 C89,46 94,50 100,51',
  'M97.2,73.5 C88,71.2 77.5,72.2 67.2,75.5',
  'M80,286 C77,291 78,298 83,300.5 C88,299.5 89.5,292 86.5,287 C84.5,285 82,285 80,286 Z',
  'M73,195 C80,220 88,250 94,284',
  'M44.5,148 C46.8,150.2 49.8,151 52.8,150',
  'M42.5,204.5 C45.8,205.8 49.2,205.8 52,204.5',
  'M79,374 C82.5,377 86.5,377 90.5,374',
];

const ANATOMY_BACK = [
  ['rear_delts', 'M65.8,75.8 C59.8,77 55.8,82.2 55.8,90.2 C56.8,98.2 58.8,106.2 60,112.5 C63,102.5 66,94.2 70.2,88 C69,83.8 67.8,79.8 65.8,75.8 Z',
    ['M64,79.8 C62,89.5 61,99.5 60.4,108', 'M66.8,82.5 C65,89.5 63.5,96.5 62.2,102.5']],
  ['side_delts', 'M57.6,76 C50.5,79 46,87.5 45.8,96.8 C45.8,105.5 48.2,113 53.6,118.5 C54.8,107.8 54.8,95.8 56.6,85.8 C57,81.8 57.3,78.8 57.6,76 Z',
    ['M50.8,83 C48.6,91.5 48.6,101.5 50.8,112']],
  ['mid_back', 'M86,93.8 C80,91.8 72,91.8 66.8,96 C64.8,104 66.8,112.2 72,118.2 C78,116.2 84,112 88,106 C88,101.8 87,97.8 86,93.8 Z',
    ['M69.5,103.8 C75.8,103.8 82,103.2 86.2,99.8', 'M69.8,111.8 C75,111.8 80.2,109.8 85.2,105.8']],
  ['mid_back', 'M68,116 C65.8,120 65.8,124.2 68,128.2 C73,124.2 78,121 82.2,118.5 C78,118 73,117 68,116 Z',
    ['M69.2,122.2 C73,121.2 76.5,119.8 79.8,118.8']],
  ['mid_back', 'M92,100 C88,106 86,112.2 86,118.2 C90,116.2 93.2,112 95.8,108 C94.8,105 93.5,102 92,100 Z',
    ['M88.5,113.5 C90.8,111.2 92.8,108.8 94.2,106.5']],
  ['lats', 'M70,120 C65.5,132 65.5,148 69.8,160.2 C74,170.2 81,176.2 90,180.2 C89,166.2 89,152 91,140 C89,130 86,124 82,120 C78,120.5 74,120.5 70,120 Z',
    ['M72,124.8 C78,137 84,150 89.5,161', 'M69.2,133 C75,148 81,163 88.5,176', 'M67.2,145 C70.5,156 76,166 84,174']],
  ['lower_back', 'M98.5,138 C95,140 92.4,148 91.8,160 C91.4,172 92,186 94,196.2 C96,198.2 98,198.2 98.5,197 Z',
    ['M95.5,145.5 C94.6,160 94.6,176 96,192.5', 'M97.2,149 C96.8,162 96.8,176 97.4,190']],
  ['obliques', 'M68,160 C66,170 67,180 69,188.2 C76,185 83,183 90,183 C82,179 75,171 70,160 Z'],
  ['triceps', 'M53.8,112 C48.5,116 45.4,124 44.4,134 C44.4,140.2 45.8,144.5 48,147 C50,140.2 51.2,134 52.2,128 C53.2,122 53.8,117 53.8,112 Z',
    ['M49.2,119.5 C47,128 47,136 48.2,142.5']],
  ['triceps', 'M57,112 C60.2,120 61,130.5 60,140.5 C59,145.5 57,148.5 54,149.8 C53,142 53,134 53,128 C54,122 55,116 57,112 Z',
    ['M57,117.5 C58.2,128 58,136.5 56,144.5']],
  ['forearms', 'M45.8,142 C40.8,152 38.2,166 38.2,180 C38.5,192 40,200 42.2,205.5 C46,193.5 49,179.5 50.2,165.5 C51,155.5 49.8,147.8 45.8,142 Z',
    ['M43.8,151.5 C41.4,166 41,182 42.4,199']],
  ['forearms', 'M52.2,150 C56.2,158 57.6,168 56.6,180 C55.6,192 54,200 52.2,205.5 C49.5,195.5 49.5,182 50.8,170 C51,160 51.2,154 52.2,150 Z',
    ['M53.5,159.5 C54.4,172 54.4,186 53,199.5']],
  ['abductors', 'M69,186 C65.8,192 65.8,198.2 67,204.2 C74,198 82,193 91.2,190 C84,187 76,186 69,186 Z',
    ['M72,191 C77.5,189.8 82.8,189 87.5,189.2']],
  ['glutes', 'M98.5,192 C90,189 79.8,193 71.8,201 C66.6,210 66.6,222.2 71.8,232.2 C80,240.2 92,241.2 98.5,237.2 Z',
    ['M96,198 C88,204 80,212 73.8,222', 'M96.5,212 C89,218 82,226 76,231.5', 'M96.2,224 C90,229.5 84.5,234 79.8,236.2']],
  ['hamstrings', 'M73.8,241 C68.2,254 68.2,272 72.8,290.2 C77,288.2 80,286 82,282 C83,266 83,252 82,242.5 C79.5,240.5 76.5,240.5 73.8,241 Z',
    ['M76.8,247 C74.8,262 74.8,276 76.4,287.2', 'M73.8,253 C72.5,265 72.8,276 74.2,285.5']],
  ['hamstrings', 'M84,242.5 C84,256 84,270 85,284.2 C88,288.2 92,288.2 95.2,286.2 C97.2,272 97.2,256 95.2,242 C92,240 88,240.5 84,242.5 Z',
    ['M89.5,247 C90.6,262 90.6,274 90,284.5', 'M92.8,251 C93.8,263 93.8,274 93,283']],
  ['adductors', 'M98.5,239 C96.4,248 96.2,256 96.4,264.5 C98,256 99,248 99,240 Z'],
  ['calves', 'M73.8,300 C69.8,310 69.8,324 72.8,336.2 C76,342.2 80,346.2 84,346.2 C84,334 84,318 83,304 C80,300.5 77,299.5 73.8,300 Z',
    ['M78.4,306 C76.8,318 76.8,330 79,342.5']],
  ['calves', 'M86,302 C86,318 86,334 87,350.2 C91,348.2 94.2,342 95.4,334 C97.2,322 96.2,310 93.2,302 C91,300 88,300 86,302 Z',
    ['M90.6,306 C91.6,320 91.6,334 90.5,346.5']],
  ['calves', 'M74,340 C75.5,350 78.5,360 82.5,368.5 C83.5,362.5 84.5,356 85.5,350 C81,349 77,345 74,340 Z',
    ['M77.5,346.5 C79,353 80.8,359 82.5,363.5']],
];

const ANATOMY_BACK_DETAIL = [
  'M86,36.5 C91,41 95.5,43 100,43.5',
  'M68.5,89.5 C75,90.5 81,91.5 86.5,93.2',
  'M44.5,148 C46.8,151 49.8,152 52.8,151',
  'M75.5,294 C80,297.2 86.5,297.2 91.5,294',
  'M85.2,352 C85.2,360 85.6,367 86,374',
  'M88.2,353 C88.2,361 88,368 87.8,374',
];

function anatomyViewSvg(view, primary, secondary, offsetX, uid = '') {
  const pri = Array.isArray(primary) ? primary : [];
  const sec = Array.isArray(secondary) ? secondary : [];
  const names = { ...(typeof MUSCLE_NAMES !== 'undefined' ? MUSCLE_NAMES : {}), ...ANATOMY_EXTRA_NAMES };
  const state = id => (pri.includes(id) ? 'primary' : sec.includes(id) ? 'secondary' : '');
  const prefix = uid ? `anat-${uid}` : '';
  const bodyFill = prefix ? `url(#${prefix}-body)` : 'var(--card2)';
  const muscleFill = st => {
    if (st === 'primary') return prefix ? `url(#${prefix}-primary)` : 'var(--accent)';
    if (st === 'secondary') return prefix ? `url(#${prefix}-secondary)` : 'var(--accent2)';
    return prefix ? `url(#${prefix}-muscle)` : 'var(--border)';
  };
  const halo = ([id, d]) => (state(id) === 'primary'
    ? `<path class="fg-muscle-halo" d="${d}" pointer-events="none"/>`
    : '');
  const muscle = ([id, d, fibres = []]) => {
    const st = state(id);
    const label = _anatomyEscape(names[id] || id);
    const safeId = _anatomyEscape(id);
    const fiberCls = st === 'primary' ? 'fg-fiber fg-fiber-on' : st === 'secondary' ? 'fg-fiber fg-fiber-secondary' : 'fg-fiber';
    const spec = st === 'primary' && fibres.length
      ? `<path class="fg-muscle-spec" d="${fibres[0]}" pointer-events="none"/>`
      : '';
    return `<path class="fg-muscle${st ? ` fg-${st}` : ''}" data-muscle="${safeId}" fill="${muscleFill(st)}" d="${d}"><title>${label}</title></path>` +
      fibres.map(f => `<path class="${fiberCls}" d="${f}" pointer-events="none"/>`).join('') + spec;
  };
  const group = view === 'front' ? ANATOMY_FRONT : ANATOMY_BACK;
  const details = view === 'front' ? ANATOMY_FRONT_DETAIL : ANATOMY_BACK_DETAIL;
  const sideHalo = group.map(halo).join('');
  const side = group.map(muscle).join('') +
    details.map(d => `<path class="fg-detail" d="${d}" pointer-events="none"/>`).join('');

  let centreHalo = '';
  let centre;
  if (view === 'front') {
    centre = '<path class="fg-detail" d="M100,76 C100,92 100,108 100,122" pointer-events="none"/>' +
      '<path class="fg-detail" d="M100,172 C98.8,172 98.4,173.6 100,174.6 C101.6,173.6 101.2,172 100,172 Z" pointer-events="none"/>';
  } else {
    const traps = ['traps', anatomySymPath([100, 44], [
      [96,46, 93,50, 91.5,56], [87.5,64, 77.5,70, 65.5,74.8], [73.5,79, 83.5,84.5, 87.8,92.5], [91.8,104.5, 96,120.5, 100,136.5],
    ]), [
      'M95,52 C91,62 82,70 70,75', 'M98,84 C93,88 90,92 88,96', 'M99,112 C97,104 93,98 90,94',
      'M105,52 C109,62 118,70 130,75', 'M102,84 C107,88 110,92 112,96', 'M101,112 C103,104 107,98 110,94',
    ]];
    centreHalo = halo(traps);
    centre = muscle(traps) +
      '<path class="fg-detail" d="M100,48 C100,56 100,66 100,74" pointer-events="none"/>' +
      '<path class="fg-detail" d="M100,138 C100,160 100,180 100,196" pointer-events="none"/>';
  }

  const headShade = view === 'front'
    ? '<path d="M90.5,51.5 C94,55.5 106,55.5 109.5,51.5 C109.5,56.5 105.5,60 100,60 C94.5,60 90.5,56.5 90.5,51.5 Z" fill="#000000" opacity="0.16"/>'
    : '<path d="M85.5,36.5 C91,42 109,42 114.5,36.5 C113.5,44 108,49 100,49 C92,49 86.5,44 85.5,36.5 Z" fill="#000000" opacity="0.14"/>';

  const stageBackdrop = prefix
    ? `<ellipse class="fg-aura" cx="100" cy="182" rx="74" ry="152" fill="url(#${prefix}-aura)" pointer-events="none"/>` +
      `<ellipse class="fg-shadow" cx="100" cy="395.5" rx="44" ry="5" fill="url(#${prefix}-shadow)" pointer-events="none"/>`
    : '';

  const depthLayer = prefix
    ? `<g class="fg-body-shade" clip-path="url(#${prefix}-clip)" pointer-events="none">` +
      `<rect x="34" y="4" width="132" height="394" fill="url(#${prefix}-cyl)"/>` +
      `<rect x="34" y="4" width="132" height="394" fill="url(#${prefix}-vlight)"/>` +
      `<ellipse cx="100" cy="14" rx="11" ry="5.5" fill="#ffffff" opacity="0.09"/>${headShade}</g>`
    : '';

  const haloLayer = (sideHalo || centreHalo)
    ? `<g pointer-events="none">${sideHalo ? `<g>${sideHalo}</g><g transform="matrix(-1 0 0 1 200 0)">${sideHalo}</g>` : ''}${centreHalo}</g>`
    : '';

  return `<g transform="translate(${offsetX},0)">
    ${stageBackdrop}
    <path class="fg-axis" d="M100,10 L100,395 M54,395.5 L146,395.5" pointer-events="none"/>
    <path class="fg-body" fill="${bodyFill}" d="${ANATOMY_SILHOUETTE}"/>
    ${depthLayer}
    <path class="fg-body-outline" fill="none" d="${ANATOMY_SILHOUETTE}" pointer-events="none"/>
    ${haloLayer}
    <g>${side}</g><g transform="matrix(-1 0 0 1 200 0)">${side}</g>${centre}
    <rect class="fg-view-pill" x="56" y="401" width="88" height="15" rx="7.5"/>
    <text x="100" y="411.5" text-anchor="middle" class="fg-view-label">${view === 'front' ? 'ANTERIOR' : 'POSTERIOR'}</text></g>`;
}

function anatomyMapSvg(primary, secondary) {
  const pri = Array.isArray(primary) ? primary : [];
  const sec = Array.isArray(secondary) ? secondary : [];
  const names = { ...(typeof MUSCLE_NAMES !== 'undefined' ? MUSCLE_NAMES : {}), ...ANATOMY_EXTRA_NAMES };
  const uid = ++_anatomySvgUid;
  const p = `anat-${uid}`;
  const priList = pri.map(m => names[m] || m).join(', ');
  const secList = sec.map(m => names[m] || m).join(', ');
  const aria = priList
    ? `Muscle map: primary ${priList}${secList ? `; secondary ${secList}` : ''}`
    : `Muscle map${secList ? `: secondary ${secList}` : ''}`;

  return `<svg class="fg-svg" viewBox="0 0 420 420" role="img" aria-label="${_anatomyEscape(aria)}">
    <defs>
      <radialGradient id="${p}-aura" cx="50%" cy="42%" r="54%">
        <stop offset="0%" style="stop-color:var(--accent-glow)" stop-opacity="0.52"/>
        <stop offset="52%" style="stop-color:var(--accent-dim)" stop-opacity="0.18"/>
        <stop offset="100%" style="stop-color:var(--accent-dim)" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="${p}-shadow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" style="stop-color:var(--accent-glow)" stop-opacity="0.30"/>
        <stop offset="58%" style="stop-color:var(--border2)" stop-opacity="0.14"/>
        <stop offset="100%" style="stop-color:var(--border2)" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="${p}-body" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" style="stop-color:var(--card)"/>
        <stop offset="50%" style="stop-color:var(--card2)"/>
        <stop offset="100%" style="stop-color:var(--card)"/>
      </linearGradient>
      <linearGradient id="${p}-cyl" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#000000" stop-opacity="0.24"/>
        <stop offset="20%" stop-color="#000000" stop-opacity="0.06"/>
        <stop offset="44%" stop-color="#ffffff" stop-opacity="0.07"/>
        <stop offset="50%" stop-color="#ffffff" stop-opacity="0.11"/>
        <stop offset="56%" stop-color="#ffffff" stop-opacity="0.07"/>
        <stop offset="80%" stop-color="#000000" stop-opacity="0.06"/>
        <stop offset="100%" stop-color="#000000" stop-opacity="0.24"/>
      </linearGradient>
      <linearGradient id="${p}-vlight" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.10"/>
        <stop offset="36%" stop-color="#ffffff" stop-opacity="0.02"/>
        <stop offset="76%" stop-color="#000000" stop-opacity="0.06"/>
        <stop offset="100%" stop-color="#000000" stop-opacity="0.17"/>
      </linearGradient>
      <linearGradient id="${p}-muscle" x1="0.15" y1="0" x2="0.85" y2="1">
        <stop offset="0%" style="stop-color:var(--border2)" stop-opacity="0.96"/>
        <stop offset="54%" style="stop-color:var(--border)" stop-opacity="0.92"/>
        <stop offset="100%" style="stop-color:var(--card2)" stop-opacity="0.95"/>
      </linearGradient>
      <linearGradient id="${p}-primary" x1="0.1" y1="0" x2="0.9" y2="1">
        <stop offset="0%" style="stop-color:var(--accent)" stop-opacity="1"/>
        <stop offset="64%" style="stop-color:var(--accent)" stop-opacity="0.94"/>
        <stop offset="100%" style="stop-color:var(--accent2)" stop-opacity="0.86"/>
      </linearGradient>
      <linearGradient id="${p}-secondary" x1="0.1" y1="0" x2="0.9" y2="1">
        <stop offset="0%" style="stop-color:var(--accent2)" stop-opacity="0.88"/>
        <stop offset="58%" style="stop-color:var(--accent2)" stop-opacity="0.72"/>
        <stop offset="100%" style="stop-color:var(--accent2)" stop-opacity="0.50"/>
      </linearGradient>
      <clipPath id="${p}-clip"><path d="${ANATOMY_SILHOUETTE}"/></clipPath>
    </defs>
    <path class="fg-axis" d="M210,24 L210,392" pointer-events="none"/>
    ${anatomyViewSvg('front', pri, sec, 0, uid)}${anatomyViewSvg('back', pri, sec, 220, uid)}</svg>`;
}
