// Search and filter for the directory. Reads data.json (built from data/) and,
// when the weekly check has run, stats.json with stars and last activity.
const els = {
  search: document.querySelector("#search"),
  sort: document.querySelector("#sort"),
  categories: document.querySelector("#categories"),
  count: document.querySelector("#count"),
  results: document.querySelector("#results"),
  checked: document.querySelector("#checked"),
};

const [data, stats] = await Promise.all([
  fetch("data.json").then((response) => response.json()),
  fetch("stats.json")
    .then((response) => (response.ok ? response.json() : null))
    .catch(() => null),
]);

const params = new URLSearchParams(location.search);
const state = {
  query: params.get("q") ?? "",
  category: params.get("category") ?? "all",
  sort: params.get("sort") ?? "curated",
};
els.search.value = state.query;
els.sort.value = state.sort;
if (stats?.checkedAt) {
  els.checked.textContent = `stars and activity checked ${new Date(stats.checkedAt).toLocaleDateString()}.`;
}

const categoryById = new Map(data.categories.map((category) => [category.id, category]));
const number = new Intl.NumberFormat(undefined, { notation: "compact" });

function renderChips() {
  const counts = new Map();
  for (const entry of data.entries) counts.set(entry.category, (counts.get(entry.category) ?? 0) + 1);
  const chips = [{ id: "all", title: "All", count: data.entries.length }].concat(
    data.categories.map((category) => ({ ...category, count: counts.get(category.id) ?? 0 })),
  );
  els.categories.replaceChildren(
    ...chips.map((chip) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "chip";
      button.textContent = `${chip.title} (${chip.count})`;
      button.setAttribute("aria-pressed", String(state.category === chip.id));
      button.addEventListener("click", () => {
        state.category = chip.id;
        update();
      });
      return button;
    }),
  );
}

function matches(entry, words) {
  const haystack = `${entry.name} ${entry.description} ${entry.repo} ${categoryById.get(entry.category)?.title ?? ""}`.toLowerCase();
  return words.every((word) => haystack.includes(word));
}

function card(entry) {
  const article = document.createElement("article");
  article.className = "card";
  const heading = document.createElement("h3");
  const link = document.createElement("a");
  link.href = entry.url ?? `https://github.com/${entry.repo}`;
  link.textContent = entry.name;
  heading.append(link);
  const description = document.createElement("p");
  description.textContent = entry.description;

  const meta = document.createElement("div");
  meta.className = "meta";
  const source = document.createElement("a");
  source.href = `https://github.com/${entry.repo}`;
  source.textContent = entry.repo;
  meta.append(source);
  const info = stats?.repos?.[entry.repo];
  if (info) {
    const stars = document.createElement("span");
    stars.textContent = `★ ${number.format(info.stars)}`;
    stars.title = `${info.stars.toLocaleString()} stars`;
    meta.append(stars);
    if (info.license) meta.append(text(info.license));
    if (info.archived) meta.append(text("archived", "flag"));
  }
  if (state.sort !== "curated") {
    meta.append(text(categoryById.get(entry.category)?.title ?? entry.category));
  }
  article.append(heading, description, meta);
  return article;
}

function text(content, className) {
  const span = document.createElement("span");
  span.textContent = content;
  if (className) span.className = className;
  return span;
}

function update() {
  const words = state.query.toLowerCase().split(/\s+/).filter(Boolean);
  let entries = data.entries.filter(
    (entry) => (state.category === "all" || entry.category === state.category) && matches(entry, words),
  );
  if (state.sort === "stars") {
    entries = [...entries].sort((a, b) => (stats?.repos?.[b.repo]?.stars ?? -1) - (stats?.repos?.[a.repo]?.stars ?? -1));
  } else if (state.sort === "name") {
    entries = [...entries].sort((a, b) => a.name.localeCompare(b.name));
  }

  els.count.textContent = `${entries.length} of ${data.entries.length} tools`;
  if (entries.length === 0) {
    const empty = text("No tools match. Know a good one? Suggest it on GitHub.", "empty");
    els.results.replaceChildren(empty);
  } else if (state.sort === "curated") {
    els.results.replaceChildren(
      ...data.categories
        .map((category) => [category, entries.filter((entry) => entry.category === category.id)])
        .filter(([, group]) => group.length > 0)
        .map(([category, group]) => {
          const section = document.createElement("section");
          section.className = "group";
          const heading = document.createElement("h2");
          heading.textContent = category.title;
          const description = document.createElement("p");
          description.textContent = category.description;
          const grid = document.createElement("div");
          grid.className = "grid";
          grid.append(...group.map(card));
          section.append(heading, description, grid);
          return section;
        }),
    );
  } else {
    const grid = document.createElement("div");
    grid.className = "grid";
    grid.append(...entries.map(card));
    els.results.replaceChildren(grid);
  }

  renderChips();
  const next = new URLSearchParams();
  if (state.query) next.set("q", state.query);
  if (state.category !== "all") next.set("category", state.category);
  if (state.sort !== "curated") next.set("sort", state.sort);
  const query = next.toString();
  history.replaceState(null, "", query ? `?${query}` : location.pathname);
}

els.search.addEventListener("input", () => {
  state.query = els.search.value;
  update();
});
els.sort.addEventListener("change", () => {
  state.sort = els.sort.value;
  update();
});
update();
