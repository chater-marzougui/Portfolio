import * as T from "three";
import { NOISE, noiseU, trailFrag, uvVert } from "./shaders.js";
import { LIGHT } from "./planet.js";

const rnd = (a, b) => a + Math.random() * (b - a);

function rockGeometry() {
  const g = new T.IcosahedronGeometry(1, 3), p = g.attributes.position, v = new T.Vector3();
  const k = [rnd(0, 9), rnd(0, 9), rnd(0, 9)], stretch = rnd(0.75, 1);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = Math.sin(v.x * 3.1 + k[0]) * Math.sin(v.y * 2.7 + k[1]) * Math.sin(v.z * 3.4 + k[2]);
    const m = Math.sin(v.x * 7 + k[1]) * Math.sin(v.y * 8 + k[2]) * Math.sin(v.z * 6 + k[0]);
    v.multiplyScalar(1 + n * 0.34 + m * 0.1); v.y *= stretch;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Meteors that cross the view in camera space; `hit()` blows one up. */
export function makeMeteors(scene, { count, onHit }) {
  const root = new T.Group(); scene.add(root);
  const sun = new T.DirectionalLight("#cfd8ff", 2.6); sun.position.copy(LIGHT);
  const ember = new T.AmbientLight("#5a2a70", 1.5); root.add(sun, ember);
  const rocks = [0, 1, 2].map(rockGeometry);
  const stone = new T.MeshStandardMaterial({ color: "#8b7d86", roughness: 0.95, flatShading: true, emissive: "#ff5a1f", emissiveIntensity: 0.16 });
  const cone = new T.CylinderGeometry(0.85, 0.05, 1, 20, 1, true); cone.translate(0, -0.5, 0); // v=1 at the rock
  const hitGeo = new T.SphereGeometry(1, 8, 8), hitMat = new T.MeshBasicMaterial({ visible: false });
  const pool = Array.from({ length: count }, (_, i) => {
    const g = new T.Group(); g.visible = false;
    const rock = new T.Mesh(rocks[i % 3], stone);
    const trail = new T.Mesh(cone, new T.ShaderMaterial({
      uniforms: { uNoise: noiseU, uTime: { value: 0 }, uSeed: { value: i * 3.7 }, uAlpha: { value: 1 } }, vertexShader: uvVert, fragmentShader: `#define OCTAVES 3\n${NOISE}${trailFrag}`,
      transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
    }));
    const target = new T.Mesh(hitGeo, hitMat); target.scale.setScalar(2.6);
    g.add(rock, trail, target); root.add(g);
    return { g, rock, trail, target, vel: new T.Vector3(), spin: new T.Vector3(), life: 0, size: 1 };
  });

  // one shared particle buffer for every explosion
  const N = 420, pos = new Float32Array(N * 3).fill(999), col = new Float32Array(N * 3), pv = new Float32Array(N * 3), age = new Float32Array(N).fill(9);
  const pg = new T.BufferGeometry();
  pg.setAttribute("position", new T.BufferAttribute(pos, 3)); pg.setAttribute("color", new T.BufferAttribute(col, 3));
  const sparks = new T.Points(pg, new T.PointsMaterial({ size: 0.07, vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
  sparks.frustumCulled = false; root.add(sparks);
  let head = 0;
  const shock = new T.Mesh(new T.RingGeometry(0.86, 1, 64), new T.MeshBasicMaterial({ color: "#c98bff", transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide }));
  root.add(shock);
  let shockAge = 9;
  const ray = new T.Raycaster(), up = new T.Vector3(0, 1, 0), q = new T.Vector3();
  let next = 0.8;

  function spawn(half) {
    const m = pool.find((x) => !x.g.visible); if (!m) return;
    const z = rnd(-15, -8.5), k = -z / 10, w = half.x * k, h = half.y * k;
    m.size = rnd(0.08, 0.17) * k;
    m.g.position.set(rnd(-w * 0.1, w * 1.25), h + 0.8, z);
    m.vel.set(-rnd(1.5, 3.4), -rnd(0.8, 2), 0).multiplyScalar(k * Math.max(0.55, Math.min(1, half.x / 5)));
    m.spin.set(rnd(-2, 2), rnd(-2, 2), rnd(-2, 2));
    m.g.scale.setScalar(m.size);
    q.copy(m.vel).normalize();
    m.trail.quaternion.setFromUnitVectors(up, q);
    m.trail.scale.set(1.15, rnd(6, 11), 1.15);
    m.life = 0; m.g.visible = true;
  }

  function explode(m) {
    const c = m.g.position, s = m.size;
    for (let i = 0; i < 90; i++) {
      const j = head++ % N, a = rnd(0, 6.283), y = rnd(-1, 1), r = Math.sqrt(1 - y * y), sp = rnd(0.4, 3.4) * (0.6 + s * 2);
      pos[j * 3] = c.x; pos[j * 3 + 1] = c.y; pos[j * 3 + 2] = c.z;
      pv[j * 3] = Math.cos(a) * r * sp + m.vel.x * 0.35; pv[j * 3 + 1] = y * sp + m.vel.y * 0.35; pv[j * 3 + 2] = Math.sin(a) * r * sp;
      age[j] = rnd(0, 0.35);
    }
    shock.position.copy(c); shock.userData.s = s; shockAge = 0;
    m.g.visible = false;
  }

  return {
    hit(ndc, camera) {
      ray.setFromCamera(ndc, camera);
      const h = ray.intersectObjects(pool.filter((m) => m.g.visible).map((m) => m.target), false)[0];
      if (!h) return false;
      explode(pool.find((m) => m.target === h.object)); onHit?.();
      return true;
    },
    hover(ndc, camera) {
      ray.setFromCamera(ndc, camera);
      return ray.intersectObjects(pool.filter((m) => m.g.visible).map((m) => m.target), false).length > 0;
    },
    clear() { pool.forEach((m) => (m.g.visible = false)); },
    update(dt, time, half) {
      next -= dt;
      if (next <= 0) { spawn(half); next = rnd(0.9, 2.8); }
      for (const m of pool) {
        if (!m.g.visible) continue;
        m.life += dt; m.g.position.addScaledVector(m.vel, dt);
        m.rock.rotation.x += m.spin.x * dt; m.rock.rotation.y += m.spin.y * dt;
        m.trail.material.uniforms.uTime.value = time; m.trail.material.uniforms.uAlpha.value = Math.min(1, m.life * 2);
        const k = -m.g.position.z / 10;
        if (m.g.position.x < -half.x * k - 2.5 || m.g.position.y < -half.y * k - 2.5) m.g.visible = false;
      }
      for (let i = 0; i < N; i++) {
        if (age[i] > 1.3) continue;
        age[i] += dt; const f = Math.max(0, 1 - age[i] / 1.3), drag = Math.exp(-dt * 1.7);
        for (let a = 0; a < 3; a++) { pv[i * 3 + a] *= drag; pos[i * 3 + a] += pv[i * 3 + a] * dt; }
        col[i * 3] = f * 1.8; col[i * 3 + 1] = f * f * 0.95; col[i * 3 + 2] = f * (1 - f) * 2.6 + f * 0.25;
        if (!f) pos[i * 3] = 999;
      }
      pg.attributes.position.needsUpdate = pg.attributes.color.needsUpdate = true;
      if (shockAge < 1) { shockAge += dt * 1.6; const e = 1 - (1 - Math.min(1, shockAge)) ** 3; shock.scale.setScalar(shock.userData.s * (1 + e * 9)); shock.material.opacity = (1 - e) * 0.8; }
    },
  };
}
