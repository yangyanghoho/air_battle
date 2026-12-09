import * as THREE from "./vendor/three.module.min.js";
import { createAudio } from "./audio.js";
import { BIOMES, groundTexture, buildPlayer, buildScout, buildFighter, buildBomber, buildBoss, buildTurret, buildTank, badgeTexture } from "./models.js";

/* ================= 存储 ================= */
const KEY = "kongzhan:v1";
const DEF_SET = { sound: true, music: true, vib: true, quality: "high", sens: 1.4, theme: "auto", diff: "normal" };
const store = (() => {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || "{}");
    return { hi: d.hi || {}, stg: d.stg || {}, seen: !!d.seen, set: { ...DEF_SET, ...(d.set || {}) } };
  } catch { return { hi: {}, stg: {}, seen: false, set: { ...DEF_SET } }; }
})();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch {} };

/* ================= 工具 ================= */
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const fmt = (n) => Math.round(n).toLocaleString("en-US");
const DIFFS = [
  { id: "easy", name: "轻松", hp: 5, bombs: 3, ehp: 0.8, bs: 0.85, fr: 0.8, sp: 1.2, sc: 0.8, desc: "生命 5 · 炸弹 3 · 敌人更少更弱" },
  { id: "normal", name: "标准", hp: 4, bombs: 2, ehp: 1, bs: 1, fr: 1, sp: 1, sc: 1, desc: "生命 4 · 炸弹 2" },
  { id: "hard", name: "困难", hp: 3, bombs: 2, ehp: 1.3, bs: 1.15, fr: 1.3, sp: 0.85, sc: 1.5, desc: "生命 3 · 敌人更硬更密 · 得分 ×1.5" },
];
const D = () => DIFFS.find((d) => d.id === store.set.diff) || DIFFS[1];
let toastT;
function toast(m) { const t = $("#toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2000); }

/* ================= 振动 ================= */
// 安卓用 Vibration API；iOS 没有，只能借「点击 switch 开关」触发系统轻触反馈（必须在手势事件里同步触发，所以抬手时再触发）。
let hapticAt = 0;
function iosHaptic() {
  try {
    const l = document.createElement("label"), i = document.createElement("input");
    i.type = "checkbox"; i.setAttribute("switch", ""); l.setAttribute("aria-hidden", "true"); l.style.display = "none";
    l.append(i); document.head.append(l); l.click(); l.remove();
  } catch {}
}
const vibrate = (ms) => { if (!store.set.vib) return; if (navigator.vibrate) { try { navigator.vibrate(ms); } catch {} return; } hapticAt = performance.now(); };
const flushHaptic = () => { const due = hapticAt && performance.now() - hapticAt < 600; hapticAt = 0; if (due) iosHaptic(); };
["touchend", "click", "keyup"].forEach((t) => addEventListener(t, flushHaptic, { capture: true, passive: true }));

const audio = createAudio(() => store.set);
const sfx = audio.sfx;

/* ================= 场景 ================= */
const canvas = $("#gl");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: store.set.quality !== "low", alpha: true, powerPreference: "high-performance" });
renderer.setClearColor(0x000000, 0);
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xffffff, 24, 42);
const camera = new THREE.PerspectiveCamera(44, 1, 1, 120);
const hemi = new THREE.HemisphereLight(0xffffff, 0x7a84b8, 1.7);
const sun = new THREE.DirectionalLight(0xffffff, 2.3);
sun.position.set(-6, 12, 6);
scene.add(hemi, sun);

const ALT = 1.4;          // 空中单位的高度
const GS = 5;             // 地面卷动速度（单位/秒）
const groundMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
const ground = new THREE.Mesh(new THREE.PlaneGeometry(70, 46), groundMat);
ground.rotation.x = -Math.PI / 2; ground.position.set(0, 0, -1);
scene.add(ground);

// 地面装饰（树 / 岛 / 岩石）：一个 InstancedMesh，循环利用
const DECO_N = 40, decoMat = new THREE.MeshStandardMaterial({ color: 0x2f7a3a, flatShading: true, roughness: 0.9 });
const decoMesh = new THREE.InstancedMesh(new THREE.ConeGeometry(0.5, 1.2, 6).translate(0, 0.6, 0), decoMat, DECO_N);
decoMesh.frustumCulled = false; scene.add(decoMesh);
const deco = Array.from({ length: DECO_N }, () => ({ x: rnd(-17, 17), z: rnd(-26, 12), s: rnd(0.7, 1.5), r: rnd(0, 6.28) }));
let decoSX = 1, decoSY = 1;

// 云：半透明、靠边，避免挡住战场
const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false });
const cloudGeo = new THREE.IcosahedronGeometry(1, 0);
const clouds = Array.from({ length: 6 }, () => {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(cloudGeo, cloudMat); m.position.set((i - 1) * 1.3, rnd(-0.1, 0.2), rnd(-0.4, 0.4)); m.scale.set(rnd(1.2, 1.8), rnd(0.5, 0.8), rnd(0.9, 1.3)); g.add(m); }
  g.position.set((Math.random() < 0.5 ? -1 : 1) * rnd(4.5, 13), rnd(7, 10), rnd(-26, 10)); scene.add(g); return g;
});

const SH_GEO = new THREE.CircleGeometry(1, 14), SH_MAT = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false });
function shadow(r) { const s = new THREE.Mesh(SH_GEO, SH_MAT); s.rotation.x = -Math.PI / 2; s.position.y = 0.04; s.scale.set(r, r, 1); return s; }

