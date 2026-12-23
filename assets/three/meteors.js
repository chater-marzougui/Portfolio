import * as T from "three";
import { NOISE_ONLY, noiseU, rockVert, rockFrag, trailVert, trailFrag, flashFrag, flareFrag, sparkVert, sparkFrag, uvVert } from "./shaders.js";
import { LIGHT } from "./planet.js";

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const col = (r, g, b) => new T.Color().setRGB(r, g, b);

// speed: units per second (the screen is about 13 wide) · size: radius · tail: length in radii
const SCALE = 0.6; // overall size of every meteor
const KINDS = {
  rock: { name: "Rock", weight: 26, speed: [0.5, 1.3], size: [0.13, 0.27], tail: [5, 8], wide: 0.75, core: 0, glow: 0.05, alpha: 0.32, flow: 0.5, heat: 0.05, shine: 0.06, spin: 0.8,
    dark: col(0.05, 0.045, 0.045), light: col(0.33, 0.29, 0.26), hot: col(0.95, 0.42, 0.16), cool: col(0.25, 0.2, 0.24), sparks: [0.9, 0.7, 0.55] },
  comet: { name: "Comet", weight: 15, speed: [0.9, 1.9], size: [0.07, 0.12], tail: [22, 34], wide: 1.7, core: 0.22, glow: 0.6, alpha: 0.75, flow: 0.7, heat: 0.12, shine: 0.7, spin: 0.6,
    dark: col(0.2, 0.32, 0.42), light: col(0.72, 0.88, 1), hot: col(0.35, 0.75, 1), cool: col(0.16, 0.22, 0.85), sparks: [0.6, 0.95, 1.5] },
  iron: { name: "Iron meteor", weight: 24, speed: [4.5, 8], size: [0.03, 0.06], tail: [34, 60], wide: 0.8, core: 0.95, glow: 0.75, alpha: 1, flow: 5, heat: 0.9, shine: 1.2, spin: 7,
    dark: col(0.06, 0.06, 0.07), light: col(0.5, 0.5, 0.55), hot: col(0.5, 1, 0.72), cool: col(0.1, 0.5, 0.42), sparks: [0.7, 1.5, 1] },
  fireball: { name: "Fireball", weight: 19, speed: [2, 4.2], size: [0.09, 0.17], tail: [16, 26], wide: 1.25, core: 0.85, glow: 0.8, alpha: 1, flow: 3.2, heat: 1.5, shine: 0.1, spin: 3,
    dark: col(0.05, 0.03, 0.025), light: col(0.2, 0.13, 0.1), hot: col(1.25, 0.5, 0.13), cool: col(0.75, 0.1, 0.14), sparks: [1.6, 0.75, 0.25] },
  flash: { name: "Flash", weight: 16, speed: [30, 44], sparks: [1.1, 1.4, 2.1] },
};
const TOTAL = Object.values(KINDS).reduce((n, k) => n + k.weight, 0);
function randomKind() {
  let r = Math.random() * TOTAL;
  for (const [id, k] of Object.entries(KINDS)) if ((r -= k.weight) <= 0) return id;
  return "rock";
}

/** A lumpy, stretched stone with craters. */
function rockGeometry() {
  const g = new T.SphereGeometry(1, 56, 36), p = g.attributes.position, v = new T.Vector3(), d = new T.Vector3();
  const k = [rnd(0, 9), rnd(0, 9), rnd(0, 9)], s = [1, rnd(0.62, 0.85), rnd(0.7, 0.95)];
  const craters = Array.from({ length: 11 }, () => ({ at: new T.Vector3().randomDirection(), r: rnd(0.16, 0.5) }));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); d.copy(v).normalize();
    let h = 1 + 0.2 * Math.sin(d.x * 2.6 + k[0]) * Math.sin(d.y * 2.9 + k[1]) + 0.11 * Math.sin(d.y * 5.2 + k[2]) * Math.sin(d.z * 4.7 + k[0]) + 0.035 * Math.sin(d.x * 13 + k[1]) * Math.sin(d.z * 11 + k[2]);
    for (const c of craters) {
      const q = d.distanceTo(c.at) / c.r;
      if (q < 1.5) h += c.r * (q < 1 ? -0.3 * (1 - q * q) : 0) + c.r * 0.09 * Math.exp(-(((q - 1) / 0.2) ** 2)); // bowl + raised rim
    }
    p.setXYZ(i, d.x * h * s[0], d.y * h * s[1], d.z * h * s[2]);
  }
  g.computeVertexNormals();
  return g;
}

