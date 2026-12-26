import * as THREE from 'three';
import { OrbitControls } from '/three/OrbitControls.js';
import { initCatalog, block, isPlant } from '/src/blocks.js';
import { materials, initItems } from '/src/items.js';
import { mesh } from '/src/mesh.js';
import { Atlas, tileFor, draw } from '/src/textures.js';
import { ko } from '/src/names.js';

const $ = id => document.getElementById(id);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
initCatalog(await (await fetch('/blocks.json')).json());

// Scene -------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, alpha: true });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // colours are already in display space
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, 0.5, 4000), controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = !still;
controls.maxPolarAngle = Math.PI * 0.95;
scene.add(new THREE.AmbientLight(0xffffff, 0.76 * Math.PI));
const sun = new THREE.DirectionalLight(0xfff4e0, 0.5 * Math.PI);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);

const shared = { tiles: { value: null }, gap: { value: 0 }, cur: { value: -1 }, time: { value: 0 } };
function material(opts, cut) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, ...opts });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, shared);
    s.vertexShader = `attribute vec4 tuv; uniform float gap; varying vec4 vT;\n${s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvT = tuv; transformed.y += tuv.w * gap;')}`;
    s.fragmentShader = `precision highp sampler2DArray; uniform sampler2DArray tiles; uniform float cur; uniform float time; varying vec4 vT;\n${s.fragmentShader
      .replace('#include <map_fragment>', `vec4 tx = texture(tiles, vec3(vT.xy, floor(vT.z + 0.5))); ${cut ? 'if (tx.a < 0.5) discard; tx.a = 1.0;' : ''} diffuseColor *= tx;`)
      // Layer view: everything under the chosen layer fades back.
      .replace('#include <opaque_fragment>', `if (cur >= 0.0 && vT.w < cur - 0.5) { float g = dot(outgoingLight, vec3(0.3, 0.59, 0.11)); outgoingLight = mix(outgoingLight, vec3(g), 0.45) * 0.74; }\n#include <opaque_fragment>`)}`;
  };
  return m;
}
const MAT = { solid: material({}, true), clear: material({ transparent: true, depthWrite: false }, false) };
const group = new THREE.Group(), marks = new THREE.Group();
scene.add(group, marks);
const markMat = new THREE.MeshBasicMaterial({ color: 0xffd23c, transparent: true, opacity: 0.45, depthWrite: false });
const markLine = new THREE.LineBasicMaterial({ color: 0xffb400 });

