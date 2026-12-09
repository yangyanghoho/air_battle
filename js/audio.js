// 合成音效 + 程序化背景音乐，不依赖任何音频文件。
// iOS PWA 要点：
//  1) 第一次触摸时 resume 解锁；
//  2) 切到后台后 AudioContext 会进入 interrupted / suspended，resume() 经常恢复不了，
//     所以回到前台后的第一次触摸直接关掉旧的、新建一个 AudioContext；
//  3) navigator.audioSession.type = "playback"（iOS 17+）让声音不受静音拨片影响。
export function createAudio(getSet) {
  let ac = null, sfxBus = null, musBus = null, noiseBuf = null;
  let unlocked = false, stale = false;
  let musT = 0, musStep = 0, musTimer = 0, musOn = false, intense = false, stageN = 1, lastBoom = 0, lastShot = 0;

  function fresh() {
    try { ac?.close(); } catch {}
    if (navigator.audioSession) { try { navigator.audioSession.type = "auto"; } catch {} }
    ac = new (window.AudioContext || window.webkitAudioContext)();
    ac.onstatechange = () => { if (ac.state === "interrupted" || ac.state === "suspended") stale = document.hidden || ac.state === "interrupted"; };
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 6;
    comp.connect(ac.destination);
    sfxBus = ac.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(comp);
    musBus = ac.createGain(); musBus.gain.value = 0.55; musBus.connect(comp);
    noiseBuf = null; unlocked = false; musT = 0;
  }

  function ensure() {
    const s = getSet();
    if (!s.sound && !s.music) return;
    try {
      if (!ac || stale || ac.state === "closed" || ac.state === "interrupted") { stale = false; fresh(); }
      if (navigator.audioSession && navigator.audioSession.type !== "playback") navigator.audioSession.type = "playback";
      if (ac.state !== "running") ac.resume().catch(() => {});
      if (!unlocked) { const b = ac.createBufferSource(); b.buffer = ac.createBuffer(1, 1, 22050); b.connect(ac.destination); b.start(0); unlocked = true; }
    } catch {}
  }
  ["pointerdown", "touchend", "keydown"].forEach((t) => addEventListener(t, ensure, { capture: true, passive: true }));
  document.addEventListener("visibilitychange", () => { if (document.hidden) { stale = true; try { ac?.suspend(); } catch {} } });
  addEventListener("pageshow", (e) => { if (e.persisted) stale = true; });

  const ready = () => ac && ac.state === "running";

  function tone(f, len = 0.15, vol = 0.12, type = "triangle", when = 0, f2 = 0, bus = sfxBus, lp = 0) {
    if (!ready()) return;
    const t = ac.currentTime + Math.max(0, when), o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    let node = o;
    if (lp) { const f = ac.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = lp; o.connect(f); node = f; }
    node.connect(g).connect(bus); o.start(t); o.stop(t + len + 0.03);
  }
  function noise(len = 0.3, vol = 0.25, type = "lowpass", f0 = 1800, f1 = 200, when = 0, bus = sfxBus) {
    if (!ready()) return;
    if (!noiseBuf) { noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const t = ac.currentTime + Math.max(0, when), s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; f.type = type;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f).connect(g).connect(bus); s.start(t, Math.random() * 0.5); s.stop(t + len + 0.03);
  }

  /* ---------- 音效 ---------- */
  const on = () => getSet().sound;
  const sfx = {
    shot() { if (!on()) return; const n = performance.now(); if (n - lastShot < 90) return; lastShot = n; tone(900, 0.045, 0.025, "square", 0, 420); },
    hit() { if (on()) tone(300, 0.04, 0.03, "square", 0, 180); },
    boom(big = false) {
      if (!on()) return; const n = performance.now(); if (n - lastBoom < 45 && !big) return; lastBoom = n;
      if (big) { noise(0.9, 0.5, "lowpass", 1400, 60); tone(90, 0.7, 0.3, "sawtooth", 0, 28, sfxBus, 600); }
      else { noise(0.28, 0.26, "lowpass", 2200, 180); tone(140, 0.2, 0.12, "triangle", 0, 50); }
    },
    hurt() { if (!on()) return; tone(260, 0.5, 0.2, "sawtooth", 0, 70, sfxBus, 900); noise(0.4, 0.3, "lowpass", 1500, 100); },
    pick() { if (!on()) return; [660, 880, 1320].forEach((f, i) => tone(f, 0.14, 0.1, "sine", i * 0.06)); },
    power() { if (!on()) return; [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.18, 0.11, "triangle", i * 0.055)); },
    bomb() { if (!on()) return; noise(1.1, 0.5, "lowpass", 3500, 50); tone(320, 0.9, 0.22, "sawtooth", 0, 40, sfxBus, 1200); },
    warn() { if (!on()) return; for (let i = 0; i < 4; i++) { tone(880, 0.22, 0.09, "square", i * 0.6); tone(620, 0.22, 0.09, "square", i * 0.6 + 0.3); } },
    clear() { if (!on()) return; [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => tone(f, 0.5, 0.13, "sine", i * 0.1)); },
    over() { if (!on()) return; [440, 392, 349, 262].forEach((f, i) => tone(f, 0.5, 0.14, "triangle", i * 0.22, f * 0.9)); },
    click() { if (!on()) return; tone(880, 0.06, 0.06, "sine"); },
  };

  /* ---------- 背景音乐（8 分音符步进，提前 0.35s 调度） ---------- */
  const PROG = [[55, [0, 3, 7]], [43.65, [0, 4, 7]], [65.41, [0, 4, 7]], [49, [0, 4, 7]]];
  const SHIFT = [0, 2, -2, 3];
  function musicStep(s, t) {
    const bar = Math.floor(s / 8) % 4, st = s % 8, root = PROG[bar][0] * 2 ** (SHIFT[(stageN - 1) % 4] / 12), tri = PROG[bar][1];
    const w = t - ac.currentTime;
    if (st % 4 === 0 || (intense && st % 2 === 0)) tone(150, 0.16, 0.5, "sine", w, 42, musBus);
    if (st % 2 === 1) noise(0.05, 0.1, "highpass", 6000, 6000, w, musBus);
    tone(st % 4 === 2 ? root * 2 : root, 0.2, 0.2, "sawtooth", w, 0, musBus, 420);
    if (st === 0 || st === 3 || st === 6 || (intense && st % 2 === 0)) tone(root * 8 * 2 ** (tri[(st + bar) % 3] / 12), 0.18, 0.06, "square", w, 0, musBus, 2400);
  }
  function musicTick() {
    if (!musOn || !getSet().music || !ready()) { musT = 0; return; }
    const now = ac.currentTime, dur = intense ? 0.2 : 0.242;
    if (musT < now - 0.2) musT = now + 0.05;
    while (musT < now + 0.35) { musicStep(musStep, musT); musT += dur; musStep = (musStep + 1) % 32; }
  }
  return {
    ensure, sfx,
    musicStart() { musOn = true; if (!musTimer) musTimer = setInterval(musicTick, 90); },
    musicStop() { musOn = false; musT = 0; },
    setIntense(v) { intense = v; },
    setStage(n) { stageN = n; },
  };
}
