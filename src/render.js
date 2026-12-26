// Software renderer: draws a build to PNG without a browser, so the AI can check its own work.
import zlib from 'node:zlib';
import { mesh } from './mesh.js';
import { Atlas } from './textures.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };

export const VIEWS = {
  'south-east': [45, 28], 'south-west': [-45, 28], 'north-east': [135, 28], 'north-west': [-135, 28],
  south: [0, 8], north: [180, 8], east: [90, 8], west: [-90, 8], top: [0, 89.9],
};

const SUN = norm([-0.45, 0.8, 0.55]);

/**
 * view: a name from VIEWS or [yaw, pitch] in degrees, framed to fit. show: filter by block index.
 * camera: { eye, yaw, pitch, fov } in spec coordinates, to draw from one exact spot like a photo.
 * raw: return pixels with depth and face numbers instead of a PNG.
 */
export function render(b, { view = 'south-east', width = 900, height = 640, show, zoom = 1, focus, shadows = true, camera, raw = false } = {}) {
  const v = camera ? [camera.yaw, camera.pitch] : Array.isArray(view) ? view : VIEWS[view];
  if (!v) throw new Error(`Unknown view "${view}". Use one of: ${Object.keys(VIEWS).join(', ')}, or [yaw, pitch].`);
  const atlas = new Atlas(), m = mesh(b, atlas, { show }), SS = 2, W = width * SS, H = height * SS;
  const [yaw, pitch] = v.map(a => (a * Math.PI) / 180);
  const dir = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)]; // from the build to the eye
  const right = norm(cross([0, 1, 0], dir)), up = cross(dir, right);

  // Fit the visible blocks in the frame with a mild perspective.
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const s of [m.solid, m.clear]) for (let i = 0; i < s.pos.length; i += 3) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], s.pos[i + a]); hi[a] = Math.max(hi[a], s.pos[i + a]); }
  if (lo[0] > hi[0]) throw new Error('Nothing to draw in this selection.');
  const mid = focus || lo.map((l, a) => (l + hi[a]) / 2), rad = Math.hypot(...hi.map((h, a) => h - lo[a])) / 2;
  const dist = rad * 4.5, eye = camera ? camera.eye.map((e, a) => e - b.origin[a]) : mid.map((c, a) => c + dir[a] * dist);
  const project = (p, f) => { const d = sub(p, eye), z = -dot(d, dir); return [(dot(d, right) / z) * f, (-dot(d, up) / z) * f, z]; };
  let ex = 0, ey = 0, ox = 0, oy = 0;
  if (camera) { /* the camera already says what is in the frame */ } else if (!focus) {
    const c = [1e9, -1e9, 1e9, -1e9];
    for (let i = 0; i < 8; i++) { const q = project([i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]], 1); c[0] = Math.min(c[0], q[0]); c[1] = Math.max(c[1], q[0]); c[2] = Math.min(c[2], q[1]); c[3] = Math.max(c[3], q[1]); }
    ex = (c[1] - c[0]) / 2; ey = (c[3] - c[2]) / 2; ox = (c[0] + c[1]) / 2; oy = (c[2] + c[3]) / 2;
  } else ex = ey = rad / dist;
  const f = camera ? H / 2 / Math.tan((camera.fov * Math.PI) / 360) : Math.min(W / 2 / ex, H / 2 / ey) * 0.95 * zoom;

  // Shadow map: depth of the nearest surface seen from the sun.
  const sr = norm(cross([0, 1, 0], SUN)), su = cross(SUN, sr), SM = 1400, sm = new Float32Array(SM * SM).fill(-1e9), ss = SM / (rad * 2.1);
  const c0 = lo.map((l, a) => (l + hi[a]) / 2);
  const sun = p => { const d = sub(p, c0); return [dot(d, sr) * ss + SM / 2, dot(d, su) * ss + SM / 2, dot(d, SUN)]; };

  const tri = (P, w, h, fn) => {
    const [a, b2, c] = P, area = (b2[0] - a[0]) * (c[1] - a[1]) - (b2[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(area) < 1e-9) return;
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b2[0], c[0]))), x1 = Math.min(w - 1, Math.ceil(Math.max(a[0], b2[0], c[0])));
    const y0 = Math.max(0, Math.floor(Math.min(a[1], b2[1], c[1]))), y1 = Math.min(h - 1, Math.ceil(Math.max(a[1], b2[1], c[1])));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const X = x + 0.5, Y = y + 0.5;
      const w0 = ((b2[0] - X) * (c[1] - Y) - (b2[1] - Y) * (c[0] - X)) / area, w1 = ((c[0] - X) * (a[1] - Y) - (c[1] - Y) * (a[0] - X)) / area, w2 = 1 - w0 - w1;
      if (w0 >= -1e-6 && w1 >= -1e-6 && w2 >= -1e-6) fn(x, y, w0, w1, w2);
    }
  };
  const quads = (s, fn) => { for (let q = 0; q < s.tile.length; q++) { const pts = [0, 1, 2, 3].map(k => s.pos.slice((q * 4 + k) * 3, (q * 4 + k) * 3 + 3)); fn(q, pts); } };
  const texel = (t, u, w) => (Math.min(15, Math.max(0, Math.floor(w * 16))) * 16 + Math.min(15, Math.max(0, Math.floor(u * 16)))) * 4;

  if (shadows) quads(m.solid, (q, pts) => {
    const t = atlas.tiles[m.solid.tile[q]], P = pts.map(sun), uv = m.solid.uv.slice(q * 8, q * 8 + 8);
    for (const [i, j, k] of [[0, 1, 2], [0, 2, 3]]) tri([P[i], P[j], P[k]], SM, SM, (x, y, a, b2, c) => {
      if (t.cutout && !t.px[texel(t, a * uv[i * 2] + b2 * uv[j * 2] + c * uv[k * 2], a * uv[i * 2 + 1] + b2 * uv[j * 2 + 1] + c * uv[k * 2 + 1]) + 3]) return;
      const d = a * P[i][2] + b2 * P[j][2] + c * P[k][2], o = y * SM + x;
      if (d > sm[o]) sm[o] = d;
    });
  });

  const col = new Float32Array(W * H * 3), depth = new Float32Array(W * H).fill(1e9), face = raw ? new Uint8Array(W * H) : null;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const g = y / H, o = (y * W + x) * 3; col[o] = 176 + g * 50; col[o + 1] = 205 + g * 28; col[o + 2] = 232 + g * 10; }

  const paint = (s, blend) => {
    let order = [...s.tile.keys()];
    if (blend) { const far = q => { const p = s.pos.slice(q * 12, q * 12 + 12); return -dot(sub([(p[0] + p[6]) / 2, (p[1] + p[7]) / 2, (p[2] + p[8]) / 2], eye), dir); }; const d = order.map(far); order.sort((a, b2) => d[b2] - d[a]); }
    for (const q of order) {
      const pts = [0, 1, 2, 3].map(k => s.pos.slice((q * 4 + k) * 3, (q * 4 + k) * 3 + 3)), nrm = cross(sub(pts[1], pts[0]), sub(pts[3], pts[0]));
      if (dot(nrm, sub(eye, pts[0])) <= 0) continue;
      const t = atlas.tiles[s.tile[q]], uv = s.uv.slice(q * 8, q * 8 + 8), li = s.light.slice(q * 4, q * 4 + 4), nn = norm(nrm), facing = dot(nn, SUN);
      const P = pts.map(p => { const r = project(p, f); return [r[0] - ox * f + W / 2, r[1] - oy * f + H / 2, 1 / r[2]]; });
      if (camera && P.some(p => p[2] <= 0 || p[2] > 8)) continue; // behind the camera, or right in front of it
      const code = face && 1 + (Math.abs(nn[0]) > 0.9 ? 0 : Math.abs(nn[1]) > 0.9 ? 2 : Math.abs(nn[2]) > 0.9 ? 4 : 6) + (nn[0] + nn[1] + nn[2] > 0 ? 1 : 0);
      const S = pts.map(p => sun(p.map((v2, a) => v2 + nn[a] * 0.06)));
      for (const [i, j, k] of [[0, 1, 2], [0, 2, 3]]) tri([P[i], P[j], P[k]], W, H, (x, y, a, b2, c) => {
        const iz = a * P[i][2] + b2 * P[j][2] + c * P[k][2], z = 1 / iz, o = y * W + x;
        if (z >= depth[o]) return;
        const A = a * P[i][2] * z, Bq = b2 * P[j][2] * z, C = c * P[k][2] * z;
        const e = texel(t, A * uv[i * 2] + Bq * uv[j * 2] + C * uv[k * 2], A * uv[i * 2 + 1] + Bq * uv[j * 2 + 1] + C * uv[k * 2 + 1]);
        const al = t.px[e + 3] / 255;
        if (!blend && al < 0.5) return;
        let l = A * li[i] + Bq * li[j] + C * li[k];
        if (!t.glow && shadows) {
          let lit = 0;
          if (facing > 0.02) {
            const sx = A * S[i][0] + Bq * S[j][0] + C * S[k][0], sy = A * S[i][1] + Bq * S[j][1] + C * S[k][1], sd = A * S[i][2] + Bq * S[j][2] + C * S[k][2];
            for (const [px, py] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) { const u = Math.floor(sx + px), w = Math.floor(sy + py); if (u < 0 || w < 0 || u >= SM || w >= SM || sm[w * SM + u] <= sd + 0.12) lit += 0.25; }
          }
          l *= 0.74 + 0.42 * lit * Math.min(1, facing * 1.6);
        }
        const g = o * 3, warm = l > 0.9 ? 1.02 : 1;
        for (let h = 0; h < 3; h++) { const v2 = t.px[e + h] * l * (h === 0 ? warm : h === 2 ? 2 - warm : 1); col[g + h] = blend ? col[g + h] * (1 - al) + v2 * al : v2; }
        if (!blend) depth[o] = z;
        if (face && (!blend || z < depth[o])) face[o] = code;
      });
    }
  };
  paint(m.solid, false);
  paint(m.clear, true);

  const out = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (let h = 0; h < 3; h++) {
    let s = 0;
    for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) s += Math.min(255, col[((y * SS + j) * W + x * SS + i) * 3 + h]);
    out[(y * width + x) * 3 + h] = s / (SS * SS);
  }
  if (raw) {
    const d = new Float32Array(width * height), n = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const o = y * SS * W + x * SS; d[y * width + x] = depth[o]; n[y * width + x] = face[o]; }
    return { w: width, h: height, rgb: out, depth: d, face: n };
  }
  return encodePng(out, width, height);
}

const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = buf => { let c = 0xffffffff; for (const v of buf) c = CRC[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function encodePng(rgb, w, h) {
  const chunk = (type, data) => { const o = Buffer.alloc(12 + data.length); o.writeUInt32BE(data.length, 0); o.write(type, 4, 'latin1'); data.copy(o, 8); o.writeUInt32BE(crc(o.subarray(4, 8 + data.length)), 8 + data.length); return o; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) raw.set(rgb.subarray(y * w * 3, (y + 1) * w * 3), y * (w * 3 + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}