/* ---------- 主题 / 场景配色 ---------- */
let biomeI = 0, darkNow = false;
const isDark = () => store.set.theme === "dark" || (store.set.theme === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
function applyTheme() {
  darkNow = isDark();
  const b = BIOMES[biomeI % BIOMES.length], sky = darkNow ? b.dark : b.light, st = document.documentElement.style;
  document.documentElement.dataset.theme = darkNow ? "dark" : "light";
  st.setProperty("--sky-t", sky[0]); st.setProperty("--sky-h", sky[1]);
  scene.fog.color.set(sky[1]);
  hemi.intensity = darkNow ? 0.95 : 1.7; sun.intensity = darkNow ? 1.1 : 2.3; sun.color.set(darkNow ? "#b4c0ff" : "#ffffff");
  groundMat.color.set(darkNow ? "#8d98c4" : "#ffffff");
  // 万一屏幕底部有缝隙，露出的是地面色而不是浅色天空
  st.setProperty("--gnd", new THREE.Color(b.ground[0]).multiply(groundMat.color).multiplyScalar(darkNow ? 0.8 : 0.92).getStyle());
  cloudMat.color.set(darkNow ? "#7380b0" : "#ffffff");
  $('meta[name="theme-color"]').setAttribute("content", sky[0]);
  $$("#themeSeg button").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.th === store.set.theme)));
}
function setBiome(i) {
  biomeI = i; const b = BIOMES[i % BIOMES.length];
  const tx = groundTexture(i % BIOMES.length); tx.repeat.set(7, 4.6); groundMat.map = tx; groundMat.needsUpdate = true;
  decoMat.color.set(b.deco.col); decoSX = b.deco.sx; decoSY = b.deco.sy;
  applyTheme();
}
matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", applyTheme);

/* ---------- 相机 / 布局 ---------- */
const CAM_Y = 26, CAM_Z = 10, LOOK_Z = -3, CAM_D = Math.hypot(CAM_Y, CAM_Z - LOOK_Z);
const v3 = new THREE.Vector3();
let FX = 4.5, ZB = 5, ZT = -1, kx = 100, ky = 40, W = innerWidth, H = innerHeight;
function zForNdc(ny) { let lo = -20, hi = 14; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; v3.set(0, ALT, m).project(camera); if (v3.y > ny) lo = m; else hi = m; } return (lo + hi) / 2; }
function layout() {
  // 以铺满屏幕的 #stage 实际尺寸为准（iOS PWA 里 innerHeight 有时比屏幕矮，会在底部留白）
  const sr = $("#stage").getBoundingClientRect();
  W = Math.round(sr.width) || innerWidth; H = Math.round(sr.height) || innerHeight;
  const hq = store.set.quality !== "low";
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, hq ? 2 : 1.25));
  renderer.setSize(W, H, false);
  const a = W / H; camera.aspect = a;
  camera.fov = clamp((2 * Math.atan(5.4 / (a * CAM_D)) * 180) / Math.PI, 26, 62);
  camera.position.set(0, CAM_Y, CAM_Z); camera.lookAt(0, 0, LOOK_Z); camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
  v3.set(1, 0, 4).project(camera); const k = v3.x;
  FX = clamp(0.88 / k, 2.6, 5.2); kx = (k * W) / 2;
  ZB = zForNdc(-0.7); ZT = zForNdc(0.12);
  const zm = (ZB + ZT) / 2; v3.set(0, ALT, zm).project(camera); const y0 = v3.y; v3.set(0, ALT, zm + 1).project(camera); ky = (Math.abs(v3.y - y0) * H) / 2;
}
addEventListener("resize", layout); addEventListener("orientationchange", () => setTimeout(layout, 200));
window.visualViewport?.addEventListener("resize", layout);
addEventListener("pageshow", () => setTimeout(layout, 100));
document.addEventListener("visibilitychange", () => { if (!document.hidden) setTimeout(layout, 100); });

/* ================= 实体 ================= */
const P = { x: 0, z: 5, tx: 0, tz: 5, hp: 4, maxHp: 4, bombs: 2, wl: 1, inv: 0, fireT: 0, roll: 0, vx: 0, vz: 0, obj: null, alive: true };
P.obj = buildPlayer(); const pRoot = new THREE.Group(); pRoot.add(P.obj, shadow(0.9)); P.obj.position.y = ALT; scene.add(pRoot);

const enemies = [], pB = [], eB = [], parts = [], items = [], timers = [];
const game = { playing: false, paused: false, over: false, stage: 1, phase: "intro", pt: 0, wavesLeft: 0, waveT: 0, wave: 0, score: 0, kills: 0, combo: 0, comboT: 0, t: 0, boss: null, dying: 0, shake: 0 };
const after = (t, fn) => timers.push({ t, fn });

/* ---------- 子弹（InstancedMesh） ---------- */
const MAXPB = 160, MAXEB = 260, dummy = new THREE.Object3D();
const pbMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.13, 0.13, 0.7), new THREE.MeshBasicMaterial({ color: 0xffe66d }), MAXPB);
const ebGlow = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3d5a }), MAXEB);
const ebCore = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 6, 5), new THREE.MeshBasicMaterial({ color: 0xffffff }), MAXEB);
for (const m of [pbMesh, ebGlow, ebCore]) { m.frustumCulled = false; m.count = 0; scene.add(m); }
function renderBullets() {
  let n = 0;
  for (const b of pB) { dummy.position.set(b.x, ALT, b.z); dummy.rotation.set(0, Math.atan2(b.vx, b.vz), 0); dummy.scale.setScalar(1); dummy.updateMatrix(); pbMesh.setMatrixAt(n++, dummy.matrix); }
  pbMesh.count = n; pbMesh.instanceMatrix.needsUpdate = true;
  n = 0; dummy.rotation.set(0, 0, 0);
  for (const b of eB) { dummy.position.set(b.x, ALT, b.z); dummy.scale.setScalar(1); dummy.updateMatrix(); ebGlow.setMatrixAt(n, dummy.matrix); ebCore.setMatrixAt(n++, dummy.matrix); }
  ebGlow.count = ebCore.count = n; ebGlow.instanceMatrix.needsUpdate = ebCore.instanceMatrix.needsUpdate = true;
}

