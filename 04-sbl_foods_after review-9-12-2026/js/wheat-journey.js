/* ==========================================================================
   WHEAT JOURNEY — "From Farm to Feast" 3D scroll section (homepage only)
   Stand-alone: reads the page scroll position each frame (works with or
   without Lenis / ScrollTrigger) and flies 7 cards along the Z axis inside
   a sticky viewport. Nothing outside [data-wj] is touched.
   ========================================================================== */
(function () {
  "use strict";

  const root = document.querySelector("[data-wj]");
  if (!root) return;

  const html = document.documentElement;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce || !html.classList.contains("motion")) return; // static card list (CSS)

  const $ = (s, r) => (r || root).querySelector(s);
  const $$ = (s, r) => Array.from((r || root).querySelectorAll(s));

  const sticky = $(".wj__sticky");
  const scene = $(".wj__scene");
  const world = $("[data-wj-world]");
  const stages = $$("[data-wj-stage]");
  const hudStack = $("[data-wj-hud]");
  const countEl = $("[data-wj-count]");
  const bar = $("[data-wj-bar]");
  const dots = $$("[data-wj-go]");
  const header = document.querySelector("[data-header]");
  const n = stages.length;
  if (!n || !sticky || !world) return;

  const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  /* ---------- Per-stage data ---------- */
  const items = stages.map((el, i) => ({
    el,
    layers: $$("[data-d]", el).map((l) => ({ el: l, d: parseFloat(l.dataset.d) || 0 })),
    dir: i % 2 ? 1 : -1,
    shown: i === 0,
    near: false
  }));

  /* ---------- HUD: visual copy of each stage's text ---------- */
  const hudItems = stages.map((el, i) => {
    const src = $(".wj__copy", el);
    const item = document.createElement("div");
    item.className = "wj__hud-item" + (i === 0 ? " is-active" : "");
    item.innerHTML = src ? src.innerHTML : "";
    // the CTA in the HUD is the visible, clickable one; keep the original for screen readers only
    $$("a", item).forEach((a) => a.setAttribute("tabindex", i === 0 ? "0" : "-1"));
    hudStack.appendChild(item);
    return item;
  });
  // The HUD is aria-hidden; links inside must still work for mouse/touch users
  $(".wj__hud").removeAttribute("aria-hidden");
  hudItems.forEach((it) => it.setAttribute("aria-hidden", "true"));
  $$(".wj__copy a", root).forEach((a) => a.setAttribute("tabindex", "-1"));

  /* ---------- Flying real wheat: ears + grains travel toward the viewer ---------- */
  const flyBox = $("[data-wj-fly]");
  const flyers = [];
  if (flyBox) {
    const base = flyBox.dataset.src || "";
    // same breakpoint as the CSS two-column layout (desktop, tablet landscape, phone landscape)
    const phone = !window.matchMedia("(min-width: 900px), (orientation: landscape) and (min-width: 600px) and (max-height: 600px)").matches;
    const spec = [];
    const ears = phone ? 3 : 6, seeds = phone ? 9 : 16;
    for (let i = 0; i < ears; i++) spec.push({ src: "wheat-ear-" + (1 + (i % 2)) + ".webp", w: phone ? 46 + (i % 3) * 14 : 70 + (i % 3) * 30, ear: true });
    for (let i = 0; i < seeds; i++) spec.push({ src: "wheat-grain-" + (1 + (i % 3)) + ".webp", w: phone ? 9 + (i % 3) * 2.5 : 12 + (i % 4) * 2.5, ear: false });
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    spec.forEach((s, i) => {
      const img = new Image();
      img.className = "wj__flyer"; img.alt = ""; img.decoding = "async"; img.src = base + s.src;
      img.style.width = s.w + "px"; img.style.marginLeft = (-s.w / 2) + "px"; img.style.marginTop = (-s.w / 2) + "px";
      flyBox.appendChild(img);
      // keep the wheat out of the text areas:
      //  desktop → only over the photo half (right of the copy column)
      //  phones  → only in the photo band between the heading and the copy
      let x, y;
      if (phone) {
        x = rnd() * 2 - 1;
        if (s.ear) x = (x < 0 ? -1 : 1) * (0.7 + Math.abs(x) * 0.3);
        y = rnd() * 0.5 - 0.32;
      } else {
        x = -0.02 + rnd() * 0.82;
        if (s.ear) x = 0.45 + rnd() * 0.4;
        y = rnd() * 1.4 - 0.7;
      }
      flyers.push({ el: img, ear: s.ear, x: x, y: y, z0: (i / spec.length) * 2600 + rnd() * 300, rot: rnd() * 360, spin: (rnd() < 0.5 ? -1 : 1) * (s.ear ? 70 : 420) });
    });
  }

  /* ---------- Metrics (recomputed on resize) ---------- */
  let M = {};
  function measure() {
    const hh = header ? header.offsetHeight : 70;
    root.style.setProperty("--wj-top", hh + "px");
    const w = scene.clientWidth || window.innerWidth;
    const small = window.innerWidth < 900;
    M = {
      top: hh,
      dz: small ? 620 : 980,        // depth between cards
      dzPast: small ? 420 : 560,    // how far a finished card flies toward the camera
      small: small,
      xw: w * (small ? 0.34 : 0.3), // upcoming photos peek out to the side (never over the text column)
      yh: small ? 0 : 50,
      ry: small ? 9 : 14,
      vw: window.innerWidth,
      vh: window.innerHeight,
      start: root.getBoundingClientRect().top + window.scrollY,
      span: Math.max(1, root.offsetHeight - sticky.offsetHeight)
    };
  }

  /* ---------- Scroll → progress ---------- */
  const PAD = 0.035; // small hold at the very start and end
  function readTarget() {
    const r = root.getBoundingClientRect();
    const raw = clamp((M.top - r.top) / M.span, 0, 1);
    return clamp((raw - PAD) / (1 - PAD * 2), 0, 1);
  }
  // dwell: slow down around each card so it "settles" before the next arrives
  function dwell(x) {
    const i = Math.floor(x), fr = x - i;
    return i + fr - Math.sin(fr * Math.PI * 2) / (Math.PI * 2) * 0.72;
  }

  /* ---------- Render ---------- */
  let cur = readTargetSafe(), target = cur, active = -1, last = performance.now(), running = false, rafId = 0;
  let tiltX = 0, tiltY = 0, tiltTX = 0, tiltTY = 0;

  function readTargetSafe() { try { measure(); return readTarget(); } catch (e) { return 0; } }

  function render(q) {
    const pos = dwell(q * (n - 1));

    for (let k = 0; k < n; k++) {
      const it = items[k];
      const d = k - pos; // >0 upcoming (deep), <0 passed (toward camera)
      const visible = d < 2.7 && d > -0.75;
      if (!visible) {
        if (it.shown) { it.el.style.visibility = "hidden"; it.el.style.opacity = "0"; it.shown = false; }
        if (it.near) { it.el.classList.remove("is-near"); it.near = false; }
        continue;
      }
      let x, y, z, rx, ry, op, sc = 1;
      // desktop: always drift to the right (text lives on the left); phones: alternate sides
      const dir = M.small ? it.dir : 1;
      const vy = M.small ? 0 : (k % 2 ? 1 : -1);
      if (d >= 0) {
        z = -d * M.dz;
        x = d * dir * M.xw;
        y = d * vy * M.yh;
        ry = -d * dir * M.ry;
        rx = d * 3;
        op = clamp(1 - Math.max(0, d - 0.04) * 0.4, 0, 1);
      } else {
        const a = -d;
        z = a * M.dzPast;
        x = a * M.xw * (M.small ? -it.dir * 0.4 : 0.35);
        y = a * 20;
        ry = a * dir * 8;
        rx = -a * 6;
        op = clamp(1 - Math.max(0, a - 0.05) * 2.8, 0, 1);
        sc = 1 + a * 0.04;
      }
      const s = it.el.style;
      s.transform = "translate3d(" + x.toFixed(1) + "px," + y.toFixed(1) + "px," + z.toFixed(1) + "px) rotateX(" + rx.toFixed(2) + "deg) rotateY(" + ry.toFixed(2) + "deg) scale(" + sc.toFixed(3) + ")";
      s.opacity = op.toFixed(3);
      s.zIndex = String(Math.round(1000 - d * 100));
      if (!it.shown) { s.visibility = "visible"; it.shown = true; }

      // inner parallax: layers drift by depth as the card travels
      const t = clamp(d, -1, 1.6);
      for (let j = 0; j < it.layers.length; j++) {
        const L = it.layers[j];
        L.el.style.transform = "translate3d(" + (t * L.d * it.dir * -14).toFixed(1) + "px," + (t * L.d * 22).toFixed(1) + "px,0) scale(" + (1 + Math.abs(t) * L.d * 0.035).toFixed(3) + ")";
      }
      const near = Math.abs(d) < 1.15;
      if (near !== it.near) { it.el.classList.toggle("is-near", near); it.near = near; }
    }

    // active stage → HUD, counter, rail
    const a = clamp(Math.round(pos), 0, n - 1);
    if (a !== active) {
      active = a;
      hudItems.forEach((h, i) => {
        h.classList.toggle("is-active", i === a);
        $$("a", h).forEach((l) => l.setAttribute("tabindex", i === a ? "0" : "-1"));
      });
      if (countEl) countEl.textContent = String(a + 1).padStart(2, "0");
      dots.forEach((dot, i) => {
        dot.classList.toggle("is-active", i === a);
        dot.classList.toggle("is-done", i < a);
        if (i === a) dot.setAttribute("aria-current", "step"); else dot.removeAttribute("aria-current");
      });
    }
    if (bar) bar.style.transform = "scaleX(" + (pos / (n - 1)).toFixed(4) + ")";

    root.classList.toggle("is-moving", q > 0.015);

    // real wheat flies in from the distance and out past the viewer
    if (flyers.length) {
      const W = M.vw * 0.52, H = (M.vh - M.top) * 0.46;
      for (let g = 0; g < flyers.length; g++) {
        const F = flyers[g];
        const z = ((F.z0 + q * 3800) % 2600) - 2100;
        const o = z < -1700 ? (z + 2100) / 400 : z > 60 ? Math.max(0, 1 - (z - 60) / 260) : 1;
        F.el.style.transform = "translate3d(" + (F.x * W).toFixed(1) + "px," + (F.y * H).toFixed(1) + "px," + z.toFixed(1) + "px) rotate(" + (F.rot + q * F.spin).toFixed(1) + "deg)";
        F.el.style.opacity = (o * (F.ear ? 0.75 : 0.95)).toFixed(2);
      }
    }
  }

  function frame(now) {
    const dt = Math.min(64, now - last); last = now;
    target = readTarget();
    // frame-rate independent smoothing (a light touch on top of Lenis)
    const k = 1 - Math.pow(1 - 0.12, dt / 16.67);
    cur += (target - cur) * k;
    if (Math.abs(target - cur) < 0.00005) cur = target;

    if (fine) {
      tiltX += (tiltTX - tiltX) * k; tiltY += (tiltTY - tiltY) * k;
      world.style.transform = "rotateX(" + tiltX.toFixed(2) + "deg) rotateY(" + tiltY.toFixed(2) + "deg)";
    }
    render(cur);
    rafId = running ? requestAnimationFrame(frame) : 0;
  }
  function start() { if (running) return; running = true; last = performance.now(); rafId = requestAnimationFrame(frame); }
  function stop() { running = false; if (rafId) cancelAnimationFrame(rafId); rafId = 0; }

  /* ---------- Only animate while the section is on screen ---------- */
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([e]) => { e.isIntersecting ? start() : stop(); }, { rootMargin: "150px 0px" }).observe(root);
  } else start();

  /* ---------- Gentle pointer tilt on desktop ---------- */
  if (fine) {
    sticky.addEventListener("pointermove", (e) => {
      const r = sticky.getBoundingClientRect();
      tiltTY = ((e.clientX - r.left) / r.width - 0.5) * 6;
      tiltTX = -((e.clientY - r.top) / r.height - 0.5) * 4;
    });
    sticky.addEventListener("pointerleave", () => { tiltTX = 0; tiltTY = 0; });
  }

  /* ---------- Rail: jump to a stage ---------- */
  dots.forEach((dot) => dot.addEventListener("click", () => {
    const i = parseInt(dot.dataset.wjGo, 10) || 0;
    measure();
    // invert dwell() is not needed at integer stops: dwell(i) === i
    const q = i / (n - 1);
    const raw = q * (1 - PAD * 2) + PAD;
    const y = M.start - M.top + raw * M.span + 1;
    const SBL = window.SBL || {};
    if (SBL.lenis) SBL.lenis.scrollTo(y, { duration: 1.4 });
    else window.scrollTo({ top: y, behavior: "smooth" });
  }));

  /* ---------- Resize / layout changes ---------- */
  let rz = 0;
  const onResize = () => { clearTimeout(rz); rz = setTimeout(() => { measure(); render(cur); }, 120); };
  window.addEventListener("resize", onResize);
  window.addEventListener("orientationchange", onResize);
  window.addEventListener("load", () => { measure(); cur = target = readTarget(); render(cur); });
  if ("ResizeObserver" in window) new ResizeObserver(onResize).observe(document.body);

  measure();
  render(cur);

})();
