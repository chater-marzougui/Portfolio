import * as T from "three";
import { NOISE, noiseU, planetVert, planetFrag, atmoFrag, ringVert, ringFrag } from "./shaders.js";

export const LIGHT = new T.Vector3(-0.75, 0.55, 0.62).normalize();
const STYLES = { bands: 0, ocean: 1, rock: 2, lava: 3, ice: 4 };
const sphere = new Map();
const sphereGeo = (d) => sphere.get(d) || sphere.set(d, new T.SphereGeometry(1, d, d / 2)).get(d);

/** A planet of radius 1. The group is what you move; `body` is what spins. */
export function makePlanet({ colors, style = "rock", ring = false, seed = 1, octaves = 4, detail = 64, ringTilt = [1.25, 0.32] }) {
  const [a, b, c] = colors.map((x) => new T.Color(x));
  const group = new T.Group();
  const defines = { OCTAVES: octaves };
  const uniforms = {
    uNoise: noiseU,
    cDeep: { value: a }, cBright: { value: b }, cAccent: { value: c }, uLight: { value: LIGHT.clone() },
    uTime: { value: 0 }, uSeed: { value: seed * 7.3 }, uHover: { value: 0 }, uStyle: { value: STYLES[style] ?? 2 }, uEdge: { value: 0.55 },
  };
  const body = new T.Mesh(sphereGeo(detail), new T.ShaderMaterial({ defines, uniforms, vertexShader: planetVert, fragmentShader: NOISE + planetFrag }));
  const atmo = new T.Mesh(sphereGeo(48), new T.ShaderMaterial({
    uniforms, vertexShader: planetVert, fragmentShader: atmoFrag, side: T.BackSide, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
  }));
  atmo.scale.setScalar(1.19);
  group.add(atmo, body);
  let ringMesh = null;
  if (ring) {
    const inner = 1.42, outer = 2.25;
    ringMesh = new T.Mesh(new T.RingGeometry(inner, outer, 160, 1), new T.ShaderMaterial({
      defines, uniforms: { uNoise: noiseU, cBright: { value: b }, cAccent: { value: c }, uLight: uniforms.uLight, uCenter: { value: new T.Vector3() }, uRadius: { value: 1 }, uIn: { value: inner }, uOut: { value: outer }, uSeed: { value: seed } },
      vertexShader: ringVert, fragmentShader: NOISE + ringFrag, side: T.DoubleSide, transparent: true, depthWrite: false,
    }));
    ringMesh.rotation.set(-ringTilt[0], ringTilt[1], 0);
    ringMesh.renderOrder = 2;
    group.add(ringMesh);
  }
  const s = new T.Vector3();
  return {
    group, body, ring: ringMesh, uniforms,
    update(time) {
      uniforms.uTime.value = time;
      if (ringMesh) {
        group.getWorldPosition(ringMesh.material.uniforms.uCenter.value);
        ringMesh.material.uniforms.uRadius.value = group.getWorldScale(s).x;
      }
    },
  };
}