/* ---------- 粒子 ---------- */
const MAXPART = 340;
const partMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), MAXPART);
partMesh.frustumCulled = false; partMesh.count = 0; partMesh.setColorAt(0, new THREE.Color(1, 1, 1)); scene.add(partMesh);
const FIRE = ["#ffd166", "#ff9f1c", "#ff5d3a", "#ffffff"].map((c) => new THREE.Color(c)), SMOKE = ["#6b7280", "#4b5563", "#9ca3af"].map((c) => new THREE.Color(c));
function spark(x, y, z, vx, vy, vz, life, s, col, g = 6) { if (parts.length >= (store.set.quality === "low" ? 180 : MAXPART)) return; parts.push({ x, y, z, vx, vy, vz, life, max: life, s, col, g }); }
function boom(x, z, size = 1, y = ALT) {
  const n = Math.round(9 * size) + 5, q = Math.sqrt(size);
  for (let i = 0; i < n; i++) { const a = rnd(0, 6.283), sp = rnd(1.2, 5) * q; spark(x, y, z, Math.cos(a) * sp, rnd(0.5, 4), Math.sin(a) * sp, rnd(0.35, 0.8), rnd(0.14, 0.3) * q, pick(FIRE)); }
  for (let i = 0; i < n / 2; i++) { const a = rnd(0, 6.283), sp = rnd(0.4, 1.8) * q; spark(x, y, z, Math.cos(a) * sp, rnd(0.5, 1.6), Math.sin(a) * sp, rnd(0.6, 1.1), rnd(0.3, 0.55) * q, pick(SMOKE), -0.8); }
}
function renderParts(dt) {
  let n = 0;
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.life -= dt;
    if (p.life <= 0) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vy -= p.g * dt; if (p.y < 0.05 && p.g > 0) { p.y = 0.05; p.vy *= -0.3; }
  }
  for (const p of parts) { dummy.position.set(p.x, p.y, p.z); dummy.rotation.set(p.life * 5, p.life * 3, 0); dummy.scale.setScalar(p.s * (p.life / p.max)); dummy.updateMatrix(); partMesh.setMatrixAt(n, dummy.matrix); partMesh.setColorAt(n++, p.col); }
  partMesh.count = n; partMesh.instanceMatrix.needsUpdate = true; if (partMesh.instanceColor) partMesh.instanceColor.needsUpdate = true;
}

/* ---------- 道具 ---------- */
const BADGES = { P: badgeTexture("P", "#6aa8ff", "#2748d8"), B: badgeTexture("B", "#ff8a6a", "#d8322b"), H: badgeTexture("♥", "#ff8ac0", "#d8277f") };
function dropItem(kind, x, z) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: BADGES[kind], depthWrite: false })); s.scale.setScalar(1.05); s.position.set(x, ALT, z); scene.add(s);
  items.push({ kind, x, z, obj: s, t: 0 });
}

/* ================= 敌人 ================= */
const ET = {
  scout: { hp: 1, r: 0.5, sc: 100, alt: ALT, build: buildScout },
  fighter: { hp: 4, r: 0.7, sc: 300, alt: ALT, build: buildFighter },
  bomber: { hp: 18, r: 1.5, sc: 1200, alt: ALT, build: buildBomber },
  turret: { hp: 5, r: 0.7, sc: 250, alt: 0, ground: true, build: buildTurret },
  tank: { hp: 8, r: 0.85, sc: 400, alt: 0, ground: true, build: buildTank },
  boss: { hp: 1, r: 2.4, sc: 0, alt: ALT, build: null },
};
const MARK_GEO = new THREE.OctahedronGeometry(0.28, 0), MARK_MAT = new THREE.MeshBasicMaterial({ color: 0xffd23f });
function spawnEnemy(type, x, z, o = {}) {
  const d = ET[type], root = new THREE.Group(), body = type === "boss" ? buildBoss(game.stage - 1) : d.build();
  body.position.y = d.alt; root.add(body, shadow(d.r * 1.25));
  const st = game.stage, df = D();
  const hp = type === "boss" ? Math.round((110 + 55 * st) * df.ehp) : Math.max(1, Math.ceil(d.hp * df.ehp * (1 + (st - 1) * 0.15)));
  const e = { type, d, root, body, head: body.userData.head, x, z, x0: x, vx: o.vx || 0, vz: o.vz || 0, hp, maxHp: hp, r: d.r, t: 0, cd: rnd(0.5, 1.6), ai: o.ai || (d.ground ? "ground" : "dive"),
    amp: o.amp || 0, f: o.f || 1.4, ph: o.ph || 0, tz: o.tz || -7, dur: o.dur || 7, state: 0, t0: 0, drop: o.drop || null, flash: 0, dead: false, spawnT: 0, mark: null };
  if (o.drop) { e.mark = new THREE.Mesh(MARK_GEO, MARK_MAT); e.mark.position.y = d.alt + 1.2; root.add(e.mark); }
  root.position.set(x, 0, z); scene.add(root); enemies.push(e); return e;
}
const bspd = () => Math.min(8, 5.2 + game.stage * 0.3) * D().bs;
function eShot(x, z, ang, sp) { if (eB.length >= MAXEB) return; eB.push({ x, z, vx: Math.sin(ang) * sp, vz: Math.cos(ang) * sp }); }
const aimAng = (e) => Math.atan2(P.x - e.x, P.z - e.z);
function fan(e, n, spread, sp, base = aimAng(e)) { for (let i = 0; i < n; i++) eShot(e.x, e.z + 0.5, base + (n === 1 ? 0 : (i / (n - 1) - 0.5) * spread), sp); }
function fireEnemy(e) {
  const df = D(), sp = bspd(), st = game.stage;
  switch (e.type) {
    case "fighter": fan(e, st >= 3 ? 3 : 1, 0.5, sp); e.cd = rnd(1.6, 2.4) / df.fr; break;
    case "bomber": fan(e, st >= 3 ? 5 : 3, 0.9, sp * 0.9); e.cd = 1.8 / df.fr; break;
    case "turret": fan(e, 1, 0, sp * 0.95); e.cd = rnd(1.8, 2.5) / df.fr; break;
    case "tank": fan(e, 2, 0.28, sp * 0.9); e.cd = rnd(2.2, 3) / df.fr; break;
    default: e.cd = 99;
  }
}
function updBoss(e, dt) {
  const df = D(), sp = bspd(), hr = e.hp / e.maxHp;
  if (e.state === 0) { e.z += 3.2 * dt; if (e.z >= -8.5) { e.z = -8.5; e.state = 1; e.cd = 1.2; e.cd2 = 3; e.ang = 0; e.burst = 0; e.bt = 0; } return; }
  e.x = Math.sin(e.t * 0.55) * FX * 0.75;
  e.cd -= dt;
  const ph = hr > 0.6 ? 1 : hr > 0.3 ? 2 : 3;
  if (ph === 1) { if (e.cd <= 0) { fan(e, 7, 1.1, sp); e.cd = 1.9 / df.fr; } }
  else if (ph === 2) {
    if (e.burst > 0) { e.burst -= dt; e.bt -= dt; if (e.bt <= 0) { eShot(e.x, e.z + 1, e.ang, sp * 0.95); eShot(e.x, e.z + 1, e.ang + Math.PI, sp * 0.95); e.ang += 0.38; e.bt = 0.1 / Math.min(1.3, df.fr); } }
    e.cd2 -= dt; if (e.cd2 <= 0) { e.burst = 2.6; e.cd2 = 4.6; e.ang = Math.random() * 6; }
    if (e.cd <= 0) { fan(e, 3, 0.5, sp); e.cd = 1.6 / df.fr; }
  } else {
    if (e.cd <= 0) { fan(e, 5, 0.9, sp * 1.05); e.cd = 1.3 / df.fr; }
    e.cd2 -= dt; if (e.cd2 <= 0) { e.cd2 = 2.6 / df.fr; const o = Math.random() * 6; for (let i = 0; i < 16; i++) eShot(e.x, e.z + 1, o + (i / 16) * 6.283, sp * 0.8); }
    e.mt = (e.mt || 4) - dt; if (e.mt <= 0) { e.mt = 6; for (const s of [-1, 1]) spawnEnemy("scout", e.x + s * 2, e.z + 1.5, { vz: 5, amp: 0 }); }
  }
}
function updEnemy(e, dt) {
  e.t += dt;
  if (e.ai === "boss") updBoss(e, dt);
  else if (e.ai === "dive") { e.x0 += e.vx * dt; e.z += e.vz * dt; e.x = e.x0 + (e.amp ? Math.sin(e.t * e.f + e.ph) * e.amp : 0); }
  else if (e.ai === "strafe") {
    if (e.state === 0) { e.z += 5.5 * dt; if (e.z >= e.tz) { e.state = 1; e.t0 = e.t; } }
    else if (e.state === 1) { e.x = e.x0 + Math.sin((e.t - e.t0) * 1.0 + e.ph) * e.amp; if (e.t - e.t0 > e.dur) e.state = 2; }
    else e.z -= 7 * dt;
  } else if (e.ai === "ground") { e.z += GS * dt; e.x0 += e.vx * dt; if (Math.abs(e.x0) > FX + 1) e.vx = -e.vx; e.x = e.x0; }
  if (e.ai !== "boss" && e.type !== "scout" && e.state !== 2 && e.z > -15 && e.z < 7) { e.cd -= dt; if (e.cd <= 0) fireEnemy(e); }
  e.root.position.set(e.x, 0, e.z);
  if (e.head) e.head.rotation.y = Math.atan2(-(P.x - e.x), -(P.z - e.z));
  if (!e.d.ground) e.body.rotation.z = clamp(-(e.vx + (e.ai === "dive" && e.amp ? Math.cos(e.t * e.f + e.ph) * e.amp * e.f : 0)) * 0.06, -0.5, 0.5);
  if (e.mark) e.mark.rotation.y += dt * 3;
  const sc = 1 + e.flash * 2.5; e.flash = Math.max(0, e.flash - dt); e.body.scale.setScalar(sc);
}
const airAlive = () => enemies.some((e) => !e.dead && !e.d.ground && e.type !== "boss" && e.z > -17);