function geometry(s, pick) {
  const q = [];
  for (let i = 0; i < s.tile.length; i++) if (!pick || pick(s.tile[i])) q.push(i);
  const pos = new Float32Array(q.length * 12), col = new Float32Array(q.length * 12), t = new Float32Array(q.length * 16), index = new Uint32Array(q.length * 6), nor = new Float32Array(q.length * 12);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  q.forEach((i, n) => {
    for (let k = 0; k < 12; k++) pos[n * 12 + k] = s.pos[i * 12 + k];
    a.fromArray(pos, n * 12); b.fromArray(pos, n * 12 + 3).sub(a); c.fromArray(pos, n * 12 + 9).sub(a); b.cross(c).normalize();
    for (let k = 0; k < 4; k++) {
      b.toArray(nor, (n * 4 + k) * 3);
      col.fill(s.light[i * 4 + k], (n * 4 + k) * 3, (n * 4 + k) * 3 + 3);
      t.set([s.uv[(i * 4 + k) * 2], s.uv[(i * 4 + k) * 2 + 1], s.tile[i], s.layer[i]], (n * 4 + k) * 4);
    }
    // Split along the brighter diagonal so corner shading stays even.
    const l = s.light, f = l[i * 4] + l[i * 4 + 2] >= l[i * 4 + 1] + l[i * 4 + 3] ? [0, 1, 2, 0, 2, 3] : [1, 2, 3, 1, 3, 0];
    f.forEach((v, k) => { index[n * 6 + k] = n * 4 + v; });
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('tuv', new THREE.BufferAttribute(t, 4));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

// State -------------------------------------------------------------------
let B = null, atlas = null, steps = [], placed = null;
const S = { mode: 'all', level: 0, step: 0, off: new Set() };
const layerOf = i => Math.floor(i / (B.size[0] * B.size[2]));
const xyz = i => [i % B.size[0], layerOf(i), Math.floor(i / B.size[0]) % B.size[2]];
const partOn = i => !S.off.has(B.parts[i]);

const kindOf = i => B.kinds[B.parts[i]];
/** Layer names count from the ground: the first layer above it is 1. */
const layerName = y => { if (!B.kinds.includes('terrain')) return `${y + 1}층`; const n = y + B.origin[1]; return n > 0 ? `${n}층` : n === 0 ? '지면' : `지하 ${-n}층`; };

/** One step is one part in one layer, bottom to top. Landscaping comes after the building is done. */
function makeSteps() {
  const map = new Map();
  for (let i = 0; i < B.blocks.length; i++) {
    if (!B.blocks[i] || !partOn(i) || kindOf(i) === 'terrain') continue;
    const y = layerOf(i), p = B.parts[i], k = `${y}|${p}`;
    if (!map.has(k)) map.set(k, { y, part: p, late: kindOf(i) === 'landscape' ? 1 : 0, cells: [] });
    map.get(k).cells.push(i);
  }
  steps = [...map.values()].sort((a, b) => a.late - b.late || a.y - b.y || a.part - b.part);
  for (const s of steps) { const set = new Set(s.cells); s.items = materials(B, i => set.has(i)); }
  steps = steps.filter(s => s.items.length || s.cells.length);
  placed = new Int32Array(B.blocks.length).fill(1e9);
  steps.forEach((s, n) => s.cells.forEach(i => { placed[i] = n; }));
  for (let i = 0; i < B.blocks.length; i++) if (B.blocks[i] && kindOf(i) === 'terrain') placed[i] = -1;
  S.step = Math.min(S.step, Math.max(0, steps.length - 1));
}

const visible = i => partOn(i) && (S.mode === 'layer' ? layerOf(i) <= S.level : S.mode === 'steps' ? placed[i] <= S.step : S.mode === 'explode' ? kindOf(i) === 'build' : true);

function rebuild() {
  if (!B) return;
  const before = atlas.tiles.length, m = mesh(B, atlas, { show: visible, gapY: S.mode === 'explode' });
  if (!shared.tiles.value || atlas.tiles.length !== before) {
    shared.tiles.value?.dispose();
    const data = new Uint8Array(atlas.tiles.length * 1024);
    atlas.tiles.forEach((t, i) => data.set(t.px, i * 1024));
    const tex = new THREE.DataArrayTexture(data, 16, 16, atlas.tiles.length);
    tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 4; tex.needsUpdate = true;
    shared.tiles.value = tex;
  }
  for (const c of [...group.children]) { c.geometry.dispose(); group.remove(c); }
  const thin = t => atlas.tiles[t].cutout && atlas.tiles[t].spec[0] !== 'leaves';
  for (const [g, mat, cast] of [[geometry(m.solid, t => !thin(t)), MAT.solid, true], [geometry(m.solid, thin), MAT.solid, false], [geometry(m.clear), MAT.clear, false]]) {
    const o = new THREE.Mesh(g, mat);
    o.castShadow = cast && S.mode !== 'explode'; o.receiveShadow = S.mode !== 'explode'; o.frustumCulled = false;
    group.add(o);
  }
  shared.cur.value = S.mode === 'layer' ? S.level : -1;
  mark();
}

function mark() {
  for (const c of [...marks.children]) { c.geometry.dispose(); marks.remove(c); }
  if (S.mode !== 'steps' || !steps[S.step]) return;
  const cells = steps[S.step].cells, box = new THREE.BoxGeometry(1.04, 1.04, 1.04), inst = new THREE.InstancedMesh(box, markMat, cells.length), mat = new THREE.Matrix4();
  const edge = new THREE.EdgesGeometry(box).attributes.position.array, lines = new Float32Array(cells.length * edge.length);
  cells.forEach((i, n) => {
    const [x, y, z] = xyz(i);
    inst.setMatrixAt(n, mat.makeTranslation(x + 0.5, y + 0.5, z + 0.5));
    for (let k = 0; k < edge.length; k += 3) { lines[n * edge.length + k] = edge[k] + x + 0.5; lines[n * edge.length + k + 1] = edge[k + 1] + y + 0.5; lines[n * edge.length + k + 2] = edge[k + 2] + z + 0.5; }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(lines, 3));
  marks.add(inst, new THREE.LineSegments(g, markLine));
}

// Panels ------------------------------------------------------------------
function icon(canvas, name) {
  const px = draw(tileFor(block(name), /_log$|_stem$|_door$|bed$/.test(name) ? 'side' : /grass_block|dirt_path/.test(name) ? 'side' : 'front'));
  canvas.width = canvas.height = 16;
  canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(px), 16, 16), 0, 0);
}
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const stacks = n => { const s = Math.floor(n / 64), r = n % 64; return s ? `64개 × ${s}${r ? ` + ${r}` : ''}` : ''; };
const itemBlock = n => (n === 'water_bucket' ? 'water' : n);

function panels() {
  const [W, , L] = B.size, layerMode = S.mode === 'layer', stepMode = S.mode === 'steps';
  const row = m => {
    const c = el('canvas'); icon(c, itemBlock(m.name));
    return el('li', {}, c, el('span', { textContent: ko(m.name), title: m.name }), el('span', { className: 'n', textContent: m.count.toLocaleString() }, el('small', { textContent: stacks(m.count) })));
  };
  const pick = kind => materials(B, i => partOn(i) && (!layerMode || layerOf(i) === S.level) && kindOf(i) === kind).map(row);
  const main = pick('build'), green = pick('landscape');
  $('matTitle').textContent = layerMode ? `${layerName(S.level)} 재료` : '건물 재료';
  $('mats').replaceChildren(...main, ...(green.length ? [el('li', { className: 'sub', textContent: '조경 재료' }), ...green] : []));
  $('planBox').hidden = !(layerMode || stepMode);
  if (layerMode || stepMode) plan(layerMode ? S.level : steps[S.step]?.y ?? 0, W, L);
  $('scrub').hidden = !layerMode;
  $('gapBox').hidden = S.mode !== 'explode';
  $('step').hidden = !stepMode;
  $('level').max = B.size[1] - 1; $('level').value = S.level;
  $('levelText').textContent = layerName(S.level);
  if (stepMode && steps.length) {
    const s = steps[S.step];
    $('stepTitle').textContent = `${B.partNames[s.part]}, ${layerName(s.y)}`;
    $('stepInfo').textContent = `${S.step + 1} / ${steps.length}단계`;
    $('stepItems').replaceChildren(...s.items.map(m => { const c = el('canvas'); icon(c, itemBlock(m.name)); return el('li', { title: ko(m.name) }, c, el('span', { textContent: `${ko(m.name)} ${m.count}` })); }));
    $('prev').disabled = S.step === 0; $('next').disabled = S.step === steps.length - 1;
    $('stepBar').max = steps.length; $('stepBar').value = S.step + 1;
  }
  for (const b of document.querySelectorAll('#modes button')) b.setAttribute('aria-selected', b.dataset.mode === S.mode);
}

let planState = null;
function plan(y, W, L) {
  let x0 = W, x1 = -1, z0 = L, z1 = -1;
  for (let i = 0; i < B.blocks.length; i++) if (B.blocks[i] && partOn(i) && kindOf(i) === (S.mode === 'steps' && steps[S.step]?.late ? 'landscape' : 'build')) { const [x, , z] = xyz(i); x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  if (x1 < 0) [x0, x1, z0, z1] = [0, W - 1, 0, L - 1];
  x0 = Math.max(0, x0 - 1); z0 = Math.max(0, z0 - 1); x1 = Math.min(W - 1, x1 + 1); z1 = Math.min(L - 1, z1 + 1);
  const w = x1 - x0 + 1, l = z1 - z0 + 1;
  const c = $('plan'), px = Math.max(8, Math.min(40, Math.floor(640 / Math.max(w, l)))), g = c.getContext('2d'), cur = S.mode === 'steps' ? steps[S.step] : null;
  c.width = w * px; c.height = l * px;
  g.imageSmoothingEnabled = false;
  const tiles = new Map(), at = (x, yy, z) => (yy < 0 ? 0 : B.blocks[(yy * L + z) * W + x]);
  const img = id => {
    if (!tiles.has(id)) { const o = el('canvas', { width: 16, height: 16 }); o.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(draw(tileFor(block(B.palette[id]), isPlant(block(B.palette[id])) ? 'side' : 'top'))), 16, 16), 0, 0); tiles.set(id, o); }
    return tiles.get(id);
  };
  const now = new Set(cur?.cells);
  g.setTransform(1, 0, 0, 1, -x0 * px, -z0 * px);
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const i = (y * L + z) * W + x, id = at(x, y, z), shown = id && visible(i), under = at(x, y - 1, z);
    if (!shown && under && partOn(i - W * L)) { g.globalAlpha = 0.22; g.drawImage(img(under), x * px, z * px, px, px); g.globalAlpha = 1; }
    if (!shown) continue;
    if (cur && !now.has(i)) g.globalAlpha = 0.45;
    g.drawImage(img(id), x * px, z * px, px, px);
    g.globalAlpha = 1;
    const r = block(B.palette[id]);
    if (r.props.facing && r.name.endsWith('_stairs')) { // arrow points up the stair
      const [dx, dz] = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] }[r.props.facing], cx = (x + 0.5) * px, cz = (z + 0.5) * px, h = px * 0.3;
      g.strokeStyle = '#fff'; g.lineWidth = Math.max(1.5, px / 9); g.beginPath();
      g.moveTo(cx + dx * -h * 0.5 - dz * h, cz + dz * -h * 0.5 - dx * h); g.lineTo(cx + dx * h * 0.6, cz + dz * h * 0.6); g.lineTo(cx + dx * -h * 0.5 + dz * h, cz + dz * -h * 0.5 + dx * h); g.stroke();
    }
    if (now.has(i)) { g.strokeStyle = '#ffb400'; g.lineWidth = 2; g.strokeRect(x * px + 1, z * px + 1, px - 2, px - 2); }
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.strokeStyle = 'rgba(0,0,0,.13)'; g.lineWidth = 1; g.beginPath();
  for (let x = 0; x <= w; x++) { g.moveTo(x * px + 0.5, 0); g.lineTo(x * px + 0.5, c.height); }
  for (let z = 0; z <= l; z++) { g.moveTo(0, z * px + 0.5); g.lineTo(c.width, z * px + 0.5); }
  g.stroke();
  $('planTitle').textContent = `${layerName(y)} 평면도 (위쪽이 북쪽)`;
  planState = { y, W, L, x0, z0, w, l };
}
$('plan').addEventListener('pointermove', e => {
  if (!planState) return;
  const r = e.target.getBoundingClientRect(), { y, W, L, x0, z0, w, l } = planState, x = x0 + Math.floor(((e.clientX - r.left) / r.width) * w), z = z0 + Math.floor(((e.clientY - r.top) / r.height) * l), i = (y * L + z) * W + x;
  const id = B.blocks[i];
  $('planHover').textContent = id && visible(i) ? `${ko(block(B.palette[id]).name)} (왼쪽에서 ${x - x0 + 1}, 위에서 ${z - z0 + 1})` : '빈칸';
});

