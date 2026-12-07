// Interactive blueprint grid for the hero.
// A technical-drawing grid that bulges like a lens around the cursor, with a
// crosshair and live X/Y readout. When nobody is pointing at it, a "scanner"
// point drifts across on its own so the hero never sits still.
(() => {
  const hero = document.querySelector(".hero");
  const host = document.querySelector(".hero__grid");
  const readout = document.querySelector(".hint");
  if (!hero || !host) return;

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  host.append(canvas);
  host.classList.add("hero__grid--live");

  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const CELL = 48;          // grid spacing (px)
  const STEP = 12;          // sampling step along each line
  const RADIUS = 170;       // lens radius
  const BULGE = 0.55;       // lens strength
  const MONO = '500 11px "JetBrains Mono", ui-monospace, monospace';

  let W = 0, H = 0, dpr = 1;
  function resize() {
    W = host.clientWidth; H = host.clientHeight;
    dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();
  new ResizeObserver(resize).observe(host);

  // Pointer state (target → smoothed)
  const m = { x: W * 0.7, y: H * 0.45, tx: W * 0.7, ty: H * 0.45, s: 0, ts: 0 };
  let lastInput = -1e9, pointerInside = false;

  hero.addEventListener("pointermove", (e) => {
    const r = host.getBoundingClientRect();
    m.tx = e.clientX - r.left; m.ty = e.clientY - r.top;
    pointerInside = true; lastInput = performance.now();
    start();
  });
  hero.addEventListener("pointerleave", () => { pointerInside = false; lastInput = performance.now(); });

  // Lens displacement: push points outward from the focus.
  function warp(x, y) {
    const dx = x - m.x, dy = y - m.y;
    const f = 1 + BULGE * m.s * Math.exp(-(dx * dx + dy * dy) / (RADIUS * RADIUS));
    return [m.x + dx * f, m.y + dy * f];
  }

  function lines(vertical, major, style, width) {
    ctx.beginPath();
    const span = vertical ? W : H, len = vertical ? H : W;
    const first = vertical ? (W % CELL) / 2 : (H % CELL) / 2;
    for (let i = 0, p = first; p <= span; i++, p += CELL) {
      if ((i % 4 === 0) !== major) continue;
      for (let q = -STEP; q <= len + STEP; q += STEP) {
        const [x, y] = vertical ? warp(p, q) : warp(q, p);
        q === -STEP ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
    }
    ctx.strokeStyle = style; ctx.lineWidth = width; ctx.stroke();
  }

  const pad = (n) => String(Math.max(0, Math.round(n))).padStart(4, "0");

  function draw(t) {
    ctx.clearRect(0, 0, W, H);

    // Light falls off away from the focus point
    const glow = (a0, a1) => {
      const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, Math.max(W, H) * 0.6);
      g.addColorStop(0, `rgba(235,239,245,${a0 + 0.35 * m.s})`);
      g.addColorStop(0.25, `rgba(235,239,245,${a1 + 0.06 * m.s})`);
      g.addColorStop(1, `rgba(235,239,245,${a1 * 0.6})`);
      return g;
    };
    lines(true, false, glow(0.12, 0.05), 1);
    lines(false, false, glow(0.12, 0.05), 1);
    lines(true, true, glow(0.22, 0.1), 1);
    lines(false, true, glow(0.22, 0.1), 1);

    if (m.s < 0.02) return;
    const a = m.s;

    // Crosshair across the whole hero
    ctx.setLineDash([2, 6]);
    ctx.strokeStyle = `rgba(235,239,245,${0.22 * a})`;
    ctx.beginPath();
    ctx.moveTo(0, m.y); ctx.lineTo(W, m.y);
    ctx.moveTo(m.x, 0); ctx.lineTo(m.x, H);
    ctx.stroke();
    ctx.setLineDash([]);

    // Reticle: ring, rotating tick marks, centre dot
    ctx.strokeStyle = `rgba(245,247,250,${0.75 * a})`;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(m.x, m.y, 22, 0, Math.PI * 2); ctx.stroke();
    const rot = reduceMotion ? 0 : t / 2400;
    ctx.beginPath();
    for (let k = 0; k < 4; k++) {
      const ang = rot + (k * Math.PI) / 2;
      ctx.moveTo(m.x + Math.cos(ang) * 28, m.y + Math.sin(ang) * 28);
      ctx.lineTo(m.x + Math.cos(ang) * 38, m.y + Math.sin(ang) * 38);
    }
    ctx.stroke();
    ctx.beginPath(); ctx.arc(m.x, m.y, RADIUS, -0.6 + rot, 0.6 + rot);
    ctx.strokeStyle = `rgba(235,239,245,${0.25 * a})`; ctx.stroke();
    ctx.fillStyle = `rgba(255,255,255,${a})`;
    ctx.beginPath(); ctx.arc(m.x, m.y, 2, 0, Math.PI * 2); ctx.fill();

    // Coordinate tag next to the reticle
    const label = `X ${pad(m.x)}  Y ${pad(m.y)}`;
    ctx.font = MONO;
    const tw = ctx.measureText(label).width;
    const flip = m.x + 46 + tw + 16 > W;
    const lx = flip ? m.x - 46 - tw - 16 : m.x + 46;
    const ly = m.y - 44;
    ctx.fillStyle = `rgba(5,5,6,${0.7 * a})`;
    ctx.strokeStyle = `rgba(235,239,245,${0.35 * a})`;
    ctx.beginPath(); ctx.rect(lx, ly, tw + 16, 22); ctx.fill(); ctx.stroke();
    ctx.fillStyle = `rgba(240,243,247,${0.9 * a})`;
    ctx.fillText(label, lx + 8, ly + 15);
    ctx.beginPath();
    ctx.moveTo(flip ? lx + tw + 16 : lx, ly + 22);
    ctx.lineTo(m.x + (flip ? -16 : 16), m.y - 16);
    ctx.strokeStyle = `rgba(235,239,245,${0.35 * a})`; ctx.stroke();

    if (readout) readout.textContent = `// X ${pad(m.x)} · Y ${pad(m.y)}`;
  }

  // Loop
  let running = false, visible = true;
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) start(); }).observe(host);
  document.addEventListener("visibilitychange", start);

  function frame(t) {
    if (!visible || document.hidden) { running = false; return; }
    const idle = !pointerInside && t - lastInput > 1800;
    if (idle && !reduceMotion) {
      // Scanner drifts along a slow Lissajous path over the right side
      m.tx = W * (0.68 + 0.2 * Math.sin(t / 3100));
      m.ty = H * (0.45 + 0.28 * Math.sin(t / 2300 + 1.3));
      m.ts = 0.7;
    } else {
      m.ts = pointerInside ? 1 : 0;
    }
    const k = idle ? 0.04 : 0.18;
    m.x += (m.tx - m.x) * k;
    m.y += (m.ty - m.y) * k;
    m.s += (m.ts - m.s) * 0.08;
    draw(t);
    if (reduceMotion && !pointerInside && Math.abs(m.ts - m.s) < 0.01) { running = false; return; }
    requestAnimationFrame(frame);
  }
  function start() {
    if (running) return;
    running = true;
    requestAnimationFrame(frame);
  }
  if (document.fonts) document.fonts.ready.then(start);
  start();
})();