function removeEnemy(e) { e.dead = true; scene.remove(e.root); }
function damage(e, d) {
  if (e.dead || e.z < -17.5) return;
  e.hp -= d; e.flash = 0.09; sfx.hit();
  spark(e.x, ALT, e.z, rnd(-2, 2), rnd(1, 3), rnd(-2, 2), 0.3, 0.12, FIRE[3]);
  if (e.hp <= 0) kill(e);
}
function addScore(base) { const m = 1 + Math.min(3, Math.floor(game.combo / 8)); game.score += Math.round(base * m * D().sc); }
function kill(e) {
  removeEnemy(e); game.kills++; game.combo++; game.comboT = 2.4;
  const big = e.type === "bomber" || e.type === "boss";
  boom(e.x, e.z, e.type === "boss" ? 3 : big ? 2 : e.d.ground ? 1.1 : 0.9, e.d.alt || 0.4);
  sfx.boom(big);
  if (e.type === "boss") { bossDown(e); return; }
  addScore(e.d.sc);
  if (e.drop) dropItem(e.drop, e.x, e.z);
  else { const r = Math.random(); if (r < 0.035) dropItem("B", e.x, e.z); else if (r < 0.06 && P.hp < P.maxHp) dropItem("H", e.x, e.z); else if (r < 0.085) dropItem("P", e.x, e.z); }
}
function bossDown(e) {
  game.boss = null; $("#bossBar").hidden = true; audio.setIntense(false);
  addScore(3000 + 1500 * game.stage);
  for (let i = 0; i < 9; i++) after(i * 0.16, () => { boom(e.x + rnd(-2.5, 2.5), e.z + rnd(-1.5, 1.5), 1.6, rnd(0.5, 2)); sfx.boom(i % 3 === 0); });
  after(0.3, () => { dropItem("P", e.x - 1.2, e.z); dropItem("B", e.x + 1.2, e.z); dropItem("H", e.x, e.z - 1); });
  eB.length = 0; vibrate([40, 40, 80]); game.shake = 1;
  popText("关卡完成", `第 ${game.stage} 关 · 得分奖励`); after(1.0, () => sfx.clear());
}

