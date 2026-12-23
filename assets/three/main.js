import * as T from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { NOISE, noiseU, nebulaFrag, dirVert, starVert, starFrag } from "./shaders.js";
import { makePlanet } from "./planet.js";
import { makeMeteors } from "./meteors.js";
import { makeGlobe } from "./globe.js";
import { makeSystem } from "./system.js";

const $ = (s) => document.querySelector(s);
const root = document.documentElement;
const mobile = matchMedia("(max-width: 768px), (pointer: coarse)").matches;
const D = 10; // distance of the plane the page's 3D objects sit on
const LOOK = { drag: 0.0055, friction: 2.2 };

async function start() {
  const canvas = $("#space");
  const renderer = new T.WebGLRenderer({ canvas, antialias: mobile, powerPreference: "high-performance" });
  renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
  // Built-in graphics start at a lighter resolution, instead of visibly dropping to it later.
  const info = renderer.getContext().getExtension("WEBGL_debug_renderer_info");
  const gpu = info ? renderer.getContext().getParameter(info.UNMASKED_RENDERER_WEBGL) : "";
  const light = !mobile && /intel|radeon\(tm\) graphics|vega \d|swiftshader|llvmpipe|basic render/i.test(gpu) && !/\barc\b/i.test(gpu);
  let ratio = Math.min(devicePixelRatio, mobile ? 1.5 : light ? 1 : 1.75);

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(35, 1, 0.1, 200);
  const octaves = mobile ? 3 : 5; // the same everywhere, so all planets share one shader

  // The nebula is painted once into a cube map: rich sky, almost free per frame.
  const cube = new T.WebGLCubeRenderTarget(mobile ? 512 : 1024, { type: T.HalfFloatType });
  {
    const s = new T.Scene(), m = new T.Mesh(new T.BoxGeometry(10, 10, 10), new T.ShaderMaterial({ defines: { OCTAVES: 6 }, uniforms: { uNoise: noiseU }, side: T.BackSide, vertexShader: dirVert, fragmentShader: NOISE + nebulaFrag }));
    s.add(m); new T.CubeCamera(0.1, 20, cube).update(renderer, s); m.geometry.dispose(); m.material.dispose();
  }
  scene.background = cube.texture;

  // Stars: a box in front of the camera that wraps around as you travel.
  const n = mobile ? 1500 : 4200, sp = new Float32Array(n * 3), sz = new Float32Array(n), ph = new Float32Array(n), sc = new Float32Array(n * 3), tint = new T.Color();
  for (let i = 0; i < n; i++) {
    sp.set([(Math.random() - 0.5) * 110, (Math.random() - 0.5) * 80, -Math.random() * 110], i * 3);
    sz[i] = 0.5 + Math.random() ** 5 * 3.2; ph[i] = Math.random() * 6.28;
    tint.set(["#ffffff", "#cfdcff", "#8fb0ff", "#e3a6e3"][Math.floor(Math.random() ** 1.6 * 4)]).toArray(sc, i * 3);
  }
  const sg = new T.BufferGeometry();
  sg.setAttribute("position", new T.BufferAttribute(sp, 3)); sg.setAttribute("aSize", new T.BufferAttribute(sz, 1));
  sg.setAttribute("aPhase", new T.BufferAttribute(ph, 1)); sg.setAttribute("aColor", new T.BufferAttribute(sc, 3));
  const starU = { uTime: { value: 0 }, uTravel: { value: 0 }, uPx: { value: ratio } };
  const stars = new T.Points(sg, new T.ShaderMaterial({ uniforms: starU, vertexShader: starVert, fragmentShader: starFrag, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
  stars.frustumCulled = false; stars.renderOrder = -1; scene.add(stars);

  let composer = null, bloom;
  if (!mobile) {
    const rt = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples: 2 });
    composer = new EffectComposer(renderer, rt); composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new T.Vector2(1, 1), 0.42, 0.7, 0.72); composer.addPass(bloom); composer.addPass(new OutputPass());
  }

  let W = 1, H = 1; const half = { x: 1, y: 1 }; let dirty = true;
  function resize() {
    W = root.clientWidth; H = innerHeight;
    camera.aspect = W / H; camera.updateProjectionMatrix();
    half.y = D * Math.tan(T.MathUtils.degToRad(17.5)); half.x = half.y * camera.aspect;
    renderer.setPixelRatio(ratio); renderer.setSize(W, H, false);
    if (composer) { composer.setPixelRatio(ratio); composer.setSize(W, H); bloom.resolution.set(W / 2, H / 2); }
    starU.uPx.value = ratio; dirty = true;
  }
  resize();
  // Resizing clears the canvas, so it is only done right before drawing: no blank flash.
  let stale = false; addEventListener("resize", () => (stale = dirty = true));

  // ---- objects that follow a placeholder in the page
  const anchors = [];
  /** Makes a 3D group sit exactly behind a page element. */
  function anchor(el, group, size, update) { scene.add(group); const a = { el, group, size, update, vx: 0, vy: 0, dragging: false }; anchors.push(a); return a; }

  const hero = makePlanet({ colors: ["#0a0c3d", "#2446ff", "#d65bd6"], style: "bands", ring: true, seed: 3, octaves, detail: 128, ringTilt: [1.2, 0.34] });
  const heroSpin = new T.Group(); heroSpin.add(hero.group);
  const heroA = anchor($("#planet-stage"), heroSpin, 0.56, (dt, t) => { hero.body.rotation.y += dt * 0.07; hero.update(t); });

  const data = await Promise.all(["projects", "skillset"].map((f) => fetch(`./assets/json/${f}.json`).then((r) => r.json())));
  const featured = data[0].projects.filter((p) => p.featured).sort((a, b) => a.featured - b.featured);
  const stage = $("#system-stage");
  const system = makeSystem(featured, stage, { octaves, onOpen: (p) => dispatchEvent(new CustomEvent("project:open", { detail: p.title })) });
  const sysA = anchor(stage, system.group, 1, (dt, t, rect, scale) => system.update(dt, t, camera, rect, W, H, scale));

  const globeReady = makeGlobe([...data[1].professionalSkillset, ...data[1].tools]).then((g) => {
    const globeA = anchor($("#skills-globe"), g.group, 0.8, (dt, t, rect, scale) => g.update(dt, scale));
    globeA.vy = 0.35; globeA.spin = g.spin; globeA.idle = 0.16; bindDrag(globeA, (dx, dy) => turn(g.spin, dx, dy)); dirty = true;
  });

  const X = new T.Vector3(1, 0, 0), Y = new T.Vector3(0, 1, 0);
  const turn = (o, dx, dy) => { o.rotateOnWorldAxis(Y, dx); o.rotateOnWorldAxis(X, dy); };

  // ---- meteors
  let score = 0, labelTimer = 0; const scoreEl = $("#meteor-score");
  const meteors = makeMeteors(scene, { max: mobile ? 4 : 7, onHit(kind, name) {
    score++; scoreEl.hidden = false; scoreEl.querySelector("b").textContent = score;
    const label = scoreEl.querySelector("em"); label.textContent = kind === "flash" ? "Flash caught!" : name;
    scoreEl.classList.toggle("flash", kind === "flash"); clearTimeout(labelTimer); labelTimer = setTimeout(() => { label.textContent = ""; scoreEl.classList.remove("flash"); }, 1800);
  } });

  window.spaceMeteors = { kinds: meteors.kinds, launch: (kind) => meteors.launch(kind, half), alive: meteors.alive };

  // ---- pointer control
  const ndc = new T.Vector2(), mouse = new T.Vector2(), look = new T.Vector2();
  const toNdc = (e) => ndc.set((e.clientX / W) * 2 - 1, -(e.clientY / H) * 2 + 1);
  /** Drag with inertia. A press that doesn't move is a click. */
  function bindDrag(a, move, click) {
    let x = 0, y = 0, travelled = 0;
    a.move = move;
    a.el.addEventListener("pointerdown", (e) => {
      if (e.button || e.target.closest("a,button")) return;
      a.dragging = true; travelled = 0; x = e.clientX; y = e.clientY; a.vx = a.vy = 0; a.el.setPointerCapture(e.pointerId); a.el.classList.add("grabbing");
    });
    a.el.addEventListener("pointermove", (e) => {
      if (!a.dragging) return;
      const dx = (e.clientX - x) * LOOK.drag, dy = (e.clientY - y) * LOOK.drag; x = e.clientX; y = e.clientY; travelled += Math.abs(dx) + Math.abs(dy);
      move(dx, dy); a.vy = dx * 60; a.vx = dy * 60; dirty = true;
    });
    const end = (e) => {
      if (!a.dragging) return;
      a.dragging = false; a.el.classList.remove("grabbing");
      if (e.type === "pointerup" && travelled < 0.03) { a.vx = a.vy = 0; if (!meteors.hit(toNdc(e), camera)) click?.(e); }
    };
    a.el.addEventListener("pointerup", end); a.el.addEventListener("pointercancel", end);
  }
  bindDrag(heroA, (dx, dy) => turn(heroSpin, dx, dy));
  bindDrag(sysA, (dx, dy) => { system.yaw -= dx; system.pitch = T.MathUtils.clamp(system.pitch + dy, 0.12, 1.2); }, (e) => { const i = system.pick(toNdc(e), camera); if (i >= 0) system.open(i); });
  stage.addEventListener("pointermove", (e) => {
    if (sysA.dragging || e.target.closest("button")) return;
    system.hover = system.pick(toNdc(e), camera); stage.classList.toggle("over", system.hover >= 0); dirty = true;
  });
  stage.addEventListener("pointerleave", () => (system.hover = -1));

  const busy = "a,button,input,textarea,label,dialog,.panel,.card,.drag";
  addEventListener("click", (e) => { if (!paused && !e.target.closest(busy)) meteors.hit(toNdc(e), camera); });
  addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    mouse.set((e.clientX / W) * 2 - 1, (e.clientY / H) * 2 - 1);
    root.classList.toggle("aim", !paused && !e.target.closest(busy + ",p,h1,h2,h3") && meteors.hover(toNdc(e), camera));
  }, { passive: true });

  // ---- pause button
  const btn = $("#motion-toggle");
  let paused = localStorage.getItem("motion") ? localStorage.getItem("motion") === "off" : matchMedia("(prefers-reduced-motion: reduce)").matches;
  const showPaused = () => { btn.setAttribute("aria-pressed", paused); btn.querySelector("span").textContent = paused ? "Play motion" : "Pause motion"; btn.querySelector("i").className = `fa-solid fa-${paused ? "play" : "pause"}`; };
  btn.addEventListener("click", () => { paused = !paused; localStorage.setItem("motion", paused ? "off" : "on"); if (paused) { meteors.clear(); root.classList.remove("aim"); } dirty = true; showPaused(); });
  showPaused();
  addEventListener("scroll", () => (dirty = true), { passive: true });

  // ---- loop
  let last = performance.now(), time = 40, travel = 0, scrollWas = scrollY, slow = 0, frames = 0, warm = true, watchFrom = Infinity;
  const dialog = $("#project-dialog");
  function frame(now) {
    requestAnimationFrame(frame);
    const real = Math.min((now - last) / 1000, 0.05); const raw = now - last; last = now;
    if (paused && !dirty) return;
    if (stale) { stale = false; resize(); }
    dirty = false;
    const dt = paused ? 0 : real; time += dt;

    // scrolling flies the camera forward; the mouse only leans it a little
    travel += (scrollY - scrollWas) * 0.022 + dt * 0.9; scrollWas = scrollY; starU.uTravel.value = travel; starU.uTime.value = time;
    if (!paused) look.lerp(mouse, 1 - Math.exp(-real * 2.5));
    stars.rotation.set(look.y * 0.05, look.x * 0.07, 0);
    scene.backgroundRotation.set(scrollY * 0.00016 + look.y * 0.03, time * 0.004 + look.x * 0.04, 0);

    const u = (half.y * 2) / H;
    for (const a of anchors) {
      const r = a.el.getBoundingClientRect();
      const on = r.width > 0 && r.bottom > -120 && r.top < H + 120;
      a.group.visible = r.width > 0 && r.height > 0 && (on || warm); if (!a.group.visible) continue;
      const scale = (Math.min(r.width, a === sysA ? Infinity : r.height, r.height) / 2) * u * a.size;
      a.group.position.set((r.left + r.width / 2 - W / 2) * u, -(r.top + r.height / 2 - H / 2) * u, -D);
      a.group.scale.setScalar(scale);
      if (!a.dragging && dt) {
        const k = Math.exp(-dt * LOOK.friction); a.vx *= k; a.vy *= k;
        a.move?.(a.vy * dt, a.vx * dt); if (a.spin) a.spin.rotateOnWorldAxis(Y, a.idle * dt);
      }
      a.group.updateMatrixWorld(true);
      if (!(a === sysA && dialog?.open)) a.update(dt, time, r, scale);
    }
    if (dt) meteors.update(dt, time, half, H * ratio);
    composer ? composer.render(dt) : renderer.render(scene, camera);

    // too slow for this computer: drop the resolution first, then the glow (one-off hiccups don't count)
    if (!paused && now > watchFrom && document.hasFocus() && raw < 100) {
      slow += raw; if (++frames === 90) {
        const avg = slow / 90; slow = frames = 0;
        if (avg > 27) { if (ratio > 0.9) { ratio = Math.max(0.85, ratio * 0.8); stale = true; } else if (composer) { composer = null; } }
      }
    }
  }
  // Everything is prepared behind the loader: shaders compile in the background, for the
  // target they are really drawn to, then one warm-up frame draws every object.
  await Promise.race([globeReady, new Promise((r) => setTimeout(r, 2500))]);
  renderer.setRenderTarget(composer ? composer.readBuffer : null);
  await renderer.compileAsync(scene, camera);
  renderer.setRenderTarget(null);
  requestAnimationFrame((t) => {
    root.classList.add("webgl"); // first: the page only gives the 3D stages a size with this class
    last = t; frame(t); warm = false; dirty = true;
    requestAnimationFrame(() => { watchFrom = performance.now() + 2500; dispatchEvent(new Event("space:ready")); });
  });
  canvas.addEventListener("webglcontextlost", () => root.classList.remove("webgl"));
}

start().catch((e) => { console.warn("3D scene unavailable, showing the plain page.", e); document.documentElement.classList.remove("webgl"); dispatchEvent(new Event("space:ready")); });
