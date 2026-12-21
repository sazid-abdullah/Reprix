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
  return `M${xi},${y0} C${xi - 2.8},${y0 - 0.9} ${xo + 2.2},${y0 - 0.5} ${xo},${y0 + 1.9} C${xo - 0.9},${y0 + 4.8} ${xo - 0.9},${y1 - 4.8} ${xo + 0.5},${y1 - 1.5} ` +
    `C${xo + 2.8},${y1 + 0.5} ${xi - 2.8},${y1 + 0.9} ${xi},${y1} C${xi + 0.45},${y1 - 3.6} ${xi + 0.45},${y0 + 3.6} ${xi},${y0} Z`;
}

// Refined athletic anterior silhouette: cranium, subtle ears, sculpted jaw/neck, V-taper torso,
// tapered arms with natural hands & thumbs, anatomical quad/knee/calf/ankle/foot contours.
const ANATOMY_SILHOUETTE = anatomySymPath([100, 5], [
  // Cranium dome & temple
  [90.2,5, 84.4,11.2, 84.2,21.5],
  // Subtle ear helix & lobe contour
  [82.6,22.4, 81.2,25.2, 81.6,29.5],
  [81.9,32.8, 83.0,34.8, 84.4,35.4],
  // Zygomatic cheek -> athletic jaw angle -> submental neck transition
  [84.6,39.8, 86.2,44.4, 88.6,48.0],
  [90.0,50.2, 90.8,52.6, 90.8,55.5],
  // Neck column flaring cleanly into athletic trapezius slope & acromion
  [90.8,58.5, 88.4,63.2, 83.2,67.4],
  [77.2,71.2, 70.6,72.6, 63.6,74.4],
  // Deltoid cap -> insertion notch -> biceps/triceps lateral sweep
  [54.2,76.8, 46.4,84.4, 44.8,94.6],
  [44.2,102.2, 44.8,109.2, 46.2,115.6],
  [44.4,125.5, 43.4,136.8, 42.8,147.5],
  // Brachioradialis forearm flare -> slender wrist
  [39.8,157.5, 37.8,169.8, 38.6,182.8],
  [39.2,191.5, 40.2,197.8, 41.0,203.0],
  // Sculpted hand: outer palm -> pinky/ring/middle/index fingertips -> distinct thumb
  [38.4,210.5, 37.4,220.2, 39.2,231.0],
  [40.6,238.2, 44.0,242.0, 47.0,240.6],
  [48.8,239.6, 49.6,234.5, 49.6,228.5],
  [51.4,227.6, 54.4,225.0, 55.0,220.6],
  [55.4,216.8, 53.2,211.8, 51.0,206.8],
  [50.6,204.8, 50.6,203.6, 50.8,202.2],
  // Inner forearm flexor -> elbow crease -> inner upper arm -> axilla
  [53.4,191.0, 55.6,177.2, 56.8,164.5],
  [57.4,157.2, 56.8,151.8, 57.2,147.2],
  [58.8,134.8, 60.6,118.8, 61.8,105.0],
  // Torso V-taper: lat wing -> ribcage -> waist -> iliac crest -> greater trochanter
  [62.8,113.5, 65.2,124.8, 67.4,138.0],
  [69.4,149.2, 71.4,156.5, 71.2,165.0],
  [71.0,174.5, 68.4,183.5, 65.8,194.2],
  // Outer thigh (vastus lateralis) -> lateral femoral condyle -> knee pinch
  [62.6,210.5, 62.2,233.0, 65.4,254.0],
  [67.8,269.2, 71.0,280.2, 72.2,291.5],
  // Lateral calf (gastroc/peroneus) -> slender ankle -> lateral malleolus
  [72.2,300.5, 68.2,310.0, 69.0,323.0],
  [70.2,340.0, 75.8,356.2, 78.8,370.5],
  [79.6,374.5, 78.6,378.0, 77.2,380.6],
  // Realistic forefoot & slightly turned-out toes -> medial arch -> medial malleolus
  [74.2,384.6, 71.0,388.5, 72.2,392.4],
  [73.8,395.6, 86.2,396.2, 92.2,392.8],
  [93.6,389.5, 92.4,381.2, 91.2,373.2],
  [90.4,369.5, 90.6,365.5, 91.2,360.5],
  // Inner calf (medial gastroc) -> inner knee -> vastus medialis teardrop -> inner thigh
  [92.0,347.5, 96.0,335.0, 96.0,321.5],
  [96.0,309.5, 93.2,299.5, 94.0,289.5],
  [95.6,277.5, 96.8,264.5, 96.8,252.0],
  [97.4,234.5, 98.4,218.5, 99.2,211.0],
  [99.6,208.5, 100,207.2, 100,206.5],
]);