// Actions -----------------------------------------------------------------
let queued = false;
function refresh() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; rebuild(); panels(); });
}
function setMode(mode) {
  S.mode = mode;
  if (mode === 'steps') makeSteps();
  aim();
  refresh();
}
const setLevel = v => { S.level = Math.max(0, Math.min(B.size[1] - 1, v)); refresh(); };
const setStep = v => { S.step = Math.max(0, Math.min(steps.length - 1, v)); refresh(); };

for (const b of document.querySelectorAll('#modes button')) b.onclick = () => B && setMode(b.dataset.mode);
$('level').oninput = e => setLevel(+e.target.value);
$('up').onclick = () => setLevel(S.level + 1);
$('down').onclick = () => setLevel(S.level - 1);
$('prev').onclick = () => setStep(S.step - 1);
$('next').onclick = () => setStep(S.step + 1);
$('builds').onchange = e => open(e.target.value);
addEventListener('keydown', e => {
  if (!B || /INPUT|SELECT/.test(e.target.tagName)) return;
  const k = e.key;
  if ('1234'.includes(k)) setMode(['all', 'layer', 'explode', 'steps'][k - 1]);
  else if (S.mode === 'layer' && (k === 'ArrowUp' || k === 'ArrowDown')) { e.preventDefault(); setLevel(S.level + (k === 'ArrowUp' ? 1 : -1)); }
  else if (S.mode === 'steps' && (k === 'ArrowRight' || k === 'ArrowLeft')) { e.preventDefault(); setStep(S.step + (k === 'ArrowRight' ? 1 : -1)); }
});

