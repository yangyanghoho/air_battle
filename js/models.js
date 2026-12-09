// 低多边形模型、地面贴图、关卡场景配色。全部程序生成，无外部素材。
import * as THREE from "./vendor/three.module.min.js";

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];

/* ---------- 场景配色（每个关卡一个场景；亮色 / 暗色各一套天空） ---------- */
export const BIOMES = [
  { name: "翠绿平原", ground: ["#4f9a4a", "#5aa852", "#46893f", "#6bb35a"], line: "#2f6a35", deco: { col: "#2f7a3a", sx: 1, sy: 1.2 },
    light: ["#8fc9ff", "#e9f6ff"], dark: ["#070b22", "#26356a"] },
  { name: "碧蓝海湾", ground: ["#2f7fc4", "#3a8fd3", "#2a74b6", "#4aa0e0"], line: "#bfe4ff", deco: { col: "#d9c58f", sx: 1.8, sy: 0.3 },
    light: ["#7fd0ff", "#f1fbff"], dark: ["#050a1c", "#1b4a7a"] },
  { name: "金色沙漠", ground: ["#d9b66a", "#e2c077", "#cfa85a", "#ecd08c"], line: "#a77d3a", deco: { col: "#b5793c", sx: 1.4, sy: 0.8 },
    light: ["#ffc98a", "#fff1d6"], dark: ["#120a1f", "#5a3a52"] },
  { name: "极地雪原", ground: ["#e8f0f8", "#dbe7f3", "#f4f8fc", "#cfdcec"], line: "#9db5d0", deco: { col: "#5aa7a0", sx: 0.9, sy: 1.3 },
    light: ["#b9d6ff", "#f4f9ff"], dark: ["#060a1e", "#3a4f86"] },
];

const tileCache = new Map();
export function groundTexture(i) {
  if (tileCache.has(i)) return tileCache.get(i);
  const b = BIOMES[i % BIOMES.length], S = 256, c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d");
  g.fillStyle = b.ground[0]; g.fillRect(0, 0, S, S);
  const wrap = (fn) => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) fn(ox, oy); };
  for (let n = 0; n < 46; n++) {
    const cx = rnd(0, S), cy = rnd(0, S), r = rnd(14, 44); g.fillStyle = pick(b.ground);
    wrap((ox, oy) => {
      g.beginPath();
      for (let k = 0; k < 7; k++) { const a = (k / 7) * 6.283, rr = r * rnd(0.7, 1.1), x = cx + ox + Math.cos(a) * rr, y = cy + oy + Math.sin(a) * rr; k ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.closePath(); g.fill();
    });
  }
  g.strokeStyle = b.line; g.globalAlpha = 0.22; g.lineWidth = 2; g.lineCap = "round";
  for (let n = 0; n < 12; n++) {
    const x = rnd(0, S), y = rnd(0, S), l = rnd(14, 40), a = rnd(-0.3, 0.3);
    wrap((ox, oy) => { g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + Math.sin(a) * l, y + oy + Math.cos(a) * l); g.stroke(); });
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  tileCache.set(i, t); return t;
}

/* ---------- 材质 / 几何缓存 ---------- */
const mats = new Map();
export function M(color, o = {}) {
  const k = color + JSON.stringify(o);
  if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.55, metalness: 0.15, ...o }));
  return mats.get(k);
}
const geos = new Map();
const G = (key, make) => { if (!geos.has(key)) geos.set(key, make()); return geos.get(key); };
const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; };

// 平放的后掠翼：机头朝 -z，翼展沿 x，厚度沿 y
function wingGeo(span, th) {
  return G(`wing${span}_${th}`, () => {
    const s = new THREE.Shape();
    s.moveTo(0, 0.4); s.lineTo(-span, -0.45); s.lineTo(-span, -0.78); s.lineTo(0, -0.55); s.lineTo(span, -0.78); s.lineTo(span, -0.45); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: th, bevelEnabled: false });
    g.rotateX(-Math.PI / 2); g.translate(0, -th / 2, 0); return g;
  });
}

export const FLAME_MAT = new THREE.MeshBasicMaterial({ color: 0xffa23a });

