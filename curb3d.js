/*
  POST & PORCH - "Build Your Curb" hero scene, real 3D (build v0.2, 2026-11-29)
  three.js r170 via importmap. Reads state from window.__pp.S and the 'pp:state' event on #scene.
  If WebGL or this module fails, nothing changes: the 2D composite in #scene stays as the fallback.
  Units are metres. Ground is y=0. The street/camera side is +z, the house is at -z.
*/
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';

const host = document.getElementById('scene');
const RM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
const FONT_URL = 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/fonts/helvetiker_regular.typeface.json';

function webglOK() {
  try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); }
  catch (e) { return false; }
}

/* ---------- layout constants ---------- */
const MB = { x: -0.45, z: 0, W: 0.24, H: 0.28, D: 0.5, base: 0.82 };   // Malone Regular, top of box at ~1.10 m
const HZ = -2.1;                       // house wall front face
const DOOR_X = 1.45;
const LAMP = { x: 0.3, y: 1.78 };       // gooseneck on the wall between the mailbox and the door
const PL = { x: 0.42, z: -0.62 };       // Serene planter
const TARGET = new THREE.Vector3(-0.08, 0.98, -0.5);
const YAW0 = 0.55, PITCH0 = 0.1, RADIUS = 4.7, YAW_RANGE = 0.61, PITCH_MIN = 0.04, PITCH_MAX = 0.27;