let goal = null; // where the camera is gliding to
function aim(jump) {
  const boom = S.mode === 'explode', lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < B.blocks.length; i++) if (B.blocks[i] && partOn(i) && (!boom || kindOf(i) === 'build')) xyz(i).forEach((v, a) => { lo[a] = Math.min(lo[a], v); hi[a] = Math.max(hi[a], v + 1); });
  if (lo[0] > hi[0]) return;
  if (boom) { const g = +$('gap').value; lo[1] += lo[1] * g; hi[1] += (hi[1] - 1) * g; }
  const mid = new THREE.Vector3(...lo.map((v, a) => (v + hi[a]) / 2)), r = Math.hypot(...hi.map((v, a) => v - lo[a])) / 2;
  const dist = (r / Math.sin((camera.fov * Math.PI) / 360) / Math.min(1, camera.aspect)) * (boom ? 1 : 0.86);
  goal = { mid, dist };
  if (jump || still) { const d = camera.position.clone().sub(controls.target).normalize(); controls.target.copy(mid); camera.position.copy(mid).addScaledVector(d, dist); goal = null; }
}
controls.addEventListener('start', () => { goal = null; });
$('gap').oninput = () => aim();

function frame() {
  const [W, H, L] = B.size, r = Math.hypot(W, H, L) / 2, mid = new THREE.Vector3(W / 2, H * 0.45, L / 2);
  controls.target.set(0, 0, 0); camera.position.set(0.62, 0.52, 0.8);
  aim(true);
  sun.target.position.copy(mid);
  sun.position.copy(mid).add(new THREE.Vector3(-0.45, 0.8, 0.55).normalize().multiplyScalar(r * 2));
  Object.assign(sun.shadow.camera, { left: -r * 1.1, right: r * 1.1, top: r * 1.1, bottom: -r * 1.1, near: 0.1, far: r * 4.2 });
  sun.shadow.camera.updateProjectionMatrix();
}