// Tailored posterior silhouette: occipital skull taper into nape & realistic planted heels.
const ANATOMY_SILHOUETTE_BACK = anatomySymPath([100, 5], [
  // Cranium dome & temple
  [90.0,5, 84.0,11.2, 83.8,21.5],
  // Subtle ear helix & lobe contour
  [82.2,22.4, 80.8,25.2, 81.2,29.5],
  [81.5,32.8, 82.8,34.8, 84.4,35.4],
  // Occipital base tapering cleanly into posterior cervical neck
  [85.8,39.8, 88.2,43.8, 90.4,47.8],
  [91.0,50.5, 91.0,53.2, 90.8,56.0],
  [90.8,58.5, 88.4,63.2, 83.2,67.4],
  [77.2,71.2, 70.6,72.6, 63.6,74.4],
  [54.2,76.8, 46.4,84.4, 44.8,94.6],
  [44.2,102.2, 44.8,109.2, 46.2,115.6],
  [44.4,125.5, 43.4,136.8, 42.8,147.5],
  [39.8,157.5, 37.8,169.8, 38.6,182.8],
  [39.2,191.5, 40.2,197.8, 41.0,203.0],
  // Posterior hand contour (outer edge -> knuckles -> thumb)
  [38.4,210.5, 37.4,220.2, 39.2,231.0],
  [40.6,238.2, 44.0,242.0, 47.0,240.6],
  [48.8,239.6, 49.6,234.5, 49.6,228.5],
  [51.4,227.6, 54.4,225.0, 55.0,220.6],
  [55.4,216.8, 53.2,211.8, 51.0,206.8],
  [50.6,204.8, 50.6,203.6, 50.8,202.2],
  [53.4,191.0, 55.6,177.2, 56.8,164.5],
  [57.4,157.2, 56.8,151.8, 57.2,147.2],
  [58.8,134.8, 60.6,118.8, 61.8,105.0],
  [62.8,113.5, 65.2,124.8, 67.4,138.0],
  [69.4,149.2, 71.4,156.5, 71.2,165.0],
  [71.0,174.5, 68.4,183.5, 65.8,194.2],
  [62.6,210.5, 62.2,233.0, 65.4,254.0],
  [67.8,269.2, 71.0,280.2, 72.2,291.5],
  [72.2,300.5, 68.2,310.0, 69.0,323.0],
  [70.2,340.0, 75.8,356.2, 78.8,370.5],
  // Posterior calcaneus / planted heel profile
  [79.6,374.5, 78.0,380.2, 76.2,386.2],
  [74.8,390.6, 75.4,394.6, 79.4,395.2],
  [83.8,395.8, 89.2,395.4, 91.4,392.4],
  [92.8,389.2, 92.2,381.0, 91.2,373.2],
  [90.4,369.5, 90.6,365.5, 91.2,360.5],
  [92.0,347.5, 96.0,335.0, 96.0,321.5],
  [96.0,309.5, 93.2,299.5, 94.0,289.5],
  [95.6,277.5, 96.8,264.5, 96.8,252.0],
  [97.4,234.5, 98.4,218.5, 99.2,211.0],
  [99.6,208.5, 100,207.2, 100,206.5],
]);

