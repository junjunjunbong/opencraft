// The 3D view: blocks, missing blocks as pale outlines of themselves, and the camera.
import * as THREE from 'three';
import { OrbitControls } from '/three/OrbitControls.js';
import { mesh } from '/src/mesh.js';
import { Atlas } from '/src/textures.js';

export function createScene(canvas, stage) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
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

  const shared = { tiles: { value: null }, gap: { value: 0 }, cur: { value: -1 } };
  function material(opts, kind) {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, ...opts });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, shared);
      s.vertexShader = `attribute vec4 tuv; uniform float gap; varying vec4 vT;\n${s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvT = tuv; transformed.y += tuv.w * gap;')}`;
      const tint = { solid: 'if (tx.a < 0.5) discard; tx.a = 1.0;', clear: '', ghost: 'if (tx.a < 0.3) discard; tx = vec4(mix(tx.rgb, vec3(0.62, 0.78, 1.0), 0.62) * 1.08, 0.26);' }[kind];
      s.fragmentShader = `precision highp sampler2DArray; uniform sampler2DArray tiles; uniform float cur; varying vec4 vT;\n${s.fragmentShader
        .replace('#include <map_fragment>', `vec4 tx = texture(tiles, vec3(vT.xy, floor(vT.z + 0.5))); ${tint} diffuseColor *= tx;`)
        // Layer view: everything under the chosen layer fades back.
        .replace('#include <opaque_fragment>', `if (cur >= 0.0 && vT.w < cur - 0.5) { float g = dot(outgoingLight, vec3(0.3, 0.59, 0.11)); outgoingLight = mix(outgoingLight, vec3(g), 0.45) * 0.74; }\n#include <opaque_fragment>`)}`;
    };
    m.customProgramCacheKey = () => kind;
    return m;
  }
  const MAT = { solid: material({}, 'solid'), clear: material({ transparent: true, depthWrite: false }, 'clear'), ghost: material({ transparent: true, depthWrite: false }, 'ghost') };
  const group = new THREE.Group(), marks = new THREE.Group();
  scene.add(group, marks);
  const markMat = new THREE.MeshBasicMaterial({ color: 0xffd23c, transparent: true, opacity: 0.45, depthWrite: false }), markLine = new THREE.LineBasicMaterial({ color: 0xffb400 });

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
  const empty = g => { for (const c of [...g.children]) { c.geometry.dispose(); g.remove(c); } };

  let B = null, atlas = null, goal = null, wantGap = 0, posed = null;
  const xyz = i => [i % B.size[0], Math.floor(i / (B.size[0] * B.size[2])), Math.floor(i / B.size[0]) % B.size[2]];

  /** show: cells to draw. missing: which of those the player cannot build yet. cur: highlighted layer. */
  function draw({ show, missing = null, explode = false, cur = -1, marked = [] }) {
    const before = atlas.tiles.length, opts = { gapY: explode };
    const solid = mesh(B, atlas, { ...opts, show: missing ? i => show(i) && !missing(i) : show }), ghost = missing && mesh(B, atlas, { ...opts, show: i => show(i) && missing(i) });
    if (!shared.tiles.value || atlas.tiles.length !== before) {
      shared.tiles.value?.dispose();
      const data = new Uint8Array(atlas.tiles.length * 1024);
      atlas.tiles.forEach((t, i) => data.set(t.px, i * 1024));
      const tex = new THREE.DataArrayTexture(data, 16, 16, atlas.tiles.length);
      Object.assign(tex, { magFilter: THREE.NearestFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 4, needsUpdate: true });
      shared.tiles.value = tex;
    }
    empty(group);
    const thin = t => atlas.tiles[t].cutout && atlas.tiles[t].spec[0] !== 'leaves';
    const add = (g, mat, cast, order = 0) => { const o = new THREE.Mesh(g, mat); o.castShadow = cast && !explode; o.receiveShadow = !explode && mat !== MAT.ghost; o.frustumCulled = false; o.renderOrder = order; group.add(o); };
    add(geometry(solid.solid, t => !thin(t)), MAT.solid, true);
    add(geometry(solid.solid, thin), MAT.solid, false);
    if (ghost) for (const s of [ghost.solid, ghost.clear]) add(geometry(s), MAT.ghost, false, 1);
    add(geometry(solid.clear), MAT.clear, false, 2);
    shared.cur.value = cur;
    empty(marks);
    if (marked.length) {
      const box = new THREE.BoxGeometry(1.04, 1.04, 1.04), inst = new THREE.InstancedMesh(box, markMat, marked.length), mat = new THREE.Matrix4(), edge = new THREE.EdgesGeometry(box).attributes.position.array, lines = new Float32Array(marked.length * edge.length);
      marked.forEach((i, n) => {
        const p = xyz(i).map(v => v + 0.5);
        inst.setMatrixAt(n, mat.makeTranslation(...p));
        for (let k = 0; k < edge.length; k++) lines[n * edge.length + k] = edge[k] + p[k % 3];
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(lines, 3));
      const l = new THREE.LineSegments(g, markLine);
      inst.renderOrder = l.renderOrder = 3;
      marks.add(inst, l);
    }
  }

  /** Glide to a view that holds every shown cell. */
  function aim(show, { gap = 0, jump = false } = {}) {
    wantGap = gap;
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < B.blocks.length; i++) if (B.blocks[i] && show(i)) xyz(i).forEach((v, a) => { lo[a] = Math.min(lo[a], v); hi[a] = Math.max(hi[a], v + 1); });
    if (lo[0] > hi[0]) return;
    lo[1] += lo[1] * gap; hi[1] += (hi[1] - 1) * gap;
    const mid = new THREE.Vector3(...lo.map((v, a) => (v + hi[a]) / 2)), r = Math.hypot(...hi.map((v, a) => v - lo[a])) / 2;
    const dist = (r / Math.sin((camera.fov * Math.PI) / 360) / Math.min(1, camera.aspect)) * (gap ? 1 : 0.86);
    goal = { mid, dist };
    if (jump || still) { const d = camera.position.clone().sub(controls.target).normalize(); controls.target.copy(mid); camera.position.copy(mid).addScaledVector(d, dist); goal = null; }
  }
  controls.addEventListener('start', () => { goal = null; });

  function setBuild(b, fresh) {
    B = b; atlas = new Atlas();
    shared.tiles.value?.dispose(); shared.tiles.value = null;
    const [W, H, L] = b.size, r = Math.hypot(W, H, L) / 2, mid = new THREE.Vector3(W / 2, H * 0.45, L / 2);
    if (fresh) { controls.target.set(0, 0, 0); camera.position.set(0.62, 0.52, 0.8); }
    sun.target.position.copy(mid);
    sun.position.copy(mid).add(new THREE.Vector3(-0.45, 0.8, 0.55).normalize().multiplyScalar(r * 2));
    Object.assign(sun.shadow.camera, { left: -r * 1.1, right: r * 1.1, top: r * 1.1, bottom: -r * 1.1, near: 0.1, far: r * 4.2 });
    sun.shadow.camera.updateProjectionMatrix();
  }

  /** Where a picture of this shape lies in the stage, as large as it fits. */
  function frame(aspect) { const { clientWidth: w, clientHeight: h } = stage, k = Math.min(w / aspect, h); return { left: (w - k * aspect) / 2, top: (h - k) / 2, width: k * aspect, height: k }; }
  /** Stand exactly where a picture was taken, so that it can be laid over the view. null goes back to looking around freely. */
  function pose(cam, aspect) {
    posed = cam && { cam, aspect };
    controls.enabled = !cam;
    goal = null;
    if (!cam) { camera.fov = 32; camera.near = 0.5; const back = camera.position.clone().sub(controls.target); if (back.lengthSq() < 1) back.set(0.62, 0.52, 0.8); return resize(); }
    const yaw = (cam.yaw * Math.PI) / 180, pitch = (cam.pitch * Math.PI) / 180, eye = new THREE.Vector3(...cam.eye.map((v, i) => v - B.origin[i]));
    camera.position.copy(eye);
    camera.up.set(0, 1, 0);
    camera.lookAt(eye.x - Math.sin(yaw) * Math.cos(pitch), eye.y - Math.sin(pitch), eye.z - Math.cos(yaw) * Math.cos(pitch));
    camera.near = 0.1;
    resize();
  }
  function resize() {
    const { clientWidth: w, clientHeight: h } = stage;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // The picture may be shorter than the stage: widen the view so that both show the same thing at the same size.
    if (posed) camera.fov = (Math.atan((Math.tan((posed.cam.fov * Math.PI) / 360) * h) / frame(posed.aspect).height) * 360) / Math.PI;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(stage);
  resize();
  let last = performance.now();
  renderer.setAnimationLoop(now => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    shared.gap.value = still ? wantGap : shared.gap.value + (wantGap - shared.gap.value) * Math.min(1, dt * 7);
    if (!still) markMat.opacity = 0.38 + Math.sin(now / 260) * 0.16;
    if (goal) {
      const f = Math.min(1, dt * 6), d = camera.position.clone().sub(controls.target), len = d.length();
      controls.target.lerp(goal.mid, f);
      camera.position.copy(controls.target).addScaledVector(d.normalize(), len + (goal.dist - len) * f);
      if (controls.target.distanceTo(goal.mid) < 0.02 && Math.abs(len - goal.dist) < 0.05) goal = null;
    }
    if (!posed) controls.update();
    if (B) renderer.render(scene, camera);
  });
  return { setBuild, draw, aim, xyz, pose, frame };
}