const KIND_KO = { lantern: '랜턴이 매달리거나 놓일 곳이 없습니다', 'door-floor': '문 아래에 바닥이 없습니다', 'door-blocked': '문 앞이 블록으로 막혀 있습니다', plant: '식물이 흙 위에 있지 않습니다', 'wall-mounted': '벽에 붙일 블록이 뒤에 없습니다', falling: '모래나 자갈이 떨어집니다', floating: '공중에 떠 있는 부분이 있습니다' };
const FORMATS = [['datapack', '데이터팩', '모드 없이 자바판 월드에 지어줍니다'], ['litematic', 'Litematica', '게임 안에서 홀로그램을 보며 짓습니다'], ['schem', 'WorldEdit', '붙여넣기 한 번으로 짓습니다']];

async function open(id, keep) {
  const res = await fetch(`/api/builds/${encodeURIComponent(id)}`), d = await res.json();
  if (d.error) { $('facts').textContent = d.error; return; }
  const raw = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), same = keep && B && B.id === d.id && B.size.join() === d.size.join();
  B = { ...d, blocks: new Uint16Array(raw(d.blocks).buffer), parts: raw(d.parts) };
  atlas = new Atlas();
  shared.tiles.value?.dispose(); shared.tiles.value = null;
  if (!same) { S.off.clear(); S.step = 0; S.level = Math.min(B.size[1] - 1, Math.max(0, -B.origin[1] + 3)); frame(); }
  if (S.mode === 'steps') makeSteps();
  document.title = `${d.name} - OpenCraft`;
  $('facts').textContent = `${d.size[0]} × ${d.size[2]}칸, 높이 ${d.size[1]}, 블록 ${d.count.toLocaleString()}개, 버전 ${d.version}`;
  const counts = d.partNames.map(() => 0);
  for (let i = 0; i < B.blocks.length; i++) if (B.blocks[i]) counts[B.parts[i]]++;
  $('parts').replaceChildren(...d.partNames.map((n, i) => {
    const box = el('input', { type: 'checkbox', checked: !S.off.has(i) });
    box.onchange = () => { box.checked ? S.off.delete(i) : S.off.add(i); if (S.mode === 'steps') makeSteps(); refresh(); };
    return el('li', {}, el('label', {}, box, el('span', { textContent: n }), el('span', { className: 'n', textContent: counts[i].toLocaleString() })));
  }));
  $('warnBox').hidden = !d.warnings.length;
  $('warns').replaceChildren(...d.warnings.map(w => el('li', { textContent: `${KIND_KO[w.kind] || w.text}${w.count > 1 ? ` (${w.count}곳)` : ''}` })));
  $('exports').replaceChildren(...FORMATS.map(([f, n, t]) => el('a', { href: `/api/builds/${encodeURIComponent(d.id)}/export?format=${f}` }, n, el('small', { textContent: t }))));
  $('ref').hidden = !d.hasReference;
  if (d.hasReference) $('ref').src = `/api/builds/${encodeURIComponent(d.id)}/reference?t=${d.version}`;
  $('builds').value = d.id;
  history.replaceState(null, '', `#${encodeURIComponent(d.id)}`);
  refresh();
}