// [id, d, fibres[]] — left side, mirrored at render time.
const ANATOMY_FRONT = [
  ['neck', 'M91.4,51.2 C93.2,58.2 95.8,65.8 98.8,72.8 C97.2,73.5 95.4,73.3 94.0,72.0 C92.2,65.2 91.2,59.0 91.0,53.6 Z',
    ['M91.6,54.8 C93.2,61.2 95.4,67.2 97.2,71.6']],
  ['traps', 'M90.4,59.8 C87.4,66.2 78.6,71.2 66.8,74.2 C74.8,75.0 83.4,73.6 90.8,70.6 C91.0,66.6 90.8,63.0 90.4,59.8 Z',
    ['M88.8,63.4 C83.8,67.8 77.0,70.8 70.2,72.8', 'M89.6,66.8 C84.6,70.4 78.8,72.2 73.4,73.2']],
  // Upper clavicular pectoralis major
  ['chest', 'M98.8,77.2 C88.8,74.6 76.8,75.6 68.8,79.2 C67.0,83.8 66.0,88.6 65.2,93.2 C74.2,91.0 86.2,89.8 98.8,92.5 Z',
    ['M96.0,81.4 C86.4,81.0 76.4,83.6 67.8,88.2', 'M96.0,86.4 C86.8,85.8 76.8,87.2 67.4,91.0']],
  // Lower sternocostal pectoralis major
  ['chest', 'M98.8,94.0 C86.2,91.2 74.2,92.6 65.0,95.4 C64.2,102.2 66.0,109.0 70.6,115.4 C76.8,122.4 88.6,125.4 98.8,121.0 Z',
    ['M96.4,99.2 C86.2,97.2 75.8,96.6 67.0,97.0', 'M96.4,107.2 C86.2,105.2 76.2,102.0 67.4,99.0', 'M95.0,115.2 C86.2,114.2 76.8,109.2 69.4,102.4']],
  ['front_delts', 'M67.2,75.8 C60.6,74.4 55.2,77.2 53.0,84.8 C51.5,94.8 52.4,105.6 54.8,115.2 C58.0,106.4 61.6,97.4 64.8,91.2 C66.2,85.8 67.0,80.8 67.2,75.8 Z',
    ['M63.6,78.8 C59.8,88.0 57.0,98.4 55.6,109.2', 'M60.0,78.0 C56.8,86.4 55.0,96.2 54.4,105.8']],
  ['side_delts', 'M56.2,77.6 C50.4,80.6 46.2,87.8 45.6,96.6 C45.4,105.0 47.8,112.4 53.2,118.0 C52.0,107.2 51.2,95.4 52.6,85.2 C53.4,81.6 54.6,79.2 56.2,77.6 Z',
    ['M51.0,83.2 C48.4,91.2 48.0,101.4 50.4,111.6', 'M52.6,85.4 C50.4,93.6 50.2,102.8 51.6,112.0']],
  ['triceps', 'M46.6,112.0 C44.2,121.2 43.2,132.2 43.4,143.2 C45.2,136.4 47.2,128.6 49.0,121.6 Z',
    ['M45.6,118.2 C44.6,125.0 44.4,132.0 44.6,138.0']],
  // Biceps brachii sculpted belly
  ['biceps', 'M55.6,112.8 C50.4,118.8 47.4,128.0 47.4,137.4 C47.6,144.2 49.8,148.6 53.0,149.8 C57.0,146.5 59.6,139.2 59.8,129.8 C59.8,122.0 58.4,116.2 55.6,112.8 Z',
    ['M55.0,116.8 C52.0,126.4 51.0,137.2 52.8,147.0', 'M57.4,120.2 C56.0,129.0 55.4,137.8 55.2,144.6']],
  // Forearm brachioradialis & flexor compartments
  ['forearms', 'M45.4,142.4 C40.4,150.6 38.6,162.8 38.8,175.8 C39.2,188.0 40.4,197.0 42.2,202.4 C45.2,190.2 47.6,176.6 49.8,163.8 C50.6,155.0 49.4,147.6 45.4,142.4 Z',
    ['M43.6,150.2 C41.2,164.8 40.8,180.8 42.4,196.8', 'M46.2,152.2 C44.6,163.8 43.8,175.6 43.8,187.2']],
  ['forearms', 'M52.0,150.8 C55.6,156.8 56.6,166.0 55.4,177.8 C54.2,189.0 52.6,197.4 50.6,202.4 C48.2,193.2 47.8,181.8 49.0,168.6 C49.8,160.6 50.8,154.8 52.0,150.8 Z',
    ['M52.8,158.6 C53.8,170.8 53.4,184.2 51.8,197.2']],
  ['lats', 'M62.4,106.5 C63.2,115.2 65.0,124.0 67.4,132.8 C69.4,125.4 69.6,117.0 67.0,108.4 Z',
    ['M64.8,111.5 C66.0,118.0 67.0,123.8 67.6,128.8']],
  // Serratus anterior sawtooth digitations
  ['serratus', 'M67.8,108.8 C71.0,108.8 74.0,110.4 76.2,113.4 C73.6,114.8 71.0,114.8 68.4,114.4 C72.0,115.4 75.0,117.4 77.0,120.8 C74.4,121.8 71.4,121.8 69.0,121.2 C72.4,122.4 75.4,124.4 77.0,127.8 C74.0,128.8 71.4,128.8 69.4,128.2 C68.9,121.2 68.4,114.4 67.8,108.8 Z',
    ['M69.6,111.6 C71.8,112.0 73.6,112.8 75.0,113.6', 'M70.0,118.4 C72.2,118.8 74.2,119.6 75.8,120.6', 'M70.4,125.2 C72.6,125.6 74.4,126.4 75.8,127.4']],
  ['obliques', 'M87.4,130.6 C86.6,149.2 86.6,167.8 89.2,187.0 C83.2,185.8 77.2,184.8 70.6,188.6 C70.8,178.2 72.0,167.8 71.6,157.0 C71.0,147.0 69.6,139.0 69.0,131.4 C71.6,130.0 74.0,131.0 76.6,129.0 C78.6,131.4 81.0,131.4 83.2,129.4 C84.8,131.4 86.2,131.2 87.4,130.6 Z',
    ['M74.0,137.0 C77.6,142.4 81.2,147.4 85.2,151.4', 'M72.8,150.4 C76.6,155.4 81.0,160.4 85.4,164.4', 'M72.6,164.4 C76.6,169.4 81.0,174.0 86.4,178.0']],
  // Rectus abdominis (4 tiers)
  ['abs', anatomyAbBlock(88.4, 98.8, 124.5, 138.0), ['M91.0,131.4 C93.6,130.9 96.0,130.9 97.6,131.4']],
  ['abs', anatomyAbBlock(87.4, 98.8, 141.0, 155.2), ['M90.0,148.2 C92.8,147.8 95.8,147.8 97.6,148.2']],
  ['abs', anatomyAbBlock(87.8, 98.8, 158.0, 171.6), ['M90.5,164.8 C93.0,164.4 95.8,164.4 97.6,164.8']],
  ['abs', 'M98.8,174.6 C95.2,173.8 91.2,174.4 89.2,176.5 C88.6,185.8 91.4,195.8 97.2,204.0 C98.1,205.0 98.8,204.8 98.8,203.8 C99.2,194.6 99.2,183.8 98.8,174.6 Z',
    ['M93.0,181.8 C93.8,188.8 95.6,195.4 97.5,200.4']],
  ['abductors', 'M66.2,190.2 C64.6,197.8 64.6,206.0 67.0,213.5 C70.0,206.8 72.2,199.8 74.4,192.4 C71.8,190.8 68.8,190.2 66.2,190.2 Z',
    ['M68.8,194.2 C68.0,199.8 68.0,204.8 68.4,208.8']],
  // Quadriceps: Vastus Lateralis, Rectus Femoris, Vastus Medialis teardrop
  ['quads', 'M68.2,206.6 C63.6,225.5 63.6,248.0 68.4,267.6 C70.2,276.8 72.6,283.5 75.8,288.0 C75.8,269.6 76.8,249.6 76.8,231.6 C76.8,219.8 74.0,211.0 68.2,206.6 Z',
    ['M70.8,215.2 C68.8,240.0 70.2,262.0 73.8,283.2', 'M68.0,226.2 C67.0,244.0 68.6,261.0 71.8,275.8']],
  ['quads', 'M83.8,199.8 C77.8,212.2 75.8,232.0 76.8,251.8 C77.8,267.8 79.8,279.6 82.8,288.0 C86.8,280.0 89.8,266.2 89.8,249.8 C89.8,229.8 87.8,211.6 83.8,199.8 Z',
    ['M83.8,206.8 C81.4,230.0 81.4,257.8 83.2,283.0', 'M86.4,214.2 C85.6,234.0 85.6,255.8 85.0,274.8']],
  ['quads', 'M90.5,249.5 C94.2,256.0 96.2,265.8 95.2,276.2 C94.0,284.2 89.8,290.0 85.4,291.8 C83.4,283.6 84.0,273.8 86.0,265.8 C87.2,259.5 88.8,254.0 90.5,249.5 Z',
    ['M91.2,257.0 C91.4,267.4 89.6,279.8 86.8,288.8', 'M93.4,263.0 C93.4,270.8 91.6,279.8 89.0,286.2']],
  ['adductors', 'M98.4,211.8 C94.2,214.0 91.2,222.2 90.6,235.0 C90.2,243.8 90.2,249.8 90.8,255.2 C94.0,246.2 97.0,236.2 98.4,226.0 Z',
    ['M96.4,218.2 C94.4,230.0 93.2,241.8 92.2,251.2']],
  ['tibialis', 'M79.8,301.2 C77.6,318.0 78.8,339.8 83.8,365.5 C86.4,349.5 86.4,329.8 85.2,312.2 C84.2,306.2 82.2,302.2 79.8,301.2 Z',
    ['M82.2,308.2 C81.4,324.0 82.0,341.8 83.8,357.5']],
  ['calves', 'M93.8,298.5 C96.8,310.2 96.8,322.5 94.8,334.2 C92.8,344.2 90.8,350.0 88.8,354.0 C87.8,341.8 87.8,326.0 88.8,312.2 C90.0,305.2 91.8,300.2 93.8,298.5 Z',
    ['M92.4,305.2 C91.4,320.0 91.4,335.8 90.2,348.5']],
  ['calves', 'M72.2,302.2 C68.8,312.0 68.8,326.2 71.2,340.0 C73.4,333.8 75.4,321.8 76.6,312.0 C75.6,307.0 74.2,304.0 72.2,302.2 Z',
    ['M72.4,308.2 C71.4,318.0 71.6,328.0 72.4,334.8']],
];