/* ================= 波次 ================= */
const PAT = {
  line() { const n = 5, x0 = rnd(-0.5, 0.5) * FX * 0.5, am = Math.random() < 0.5 ? 0 : rnd(0.4, 1); for (let i = 0; i < n; i++) spawnEnemy("scout", x0 + (i - 2) * 1.55, -18, { vz: 5.4, amp: am, ph: i * 0.6 }); },
  vform() { const x = rnd(-0.6, 0.6) * FX; [[0, 0], [-1.1, 1], [1.1, 1], [-2.2, 2], [2.2, 2]].forEach(([dx, dz]) => spawnEnemy("scout", x + dx, -18 - dz * 0.9, { vz: 5.2 })); },
  side() { const dir = Math.random() < 0.5 ? 1 : -1; for (let i = 0; i < 4; i++) after(i * 0.4, () => spawnEnemy("scout", -dir * (FX + 2.2), -16, { vx: dir * 4.4, vz: 3.4 })); },
  fighters() { const n = Math.min(1 + Math.floor(game.stage / 2), 3); for (let i = 0; i < n; i++) spawnEnemy("fighter", (i - (n - 1) / 2) * 2.6, -18, { ai: "strafe", tz: rnd(-9, -6), amp: rnd(1.2, 2.2) * (FX / 4.5), ph: i * 1.7, dur: rnd(6, 8) }); },
  turrets() { for (let i = 0; i < 3; i++) spawnEnemy("turret", rnd(-FX, FX) * 0.9, -18 - i * 3.2); },
  tanks() { const x = rnd(-0.5, 0.5) * FX; for (let i = 0; i < 3; i++) spawnEnemy("tank", x + rnd(-0.5, 0.5), -18 - i * 2.8, { vx: rnd(-0.7, 0.7) }); },
  bomber() { spawnEnemy("bomber", rnd(-0.5, 0.5) * FX, -18, { vz: 1.9, amp: FX * 0.4, f: 0.7, drop: "P" }); },
};
function spawnWave() {
  const st = game.stage, pool = ["line", "vform", "side"];
  if (st >= 2) pool.push("fighters", "turrets");
  if (st >= 3) pool.push("tanks", "bomber");
  if (st >= 4) pool.push("fighters", "bomber");
  const name = game.wave % 5 === 4 && st >= 2 ? "bomber" : pick(pool);
  const before = enemies.length;
  PAT[name]();
  game.wave++;
  if (game.wave % 3 === 2 && name !== "bomber") { const c = enemies.slice(before).find((e) => !e.d.ground) || enemies[before]; if (c && !c.drop) { c.drop = "P"; c.mark = new THREE.Mesh(MARK_GEO, MARK_MAT); c.mark.position.y = c.d.alt + 1.2; c.root.add(c.mark); } }
}
const waveGap = () => clamp(3.6 - game.stage * 0.2, 2.0, 3.6) * D().sp;
function director(dt) {
  const g = game; g.pt += dt;
  if (g.phase === "intro") { if (g.pt > 2.4) { g.phase = "waves"; g.pt = 0; g.waveT = 0.4; } }
  else if (g.phase === "waves") { g.waveT -= dt; if (g.waveT <= 0) { if (g.wavesLeft > 0) { spawnWave(); g.wavesLeft--; g.waveT = waveGap(); } else { g.phase = "wait"; g.pt = 0; } } }
  else if (g.phase === "wait") { if (g.pt > 2 && (!airAlive() || g.pt > 7)) { g.phase = "warn"; g.pt = 0; $("#warn").hidden = false; sfx.warn(); audio.setIntense(true); } }
  else if (g.phase === "warn") { if (g.pt > 2.6) { $("#warn").hidden = true; startBoss(); g.phase = "boss"; g.pt = 0; } }
  else if (g.phase === "boss") { if (!g.boss) { g.phase = "clear"; g.pt = 0; } }
  else if (g.phase === "clear") { if (g.pt > 4) nextStage(); }
}
const BOSS_NAMES = ["红隼指挥机", "金鹰轰炸机", "紫电歼击机", "极光母舰"];
function startBoss() {
  const e = spawnEnemy("boss", 0, -20, { ai: "boss" }); game.boss = e;
  $("#bossBar").hidden = false; $("#bossName").textContent = BOSS_NAMES[(game.stage - 1) % 4] + (game.stage > 4 ? ` · 改` : "");
}
function nextStage() {
  game.stage++; P.hp = Math.min(P.maxHp, P.hp + 1); P.bombs = Math.min(5, P.bombs + 1);
  beginStage();
}
function beginStage() {
  game.phase = "intro"; game.pt = 0; game.wave = 0; game.wavesLeft = Math.min(18, 6 + game.stage * 2);
  setBiome(game.stage - 1); audio.setStage(game.stage);
  popText(`第 ${game.stage} 关`, BIOMES[(game.stage - 1) % 4].name);
  updateHud(true);
}

/* ================= 玩家 ================= */
const keys = {};
function firePlayer() {
  const L = P.wl, sp = 27, y = P.z - 0.9;
  const add = (dx, ang) => { if (pB.length < MAXPB) pB.push({ x: P.x + dx, z: y, vx: Math.sin(ang) * sp, vz: -Math.cos(ang) * sp, d: 1 }); };
  if (L === 1) add(0, 0);
  else if (L === 2) { add(-0.22, 0); add(0.22, 0); }
  else if (L === 3) { add(0, 0); add(-0.32, -0.12); add(0.32, 0.12); }
  else if (L === 4) { add(-0.2, 0); add(0.2, 0); add(-0.42, -0.14); add(0.42, 0.14); }
  else { add(0, 0); add(-0.26, -0.07); add(0.26, 0.07); add(-0.5, -0.2); add(0.5, 0.2); }
  sfx.shot();
}
function hurt() {
  if (P.inv > 0 || game.over) return;
  P.hp--; P.inv = 2; P.wl = Math.max(1, P.wl - 1); game.shake = 0.8; game.combo = 0;
  sfx.hurt(); vibrate(80); boom(P.x, P.z, 0.8); redFlash(); updateHud(true);
  if (P.hp <= 0) {
    game.over = true; game.dying = 0; boom(P.x, P.z, 2.4); sfx.boom(true); audio.musicStop();
    pRoot.visible = false; vibrate([60, 40, 120]); after(0.2, () => sfx.over()); after(1.7, showResult);
  }
}
function useBomb() {
  if (!game.playing || game.paused || game.over || P.bombs <= 0) return;
  P.bombs--; P.inv = Math.max(P.inv, 1.8); game.shake = 1; sfx.bomb(); vibrate(60); whiteFlash();
  for (let i = 0; i < 48; i++) { const a = (i / 48) * 6.283; spark(P.x, ALT, P.z, Math.cos(a) * 11, 0.2, Math.sin(a) * 11, 0.7, 0.2, FIRE[3], 0); }
  for (const b of eB) spark(b.x, ALT, b.z, rnd(-1, 1), rnd(1, 2), rnd(-1, 1), 0.5, 0.14, FIRE[0]);
  eB.length = 0;
  for (const e of enemies.slice()) if (!e.dead && e.z > -17) damage(e, e.type === "boss" ? 35 : 30);
  updateHud(true);
}
function collect(it) {
  if (it.kind === "P") { if (P.wl < 5) { P.wl++; popText(`火力 Lv.${P.wl}`); sfx.power(); } else { game.score += 500; sfx.pick(); } }
  else if (it.kind === "B") { P.bombs = Math.min(5, P.bombs + 1); popText("炸弹 +1"); sfx.pick(); }
  else { if (P.hp < P.maxHp) { P.hp++; popText("生命 +1"); } else game.score += 500; sfx.pick(); }
  vibrate(15); updateHud(true);
}

