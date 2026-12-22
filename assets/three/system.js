import * as T from "three";
import { makePlanet } from "./planet.js";
import { NOISE, noiseU, planetVert, sunFrag } from "./shaders.js";

/** The featured projects as planets around a star. Units: 1 = half the height of the stage. */
export function makeSystem(projects, stage, { octaves, onOpen }) {
  const group = new T.Group(), tilt = new T.Group(), spin = new T.Group(); group.add(tilt); tilt.add(spin);
  const sunU = { uNoise: noiseU, uTime: { value: 0 } };
  const sun = new T.Mesh(new T.SphereGeometry(0.14, 48, 24), new T.ShaderMaterial({ defines: { OCTAVES: octaves }, uniforms: sunU, vertexShader: planetVert, fragmentShader: NOISE + sunFrag }));
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const x = c.getContext("2d"), g = x.createRadialGradient(128, 128, 4, 128, 128, 128);
  for (let i = 0; i <= 10; i++) g.addColorStop(i / 10, `rgba(130,80,255,${(0.6 * (1 - i / 10) ** 3).toFixed(4)})`);
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  const halo = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(c), blending: T.AdditiveBlending, depthWrite: false, transparent: true }));
  halo.scale.setScalar(0.95); tilt.add(sun, halo);

  const hits = [], hitGeo = new T.SphereGeometry(1.5, 10, 10), hitMat = new T.MeshBasicMaterial({ visible: false });
  const items = projects.map((p, i) => {
    const orbit = 0.5 + i * 0.27, a = i * 2.4 + 0.5;
    const pts = Array.from({ length: 161 }, (_, k) => new T.Vector3(Math.cos((k / 160) * 6.28319) * orbit, 0, Math.sin((k / 160) * 6.28319) * orbit));
    const line = new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color: "#6d83ff", transparent: true, opacity: 0.2, depthWrite: false }));
    tilt.add(line);
    const planet = makePlanet({ ...p.planet, seed: i + 2, octaves, detail: 48, ringTilt: [1.15, 0.25] });
    const hit = new T.Mesh(hitGeo, hitMat); planet.group.add(hit); hit.userData.i = i; hits.push(hit);
    const base = 0.105 * p.planet.size * (1 + i * 0.045);
    planet.group.scale.setScalar(base); spin.add(planet.group);
    const label = document.createElement("button"); label.type = "button"; label.className = "planet-label";
    label.innerHTML = `<b></b><span></span>`; label.firstChild.textContent = p.title; label.lastChild.textContent = p.highlight || "";
    label.addEventListener("click", (e) => { e.stopPropagation(); onOpen(p); });
    label.addEventListener("pointerenter", () => (api.hover = i)); label.addEventListener("pointerleave", () => (api.hover = -1));
    label.addEventListener("focus", () => (api.hover = i)); label.addEventListener("blur", () => (api.hover = -1));
    stage.append(label);
    return { p, planet, orbit, a, base, line, label, h: 0 };
  });

  const ray = new T.Raycaster(), w = new T.Vector3(), top = new T.Vector3();
  const api = {
    group, hover: -1, yaw: 0, pitch: stage.clientWidth < 700 ? 0.95 : 0.42,
    pick(ndc, camera) { ray.setFromCamera(ndc, camera); const h = ray.intersectObjects(hits, false)[0]; return h ? h.object.userData.i : -1; },
    open(i) { onOpen(items[i].p); },
    update(dt, time, camera, rect, W, H, scale) {
      sunU.uTime.value = time;
      const aspect = Math.min(1, rect.width / rect.height / 2.15); // narrow stage: pull the orbits in
      tilt.rotation.x = api.pitch; tilt.scale.set(Math.max(0.4, aspect), 1, Math.max(0.4, aspect));
      sun.scale.set(1 / tilt.scale.x, 1, 1 / tilt.scale.z);
      if (api.hover < 0) api.yaw += dt * 0.055;
      items.forEach((o, i) => {
        o.h += ((api.hover === i ? 1 : 0) - o.h) * Math.min(1, dt * 8 + (dt ? 0 : 0.2));
        const a = o.a + api.yaw; o.planet.group.position.set(Math.cos(a) * o.orbit, 0, Math.sin(a) * o.orbit);
        const s = o.base * (1 + o.h * 0.4); o.planet.group.scale.set(s / tilt.scale.x, s, s / tilt.scale.z);
        o.planet.body.rotation.y += dt * 0.25; o.planet.uniforms.uHover.value = o.h; o.planet.update(time);
        o.line.material.opacity = 0.2 + o.h * 0.6;
        o.planet.group.getWorldPosition(w); top.copy(w); top.y -= s * scale * 1.35; top.project(camera);
        const px = (top.x * 0.5 + 0.5) * W - rect.left, py = (-top.y * 0.5 + 0.5) * H - rect.top;
        const half = o.label.offsetWidth / 2 || 60;
        o.label.style.transform = `translate(${Math.min(rect.width - half - 4, Math.max(half + 4, px)).toFixed(1)}px,${py.toFixed(1)}px) translateX(-50%)`;
        o.label.style.zIndex = 10 + Math.round(Math.sin(a) * 9); o.label.classList.toggle("on", api.hover === i);
      });
    },
  };
  return api;
}