// Subtle anterior anatomical landmarks (jaw, ear, clavicle, ribcage/costal arch, iliac V, patella, creases, hands/feet)
const ANATOMY_FRONT_DETAIL = [
  'M83.2,25.2 C82.5,27.5 82.7,30.6 83.8,32.5',
  'M87.4,45.8 C91.0,50.2 95.4,52.0 100,52.2',
  'M97.4,73.4 C88.2,71.0 77.6,72.0 66.8,75.4',
  'M72.4,127.8 C78.5,126.2 84.8,125.0 89.2,123.2',
  'M71.0,187.5 C78.8,195.8 87.5,201.5 95.8,205.2',
  'M79.6,285.6 C76.8,290.8 77.8,298.0 83.0,300.4 C88.0,299.4 89.4,292.0 86.4,286.8 C84.4,284.8 81.8,284.8 79.6,285.6 Z',
  'M73.0,195.5 C80.0,220.0 87.8,249.5 93.8,283.5',
  'M84.4,304.5 C84.2,324.0 85.2,346.0 86.2,366.0',
  'M44.2,147.4 C46.6,149.8 49.6,150.6 52.8,149.5',
  'M42.2,202.8 C45.2,204.2 48.2,204.2 50.6,202.8',
  'M43.6,225.0 C43.8,231.0 44.4,235.5 45.2,238.5',
  'M46.6,224.2 C46.8,230.2 47.2,234.8 47.6,237.8',
  'M79.2,373.2 C82.8,376.4 86.8,376.2 90.6,373.0',
  'M74.4,391.0 C79.5,392.4 85.6,392.4 90.4,390.6',
];