/* ================= 主更新 ================= */
function update(dt) {
  game.t += dt;
  const live = !game.over;
  // 输入
  if (live) {
    const ks = 9 * dt;
    if (keys.ArrowLeft || keys.a) P.tx -= ks; if (keys.ArrowRight || keys.d) P.tx += ks;
    if (keys.ArrowUp || keys.w) P.tz -= ks; if (keys.ArrowDown || keys.s) P.tz += ks;
    P.tx = clamp(P.tx, -FX, FX); P.tz = clamp(P.tz, ZT, ZB);
    const ox = P.x; P.x += (P.tx - P.x) * Math.min(1, dt * 22); P.z += (P.tz - P.z) * Math.min(1, dt * 22);
    P.vx = (P.x - ox) / dt; P.inv = Math.max(0, P.inv - dt);
    P.fireT -= dt; if (P.fireT <= 0) { firePlayer(); P.fireT = 0.14; }
    director(dt);
  }
  P.roll += (clamp(-P.vx * 0.05, -0.8, 0.8) - P.roll) * Math.min(1, dt * 12);
  P.obj.rotation.z = P.roll; P.obj.rotation.x = 0;
  pRoot.position.set(P.x, 0, P.z); pRoot.visible = live && (P.inv <= 0 || Math.floor(game.t * 14) % 2 === 0);
  P.obj.userData.flame.scale.set(1, 1, 0.8 + Math.random() * 0.6);

  for (let i = timers.length - 1; i >= 0; i--) { timers[i].t -= dt; if (timers[i].t <= 0) { const f = timers[i].fn; timers.splice(i, 1); f(); } }

  // 子弹
  for (let i = pB.length - 1; i >= 0; i--) { const b = pB[i]; b.x += b.vx * dt; b.z += b.vz * dt; if (b.z < -22 || Math.abs(b.x) > 14) { pB[i] = pB[pB.length - 1]; pB.pop(); } }
  const pr = 0.3;
  for (let i = eB.length - 1; i >= 0; i--) {
    const b = eB[i]; b.x += b.vx * dt; b.z += b.vz * dt;
    if (b.z > 10 || b.z < -24 || Math.abs(b.x) > 16) { eB[i] = eB[eB.length - 1]; eB.pop(); continue; }
    if (live && P.inv <= 0) { const dx = b.x - P.x, dz = b.z - P.z; if (dx * dx + dz * dz < pr * pr) { eB[i] = eB[eB.length - 1]; eB.pop(); hurt(); } }
  }
  // 敌人
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i]; if (e.dead) { enemies[i] = enemies[enemies.length - 1]; enemies.pop(); continue; }
    updEnemy(e, dt);
    if (e.type !== "boss" && (e.z > 10 || e.z < -26 || Math.abs(e.x) > 14)) { removeEnemy(e); continue; }
    if (live && P.inv <= 0 && !e.dead && e.z > -17) { const dx = e.x - P.x, dz = e.z - P.z, rr = e.r * 0.8 + 0.3; if (dx * dx + dz * dz < rr * rr) { if (e.type !== "boss") kill(e); hurt(); } }
  }
  // 命中
  for (let i = pB.length - 1; i >= 0; i--) {
    const b = pB[i];
    for (const e of enemies) {
      if (e.dead || e.z < -17.5) continue;
      const dx = b.x - e.x, dz = b.z - e.z, rr = e.r + 0.14;
      if (dx * dx + dz * dz < rr * rr) { pB[i] = pB[pB.length - 1]; pB.pop(); damage(e, b.d); break; }
    }
  }
  // 道具
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]; it.t += dt; it.z += 2.2 * dt; it.obj.position.set(it.x, ALT + Math.sin(it.t * 4) * 0.12, it.z);
    if (live && (it.x - P.x) ** 2 + (it.z - P.z) ** 2 < 1.1) { collect(it); scene.remove(it.obj); items.splice(i, 1); }
    else if (it.z > 10) { scene.remove(it.obj); items.splice(i, 1); }
  }
  // 连击
  if (game.comboT > 0) { game.comboT -= dt; if (game.comboT <= 0) game.combo = 0; }
  if (game.boss) updateBossBar();
  updateHud();
}

/* ================= 场景滚动 ================= */
function scroll(dt, speed = 1) {
  groundMat.map.offset.y += (GS * speed * dt) / 10;
  const m = GS * speed * dt;
  for (let i = 0; i < DECO_N; i++) {
    const d = deco[i]; d.z += m; if (d.z > 11) { d.z = rnd(-28, -24); d.x = rnd(-17, 17); d.s = rnd(0.7, 1.5); }
    dummy.position.set(d.x, 0, d.z); dummy.rotation.set(0, d.r, 0); dummy.scale.set(d.s * decoSX, d.s * decoSY, d.s * decoSX); dummy.updateMatrix(); decoMesh.setMatrixAt(i, dummy.matrix);
  }
  decoMesh.instanceMatrix.needsUpdate = true;
  for (const c of clouds) { c.position.z += m * 1.7; if (c.position.z > 14) { c.position.z = -28; c.position.x = (Math.random() < 0.5 ? -1 : 1) * rnd(4.5, 13); } }
}

