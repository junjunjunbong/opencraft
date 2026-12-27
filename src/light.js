// What light a picture was taken in. At sunset or with a warm shader birch looks like oak and stone like sandstone. The sky
// and the grass tell how far the colours are off, and when both say the same it is taken out again before blocks are named.
import { crop } from './picture.js';

const SKY = [179, 206, 232], GRASS = [134, 182, 85]; // on a clear day at noon
/** The commonest colour of a part of the picture: the fullest box of similar colours, averaged. */
function common(img, from, to) {
  const bins = new Map();
  for (let y = Math.floor(img.h * from); y < Math.floor(img.h * to); y++) for (let x = 0; x < img.w; x++) { const o = (y * img.w + x) * 3, k = ((img.rgb[o] >> 5) << 6) | ((img.rgb[o + 1] >> 5) << 3) | (img.rgb[o + 2] >> 5), b = bins.get(k) || [0, 0, 0, 0]; for (let c = 0; c < 3; c++) b[c] += img.rgb[o + c]; b[3]++; bins.set(k, b); }
  const b = [...bins.values()].sort((p, q) => q[3] - p[3])[0]; return b && [b[0] / b[3], b[1] / b[3], b[2] / b[3]];
}
/**
 * The light of a picture as { gain, gamma }: a colour c between 0 and 1 of a clear day shows as gain * c ** gamma. Null when
 * the light is plain or cannot be told.
 */
export function lightOf(img) {
  const small = crop(img, [0, 0, 1, 1], 200, 400), sky = common(small, 0, 0.14), ground = common(small, 0.6, 0.86); if (!sky || !ground) return null;
  const log = v => Math.log(Math.max(4, v) / 255), s = sky.map(log), g = ground.map(log), s0 = SKY.map(log), g0 = GRASS.map(log);
  // Sky and grass together also tell whether the picture is darker or flatter as a whole. All three colours must agree on it.
  const steep = [0, 1].map(k => (s[k] - g[k]) / (s0[k] - g0[k])), gamma = (steep[0] + steep[1]) / 2;
  if (gamma > 0.6 && gamma < 1.6 && Math.abs(steep[0] - steep[1]) < 0.2) {
    const gain = [0, 1, 2].map(k => (s[k] - gamma * s0[k] + g[k] - gamma * g0[k]) / 2), off = Math.max(...[0, 1, 2].map(k => Math.abs(s[k] - gamma * s0[k] - gain[k])));
    if (off < 0.09) return Math.max(...gain.map(Math.abs)) < 0.09 && Math.abs(gamma - 1) < 0.13 ? null : { gain: gain.map(v => Math.max(0.35, Math.min(1.7, Math.exp(v)))), gamma };
  }
  const a = s.map((v, k) => v - s0[k]), b = g.map((v, k) => v - g0[k]), lean = v => [v[0] - v[1], v[2] - v[1]], [p, q] = [lean(a), lean(b)];
  // A brown field under a blue sky is just a brown field.
  if (Math.hypot(...q) < 0.14 || Math.hypot(...p) < 0.1 || Math.abs(p[0] - q[0]) > 0.22 || Math.abs(p[1] - q[1]) > 0.3) return null;
  return { gain: b.map(v => Math.max(0.35, Math.min(1.6, Math.exp(v)))), gamma: 1 };
}
const seen = new WeakMap();
/** The picture as it would look on a clear day, or the picture itself when it already does. */
export function inDaylight(img) {
  if (!seen.has(img)) {
    const l = lightOf(img), table = l && l.gain.map(k => Uint8Array.from({ length: 256 }, (_, v) => Math.min(255, 255 * (v / 255 / k) ** (1 / l.gamma)))); seen.set(img, l ? { ...img, rgb: Uint8Array.from(img.rgb, (v, i) => table[i % 3][v]) } : img);
  }
  return seen.get(img);
}
