// Priority: 0.8
const getJson = (name) =>
  fetch(`./assets/json/${name}.json`).then((r) => {
    if (!r.ok) throw new Error(`HTTP error! status: ${r.status}`);
    return r.json();
  });

/** el("a.btn", {href}, child, ...) */
function el(tag, props = {}, ...children) {
  const [name, ...classes] = tag.split(".");
  const node = Object.assign(document.createElement(name), props);
  if (classes.length) node.className = classes.join(" ");
  node.append(...children.filter((c) => c !== null && c !== undefined));
  return node;
}

const linkIcon = { github: "fa-brands fa-github", live: "fa-solid fa-arrow-up-right-from-square" };
function projectLinks(project, btn = "") {
  return project.links.map((l) =>
    el(`a.link${btn}`, { href: l.url, target: "_blank", rel: "noopener", ariaLabel: `${project.title}: ${l.label}` }, el("i." + linkIcon[l.type].replace(" ", ".")), " " + l.label)
  );
}

function projectCover(project) {
  if (project.image) {
    const img = el("img", { src: project.image, alt: "", loading: "lazy", decoding: "async" });
    img.style.objectFit = project.imageFit;
    return el("div.shot", {}, img);
  }
  return el("div.shot.no-image", {}, el("span", {}, project.title));
}

function createProjectCard(project) {
  const open = el("button.open", { type: "button" }, project.title);
  open.addEventListener("click", () => openProject(project));
  const card = el(
    "article.card",
    {},
    projectCover(project),
    el("h4", {}, open),
    project.highlight ? el("p.highlight", {}, project.highlight) : null,
    el("p.desc", {}, project.description),
    el("p.tech", {}, project.technologies),
    el("div.links", {}, ...projectLinks(project))
  );
  if (matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)").matches) {
    card.addEventListener("pointermove", (e) => {
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      card.style.setProperty("--rx", `${(0.5 - y) * 7}deg`);
      card.style.setProperty("--ry", `${(x - 0.5) * 9}deg`);
      card.style.setProperty("--mx", `${x * 100}%`);
      card.style.setProperty("--my", `${y * 100}%`);
    });
    card.addEventListener("pointerleave", () => ["--rx", "--ry"].forEach((v) => card.style.removeProperty(v)));
  }
  return card;
}

const dialog = document.getElementById("project-dialog");
function openProject(project) {
  const close = el("button.close", { type: "button", ariaLabel: "Close" }, el("i.fa-solid.fa-xmark"));
  close.addEventListener("click", () => dialog.close());
  const tint = project.planet ? project.planet.colors[1] : "#4367ff";
  dialog.style.setProperty("--tint", tint);
  dialog.replaceChildren(
    close,
    projectCover(project),
    el(
      "div.dlg-body",
      {},
      el("h3", { id: "dlg-title" }, project.title),
      project.highlight ? el("p.highlight", {}, project.highlight) : null,
      el("p", {}, project.description),
      el("p.tech", {}, project.technologies),
      el("div.links", {}, ...projectLinks(project, ".btn"))
    )
  );
  if (!dialog.open) dialog.showModal();
}
dialog.addEventListener("click", (e) => e.target === dialog && dialog.close());

async function loadProjects() {
  const list = document.getElementById("projects-list");
  let projects;
  try {
    projects = (await getJson("projects")).projects;
  } catch {
    list.append(el("p", {}, "The projects couldn't be loaded. You can see them on my GitHub."));
    return;
  }
  addEventListener("project:open", (e) => openProject(projects.find((p) => p.title === e.detail)));

  projects.filter((p) => p.featured).forEach((p) => {
    const chip = el("button", { type: "button" }, p.title);
    chip.style.setProperty("--tint", p.planet.colors[1]);
    chip.addEventListener("click", () => openProject(p));
    document.getElementById("featured-chips").append(chip);
  });

  const FIRST = 9;
  const more = document.getElementById("show-all");
  const cards = projects.map((p) => ({ p, card: createProjectCard(p) }));
  list.append(...cards.map((c) => c.card));
  let filter = "All", all = false;
  const draw = () => {
    const shown = cards.filter(({ p }) => filter === "All" || p.categories.includes(filter));
    cards.forEach((c) => (c.card.hidden = true));
    shown.forEach((c, i) => (c.card.hidden = !all && i >= FIRST));
    more.hidden = all || shown.length <= FIRST;
    more.textContent = `Show all ${shown.length} projects`;
  };
  const filters = document.getElementById("filters");
  ["All", "AI", "Web", "Mobile", "Robotics", "Tools"].forEach((name) => {
    const b = el("button", { type: "button", ariaPressed: String(name === filter) }, name);
    b.addEventListener("click", () => {
      filter = name;
      all = false;
      filters.querySelectorAll("button").forEach((x) => (x.ariaPressed = String(x === b)));
      draw();
    });
    filters.append(b);
  });
  more.addEventListener("click", () => {
    all = true;
    draw();
  });
  draw();

  document.getElementById("live-apps").append(
    ...projects.flatMap((p) => p.links.filter((l) => l.type === "live").map((l) => el("a", { href: l.url, target: "_blank", rel: "noopener" }, p.title)))
  );
}

async function populateSkills() {
  const { groups } = await getJson("skillset");
  document.querySelector(".skills-container").append(
    ...groups.map((g) => el("div.panel", {}, el("h3.mini", {}, g.name), el("ul", {}, ...g.items.map((i) => el("li", {}, i)))))
  );
}

async function loadContributions() {
  const { totalContributions, weeks } = (await getJson("contributions")).data;
  document.getElementById("stat-contrib").textContent = totalContributions.toLocaleString("en");
  document.getElementById("stat-contrib-label").textContent = "GitHub contributions this year";
  const table = document.getElementById("contribution-table");
  for (let day = 0; day < 7; day++) {
    const row = el("tr");
    weeks.slice(-53).forEach((w) => {
      const n = w.contributionDays[day]?.contributionCount ?? 0;
      row.append(el(`td.contrib-color-${n > 6 ? 4 : Math.ceil(n / 2)}`));
    });
    table.append(row);
  }
}

async function loadSocials() {
  const { socials } = await getJson("socials");
  for (const id of ["social-icons", "social-icons-footer"]) {
    document.getElementById(id).append(
      ...socials.map((s) => el("a", { href: s.url, target: "_blank", rel: "noopener", ariaLabel: s.platform }, el("i." + s.faIcon.replace(" ", "."))))
    );
  }
}

for (const load of [loadSocials, loadProjects, populateSkills, loadContributions]) load().catch((e) => console.warn(e));