/** Meteors that cross the view in camera space; `hit()` blows one up. */
export function makeMeteors(scene, { max, onHit }) {
  const root = new T.Group(); scene.add(root);
  const add = { transparent: true, depthWrite: false, blending: T.AdditiveBlending };
  const rocks = Array.from({ length: 5 }, rockGeometry);
  const sheet = new T.PlaneGeometry(1, 1), unit = new T.PlaneGeometry(1, 1).translate(-0.5, 0, 0); // unit: ends at x = 0
  const hitGeo = new T.SphereGeometry(1, 8, 8), hitMat = new T.MeshBasicMaterial({ visible: false });

  const pool = Array.from({ length: max }, (_, i) => {
    const g = new T.Group(); g.visible = false;
    const ru = { uNoise: noiseU, cDark: { value: null }, cLight: { value: null }, cHot: { value: null }, uLight: { value: LIGHT }, uDir: { value: new T.Vector3(1, 0, 0) }, uHeat: { value: 0 }, uShine: { value: 0 }, uSeed: { value: i * 2.7 }, uTime: { value: 0 } };
    const tu = { uNoise: noiseU, uTime: { value: 0 }, uSeed: { value: i * 3.7 }, uAlpha: { value: 0 }, uLen: { value: 10 }, uWide: { value: 1 }, uCore: { value: 1 }, uGlow: { value: 1 }, uFlow: { value: 1 }, cHot: { value: null }, cCool: { value: null } };
    ru.cDark.value = ru.cLight.value = ru.cHot.value = tu.cHot.value = tu.cCool.value = KINDS.rock.dark;
    const rock = new T.Mesh(rocks[i % rocks.length], new T.ShaderMaterial({ uniforms: ru, vertexShader: rockVert, fragmentShader: NOISE_ONLY + rockFrag }));
    const tail = new T.Mesh(new T.BufferGeometry(), new T.ShaderMaterial({ uniforms: tu, vertexShader: trailVert, fragmentShader: NOISE_ONLY + trailFrag, ...add }));
    tail.geometry.setAttribute("position", new T.BufferAttribute(new Float32Array(12), 3)); tail.geometry.setIndex([0, 1, 2, 0, 2, 3]);
    tail.frustumCulled = false;
    const target = new T.Mesh(hitGeo, hitMat);
    g.add(tail, rock, target); root.add(g);
    return { g, rock, tail, target, ru, tu, vel: new T.Vector3(), spin: new T.Vector3(), life: 0, size: 1, kind: "rock", shed: 0 };
  });

  const flashes = Array.from({ length: 2 }, (_, i) => {
    const u = { uNoise: noiseU, uFade: { value: 0 }, uSeed: { value: i * 5 }, uAspect: { value: 1 } };
    const g = new T.Group(); g.visible = false;
    const line = new T.Mesh(unit, new T.ShaderMaterial({ uniforms: u, vertexShader: uvVert, fragmentShader: NOISE_ONLY + flashFrag, ...add }));
    const flare = new T.Mesh(sheet, new T.ShaderMaterial({ uniforms: { uFade: { value: 1 } }, vertexShader: uvVert, fragmentShader: flareFrag, ...add }));
    const target = new T.Mesh(unit, hitMat);
    g.add(line, flare, target); root.add(g);
    return { g, line, flare, target, u, kind: "flash", from: new T.Vector3(), dir: new T.Vector3(), length: 1, speed: 1, life: 0, k: 1 };
  });

  // one shared particle buffer for explosions and for the embers fireballs shed
  const N = 640, pos = new Float32Array(N * 3).fill(999), rgb = new Float32Array(N * 3), size = new Float32Array(N), pv = new Float32Array(N * 3), age = new Float32Array(N).fill(9), span = new Float32Array(N).fill(1), hue = new Float32Array(N * 3), big = new Float32Array(N);
  const pg = new T.BufferGeometry();
  pg.setAttribute("position", new T.BufferAttribute(pos, 3)); pg.setAttribute("color", new T.BufferAttribute(rgb, 3)); pg.setAttribute("size", new T.BufferAttribute(size, 1));
  const px = { value: 1000 };
  const sparks = new T.Points(pg, new T.ShaderMaterial({ uniforms: { uPx: px }, vertexShader: sparkVert, fragmentShader: sparkFrag, ...add }));
  sparks.frustumCulled = false; root.add(sparks);
  let head = 0;
  function spark(x, y, z, vx, vy, vz, tint, life, s) {
    const j = head++ % N;
    pos.set([x, y, z], j * 3); pv.set([vx, vy, vz], j * 3); hue.set(tint, j * 3); age[j] = 0; span[j] = life; big[j] = s;
  }
  const shock = new T.Mesh(new T.RingGeometry(0.88, 1, 72), new T.MeshBasicMaterial({ color: "#c98bff", opacity: 0, side: T.DoubleSide, ...add }));
  root.add(shock);
  let shockAge = 9, next = 0.6, nextFlash = 3;

  // Never more than `max` at once. The sky is sometimes calm, sometimes busy: `crowd` is redrawn now and then.
  let crowd = 3, mood = 6;
  const alive = () => [...flashes, ...pool].filter((m) => m.g.visible);

  function launch(id, half, small) {
    if (alive().length >= max) return;
    const k = KINDS[id], z = rnd(-17, -8), f = -z / 10, w = half.x * f, h = half.y * f;
    const left = Math.random() < 0.8 ? -1 : 1; // most come from the same side, like a real shower
    const angle = rnd(0.2, id === "rock" ? 0.75 : 0.95), dx = Math.cos(angle) * left, dy = -Math.sin(angle);
    if (id === "flash") {
      const m = flashes.find((x) => !x.g.visible); if (!m) return;
      m.k = f; m.dir.set(dx, dy, 0); m.speed = rnd(...k.speed) * f * Math.max(0.6, Math.min(1, half.x / 5));
      m.from.set(-left * rnd(0.15, 1) * w, h * rnd(0.35, 1), z);
      m.length = rnd(0.75, 1.25) * Math.max(w, h * 0.8); m.life = 0; m.u.uSeed.value = rnd(0, 30);
      m.g.position.copy(m.from); m.g.rotation.z = Math.atan2(dy, dx); m.g.visible = true;
      return;
    }
    const m = pool.find((x) => !x.g.visible); if (!m) return;
    m.kind = id; m.size = rnd(...k.size) * SCALE * f * (small ? 0.6 : 1); m.life = 0; m.shed = 0;
    const speed = rnd(...k.speed) * f * Math.max(0.55, Math.min(1, half.x / 5));
    m.vel.set(dx * speed, dy * speed, 0);
    // start just outside the top or the side
    if (Math.random() < 0.6) m.g.position.set(-left * rnd(-0.3, 1.1) * w, h + m.size * 3, z); else m.g.position.set(-left * (w + m.size * 3), h * rnd(-0.1, 0.95), z);
    m.g.scale.setScalar(m.size); m.spin.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(k.spin);
    m.rock.geometry = pick(rocks); m.rock.rotation.set(rnd(0, 6), rnd(0, 6), rnd(0, 6));
    m.target.scale.setScalar(Math.max(2.4, (0.3 * f) / m.size)); // small ones stay clickable
    const L = rnd(...k.tail), t = m.tail.geometry.attributes.position;
    t.array.set([-L, -3, 0, 3, -3, 0, 3, 3, 0, -L, 3, 0]); t.needsUpdate = true;
    m.tail.rotation.z = Math.atan2(dy, dx);
    m.ru.cDark.value = k.dark; m.ru.cLight.value = k.light; m.ru.cHot.value = m.tu.cHot.value = k.hot; m.tu.cCool.value = k.cool;
    m.ru.uHeat.value = k.heat; m.ru.uShine.value = k.shine; m.ru.uDir.value.set(dx, dy, 0); m.ru.uSeed.value = rnd(0, 30);
    Object.assign(m.tu.uLen, { value: L }); m.tu.uWide.value = k.wide; m.tu.uCore.value = k.core; m.tu.uGlow.value = k.glow; m.tu.uFlow.value = k.flow; m.tu.uSeed.value = rnd(0, 30);
    m.g.visible = true;
  }

  function explode(at, power, kind, drift) {
    const tint = KINDS[kind].sparks;
    for (let i = 0; i < 100; i++) {
      const a = rnd(0, 6.283), y = rnd(-1, 1), r = Math.sqrt(1 - y * y), sp = rnd(0.3, 3.6) * (0.6 + power * 2);
      spark(at.x, at.y, at.z, Math.cos(a) * r * sp + drift.x * 0.3, y * sp + drift.y * 0.3, Math.sin(a) * r * sp, tint, rnd(0.6, 1.5), rnd(0.03, 0.11));
    }
    shock.position.copy(at); shock.userData.s = power; shock.material.color.setRGB(...tint); shockAge = 0;
  }

  const ray = new T.Raycaster(), tmp = new T.Vector3();
  const under = (ndc, camera) => { ray.setFromCamera(ndc, camera); const live = alive(); const h = ray.intersectObjects(live.map((m) => m.target), false)[0]; return h && live.find((m) => m.target === h.object); };

  return {
    /** For the preview and the console: spaceMeteors.launch("flash") */
    launch, kinds: Object.keys(KINDS), alive: () => alive().length,
    hit(ndc, camera) {
      const m = under(ndc, camera); if (!m) return false;
      if (m.kind === "flash") { tmp.copy(m.g.position); explode(tmp, 0.32 * m.k, "flash", m.dir); } else explode(m.g.position, Math.max(m.size, 0.09), m.kind, m.vel);
      m.g.visible = false; onHit?.(m.kind, KINDS[m.kind].name);
      return true;
    },
    hover: (ndc, camera) => !!under(ndc, camera),
    clear() { alive().forEach((m) => (m.g.visible = false)); },
    update(dt, time, half, pixelsHigh) {
      px.value = pixelsHigh * 1.6;
      next -= dt; nextFlash -= dt; mood -= dt;
      if (mood <= 0) { mood = rnd(6, 14); crowd = Math.round(rnd(1.5, max)); }
      if (next <= 0) {
        next = rnd(0.7, 2.6);
        if (alive().length >= crowd) next = rnd(0.4, 1.2);
        else if (max > 4 && Math.random() < 0.07) for (let i = 0; i < 4; i++) setTimeout(() => launch("iron", half, true), i * rnd(90, 260)); // a small shower
        else { const id = randomKind(); if (id === "flash") nextFlash = rnd(6, 12); launch(id, half); }
      }
      if (nextFlash <= 0) { launch("flash", half); nextFlash = rnd(6, 12); } // never wait too long for one

      for (const m of pool) {
        if (!m.g.visible) continue;
        m.life += dt; m.g.position.addScaledVector(m.vel, dt);
        m.rock.rotation.x += m.spin.x * dt; m.rock.rotation.y += m.spin.y * dt; m.rock.rotation.z += m.spin.z * dt;
        const k = KINDS[m.kind]; m.ru.uTime.value = m.tu.uTime.value = time; m.tu.uAlpha.value = k.alpha * Math.min(1, m.life * 2.5);
        const p = m.g.position, f = -p.z / 10, out = m.tu.uLen.value * m.size;
        if (m.kind === "fireball" && (m.shed -= dt) < 0) { // burning crumbs fall behind
          m.shed = rnd(0.02, 0.07); const s = m.size;
          spark(p.x + rnd(-s, s) * 0.6, p.y + rnd(-s, s) * 0.6, p.z, m.vel.x * rnd(0.25, 0.6) + rnd(-0.25, 0.25), m.vel.y * rnd(0.25, 0.6) + rnd(-0.25, 0.25), 0, k.sparks, rnd(0.4, 1.1), rnd(0.02, 0.055) * SCALE);
        }
        if (Math.abs(p.x) > half.x * f + out + 1.5 && p.x * m.vel.x > 0) m.g.visible = false;
        else if (p.y < -half.y * f - out - 1) m.g.visible = false;
      }

      for (const m of flashes) {
        if (!m.g.visible) continue;
        m.life += dt;
        const run = Math.min(m.length, m.life * m.speed), over = Math.max(0, m.life - m.length / m.speed), fade = Math.max(0, 1 - over / 0.75), wide = 0.5 * SCALE * m.k;
        m.g.position.copy(m.from).addScaledVector(m.dir, run);
        m.line.scale.set(Math.max(run, 0.001), wide, 1); m.target.scale.set(Math.max(run, 0.001), 1.1 * m.k, 1);
        m.u.uFade.value = fade * fade; m.u.uAspect.value = run / wide;
        m.flare.rotation.z = -m.g.rotation.z; m.flare.scale.setScalar(m.k * SCALE * (1.2 + 1.1 * Math.min(1, over * 8))); // it bursts where it ends
        m.flare.material.uniforms.uFade.value = over ? Math.max(0, 1 - over / 0.3) : 0.75;
        if (!fade) m.g.visible = false;
      }

      const drag = Math.exp(-dt * 1.7);
      for (let i = 0; i < N; i++) {
        if (age[i] > span[i]) { size[i] = 0; continue; }
        age[i] += dt; const f = Math.max(0, 1 - age[i] / span[i]);
        for (let a = 0; a < 3; a++) { pv[i * 3 + a] *= drag; pos[i * 3 + a] += pv[i * 3 + a] * dt; rgb[i * 3 + a] = hue[i * 3 + a] * f ** (0.7 + a * 0.5); } // cools from white to red
        size[i] = big[i] * (0.35 + 0.65 * f);
      }
      pg.attributes.position.needsUpdate = pg.attributes.color.needsUpdate = pg.attributes.size.needsUpdate = true;
      if (shockAge < 1) { shockAge += dt * 1.6; const e = 1 - (1 - Math.min(1, shockAge)) ** 3; shock.scale.setScalar(shock.userData.s * (1 + e * 9)); shock.material.opacity = (1 - e) * 0.6; }
    },
  };
}