/** 战机：机头朝 -z。opts: body / wing / canopy 颜色，s 缩放，span 翼展 */
export function jet({ body = "#eef2ff", wing = "#3d7bff", canopy = "#7fdcff", s = 1, span = 1.1, flame = false } = {}) {
  const g = new THREE.Group(), inner = new THREE.Group();
  const fus = mesh(G("fus", () => new THREE.ConeGeometry(0.26, 1.8, 7).rotateX(-Math.PI / 2)), M(body), 0, 0, 0);
  const cp = mesh(G("cp", () => new THREE.SphereGeometry(0.2, 8, 6)), M(canopy, { metalness: 0.5, roughness: 0.2 }), 0, 0.17, -0.18);
  cp.scale.set(0.8, 0.7, 1.7);
  const w = mesh(wingGeo(span, 0.07), M(wing), 0, -0.04, 0.12);
  const tail = mesh(G("tail", () => new THREE.BoxGeometry(0.05, 0.42, 0.34)), M(wing), 0, 0.25, 0.68);
  const stab = mesh(wingGeo(0.5, 0.05), M(body), 0, 0.02, 0.7); stab.scale.set(1, 1, 0.6);
  inner.add(fus, cp, w, tail, stab);
  if (flame) {
    const f = mesh(G("flame", () => new THREE.ConeGeometry(0.13, 0.7, 6).rotateX(Math.PI / 2)), FLAME_MAT, 0, 0, 1.15);
    inner.add(f); g.userData.flame = f;
  }
  inner.scale.setScalar(s); g.add(inner); g.userData.inner = inner;
  return g;
}

export const buildPlayer = () => jet({ body: "#f3f6ff", wing: "#3d7bff", canopy: "#7fdcff", s: 1, span: 1.15, flame: true });

/* ---------- 敌人模型 ---------- */
function faceDown(g) { g.rotation.y = Math.PI; return g; }
export function buildScout() { return faceDown(jet({ body: "#ff6b4a", wing: "#ffd166", canopy: "#2a2a3a", s: 0.8, span: 0.95 })); }
export function buildFighter() { return faceDown(jet({ body: "#7a4dff", wing: "#2b2d42", canopy: "#ffe066", s: 1.05, span: 1.2 })); }
export function buildBomber() {
  const g = jet({ body: "#5c6b57", wing: "#3b4538", canopy: "#bfe", s: 2, span: 1.4 });
  const pod = G("pod", () => new THREE.CylinderGeometry(0.16, 0.2, 0.9, 8).rotateX(Math.PI / 2));
  for (const x of [-1.3, 1.3]) g.userData.inner.add(mesh(pod, M("#2f3a2c"), x, 0, 0.1));
  return faceDown(g);
}
export function buildBoss(i) {
  const cols = [["#d94a4a", "#2b2d42"], ["#ffb703", "#1d3557"], ["#7a4dff", "#14213d"], ["#2ec4b6", "#22223b"]][i % 4];
  const g = jet({ body: cols[0], wing: cols[1], canopy: "#ffe066", s: 2.1, span: 1.5 });
  const pod = G("bpod", () => new THREE.CylinderGeometry(0.2, 0.26, 1.3, 8).rotateX(Math.PI / 2));
  const orb = G("orb", () => new THREE.IcosahedronGeometry(0.22, 0));
  for (const x of [-1.25, 1.25, -2.3, 2.3]) {
    g.userData.inner.add(mesh(pod, M(cols[1]), x, 0, 0.0));
    g.userData.inner.add(mesh(orb, new THREE.MeshBasicMaterial({ color: 0xff4d6d }), x, 0, -0.75));
  }
  return faceDown(g);
}
function turretHead() {
  const h = new THREE.Group();
  h.add(mesh(G("th", () => new THREE.BoxGeometry(0.6, 0.3, 0.6)), M("#6b7280"), 0, 0.45, 0));
  h.add(mesh(G("tb", () => new THREE.CylinderGeometry(0.07, 0.09, 0.9, 6).rotateX(Math.PI / 2)), M("#374151"), 0, 0.5, -0.5));
  return h;
}
export function buildTurret() {
  const g = new THREE.Group();
  g.add(mesh(G("tbase", () => new THREE.CylinderGeometry(0.62, 0.75, 0.35, 8)), M("#9ca3af"), 0, 0.17, 0));
  const head = turretHead(); g.add(head); g.userData.head = head; return g;
}
export function buildTank() {
  const g = new THREE.Group();
  g.add(mesh(G("tkb", () => new THREE.BoxGeometry(1.0, 0.36, 1.5)), M("#556b2f"), 0, 0.32, 0));
  for (const x of [-0.6, 0.6]) g.add(mesh(G("trk", () => new THREE.BoxGeometry(0.28, 0.34, 1.7)), M("#2f3a24"), x, 0.2, 0));
  const head = turretHead(); head.scale.setScalar(0.85); head.position.y = 0.1; g.add(head); g.userData.head = head; return g;
}

/* ---------- 道具图标（Sprite 用） ---------- */
export function badgeTexture(letter, c1, c2) {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(50, 44, 8, 64, 64, 60); grd.addColorStop(0, c1); grd.addColorStop(1, c2);
  g.fillStyle = grd; g.beginPath(); g.arc(64, 64, 56, 0, 6.283); g.fill();
  g.lineWidth = 7; g.strokeStyle = "rgba(255,255,255,.9)"; g.stroke();
  g.fillStyle = "#fff"; g.font = "900 70px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(letter, 64, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