/* ================= HUD / UI ================= */
const el = { score: $("#score"), hearts: $("#hearts"), bombN: $("#bombN"), wl: $("#wl"), combo: $("#combo"), stageTxt: $("#stageTxt"), bossFill: $("#bossFill"), pop: $("#pop"), bombBtn: $("#bombBtn") };
let hudCache = {};
function setText(k, node, v) { if (hudCache[k] !== v) { hudCache[k] = v; node.textContent = v; } }
function updateHud(force) {
  if (force) hudCache = {};
  setText("score", el.score, fmt(game.score));
  setText("hearts", el.hearts, "♥".repeat(Math.max(0, P.hp)) + "♡".repeat(Math.max(0, P.maxHp - P.hp)));
  setText("bomb", el.bombN, String(P.bombs)); el.bombBtn.disabled = P.bombs <= 0;
  setText("wl", el.wl, `火力 Lv.${P.wl}`);
  setText("stage", el.stageTxt, `第 ${game.stage} 关 · ${BIOMES[(game.stage - 1) % 4].name}`);
  const m = 1 + Math.min(3, Math.floor(game.combo / 8));
  setText("combo", el.combo, game.combo >= 3 ? `连击 ${game.combo}${m > 1 ? ` · 得分 ×${m}` : ""}` : "");
}
function updateBossBar() { const b = game.boss; if (b) el.bossFill.style.transform = `scaleX(${clamp(b.hp / b.maxHp)})`; }
function popText(t, sub = "") { const p = el.pop; p.innerHTML = `${t}${sub ? `<small>${sub}</small>` : ""}`; p.classList.remove("show"); void p.offsetWidth; p.classList.add("show"); }
function whiteFlash() { const f = $("#flash"); f.classList.remove("on"); void f.offsetWidth; f.classList.add("on"); }
function redFlash() { const f = $("#hurtfx"); f.classList.remove("on"); void f.offsetWidth; f.classList.add("on"); }

const show = (id, on = true) => { $(id).hidden = !on; };
function setSegs() {
  $$("#diffSeg button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.d === store.set.diff)));
  $("#diffDesc").textContent = D().desc;
  $$("#sensSeg button").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.s === store.set.sens)));
  $$("#qualSeg button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.q === store.set.quality)));
  $$("[data-set]").forEach((c) => { c.checked = !!store.set[c.dataset.set]; });
}
function homeInfo() { const b = store.hi[store.set.diff] || 0, s = store.stg[store.set.diff] || 0; $("#bestTxt").textContent = b ? `最高分 ${fmt(b)} · 最远第 ${s} 关` : "还没有记录，出击吧"; $("#diffBadge").textContent = D().name; }

function startGame() {
  const df = D();
  for (const e of enemies) scene.remove(e.root); enemies.length = 0;
  for (const it of items) scene.remove(it.obj); items.length = 0;
  pB.length = eB.length = parts.length = timers.length = 0;
  Object.assign(game, { playing: true, paused: false, over: false, stage: 1, score: 0, kills: 0, combo: 0, comboT: 0, t: 0, boss: null, shake: 0 });
  Object.assign(P, { hp: df.hp, maxHp: df.hp, bombs: df.bombs, wl: 1, inv: 1.5, fireT: 0.2, roll: 0, vx: 0 });
  layout(); P.x = P.tx = 0; P.z = P.tz = zForNdc(-0.45); pRoot.visible = true; P.obj.position.y = ALT; pRoot.position.x = 0;
  $("#bossBar").hidden = true; $("#warn").hidden = true;
  show("#home", false); show("#result", false); show("#pause", false); show("#hud");
  beginStage(); audio.setIntense(false); audio.ensure(); if (store.set.music) audio.musicStart();
  if (!store.seen) { store.seen = true; save(); setPaused(true, true); show("#pause", false); show("#tip"); }
}
function setPaused(v, silent) {
  if (!game.playing || game.over) return;
  game.paused = v; show("#pause", v && !silent);
  if (v) audio.musicStop(); else { audio.ensure(); if (store.set.music) audio.musicStart(); }
  $("#pauseInfo").textContent = `得分 ${fmt(game.score)} · 第 ${game.stage} 关`;
}
function quitToHome() {
  game.playing = false; game.paused = false; game.over = false; audio.musicStop(); audio.setIntense(false);
  for (const e of enemies) scene.remove(e.root); enemies.length = 0; for (const it of items) scene.remove(it.obj); items.length = 0; pB.length = eB.length = 0;
  ["#hud", "#pause", "#result", "#warn"].forEach((s) => show(s, false)); show("#home"); pRoot.visible = true; pRoot.position.set(0, 0, zForNdc(-0.35)); homeInfo(); setBiome(0);
}
function showResult() {
  game.playing = true; // 保持循环，仅等待菜单
  const df = store.set.diff, newBest = game.score > (store.hi[df] || 0);
  if (newBest) store.hi[df] = Math.round(game.score);
  if (game.stage > (store.stg[df] || 0)) store.stg[df] = game.stage;
  save();
  $("#rBadge").textContent = newBest ? "★ 新纪录 ★" : `最高分 ${fmt(store.hi[df] || 0)}`;
  $("#rScore").textContent = fmt(game.score);
  $("#rStats").innerHTML = `<div><b>${game.stage}</b><small>到达关卡</small></div><div><b>${game.kills}</b><small>击落敌机</small></div><div><b>${D().name}</b><small>难度</small></div>`;
  show("#hud", false); show("#result");
}
function share() {
  const text = `我在「青空战机」（${D().name}）拿到 ${fmt(game.score)} 分，打到第 ${game.stage} 关！`;
  if (navigator.share) navigator.share({ title: "青空战机", text }).catch(() => {});
  else { navigator.clipboard?.writeText(text).then(() => toast("已复制战绩"), () => toast(text)); }
}