const ANATOMY_BACK = [
  // Posterior cervical neck (splenius capitis) above trapezius origin
  ['neck', 'M91.4,44.2 C94.0,45.6 96.8,46.4 99.0,46.6 L99.0,52.8 C96.2,52.6 93.4,51.6 91.2,49.8 Z',
    ['M94.2,46.4 C94.6,48.4 95.0,50.0 95.4,51.6']],
  ['rear_delts', 'M65.8,75.8 C59.8,77.0 55.6,82.2 55.6,90.2 C56.6,98.2 58.6,106.2 59.8,112.5 C62.8,102.5 65.8,94.2 70.0,88.0 C68.8,83.8 67.6,79.8 65.8,75.8 Z',
    ['M63.8,79.8 C61.8,89.5 60.8,99.5 60.2,108.0', 'M66.6,82.5 C64.8,89.5 63.4,96.5 62.0,102.5']],
  ['side_delts', 'M57.6,77.0 C50.8,80.2 46.2,87.8 45.6,96.6 C45.4,105.0 47.8,112.4 53.2,118.0 C54.4,107.6 54.4,95.6 56.2,85.8 C56.8,82.0 57.2,79.2 57.6,77.0 Z',
    ['M51.0,83.4 C48.4,91.6 48.2,101.4 50.6,111.6']],
  // Mid-back: infraspinatus, teres major, rhomboid zone
  ['mid_back', 'M86.0,93.8 C80.0,91.8 72.0,91.8 66.8,96.0 C64.8,104.0 66.8,112.2 72.0,118.2 C78.0,116.2 84.0,112.0 88.0,106.0 C88.0,101.8 87.0,97.8 86.0,93.8 Z',
    ['M69.5,103.8 C75.8,103.8 82.0,103.2 86.2,99.8', 'M69.8,111.8 C75.0,111.8 80.2,109.8 85.2,105.8']],
  ['mid_back', 'M68.0,116.0 C65.8,120.0 65.8,124.2 68.0,128.2 C73.0,124.2 78.0,121.0 82.2,118.5 C78.0,118.0 73.0,117.0 68.0,116.0 Z',
    ['M69.2,122.2 C73.0,121.2 76.5,119.8 79.8,118.8']],
  ['mid_back', 'M92.0,100.0 C88.0,106.0 86.0,112.2 86.0,118.2 C90.0,116.2 93.2,112.0 95.8,108.0 C94.8,105.0 93.5,102.0 92.0,100.0 Z',
    ['M88.5,113.5 C90.8,111.2 92.8,108.8 94.2,106.5']],
  // Latissimus dorsi broad athletic sweep
  ['lats', 'M69.8,120.0 C67.0,132.0 68.8,147.8 72.0,159.8 C75.4,169.8 81.4,176.0 89.8,180.0 C88.8,166.0 88.8,151.8 90.8,140.0 C88.8,130.0 85.8,124.0 81.8,120.0 C77.8,120.5 73.8,120.5 69.8,120.0 Z',
    ['M72.2,124.8 C78.0,137.0 84.0,150.0 89.2,161.0', 'M70.4,133.5 C75.6,148.0 81.2,163.0 88.2,175.8', 'M69.6,145.5 C72.6,156.2 77.2,166.0 84.2,173.8']],
  // Lower back / erector spinae columns
  ['lower_back', 'M98.6,138.0 C95.0,140.0 92.4,148.0 91.8,160.0 C91.4,172.0 92.0,185.8 94.0,195.8 C96.0,197.8 98.0,197.8 98.6,196.6 Z',
    ['M95.5,145.5 C94.6,160.0 94.6,175.8 96.0,192.0', 'M97.2,149.0 C96.8,162.0 96.8,175.8 97.4,189.6']],
  ['obliques', 'M71.6,160.2 C71.6,169.8 70.6,179.4 69.4,187.8 C76.0,184.8 82.8,182.8 89.8,182.8 C82.2,178.8 75.8,170.8 71.6,160.2 Z',
    ['M72.8,168.8 C75.8,174.6 79.6,178.8 84.0,181.2']],
  // Triceps horseshoe: lateral head + long head
  ['triceps', 'M53.6,112.0 C48.2,116.0 45.0,124.0 44.2,133.8 C44.2,140.0 45.6,144.2 47.8,146.6 C49.8,140.0 51.0,133.8 52.0,127.8 C53.0,121.8 53.6,116.8 53.6,112.0 Z',
    ['M49.0,119.4 C46.8,127.8 46.8,135.8 48.0,142.2']],
  ['triceps', 'M56.8,112.0 C59.2,119.8 59.0,130.0 57.8,139.8 C57.2,144.6 55.8,147.8 53.6,149.0 C52.8,141.6 52.8,133.8 52.8,127.8 C53.8,121.8 54.8,116.0 56.8,112.0 Z',
    ['M56.2,117.4 C57.0,127.8 56.6,136.2 55.0,144.0']],
  ['forearms', 'M45.4,142.0 C40.4,151.8 38.6,165.4 38.8,179.0 C39.2,190.4 40.4,197.8 42.2,202.8 C45.8,191.2 48.6,177.8 49.8,164.4 C50.6,155.0 49.4,147.6 45.4,142.0 Z',
    ['M43.6,151.2 C41.4,165.4 41.0,180.8 42.4,196.8']],
  ['forearms', 'M52.0,149.6 C55.6,157.4 56.6,167.2 55.4,178.8 C54.4,190.0 52.8,197.8 50.8,202.8 C48.4,193.4 48.6,180.6 49.8,169.0 C50.2,159.6 50.8,153.6 52.0,149.6 Z',
    ['M53.0,159.0 C53.8,171.2 53.6,184.4 52.2,197.2']],
  ['abductors', 'M68.6,185.8 C65.4,191.8 65.4,198.0 66.6,204.0 C73.6,197.8 81.8,192.8 91.0,189.8 C83.8,186.8 75.8,185.8 68.6,185.8 Z',
    ['M71.6,190.8 C77.2,189.6 82.6,188.8 87.4,189.0']],
  // Gluteus maximus sculpted athletic contour
  ['glutes', 'M98.4,191.8 C90.0,188.8 79.6,192.8 71.4,200.8 C66.0,209.8 66.0,222.0 71.4,232.0 C79.8,240.0 91.2,240.2 96.8,234.8 C97.8,223.0 98.4,208.0 98.4,191.8 Z',
    ['M95.8,197.8 C87.8,203.8 79.8,211.8 73.4,221.8', 'M96.0,211.8 C88.6,217.8 81.8,225.8 75.8,231.2', 'M95.2,223.8 C89.4,229.2 84.2,233.6 79.6,235.6']],
  // Hamstrings: lateral biceps femoris + medial semitendinosus/semimembranosus
  ['hamstrings', 'M73.4,240.8 C67.6,253.8 67.6,271.8 72.4,289.8 C76.8,287.8 79.8,285.6 81.8,281.6 C82.8,265.8 82.8,251.8 81.8,242.2 C79.2,240.2 76.2,240.2 73.4,240.8 Z',
    ['M76.6,246.8 C74.6,261.8 74.6,275.8 76.2,286.8', 'M73.4,252.8 C72.0,264.8 72.4,275.8 74.0,285.0']],
  ['hamstrings', 'M83.8,242.2 C83.8,255.8 83.8,269.8 84.8,283.8 C87.8,287.8 91.8,287.8 94.8,285.8 C96.4,271.8 96.4,255.8 94.8,241.8 C91.8,239.8 87.8,240.2 83.8,242.2 Z',
    ['M89.4,246.8 C90.4,261.8 90.4,273.8 89.8,284.2', 'M92.4,250.8 C93.4,262.8 93.4,273.8 92.6,282.6']],
  ['adductors', 'M96.6,238.5 C95.2,247.5 95.0,255.5 95.2,264.0 C96.4,255.5 97.0,247.5 97.0,239.5 Z'],
  // Calves: lateral gastroc, medial gastroc, lower soleus
  ['calves', 'M73.6,299.8 C69.4,309.8 69.4,323.8 72.6,336.0 C75.8,342.0 79.8,346.0 83.8,346.0 C83.8,333.8 83.8,317.8 82.8,303.8 C79.8,300.2 76.8,299.2 73.6,299.8 Z',
    ['M78.2,305.8 C76.6,317.8 76.6,329.8 78.8,342.2']],
  ['calves', 'M85.8,301.8 C85.8,317.8 85.8,333.8 86.8,349.8 C90.8,347.8 94.0,341.8 95.2,333.8 C97.0,321.8 96.0,309.8 93.0,301.8 C90.8,299.8 87.8,299.8 85.8,301.8 Z',
    ['M90.4,305.8 C91.4,319.8 91.4,333.8 90.3,346.2']],
  ['calves', 'M74.0,339.8 C75.4,349.8 78.4,359.8 82.4,368.0 C83.4,362.0 84.4,355.8 85.4,349.8 C81.0,348.8 77.0,344.8 74.0,339.8 Z',
    ['M77.4,346.2 C78.8,352.6 80.6,358.6 82.2,363.2']],
];

