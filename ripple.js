// Liquid-chrome ripple effect for the hero image.
// A small wave simulation runs on the GPU (WebGL2); its surface bends the
// hero image and adds metallic highlights. If WebGL2 isn't available the
// plain CSS background image stays in place, so nothing breaks.
(() => {
  const host = document.querySelector(".hero__bg");
  const hero = document.querySelector(".hero");
  if (!host || !hero) return;

  const canvas = document.createElement("canvas");
  canvas.className = "hero__canvas";
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, premultipliedAlpha: false });
  if (!gl || !gl.getExtension("EXT_color_buffer_float")) return;

  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ── Shaders ──────────────────────────────────────────────
  const VERT = `#version 300 es
  in vec2 p; out vec2 uv;
  void main(){ uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;

  // Wave equation: R = current height, G = previous height.
  const SIM = `#version 300 es
  precision highp float;
  uniform sampler2D state; uniform vec2 px; uniform float aspect;
  uniform vec4 drops[4]; // xy = position (uv), z = strength, w = radius
  in vec2 uv; out vec4 o;
  void main(){
    vec2 c = texture(state, uv).rg;
    float n = texture(state, uv + vec2(0.0, px.y)).r + texture(state, uv - vec2(0.0, px.y)).r
            + texture(state, uv + vec2(px.x, 0.0)).r + texture(state, uv - vec2(px.x, 0.0)).r;
    float h = (n * 0.5 - c.g) * 0.988;
    for (int i = 0; i < 4; i++) {
      if (drops[i].w <= 0.0) continue; // empty slot
      vec2 d = (uv - drops[i].xy) * vec2(aspect, 1.0);
      h += drops[i].z * exp(-dot(d, d) / (drops[i].w * drops[i].w));
    }
    o = vec4(h, c.r, 0.0, 1.0);
  }`;

  const DRAW = `#version 300 es
  precision highp float;
  uniform sampler2D state; uniform sampler2D img; uniform vec2 px;
  uniform vec2 coverA; uniform vec2 coverB;
  in vec2 uv; out vec4 o;
  void main(){
    float l = texture(state, uv - vec2(px.x, 0.0)).r, r = texture(state, uv + vec2(px.x, 0.0)).r;
    float b = texture(state, uv - vec2(0.0, px.y)).r, t = texture(state, uv + vec2(0.0, px.y)).r;
    vec2 g = vec2(r - l, t - b);
    vec2 iuv = uv * coverA + coverB + g * 0.035;         // refraction
    vec3 col = texture(img, iuv).rgb;
    float light = dot(normalize(vec3(-g * 14.0, 1.0)), normalize(vec3(-0.5, 0.7, 0.6)));
    float flat_ = dot(vec3(0.0, 0.0, 1.0), normalize(vec3(-0.5, 0.7, 0.6)));
    float shade = (light - flat_) * 1.1;                  // chrome sheen on wave crests
    col += vec3(0.78, 0.81, 0.86) * max(shade, 0.0) + vec3(shade * 0.35) * step(shade, 0.0);
    col += pow(max(shade, 0.0), 3.0) * 0.6;               // sharp specular glints
    o = vec4(clamp(col, 0.0, 1.0), 1.0);
  }`;

  function program(fs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.bindAttribLocation(p, 0, "p");
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const name = gl.getActiveUniform(p, i).name.replace("[0]", "");
      u[name] = gl.getUniformLocation(p, name.includes("drops") ? "drops" : name);
    }
    return { p, u };
  }

  let sim, draw;
  try { sim = program(SIM); draw = program(DRAW); } catch (e) { console.warn("Ripple disabled:", e); return; }

  // Full-screen triangle
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  // ── Simulation targets (ping-pong) ───────────────────────
  let targets = [], simW = 0, simH = 0, read = 0;
  function makeTargets(w, h) {
    targets.forEach((t) => { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); });
    targets = [0, 1].map(() => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return { tex, fb };
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // ── Hero image ───────────────────────────────────────────
  const imgTex = gl.createTexture();
  const image = new Image();
  const bgUrl = getComputedStyle(host).backgroundImage.match(/url\(["']?(.*?)["']?\)/);
  image.src = bgUrl ? bgUrl[1] : "assets/hero.jpg";

  let cssW = 0, cssH = 0, aspect = 1;
  const cover = { A: [1, 1], B: [0, 0] };

  function resize() {
    cssW = host.clientWidth; cssH = host.clientHeight;
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    aspect = cssW / cssH;
    const nw = Math.max(64, Math.round(cssW / 3)), nh = Math.max(64, Math.round(cssH / 3));
    if (nw !== simW || nh !== simH) { simW = nw; simH = nh; makeTargets(simW, simH); }
    // Match CSS "background-size: cover; background-position: 70% center"
    const iw = image.naturalWidth || 16, ih = image.naturalHeight || 9;
    const s = Math.max(cssW / iw, cssH / ih), dw = iw * s, dh = ih * s;
    const offX = (cssW - dw) * 0.7, offY = (cssH - dh) * 0.5;
    cover.A = [cssW / dw, cssH / dh];
    cover.B = [-offX / dw, 1 - cssH / dh + offY / dh];
  }

  // ── Input → drops ────────────────────────────────────────
  const pending = [];
  let last = null, lastInput = 0;
  function addDrop(x, y, strength, radius) {
    if (pending.length < 4) pending.push([x, y, strength, radius]);
  }
  function toUV(e) {
    const r = canvas.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, 1 - (e.clientY - r.top) / r.height];
  }
  hero.addEventListener("pointermove", (e) => {
    const [x, y] = toUV(e);
    const speed = last ? Math.hypot(e.clientX - last[0], e.clientY - last[1]) : 0;
    last = [e.clientX, e.clientY];
    lastInput = performance.now();
    addDrop(x, y, Math.min(0.01 + speed * 0.003, 0.1), 0.016);
  });
  hero.addEventListener("pointerleave", () => (last = null));
  hero.addEventListener("pointerdown", (e) => {
    const [x, y] = toUV(e);
    lastInput = performance.now();
    if (pending.length >= 4) pending.shift(); // clicks win over move-trail drops
    addDrop(x, y, 0.55, 0.032);
  });

  // ── Loop ────────────────────────────────────────────────
  let visible = true, nextAmbient = 0, running = false;
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) start(); }).observe(host);

  function step(drops) {
    const data = new Float32Array(16);
    drops.forEach((d, i) => data.set(d, i * 4));
    gl.useProgram(sim.p);
    gl.viewport(0, 0, simW, simH);
    gl.bindFramebuffer(gl.FRAMEBUFFER, targets[1 - read].fb);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, targets[read].tex);
    gl.uniform1i(sim.u.state, 0);
    gl.uniform2f(sim.u.px, 1 / simW, 1 / simH);
    gl.uniform1f(sim.u.aspect, aspect);
    gl.uniform4fv(sim.u.drops, data);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    read = 1 - read;
  }

  function frame(t) {
    if (!visible || document.hidden) { running = false; return; }
    // Ambient raindrops when nobody is interacting
    if (!reduceMotion && t - lastInput > 2500 && t > nextAmbient) {
      addDrop(0.35 + Math.random() * 0.6, 0.1 + Math.random() * 0.8, 0.12 + Math.random() * 0.14, 0.018);
      nextAmbient = t + 700 + Math.random() * 1400;
    }
    step(pending.splice(0));
    step([]);

    gl.useProgram(draw.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, targets[read].tex);
    gl.uniform1i(draw.u.state, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, imgTex);
    gl.uniform1i(draw.u.img, 1);
    gl.uniform2f(draw.u.px, 1 / simW, 1 / simH);
    gl.uniform2fv(draw.u.coverA, cover.A);
    gl.uniform2fv(draw.u.coverB, cover.B);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    requestAnimationFrame(frame);
  }
  function start() {
    if (running || !image.complete || !targets.length) return;
    running = true;
    requestAnimationFrame(frame);
  }
  document.addEventListener("visibilitychange", start);

  image.onload = () => {
    gl.bindTexture(gl.TEXTURE_2D, imgTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    host.prepend(canvas);
    host.classList.add("hero__bg--live");
    resize();
    new ResizeObserver(resize).observe(host);
    start();
  };
})();