/* ---------- 事件 ---------- */
const on = (s, ev, fn) => $(s).addEventListener(ev, fn);
const press = (s, fn) => on(s, "click", (e) => { sfx.click(); fn(e); });
press("#playBtn", startGame);
press("#againBtn", startGame);
press("#rHome", quitToHome);
press("#setBtn", () => { setSegs(); show("#settings"); });
press("#pauseSet", () => { setSegs(); show("#settings"); });
press("#setDone", () => { show("#settings", false); homeInfo(); });
press("#pauseBtn", () => setPaused(true));
press("#resumeBtn", () => setPaused(false));
press("#restartBtn", startGame);
press("#quitBtn", quitToHome);
press("#shareBtn", share);
press("#tipOk", () => { show("#tip", false); setPaused(false); });
press("#themeBtn", () => { store.set.theme = darkNow ? "light" : "dark"; save(); applyTheme(); });
on("#bombBtn", "pointerdown", (e) => { e.preventDefault(); useBomb(); });
$$("#themeSeg button").forEach((b) => b.addEventListener("click", () => { store.set.theme = b.dataset.th; save(); applyTheme(); sfx.click(); }));
$$("#diffSeg button").forEach((b) => b.addEventListener("click", () => { store.set.diff = b.dataset.d; save(); setSegs(); homeInfo(); sfx.click(); }));
$$("#sensSeg button").forEach((b) => b.addEventListener("click", () => { store.set.sens = +b.dataset.s; save(); setSegs(); sfx.click(); }));
$$("#qualSeg button").forEach((b) => b.addEventListener("click", () => { store.set.quality = b.dataset.q; save(); setSegs(); layout(); sfx.click(); toast(b.dataset.q === "low" ? "省电模式已开启" : "高清画质（抗锯齿需重新打开应用生效）"); }));
$$("[data-set]").forEach((c) => c.addEventListener("change", () => {
  store.set[c.dataset.set] = c.checked; save(); audio.ensure();
  if (c.dataset.set === "music") { if (c.checked && game.playing && !game.paused && !game.over) audio.musicStart(); else audio.musicStop(); }
  if (c.dataset.set === "vib" && c.checked) vibrate(30); sfx.click();
}));
press("#resetBtn", () => { if (confirm("清除所有最高分记录？")) { store.hi = {}; store.stg = {}; save(); homeInfo(); toast("已清除"); } });

// 拖动控制：相对位移，手指不会挡住战机
let dragId = null, lx = 0, ly = 0;
canvas.addEventListener("pointerdown", (e) => { if (!game.playing || game.paused || game.over || dragId !== null) return; dragId = e.pointerId; lx = e.clientX; ly = e.clientY; try { canvas.setPointerCapture(e.pointerId); } catch {} });
canvas.addEventListener("pointermove", (e) => {
  if (e.pointerId !== dragId) return;
  const s = store.set.sens; P.tx = clamp(P.tx + ((e.clientX - lx) / kx) * s, -FX, FX); P.tz = clamp(P.tz + ((e.clientY - ly) / ky) * s, ZT, ZB); lx = e.clientX; ly = e.clientY;
});
const endDrag = (e) => { if (e.pointerId === dragId) dragId = null; };
canvas.addEventListener("pointerup", endDrag); canvas.addEventListener("pointercancel", endDrag);
addEventListener("keydown", (e) => {
  keys[e.key.length === 1 ? e.key.toLowerCase() : e.key] = true;
  if (e.key === " " || e.key === "b" || e.key === "B") { useBomb(); e.preventDefault(); }
  if (e.key === "Escape" || e.key === "p" || e.key === "P") setPaused(!game.paused);
  if (e.key === "Enter" && !$("#home").hidden) startGame();
});
addEventListener("keyup", (e) => { keys[e.key.length === 1 ? e.key.toLowerCase() : e.key] = false; });
addEventListener("blur", () => { for (const k in keys) keys[k] = false; });
// 切后台自动暂停（回来后点「继续」会重建音频）
document.addEventListener("visibilitychange", () => { if (document.hidden && game.playing && !game.paused && !game.over) setPaused(true); });
addEventListener("pagehide", () => { if (game.playing && !game.over) setPaused(true); });
document.addEventListener("contextmenu", (e) => e.preventDefault());
document.addEventListener("gesturestart", (e) => e.preventDefault());

/* ---------- PWA 安装 ---------- */
let deferred = null;
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; $("#installBtn").hidden = false; });
on("#installBtn", "click", async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice.catch(() => {}); deferred = null; $("#installBtn").hidden = true; });
addEventListener("appinstalled", () => { $("#installBtn").hidden = true; toast("已安装到桌面"); });
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));

/* ================= 主循环 ================= */
let last = performance.now(), idleT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0.0001, (now - last) / 1000)); last = now;
  if (document.hidden) return;
  const active = game.playing && !game.paused;
  if (active) { update(dt); scroll(dt, game.phase === "boss" ? 0.7 : 1); }
  else if (!game.playing) { idleT += dt; scroll(dt, 0.6); pRoot.position.x = Math.sin(idleT * 0.8) * 0.8; P.obj.rotation.z = Math.cos(idleT * 0.8) * 0.25; P.obj.position.y = ALT + Math.sin(idleT * 2) * 0.1; P.obj.userData.flame.scale.set(1, 1, 0.8 + Math.random() * 0.6); }
  if (!game.paused) renderParts(dt);
  renderBullets();
  // 相机：轻微跟随 + 震动
  game.shake = Math.max(0, game.shake - dt * 2.2);
  const cx = (game.playing ? P.x : 0) * 0.2, sh = game.shake * game.shake * 0.5;
  camera.position.set(cx + rnd(-sh, sh), CAM_Y + rnd(-sh, sh) * 0.5, CAM_Z); camera.lookAt(cx, 0, LOOK_Z);
  renderer.render(scene, camera);
}

/* ================= 启动 ================= */
setBiome(0); layout(); setSegs(); homeInfo(); updateHud(true);
pRoot.position.set(0, 0, zForNdc(-0.35));
requestAnimationFrame(frame);
window.__kz = new URLSearchParams(location.search).has("debug") ? { game, P, enemies, startGame, update, useBomb, setPaused, store, THREE, camera, scene } : undefined;