// Subtle posterior anatomical landmarks (occiput, scapular spine, olecranon, sacral dimple, popliteal crease, Achilles)
const ANATOMY_BACK_DETAIL = [
  'M83.0,25.2 C82.2,27.5 82.4,30.6 83.6,32.5',
  'M86.2,36.5 C91.0,40.8 95.5,42.8 100,43.2',
  'M68.2,89.4 C74.8,90.4 80.8,91.4 86.4,93.2',
  'M85.2,98.0 C82.8,106.5 79.4,113.0 74.6,117.2',
  'M44.2,147.2 C46.6,150.2 49.6,151.2 52.8,150.0',
  'M42.2,202.8 C45.2,204.2 48.2,204.2 50.6,202.8',
  'M95.6,190.2 C94.8,191.2 95.2,192.6 96.4,192.4',
  'M75.4,293.8 C80.0,297.0 86.4,297.0 91.4,293.8',
  'M85.0,350.5 C84.8,359.5 85.2,367.5 85.6,376.5',
  'M88.2,351.8 C88.0,360.8 87.6,368.5 87.4,376.5',
  'M79.0,387.5 C82.8,389.2 87.0,389.0 90.2,386.8',
];

function anatomyViewSvg(view, primary, secondary, offsetX, uid = '') {
  const pri = Array.isArray(primary) ? primary : [];
  const sec = Array.isArray(secondary) ? secondary : [];
  const names = { ...(typeof MUSCLE_NAMES !== 'undefined' ? MUSCLE_NAMES : {}), ...ANATOMY_EXTRA_NAMES };
  const state = id => (pri.includes(id) ? 'primary' : sec.includes(id) ? 'secondary' : '');
  const prefix = uid ? `anat-${uid}` : '';
  const bodyFill = prefix ? `url(#${prefix}-body)` : 'var(--card2)';
  const silPath = view === 'front' ? ANATOMY_SILHOUETTE : ANATOMY_SILHOUETTE_BACK;
  const clipId = view === 'front' ? `${prefix}-clip` : `${prefix}-clip-back`;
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
    centre =
      // Suprasternal notch + midline sternum + linea alba + subtle navel depression
      '<path class="fg-detail" d="M97.4,73.4 C98.6,75.2 101.4,75.2 102.6,73.4" pointer-events="none"/>' +
      '<path class="fg-detail" d="M100,76.5 C100,92.0 100,108.0 100,122.0" pointer-events="none"/>' +
      '<path class="fg-detail" d="M100,125.0 L100,170.0" stroke-opacity="0.10" pointer-events="none"/>' +
      '<path class="fg-detail" d="M100,171.8 C98.9,171.8 98.5,173.4 100,174.4 C101.5,173.4 101.1,171.8 100,171.8 Z" pointer-events="none"/>';
  } else {
    const traps = ['traps', anatomySymPath([100, 51.2], [
      [96.2,52.4, 93.4,55.2, 91.4,59.2],
      [88.0,65.6, 78.6,70.8, 66.4,74.8],
      [73.8,79.0, 83.4,84.5, 87.6,92.5],
      [91.8,104.5, 96.0,120.5, 100,136.5],
    ]), [
      'M95.0,55.5 C90.8,63.8 81.8,70.6 70.0,75.2',
      'M98.0,84.0 C93.0,88.0 90.0,92.0 88.0,96.0',
      'M99.0,112.0 C97.0,104.0 93.0,98.0 90.0,94.0',
      'M105.0,55.5 C109.2,63.8 118.2,70.6 130.0,75.2',
      'M102.0,84.0 C107.0,88.0 110.0,92.0 112.0,96.0',
      'M101.0,112.0 C103.0,104.0 107.0,98.0 110.0,94.0',
    ]];
    centreHalo = halo(traps);
    centre = muscle(traps) +
      // C7 cervical prominence + spinal furrow down thoracic & lumbar midline
      '<path class="fg-detail" d="M100,54.0 L100,74.0" pointer-events="none"/>' +
      '<path class="fg-detail" d="M98.6,71.2 C99.5,72.0 100.5,72.0 101.4,71.2" pointer-events="none"/>' +
      '<path class="fg-detail" d="M100,137.5 C100,158.0 100,178.0 100,196.0" pointer-events="none"/>';
  }

  // Soft sculptural form shadows clipped to the body silhouette (theme-neutral low-alpha black/white)
  const formShadows = view === 'front'
    ? // Facial brow/cheek contour + submental cast shadow + clavicle highlight + sternal/pectoral shading + patella light
      '<path d="M90.5,51.2 C94.2,55.4 105.8,55.4 109.5,51.2 C109.4,57.0 105.4,61.2 100,61.2 C94.6,61.2 90.6,57.0 90.5,51.2 Z" fill="#000000" opacity="0.18"/>' +
      '<path d="M92.5,24.5 C95.5,23.2 104.5,23.2 107.5,24.5 C105.2,26.0 94.8,26.0 92.5,24.5 Z" fill="#000000" opacity="0.07"/>' +
      '<path d="M97.4,72.6 C88.0,70.2 77.5,71.2 67.2,74.5" fill="none" stroke="#ffffff" stroke-width="1.0" stroke-linecap="round" opacity="0.12"/>' +
      '<path d="M102.6,72.6 C112.0,70.2 122.5,71.2 132.8,74.5" fill="none" stroke="#ffffff" stroke-width="1.0" stroke-linecap="round" opacity="0.12"/>' +
      '<ellipse cx="100" cy="100" rx="2.4" ry="22" fill="#000000" opacity="0.09"/>' +
      '<ellipse cx="83" cy="292.5" rx="3.4" ry="4.4" fill="#ffffff" opacity="0.08"/>' +
      '<ellipse cx="117" cy="292.5" rx="3.4" ry="4.4" fill="#ffffff" opacity="0.08"/>'
    : // Occipital base shadow + full spinal furrow + subgluteal shadow + popliteal shading
      '<path d="M85.2,36.2 C91.0,42.0 109.0,42.0 114.8,36.2 C113.8,44.2 108.0,49.5 100,49.5 C92.0,49.5 86.2,44.2 85.2,36.2 Z" fill="#000000" opacity="0.16"/>' +
      '<rect x="98.3" y="68" width="3.4" height="128" rx="1.7" fill="#000000" opacity="0.11"/>' +
      '<path d="M71.5,236.5 C80.5,243.0 92.0,243.5 98.5,239.2 C92.0,245.5 79.8,245.2 71.5,236.5 Z" fill="#000000" opacity="0.12"/>' +
      '<path d="M128.5,236.5 C119.5,243.0 108.0,243.5 101.5,239.2 C108.0,245.5 120.2,245.2 128.5,236.5 Z" fill="#000000" opacity="0.12"/>';

  const stageBackdrop = prefix
    ? `<ellipse class="fg-aura" cx="100" cy="182" rx="74" ry="152" fill="url(#${prefix}-aura)" pointer-events="none"/>` +
      `<ellipse class="fg-shadow" cx="100" cy="395.8" rx="44" ry="5" fill="url(#${prefix}-shadow)" pointer-events="none"/>`
    : '';

  const depthLayer = prefix
    ? `<g class="fg-body-shade" clip-path="url(#${clipId})" pointer-events="none">` +
      `<rect x="34" y="4" width="132" height="394" fill="url(#${prefix}-cyl)"/>` +
      `<rect x="34" y="4" width="132" height="394" fill="url(#${prefix}-vlight)"/>` +
      `<ellipse cx="100" cy="13.5" rx="10.5" ry="5" fill="#ffffff" opacity="0.11"/>${formShadows}</g>`
    : '';

  const haloLayer = (sideHalo || centreHalo)
    ? `<g pointer-events="none">${sideHalo ? `<g>${sideHalo}</g><g transform="matrix(-1 0 0 1 200 0)">${sideHalo}</g>` : ''}${centreHalo}</g>`
    : '';

  return `<g transform="translate(${offsetX},0)">
    ${stageBackdrop}
    <path class="fg-axis" d="M100,10 L100,395 M54,395.5 L146,395.5" pointer-events="none"/>
    <path class="fg-body" fill="${bodyFill}" d="${silPath}"/>
    ${depthLayer}
    <path class="fg-body-outline" fill="none" d="${silPath}" pointer-events="none"/>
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
        <stop offset="0%" style="stop-color:var(--accent-glow)" stop-opacity="0.50"/>
        <stop offset="52%" style="stop-color:var(--accent-dim)" stop-opacity="0.16"/>
        <stop offset="100%" style="stop-color:var(--accent-dim)" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="${p}-shadow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" style="stop-color:var(--accent-glow)" stop-opacity="0.28"/>
        <stop offset="58%" style="stop-color:var(--border2)" stop-opacity="0.16"/>
        <stop offset="100%" style="stop-color:var(--border2)" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="${p}-body" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" style="stop-color:var(--border)" stop-opacity="0.72"/>
        <stop offset="22%" style="stop-color:var(--card2)" stop-opacity="0.96"/>
        <stop offset="50%" style="stop-color:var(--card2)" stop-opacity="1"/>
        <stop offset="78%" style="stop-color:var(--card2)" stop-opacity="0.96"/>
        <stop offset="100%" style="stop-color:var(--border)" stop-opacity="0.72"/>
      </linearGradient>
      <linearGradient id="${p}-cyl" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#000000" stop-opacity="0.24"/>
        <stop offset="14%" stop-color="#000000" stop-opacity="0.09"/>
        <stop offset="40%" stop-color="#ffffff" stop-opacity="0.08"/>
        <stop offset="50%" stop-color="#ffffff" stop-opacity="0.13"/>
        <stop offset="60%" stop-color="#ffffff" stop-opacity="0.08"/>
        <stop offset="86%" stop-color="#000000" stop-opacity="0.09"/>
        <stop offset="100%" stop-color="#000000" stop-opacity="0.24"/>
      </linearGradient>
      <linearGradient id="${p}-vlight" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.12"/>
        <stop offset="34%" stop-color="#ffffff" stop-opacity="0.03"/>
        <stop offset="74%" stop-color="#000000" stop-opacity="0.06"/>
        <stop offset="100%" stop-color="#000000" stop-opacity="0.17"/>
      </linearGradient>
      <linearGradient id="${p}-muscle" x1="0.15" y1="0" x2="0.85" y2="1">
        <stop offset="0%" style="stop-color:var(--border2)" stop-opacity="0.98"/>
        <stop offset="52%" style="stop-color:var(--border)" stop-opacity="0.92"/>
        <stop offset="100%" style="stop-color:var(--card2)" stop-opacity="0.95"/>
      </linearGradient>
      <linearGradient id="${p}-primary" x1="0.1" y1="0" x2="0.9" y2="1">
        <stop offset="0%" style="stop-color:var(--accent)" stop-opacity="1"/>
        <stop offset="62%" style="stop-color:var(--accent)" stop-opacity="0.94"/>
        <stop offset="100%" style="stop-color:var(--accent2)" stop-opacity="0.88"/>
      </linearGradient>
      <linearGradient id="${p}-secondary" x1="0.1" y1="0" x2="0.9" y2="1">
        <stop offset="0%" style="stop-color:var(--accent2)" stop-opacity="0.90"/>
        <stop offset="58%" style="stop-color:var(--accent2)" stop-opacity="0.74"/>
        <stop offset="100%" style="stop-color:var(--accent2)" stop-opacity="0.52"/>
      </linearGradient>
      <clipPath id="${p}-clip"><path d="${ANATOMY_SILHOUETTE}"/></clipPath>
      <clipPath id="${p}-clip-back"><path d="${ANATOMY_SILHOUETTE_BACK}"/></clipPath>
    </defs>
    <path class="fg-axis" d="M210,24 L210,392" pointer-events="none"/>
    ${anatomyViewSvg('front', pri, sec, 0, uid)}${anatomyViewSvg('back', pri, sec, 220, uid)}</svg>`;
}