/* ---------- small helpers ---------- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const easeOut = (k) => 1 - Math.pow(1 - k, 3);
const easeBack = (k) => { const c = 1.4; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function canvasTex(w, h, draw, opts = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (opts.color !== false) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/* ---------- procedural textures (no extra downloads) ---------- */
function grassTex() {
  return canvasTex(512, 512, (g, w, h) => {
    const r = rng(7);
    g.fillStyle = '#5a7639'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) { // soft patches
      const x = r() * w, y = r() * h, rad = 30 + r() * 70;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      const c = r() < .5 ? 'rgba(62,86,38,.35)' : 'rgba(128,140,72,.22)';
      gr.addColorStop(0, c); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    for (let i = 0; i < 9000; i++) { // blades
      const x = r() * w, y = r() * h, l = 3 + r() * 7, a = -Math.PI / 2 + (r() - .5) * 1.2;
      const L = 22 + r() * 24, S = 22 + r() * 22;
      g.strokeStyle = `hsl(${78 + r() * 26},${S}%,${L}%)`; g.lineWidth = .8 + r() * .8;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
  });
}
function concreteTex(joints) {
  return canvasTex(512, 512, (g, w, h) => {
    const r = rng(11);
    g.fillStyle = '#b9b4aa'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 14000; i++) { const v = 150 + r() * 70 | 0; g.fillStyle = `rgba(${v},${v - 3},${v - 8},.35)`; g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2); }
    for (let i = 0; i < 25; i++) { const x = r() * w, y = r() * h, rad = 40 + r() * 90; const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, 'rgba(120,115,105,.12)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - rad, y - rad, 2 * rad, 2 * rad); }
    if (joints) { g.strokeStyle = 'rgba(80,76,70,.55)'; g.lineWidth = 3; g.strokeRect(1.5, 1.5, w - 3, h - 3); }
  });
}
function brickTex() {
  // one tile = 1.2 m x 1.2 m: 16 courses of 75 mm, bricks 230 mm incl. mortar
  const maps = {};
  const draw = (bump) => (g, w, h) => {
    const r = rng(23), rows = 16, rowH = h / rows, bw = w / 5.2;
    g.fillStyle = bump ? '#202020' : '#b8ab98'; g.fillRect(0, 0, w, h);          // mortar
    for (let y = 0; y < rows; y++) {
      const off = (y % 2) * bw / 2;
      for (let x = -1; x < 7; x++) {
        const bx = x * bw + off, by = y * rowH, m = 4;
        if (bump) { g.fillStyle = '#d8d8d8'; }
        else { const hue = 8 + r() * 10, sat = 38 + r() * 18, lig = 26 + r() * 14 - (r() < .12 ? 8 : 0); g.fillStyle = `hsl(${hue},${sat}%,${lig}%)`; }
        g.fillRect(bx + m / 2, by + m / 2, bw - m, rowH - m);
        if (!bump) for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(0,0,0,${r() * .12})`; g.fillRect(bx + r() * bw, by + r() * rowH, 2, 2); }
      }
    }
  };
  maps.map = canvasTex(1024, 1024, draw(false));
  maps.bump = canvasTex(1024, 1024, draw(true), { color: false });
  return maps;
}
function speckTex() { // powder-coat micro roughness variation
  return canvasTex(256, 256, (g, w, h) => {
    const r = rng(5); g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { const v = 105 + r() * 50 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(r() * w, r() * h, 1, 1); }
  }, { color: false });
}
function woodTex() {
  return canvasTex(128, 512, (g, w, h) => {
    const r = rng(3); g.fillStyle = '#7d6149'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) { const x = r() * w; g.strokeStyle = `rgba(${50 + r() * 40 | 0},${35 + r() * 25 | 0},20,${.15 + r() * .25})`; g.lineWidth = 1 + r() * 2; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 4, h * .3, x - 4, h * .6, x + 2, h); g.stroke(); }
  });
}
function leafTex() {
  return canvasTex(256, 256, (g, w, h) => {
    const r = rng(17); g.fillStyle = '#2c4423'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { const x = r() * w, y = r() * h, s = 2 + r() * 5; g.fillStyle = `hsl(${85 + r() * 30},${28 + r() * 25}%,${12 + r() * 26}%)`; g.beginPath(); g.ellipse(x, y, s, s * .55, r() * 3.14, 0, 6.29); g.fill(); }
  });
}
function glassTex() { // soft sky reflection, lighter at the top
  return canvasTex(64, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#c9d6df'); gr.addColorStop(.45, '#8496a3'); gr.addColorStop(1, '#55626c');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
}
function blobTex() {
  return canvasTex(128, 128, (g, w, h) => {
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(0,0,0,.85)'); gr.addColorStop(.45, 'rgba(0,0,0,.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
}
function glowTex() {
  return canvasTex(128, 128, (g, w, h) => {
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,240,210,1)'); gr.addColorStop(.18, 'rgba(255,205,140,.75)'); gr.addColorStop(.5, 'rgba(255,170,90,.18)'); gr.addColorStop(1, 'rgba(255,160,80,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
}

/* ======================= SCENE BUILD ======================= */
function buildWorld(scene, renderer) {
  const W = {};
  /* lights */
  W.hemi = new THREE.HemisphereLight(0xdfe9f5, 0x5d6b3a, .72); scene.add(W.hemi);
  W.sun = new THREE.DirectionalLight(0xfff0da, 2.9);
  W.sun.position.set(-4.2, 4.6, 2.2); W.sun.target.position.set(0, 0, -0.6);
  W.sun.castShadow = true; W.sun.shadow.mapSize.set(2048, 2048);
  Object.assign(W.sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 18 });
  W.sun.shadow.bias = -0.0004; W.sun.shadow.normalBias = 0.025; W.sun.shadow.radius = 5;
  scene.add(W.sun, W.sun.target);

  /* ground: lawn, sidewalk, walk, step */
  const grass = grassTex(); grass.repeat.set(30, 30);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ map: grass, roughness: 1, metalness: 0 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

  const slab = concreteTex(true); slab.repeat.set(28 / 1.2, 1);
  const walkMat = new THREE.MeshStandardMaterial({ map: slab, roughness: .92 });
  const side = new THREE.Mesh(new THREE.BoxGeometry(28, .06, 1.2), walkMat);
  side.position.set(0, .03, 1.2); side.receiveShadow = true; scene.add(side);
  const curb = new THREE.Mesh(new THREE.BoxGeometry(28, .14, .9), new THREE.MeshStandardMaterial({ color: 0x5b5a57, roughness: .95 }));
  curb.position.set(0, -.06, 2.25); curb.receiveShadow = true; scene.add(curb);  // road edge, mostly out of frame

  const slab2 = concreteTex(true); slab2.repeat.set(1, (MB.z + .6 - HZ) / 1.1);
  const path = new THREE.Mesh(new THREE.BoxGeometry(1.1, .04, MB.z + .6 - HZ), new THREE.MeshStandardMaterial({ map: slab2, roughness: .92 }));
  path.position.set(DOOR_X, .02, (MB.z + .6 + HZ) / 2); path.receiveShadow = true; scene.add(path);
  const step = new THREE.Mesh(new RoundedBoxGeometry(1.5, .17, .42, 2, .012), new THREE.MeshStandardMaterial({ map: concreteTex(false), roughness: .9 }));
  step.position.set(DOOR_X, .085, HZ + .21); step.castShadow = step.receiveShadow = true; scene.add(step);

  /* house facade: softer and simpler than the products */
  const br = brickTex(); br.map.repeat.set(40 / 1.2, 3.2 / 1.2); br.bump.repeat.copy(br.map.repeat);
  const brick = new THREE.MeshStandardMaterial({ map: br.map, bumpMap: br.bump, bumpScale: 1.2, roughness: .95 });
  const wall = new THREE.Mesh(new THREE.BoxGeometry(40, 3.2, .3), brick);
  wall.position.set(0, 1.6, HZ - .15); wall.receiveShadow = true; scene.add(wall);
  const trim = new THREE.MeshStandardMaterial({ color: 0xe9dfcc, roughness: .7 });
  const found = new THREE.Mesh(new THREE.BoxGeometry(40, .16, .04), new THREE.MeshStandardMaterial({ color: 0x8f8a80, roughness: .95 }));
  found.position.set(0, .08, HZ + .02); found.receiveShadow = true; scene.add(found);
  const eave = new THREE.Mesh(new THREE.BoxGeometry(40, .22, .55), trim);
  eave.position.set(0, 3.08, HZ + .2); eave.castShadow = eave.receiveShadow = true; scene.add(eave);

  const add = (geo, mat, x, y, z, cast = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; scene.add(m); return m; };
  // door: recessed slab inside a protruding cream frame, with sidelight
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x1f3d63, roughness: .55, metalness: .05 });
  add(new THREE.BoxGeometry(.92, 2.04, .04), doorMat, DOOR_X, 1.02 + .17, HZ + .01, false);
  const panelMat = new THREE.MeshStandardMaterial({ color: 0x24456e, roughness: .55 });
  for (const [px, py] of [[-.2, .55], [.2, .55], [-.2, -.35], [.2, -.35]]) add(new RoundedBoxGeometry(.3, py > 0 ? .62 : .95, .025, 2, .008), panelMat, DOOR_X + px, 1.19 + py * (py > 0 ? 1 : 1) + (py > 0 ? .02 : -.05), HZ + .035, false);
  add(new THREE.SphereGeometry(.028, 16, 12), new THREE.MeshStandardMaterial({ color: 0xc9a45a, metalness: 1, roughness: .3 }), DOOR_X + .36, 1.2, HZ + .06);
  for (const [w, h, x, y] of [[.08, 2.25, DOOR_X - .5, 1.3], [.08, 2.25, DOOR_X + .5, 1.3], [1.08, .1, DOOR_X, 2.33]]) add(new THREE.BoxGeometry(w, h, .1), trim, x, y, HZ + .03);
  const glass = new THREE.MeshStandardMaterial({ map: glassTex(), roughness: .12, metalness: .3, emissive: 0xffa04a, emissiveIntensity: 0 });
  W.glass = glass;
  add(new THREE.BoxGeometry(.3, 1.9, .02), glass, DOOR_X - .72, 1.3, HZ + .005, false);
  for (const [w, h, x, y] of [[.06, 2.1, DOOR_X - .9, 1.27], [.34, .06, DOOR_X - .72, .3], [.34, .06, DOOR_X - .72, 2.28]]) add(new THREE.BoxGeometry(w, h, .08), trim, x, y, HZ + .03);
  // windows
  for (const wx of [-5.6, -2.25, 3.4, 6.6]) {
    add(new THREE.BoxGeometry(1.5, 1.35, .02), glass, wx, 1.75, HZ + .005, false);
    for (const [w, h, x, y] of [[1.62, .07, 0, .7], [1.62, .07, 0, -.7], [.07, 1.45, -.78, 0], [.07, 1.45, .78, 0], [.05, 1.35, 0, 0], [1.5, .04, 0, .15]]) add(new THREE.BoxGeometry(w, h, .08), trim, wx + x, 1.75 + y, HZ + .03);
    add(new RoundedBoxGeometry(1.75, .07, .16, 2, .01), new THREE.MeshStandardMaterial({ color: 0x8d4a35, roughness: .9 }), wx, 1.02, HZ + .07);
  }
  // downpipe
  add(new THREE.CylinderGeometry(.045, .045, 3, 16), trim, -1.2, 1.5, HZ + .08);
  // low shrubs under the left window, deliberately soft
  const lt = leafTex(); lt.repeat.set(3, 2); const shrubMat = new THREE.MeshStandardMaterial({ map: lt, bumpMap: lt, bumpScale: 3, roughness: 1 });
  const r = rng(41);
  for (let i = 0; i < 5; i++) {
    const g = new THREE.IcosahedronGeometry(.36 + r() * .12, 6), p = g.attributes.position, v = new THREE.Vector3();
    for (let k = 0; k < p.count; k++) { v.fromBufferAttribute(p, k); v.multiplyScalar(1 + Math.sin(v.x * 9 + i) * Math.cos(v.z * 7 + v.y * 5) * .07); v.y *= .75; p.setXYZ(k, v.x, v.y, v.z); }
    g.computeVertexNormals();
    add(g, shrubMat, -3.3 + i * .55 + r() * .1, .22, HZ + .45 + r() * .1);
  }
  const blob = blobTex();
  W.blob = (sz, op) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(sz, sz), new THREE.MeshBasicMaterial({ map: blob, transparent: true, opacity: op, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = .003; m.renderOrder = 1; return m; };
  return W;
}

/* ======================= PRODUCTS ======================= */
function shadowed(o) { o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return o; }

function buildMailbox(speck) {
  const P = {};
  P.coat = new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: .5, metalness: .25, roughnessMap: speck });
  P.postMat = new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: .5, metalness: .25, roughnessMap: speck });
  const dark = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: .45, metalness: .4 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xd6d8da, roughness: .22, metalness: 1 });
  const red = new THREE.MeshStandardMaterial({ color: 0xc8231d, roughness: .42, metalness: .15 });
  const { W, H, D } = MB;

  const root = new THREE.Group(); root.position.set(MB.x, 0, MB.z);
  /* box */
  const box = new THREE.Group(); box.position.y = MB.base; root.add(box);
  const body = new THREE.Mesh(new RoundedBoxGeometry(W, H, D, 4, .009), P.coat); body.position.y = H / 2; box.add(body);
  const door = new THREE.Mesh(new RoundedBoxGeometry(W + .014, H + .01, .02, 3, .005), P.coat); door.position.set(0, H / 2, D / 2 + .006); box.add(door);
  const inset = new THREE.Mesh(new RoundedBoxGeometry(W - .026, H - .036, .006, 2, .0022), P.coat); inset.position.set(0, H / 2 - .004, D / 2 + .018); box.add(inset);
  const bracket = new THREE.Mesh(new RoundedBoxGeometry(.09, .038, .024, 2, .004), dark); bracket.position.set(.004, H * .55, D / 2 + .03); bracket.rotation.x = -.35; box.add(bracket);
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(.0045, .0045, .115, 16), chrome); bar.rotation.z = Math.PI / 2; bar.position.set(-.01, H * .6, D / 2 + .044); box.add(bar);
  // flag: right-angle triangle on the street-facing side, near the front top corner
  const tri = new THREE.Shape(); tri.moveTo(0, 0); tri.lineTo(.105, 0); tri.lineTo(0, -.062); tri.lineTo(0, 0);
  const flag = new THREE.Mesh(new THREE.ExtrudeGeometry(tri, { depth: .004, bevelEnabled: true, bevelThickness: .001, bevelSize: .001, bevelSegments: 1 }), red);
  flag.rotation.y = Math.PI / 2; flag.position.set(W / 2 + .007, H - .006, D / 2 - .1); box.add(flag);
  for (const dz of [-.005, -.1]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(.005, .005, .006, 12), chrome); b.rotation.z = Math.PI / 2; b.position.set(W / 2 + .013, H - .02, D / 2 - .1 + dz); box.add(b); }
  const fb = new THREE.Mesh(new THREE.BoxGeometry(.006, .02, .014), dark); fb.position.set(W / 2 + .004, H - .015, D / 2 - .09); box.add(fb);
  // underside mounting plate
  const plate = new THREE.Mesh(new RoundedBoxGeometry(.17, .012, .3, 2, .004), dark); plate.position.y = -.006; box.add(plate);

  /* matching metal post (scales in from the ground) */
  const post = new THREE.Group(); root.add(post);
  const shaft = new THREE.Mesh(new RoundedBoxGeometry(.1, MB.base - .012, .1, 3, .007), P.postMat); shaft.position.y = (MB.base - .012) / 2; post.add(shaft);
  const foot = new THREE.Mesh(new RoundedBoxGeometry(.2, .014, .2, 2, .005), P.postMat); foot.position.y = .007; post.add(foot);
  for (const [bx, bz] of [[-.075, -.075], [.075, -.075], [-.075, .075], [.075, .075]]) { const bolt = new THREE.Mesh(new THREE.CylinderGeometry(.008, .008, .012, 6), dark); bolt.position.set(bx, .018, bz); post.add(bolt); }
  /* the plain wooden post most curbs start with */
  const wood = new THREE.Group(); root.add(wood);
  const wtex = woodTex(); wtex.repeat.set(1, 1);
  const ws = new THREE.Mesh(new RoundedBoxGeometry(.09, MB.base - .012, .09, 2, .006), new THREE.MeshStandardMaterial({ map: wtex, roughness: .88 })); ws.position.y = (MB.base - .012) / 2; wood.add(ws);

  /* house numbers live on the street-facing side */
  const nums = new THREE.Group(); nums.position.set(W / 2 + .001, H / 2, -.02); nums.rotation.y = Math.PI / 2; box.add(nums);
  P.numMat = new THREE.MeshStandardMaterial({ color: 0xdfe1e4, roughness: .3, metalness: .9 });

  P.root = shadowed(root); P.box = box; P.post = post; P.wood = wood; P.nums = nums;
  return P;
}

function buildPlanter(speck) {
  const g = new THREE.Group(); g.position.set(PL.x, 0, PL.z);
  const prof = [[0, 0], [.13, 0], [.165, .012], [.198, .06], [.226, .16], [.242, .28], [.246, .38], [.24, .46], [.228, .52], [.222, .548], [.212, .556], [.198, .552], [.194, .52]].map(([r, y]) => new THREE.Vector2(r, y));
  const pot = new THREE.Mesh(new THREE.LatheGeometry(prof, 72), new THREE.MeshStandardMaterial({ color: 0x232425, roughness: .78, metalness: 0, roughnessMap: speck }));
  g.add(pot);
  const soil = new THREE.Mesh(new THREE.CircleGeometry(.196, 40), new THREE.MeshStandardMaterial({ color: 0x2d2219, roughness: 1 }));
  soil.rotation.x = -Math.PI / 2; soil.position.y = .515; g.add(soil);
  // ornamental grass: instanced bent, tapered blades
  const blade = new THREE.PlaneGeometry(.02, 1, 1, 6); const p = blade.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i) + .5; p.setXYZ(i, p.getX(i) * (1 - y * .92), y, y * y * .32); }
  blade.computeVertexNormals();
  const N = 420, inst = new THREE.InstancedMesh(blade, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .92, metalness: 0, side: THREE.DoubleSide }), N);
  const r = rng(99), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
  for (let i = 0; i < N; i++) {
    const a = r() * Math.PI * 2, rad = Math.sqrt(r()) * .17, h = .32 + r() * .3;
    e.set(0, -a + Math.PI / 2, 0); q.setFromEuler(e);
    const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), .12 + (rad / .17) * .55 + r() * .15);
    q.multiply(tilt);
    m.compose(new THREE.Vector3(Math.cos(a) * rad, .51, Math.sin(a) * rad), q, new THREE.Vector3(1, h, h));
    inst.setMatrixAt(i, m);
    inst.setColorAt(i, c.setHSL(.25 + r() * .06, .4 + r() * .2, .16 + r() * .12));
  }
  inst.castShadow = true; g.add(inst);
  pot.castShadow = pot.receiveShadow = true;
  return g;
}

function buildLamp(glowMap) {
  const L = {};
  const g = new THREE.Group(); g.position.set(LAMP.x, LAMP.y, HZ);
  const black = new THREE.MeshStandardMaterial({ color: 0x1b1b1c, roughness: .45, metalness: .35 });
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(.068, .072, .03, 40), black); plate.rotation.x = Math.PI / 2; plate.position.z = .015; g.add(plate);
  const curve = new THREE.CatmullRomCurve3([[0, 0, .02], [0, .005, .09], [0, .05, .16], [0, .14, .21], [0, .19, .27], [0, .16, .32], [0, .08, .335], [0, .02, .335]].map((a) => new THREE.Vector3(...a)));
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 64, .011, 12, false), black));
  const sh = new THREE.Group(); sh.position.set(0, .02, .335); g.add(sh);
  const prof = [[.03, 0], [.036, -.005], [.036, -.06], [.048, -.072], [.072, -.1], [.09, -.128], [.1, -.152], [.104, -.162]].reverse().map(([r, y]) => new THREE.Vector2(r, y)); // bottom-up so normals face out
  sh.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 56), black));
  const innerMat = new THREE.MeshStandardMaterial({ color: 0xf2efe8, roughness: .5, side: THREE.BackSide, emissive: 0xffd9a0, emissiveIntensity: 0 });
  sh.add(new THREE.Mesh(new THREE.LatheGeometry(prof.map((v) => new THREE.Vector2(v.x - .003, v.y)), 56), innerMat));
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff4e0, emissive: 0xffd49a, emissiveIntensity: 0 });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(.03, 20, 14), bulbMat); bulb.position.y = -.1; sh.add(bulb);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, color: 0xffd7a0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.scale.set(.75, .75, 1); glow.position.y = -.14; sh.add(glow);
  // light from the shade: a warm spot thrown forward-down over the post, numbers and lawn, plus a soft wall wash
  const spot = new THREE.SpotLight(0xffc98a, 0, 0, .66, .85, 2);
  spot.position.set(0, -.176, 0); sh.add(spot);
  spot.target.position.set(MB.x - LAMP.x + .25, .25 - LAMP.y, MB.z - HZ - .335); sh.add(spot.target);
  spot.castShadow = true; spot.shadow.mapSize.set(1024, 1024); spot.shadow.bias = -.0006; spot.shadow.normalBias = .02; spot.shadow.camera.near = .1;
  const wash = new THREE.PointLight(0xffc68a, 0, 3.2, 2); wash.position.set(0, -.2, .1); sh.add(wash);
  L.group = shadowed(g);
  // warm bounce off the lit lawn and wall: stands in for indirect light so the street-facing side of the box and post read
  L.bounce = new THREE.PointLight(0xffb978, 0, 2.6, 2); L.bounce.position.set(MB.x + .62, .62, MB.z + .5); L.spot = spot; L.wash = wash; L.inner = innerMat; L.bulb = bulbMat; L.glow = glow;
  return L;
}

/* ======================= INIT ======================= */
function init() {
  const canvas = document.createElement('canvas'); canvas.className = 'c3d'; canvas.setAttribute('aria-hidden', 'true');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  host.insertBefore(canvas, host.firstChild);

  const scene = new THREE.Scene();
  const DAY_BG = new THREE.Color(0xcad8e4), NIGHT_BG = new THREE.Color(0x0a1222);
  scene.background = DAY_BG.clone();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .55;
  const cam = new THREE.PerspectiveCamera(34, 1, .1, 60);

  const speck = speckTex();
  const world = buildWorld(scene, renderer);
  const mb = buildMailbox(speck); scene.add(mb.root);
  const planter = buildPlanter(speck); scene.add(planter);
  const mbBlob = world.blob(.42, .55); mbBlob.position.x = MB.x; mbBlob.position.z = MB.z; scene.add(mbBlob);
  const plBlob = world.blob(.85, .6); plBlob.position.x = PL.x; plBlob.position.z = PL.z; scene.add(plBlob);
  const lamp = buildLamp(glowTex()); scene.add(lamp.group, lamp.bounce);
  const rust = new THREE.TextureLoader().load('img/tex-corten-side.webp', () => { dirty = true; });
  rust.colorSpace = THREE.SRGBColorSpace; rust.wrapS = rust.wrapT = THREE.RepeatWrapping;

  /* ---------- numbers ---------- */
  let font = null, numStr = null;
  new FontLoader().load(FONT_URL, (f) => { font = f; numStr = null; dirty = true; }, undefined, () => { font = 'fail'; numStr = null; dirty = true; });
  function setNumbers(str) {
    if (str === numStr || font === null) return; numStr = str;
    while (mb.nums.children.length) { const c = mb.nums.children.pop(); c.geometry.dispose(); }
    if (!str) return;
    let geo;
    if (font !== 'fail') {
      geo = new TextGeometry(str, { font, size: .085, depth: .005, curveSegments: 6, bevelEnabled: true, bevelThickness: .0008, bevelSize: .0006, bevelSegments: 1 });
    } else {
      geo = new THREE.BoxGeometry(.05 * str.length, .085, .004); // last resort: a plaque where the numbers go
    }
    geo.computeBoundingBox(); const bb = geo.boundingBox;
    geo.translate(-(bb.max.x + bb.min.x) / 2, -(bb.max.y + bb.min.y) / 2, 0);
    const m = new THREE.Mesh(geo, mb.numMat); m.castShadow = true; mb.nums.add(m);
  }

  /* ---------- animated parts ---------- */
  const parts = {
    post: { k: 0, to: 0 }, wood: { k: 1, to: 1 }, planter: { k: 0, to: 0 }, lamp: { k: 0, to: 0 }, nums: { k: 0, to: 0 }, night: { k: 0, to: 0 }
  };
  let lastColour = null, dirty = true;
  const S0 = { colour: 'black', post: false, nums: '', finish: 'silver', planter: false, lamp: false, night: false, step: 0 };
  function readS() { return (window.__pp && window.__pp.S) || S0; }
  function sync() {
    const S = readS(), COL = (window.__pp && window.__pp.COL) || {};
    if (S.colour !== lastColour) {
      lastColour = S.colour; const c = COL[S.colour] || { hex: '#2b2b2b' };
      const corten = S.colour === 'corten';
      mb.coat.color.set(corten ? 0xffffff : c.hex); mb.coat.map = corten ? rust : null;
      mb.coat.roughness = corten ? .8 : .5; mb.coat.metalness = corten ? .15 : .25; mb.coat.needsUpdate = true;
      // blue and green bundles ship with a white / black post
      const pc = S.colour === 'blue' ? '#f0eff2' : S.colour === 'green' ? '#2b2b2b' : (corten ? '#ffffff' : c.hex);
      mb.postMat.color.set(pc); mb.postMat.map = corten ? rust : null; mb.postMat.roughness = mb.coat.roughness; mb.postMat.needsUpdate = true;
    }
    const d = String(S.nums || '').replace(/\D/g, '').slice(0, 5);
    const show = d || (S.step === 2 ? '214' : '');
    if (show) setNumbers(show);
    mb.numMat.color.set(S.finish === 'brass' ? 0xc8a463 : 0xdfe1e4);
    parts.post.to = S.post ? 1 : 0; parts.wood.to = S.post ? 0 : 1;
    parts.planter.to = S.planter ? 1 : 0; parts.lamp.to = S.lamp ? 1 : 0;
    parts.nums.to = show ? 1 : 0; parts.night.to = S.night ? 1 : 0;
    dirty = true;
  }
  host.addEventListener('pp:state', sync);

  function applyParts(dt) {
    let moving = false;
    for (const k in parts) {
      const p = parts[k], spd = k === 'night' ? 1.6 : 2.4;
      if (p.k !== p.to) { moving = true; p.k = RM ? p.to : (p.to > p.k ? Math.min(p.to, p.k + dt * spd) : Math.max(p.to, p.k - dt * spd)); }
    }
    const tiny = 1e-4;
    const ys = (k) => Math.max(tiny, easeOut(parts[k].k));
    mb.post.scale.set(1, ys('post'), 1); mb.post.visible = parts.post.k > 0;
    mb.wood.scale.set(1, ys('wood'), 1); mb.wood.visible = parts.wood.k > 0;
    const pk = parts.planter.k; planter.scale.setScalar(Math.max(tiny, pk < 1 ? easeBack(pk) : 1)); planter.visible = pk > 0; plBlob.material.opacity = .6 * easeOut(pk); plBlob.visible = pk > 0;
    const nk = parts.nums.k; mb.nums.scale.setScalar(Math.max(tiny, nk < 1 ? easeBack(nk) : 1)); mb.nums.visible = nk > 0;
    const lk = parts.lamp.k; lamp.group.scale.setScalar(Math.max(tiny, lk < 1 ? easeBack(lk) : 1)); lamp.group.visible = lk > 0;
    // day <-> after dark
    const n = easeOut(parts.night.k), on = n * lk;
    scene.background.copy(DAY_BG).lerp(NIGHT_BG, n);
    world.hemi.intensity = THREE.MathUtils.lerp(.72, .1, n);
    world.hemi.color.setHex(0xdfe9f5).lerp(new THREE.Color(0x4a5d92), n);
    world.hemi.groundColor.setHex(0x5d6b3a).lerp(new THREE.Color(0x0d1220), n);
    world.sun.intensity = THREE.MathUtils.lerp(2.9, .12, n);
    world.sun.color.setHex(0xfff0da).lerp(new THREE.Color(0x9db2ff), n);
    scene.environmentIntensity = THREE.MathUtils.lerp(.5, .04, n);
    world.glass.emissiveIntensity = .07 * n;
    lamp.spot.intensity = 52 * on; lamp.wash.intensity = 1.1 * on; lamp.bounce.intensity = 1.6 * on;
    lamp.inner.emissiveIntensity = 1.4 * on; lamp.bulb.emissiveIntensity = 6 * on; lamp.glow.material.opacity = .95 * on;
    return moving;
  }

  /* ---------- camera rig: gentle clamped orbit ---------- */
  let yaw = YAW0, pitch = PITCH0, yawT = YAW0, pitchT = PITCH0, touched = false, orbitSent = false, drag = null;
  function placeCam() {
    cam.position.set(TARGET.x + RADIUS * Math.cos(pitch) * Math.sin(yaw), TARGET.y + RADIUS * Math.sin(pitch), TARGET.z + RADIUS * Math.cos(pitch) * Math.cos(yaw));
    cam.lookAt(TARGET);
  }
  canvas.addEventListener('pointerdown', (e) => { touched = true; drag = { x: e.clientX, y: e.clientY, yaw: yawT, pitch: pitchT, mode: null, mouse: e.pointerType === 'mouse' }; });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.mode) {
      if (Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy)) {
        drag.mode = 'orbit'; try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
        if (!orbitSent && window.__pp && window.__pp.interact) { orbitSent = true; window.__pp.interact('build_curb', 'orbit', { colour: readS().colour }); }
      } else if (Math.abs(dy) > 6) { drag.mode = 'scroll'; }
    }
    if (drag.mode === 'orbit') {
      yawT = clamp(drag.yaw - dx * .006, YAW0 - YAW_RANGE, YAW0 + YAW_RANGE);
      pitchT = clamp(drag.pitch + dy * (drag.mouse ? .003 : .0015), PITCH_MIN, PITCH_MAX);
      dirty = true; wake();
    }
  });
  const end = () => { drag = null; };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end); canvas.addEventListener('lostpointercapture', end);

  /* ---------- sizing, visibility, loop ---------- */
  function resize() {
    const w = host.clientWidth || 1, h = host.clientHeight || 1;
    renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); dirty = true; wake();
  }
  new ResizeObserver(resize).observe(host);
  let visible = true, raf = 0, last = 0, shown = false;
  new IntersectionObserver((en) => { visible = en[0].isIntersecting; if (visible) wake(); }, { threshold: 0 }).observe(host);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); host.classList.remove('is3d'); cancelAnimationFrame(raf); raf = 0; });

  function wake() { if (!raf && visible && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); } }
  function frame(t) {
    raf = 0;
    if (!visible || document.hidden) return;
    const dt = last ? Math.min(.05, (t - last) / 1000) : .016; last = t;
    if (!touched && !RM) { yawT = YAW0 + Math.sin(t * .00022) * .2; dirty = true; }
    const moving = applyParts(dt);
    const ease = RM ? 1 : .14;
    yaw += (yawT - yaw) * ease; pitch += (pitchT - pitch) * ease;
    const settling = Math.abs(yawT - yaw) > 1e-4 || Math.abs(pitchT - pitch) > 1e-4;
    if (dirty || moving || settling) {
      placeCam(); renderer.render(scene, cam); dirty = false;
      if (!shown) { shown = true; host.classList.add('is3d'); host.dataset.render = '3d'; }
    }
    if (moving || settling || dirty || (!touched && !RM) || drag) raf = requestAnimationFrame(frame);
  }
  sync(); resize(); wake();
  window.__curb3d = { renderer, scene, cam, parts, setView: (y, p) => { touched = true; yawT = yaw = YAW0 + y; pitchT = pitch = clamp(PITCH0 + (p || 0), PITCH_MIN, PITCH_MAX); dirty = true; wake(); } };
}

/* ======================= BOOT ======================= */
if (host && webglOK() && !/[?&]no3d\b/.test(location.search)) {
  try { init(); }
  catch (e) {
    console.warn('[curb3d] WebGL scene unavailable, keeping the 2D preview', e);
    host.classList.remove('is3d'); const c = host.querySelector('canvas.c3d'); if (c) c.remove();
  }
}
