import * as T from "three";

const FA = '"Font Awesome 6 Brands"';
const S = 192;

/** Reads the character Font Awesome puts in ::before for a class name. */
function glyph(cls) {
  const i = document.createElement("i"); i.className = cls; i.style.cssText = "position:absolute;visibility:hidden";
  document.body.append(i);
  const c = getComputedStyle(i, "::before").content.replace(/["']/g, "").split("/")[0].trim(); i.remove();
  return c && c !== "none" && c !== "normal" ? c : null;
}
const loadImage = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });

async function iconTexture(skill) {
  const c = document.createElement("canvas"); c.width = S; c.height = S;
  const x = c.getContext("2d"); x.textAlign = "center"; x.textBaseline = "middle";
  const char = skill.iconType === "fontawesome" ? glyph(skill.iconClass) : null;
  if (char) { x.font = `400 84px ${FA}`; x.fillStyle = "#dfe8ff"; x.fillText(char, S / 2, 72); }
  else if (skill.iconSrc) {
    const img = await loadImage(skill.iconSrc);
    if (img) {
      const r = (img.naturalWidth || 1) / (img.naturalHeight || 1), w = r > 1 ? Math.min(132, 84 * r) : 84 * r, h = w / r;
      const recolour = !/filter:\s*none/.test(skill.style || ""), invert = "filter" in x; // black icons turn white
      if (recolour && invert) x.filter = "invert(1)";
      x.drawImage(img, (S - w) / 2, 72 - h / 2, w, h);
      if (invert) x.filter = "none";
      if (recolour && !invert) { x.globalCompositeOperation = "source-in"; x.fillStyle = "#dfe8ff"; x.fillRect(0, 0, S, S); x.globalCompositeOperation = "source-over"; }
    }
  }
  x.font = "600 25px Rajdhani, sans-serif"; x.fillStyle = "#aebfff"; x.fillText(skill.name.toUpperCase(), S / 2, 150, S - 6);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** Radius 1 globe with the skills spread evenly over it. */
export async function makeGlobe(skills) {
  try { await Promise.all([document.fonts.load(`400 40px ${FA}`, "\uf09b"), document.fonts.load("600 25px Rajdhani")]); } catch {}
  const group = new T.Group(), spin = new T.Group(); group.add(spin);
  const wire = new T.LineSegments(new T.EdgesGeometry(new T.IcosahedronGeometry(0.93, 3)), new T.LineBasicMaterial({ color: "#4367ff", transparent: true, opacity: 0.17, depthWrite: false }));
  const core = new T.Mesh(new T.IcosahedronGeometry(0.3, 1), new T.MeshBasicMaterial({ color: "#b04cff", wireframe: true, transparent: true, opacity: 0.55 }));
  const nodes = new T.Points(new T.IcosahedronGeometry(0.93, 3), new T.PointsMaterial({ color: "#a98bff", size: 0.045, transparent: true, opacity: 0.8, depthWrite: false }));
  spin.add(wire, core, nodes);
  const tex = await Promise.all(skills.map(iconTexture)), n = skills.length, w = new T.Vector3(), centre = new T.Vector3();
  const sprites = tex.map((map, i) => {
    const s = new T.Sprite(new T.SpriteMaterial({ map, color: "#b9bfd0", transparent: true, depthWrite: false }));
    const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * 2.399963;
    s.position.set(Math.cos(a) * r, y, Math.sin(a) * r); spin.add(s);
    return s;
  });
  return {
    group, spin,
    update(dt, scale) {
      core.rotation.x += dt * 0.5; core.rotation.y += dt * 0.7;
      group.getWorldPosition(centre);
      for (const s of sprites) {
        const d = (s.getWorldPosition(w).z - centre.z) / scale; // -1 back, 1 front
        s.material.opacity = 0.16 + 0.84 * T.MathUtils.smoothstep(d, -0.7, 0.55);
        s.scale.setScalar(0.3 + 0.13 * d); s.renderOrder = 10 + Math.round(d * 5);
      }
    },
  };
}
