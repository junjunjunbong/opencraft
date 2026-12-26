// NBT, the binary format of Minecraft's own files: a writer for exports and a reader for worlds.
import zlib from 'node:zlib';

const T = { byte: 1, short: 2, int: 3, long: 4, bytes: 7, string: 8, list: 9, compound: 10, ints: 11, longs: 12 };
export const tag = Object.fromEntries(Object.keys(T).map(k => [k, v => ({ t: k, v })]));
tag.list = (of, v) => ({ t: 'list', of, v });

function payload(n, out) {
  const num = (size, fn) => { const b = Buffer.alloc(size); fn(b); out.push(b); };
  const len = l => num(4, b => b.writeInt32BE(l));
  switch (n.t) {
    case 'byte': return num(1, b => b.writeInt8(n.v));
    case 'short': return num(2, b => b.writeUInt16BE(n.v));
    case 'int': return num(4, b => b.writeInt32BE(n.v));
    case 'long': return num(8, b => b.writeBigInt64BE(BigInt(n.v)));
    case 'bytes': len(n.v.length); return out.push(Buffer.from(n.v));
    case 'string': { const s = Buffer.from(n.v, 'utf8'); num(2, b => b.writeUInt16BE(s.length)); return out.push(s); }
    case 'ints': len(n.v.length); return num(n.v.length * 4, b => n.v.forEach((x, i) => b.writeInt32BE(x, i * 4)));
    case 'longs': len(n.v.length); return num(n.v.length * 8, b => n.v.forEach((x, i) => b.writeBigUInt64BE(x, i * 8)));
    case 'list': num(1, b => b.writeUInt8(n.v.length ? T[n.of] : 0)); len(n.v.length); return n.v.forEach(x => payload(x, out));
    case 'compound':
      for (const [k, x] of Object.entries(n.v)) { num(1, b => b.writeUInt8(T[x.t])); payload(tag.string(k), out); payload(x, out); }
      return out.push(Buffer.from([0]));
  }
}

export function writeNbt(name, root) {
  const out = [Buffer.from([10])];
  payload(tag.string(name), out);
  payload(tag.compound(root), out);
  return zlib.gzipSync(Buffer.concat(out));
}

const MAX = 512 * 1024 * 1024;
/** Undo whatever compression a file or chunk uses. */
export function unpack(buf) {
  if (buf[0] === 0x1f && buf[1] === 0x8b) return zlib.gunzipSync(buf, { maxOutputLength: MAX });
  if ((buf[0] & 0x0f) === 8 && ((buf[0] << 8) | buf[1]) % 31 === 0) return zlib.inflateSync(buf, { maxOutputLength: MAX });
  return buf;
}

/** Read NBT into plain objects. Long numbers become BigInt; `skip` names are passed over without being kept. */
export function readNbt(input, skip = new Set()) {
  const b = unpack(input);
  let o = 0;
  const need = n => { if (n < 0 || o + n > b.length) throw new Error('This file is cut short or is not NBT.'); };
  const text = () => { need(2); const n = b.readUInt16BE(o); o += 2; need(n); const s = b.toString('utf8', o, o + n); o += n; return s; };
  const count = () => { need(4); const n = b.readInt32BE(o); o += 4; return n; };
  const take = (n, fn) => { need(n); const v = fn(o); o += n; return v; };
  const read = (t, keep, depth) => {
    if (depth > 512) throw new Error('This file nests too deeply to be real NBT.');
    switch (t) {
      case 1: return take(1, i => b.readInt8(i));
      case 2: return take(2, i => b.readInt16BE(i));
      case 3: return take(4, i => b.readInt32BE(i));
      case 4: return take(8, i => b.readBigInt64BE(i));
      case 5: return take(4, i => b.readFloatBE(i));
      case 6: return take(8, i => b.readDoubleBE(i));
      case 7: { const n = count(); return take(n, i => (keep ? b.subarray(i, i + n) : null)); }
      case 8: return text();
      case 9: {
        const of = take(1, i => b[i]), n = count(), out = [];
        for (let k = 0; k < n; k++) { const v = read(of, keep, depth + 1); if (keep) out.push(v); }
        return out;
      }
      case 10: {
        const out = {};
        for (;;) {
          const c = take(1, i => b[i]);
          if (!c) return out;
          const name = text(), k = keep && !skip.has(name), v = read(c, k, depth + 1);
          if (k) out[name] = v;
        }
      }
      case 11: { const n = count(); return take(n * 4, i => (keep ? Array.from({ length: n }, (_, k) => b.readInt32BE(i + k * 4)) : null)); }
      case 12: { const n = count(); return take(n * 8, i => (keep ? Array.from({ length: n }, (_, k) => b.readBigInt64BE(i + k * 8)) : null)); }
      default: throw new Error(`Unknown NBT type ${t}. This is not a Minecraft Java file.`);
    }
  };
  const t = take(1, i => b[i]);
  if (t !== 10) throw new Error('This is not a Minecraft Java file.');
  text();
  return read(10, true, 0);
}