async function start(prefer) {
  const all = await (await fetch('/api/builds')).json();
  $('empty').hidden = all.length > 0;
  $('bar').hidden = $('modes').hidden = $('panel').hidden = !all.length;
  $('builds').replaceChildren(...all.map(b => el('option', { value: b.id, textContent: b.name })));
  const want = prefer || decodeURIComponent(location.hash.slice(1));
  if (all.length) await open(all.some(b => b.id === want) ? want : all[0].id, !!prefer);
}
new EventSource('/api/events').onmessage = e => start(JSON.parse(e.data).id);

function resize() {
  const { clientWidth: w, clientHeight: h } = $('stage');
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe($('stage'));
resize();
let last = performance.now();
renderer.setAnimationLoop(now => {
  const dt = Math.min(0.1, (now - last) / 1000), want = S.mode === 'explode' ? +$('gap').value : 0;
  last = now;
  shared.gap.value = still ? want : shared.gap.value + (want - shared.gap.value) * Math.min(1, dt * 7);
  if (!still) markMat.opacity = 0.38 + Math.sin(now / 260) * 0.16;
  if (goal) {
    const f = Math.min(1, dt * 6), d = camera.position.clone().sub(controls.target), len = d.length();
    controls.target.lerp(goal.mid, f);
    camera.position.copy(controls.target).addScaledVector(d.normalize(), len + (goal.dist - len) * f);
    if (controls.target.distanceTo(goal.mid) < 0.02 && Math.abs(len - goal.dist) < 0.05) goal = null;
  }
  controls.update();
  renderer.render(scene, camera);
});
await start();
