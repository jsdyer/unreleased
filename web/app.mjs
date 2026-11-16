import { buildIndex, fieldLabels, readFile, searchRows, tableFrom } from "./import.mjs";

const $ = id => document.getElementById(id);
const format = new Intl.NumberFormat("en-CA");
const source = "https://cmf-fmc.ca/funded-projects/";
const pageSize = 24;
const filterFields = ["year", "program", "type", "platform", "delivery", "activity", "status", "region"];
let active = null, draft = null, records = [], page = 0, loadId = 0;
let pinned = new Set();

function node(tag, text, classes) {
  const item = document.createElement(tag);
  if (text !== undefined) item.textContent = text;
  if (classes) item.className = classes;
  return item;
}

function button(text, action, classes = "") {
  const item = node("button", text, classes);
  item.type = "button";
  item.addEventListener("click", action);
  return item;
}

function link(text, url) {
  const item = node("a", text, "action plain");
  item.href = url;
  item.target = "_blank";
  item.rel = "noopener noreferrer";
  return item;
}

function optionList(select, entries, firstLabel, chosen) {
  select.replaceChildren(new Option(firstLabel, ""), ...entries.map(([value, label]) => new Option(label, value)));
  select.value = chosen === undefined || chosen === -1 ? "" : String(chosen);
  if (select.selectedIndex < 0) select.selectedIndex = 0;
}

function makeSelect(label, id) {
  const item = node("label", label);
  const select = node("select");
  select.id = id;
  item.append(select);
  return [item, select];
}

function clearSearch() {
  $("query").value = "";
  $("sort").value = "source";
  $("filters").querySelectorAll("select").forEach(select => { select.value = ""; });
  page = 0;
  render();
}

function setFilters() {
  const selectNodes = [];
  for (const key of filterFields) {
    const values = [...new Set(records.map(row => row[key]).filter(Boolean))]
      .sort((a, b) => key === "year" ? b.localeCompare(a) : a.localeCompare(b));
    if (!values.length) continue;
    const [label, select] = makeSelect(fieldLabels[key], `filter-${key}`);
    optionList(select, values.map(value => [value, value]), "Any");
    select.addEventListener("change", () => { page = 0; render(); });
    selectNodes.push(label);
  }
  $("filters").replaceChildren(...selectNodes);
}

function datasetReady(context, mapping) {
  const indexed = buildIndex(context.table.contents, mapping);
  if (!indexed.length) throw new Error("There are no project titles in the selected column. Check the title column and header row.");
  active = { ...context, mapping };
  records = indexed;
  pinned = new Set();
  const missing = active.table.contents.length - indexed.length;
  $("file-info").textContent = `${active.file.name} · ${format.format(records.length)} project rows${missing ? ` · ${format.format(missing)} without a title omitted` : ""}`;
  $("load-note").textContent = `Opened ${active.file.name}.`;
  $("mapping-panel").hidden = true;
  $("welcome").hidden = true;
  $("explorer").hidden = false;
  draft = null;
  setFilters();
  clearSearch();
}

function editMapping(context, mapping = context.table.suggested) {
  draft = context;
  const entries = context.rows.slice(0, 30).map((cells, row) => [
    row, `${row + 1} · ${cells.filter(Boolean).slice(0, 3).join(" / ").slice(0, 95)}`,
  ]);
  optionList($("header-row"), entries, "Choose a row", context.table.headerIndex);
  $("header-row").options[0].disabled = true;
  const columns = context.table.headers.map((name, index) => [index, name]);
  const inputs = Object.entries(fieldLabels).map(([key, label]) => {
    const [item, select] = makeSelect(label + (key === "title" ? " (required)" : ""), `map-${key}`);
    optionList(select, columns, key === "title" ? "Choose a column" : "No column", mapping[key]);
    if (key === "title") select.required = true;
    return item;
  });
  $("mapping-fields").replaceChildren(...inputs);
  $("mapping-error").textContent = "";
  $("mapping-panel").hidden = false;
}

async function load(file) {
  const id = ++loadId;
  if (!file) return;
  $("load-note").textContent = `Reading ${file.name}…`;
  $("mapping-panel").hidden = true;
  draft = null;
  try {
    const rows = await readFile(file);
    if (id !== loadId) return;
    const table = tableFrom(rows);
    const context = { file, rows, table };
    if (table.suggested.title >= 0) datasetReady(context, table.suggested);
    else {
      $("load-note").textContent = "Choose the project title column to finish opening the file.";
      editMapping(context);
      $("header-row").focus();
    }
  } catch (error) {
    if (id === loadId) $("load-note").textContent = error.message;
  }
}

function originLookup(record) {
  const url = new URL(source);
  url.searchParams.set("_project_search", record.title);
  return url;
}

function researchLink(record) {
  const search = new URL("https://duckduckgo.com/");
  const quote = value => `"${value.replaceAll('"', "")}"`;
  search.searchParams.set("q", [record.title, record.applicant].filter(Boolean).map(quote).join(" "));
  return search;
}

function openRecord(record) {
  $("record-title").textContent = record.title;
  $("record-source").textContent = `From ${active.file.name}`;
  const pin = button("", () => togglePin(record), "plain");
  setupPin(pin, record);
  $("record-actions").replaceChildren(link("Find on CMF ↗", originLookup(record)), link("Search the web ↗", researchLink(record)), pin);
  const pairs = active.table.headers.flatMap((header, index) => {
    const value = record.cells[index]?.trim();
    return value ? [node("dt", header), node("dd", value)] : [];
  });
  $("record-data").replaceChildren(...pairs);
  if (!$("record").open) $("record").showModal();
}

function setupPin(control, record) {
  control.dataset.pin = String(record.id);
  updatePin(control, record);
}

function updatePin(control, record) {
  const saved = pinned.has(record.id);
  control.textContent = saved ? "Pinned" : "Pin to queue";
  control.setAttribute("aria-pressed", String(saved));
}

function togglePin(record) {
  if (pinned.has(record.id)) pinned.delete(record.id);
  else pinned.add(record.id);
  for (const control of document.querySelectorAll(`[data-pin="${record.id}"]`)) updatePin(control, record);
  renderQueue();
}

function renderQueue() {
  const items = records.filter(record => pinned.has(record.id));
  $("queue-info").textContent = items.length ? `${format.format(items.length)} pinned in this tab` : "Pin rows to keep them handy until you close the tab.";
  $("queue").replaceChildren(...items.map(record => {
    const item = node("li");
    item.append(button(record.title, () => openRecord(record)));
    return item;
  }));
}

function renderCard(record) {
  const card = node("article", undefined, "card");
  const tags = [record.year, record.type, record.activity].filter(Boolean);
  if (tags.length) card.append(node("p", tags.join(" · "), "label"));
  const title = node("h3");
  title.append(button(record.title, () => openRecord(record)));
  card.append(title);
  if (record.applicant) card.append(node("p", record.applicant));
  const context = [record.program, record.platform, record.delivery, record.region, record.status].filter(Boolean);
  if (context.length) card.append(node("p", context.join(" · "), "muted"));
  const actions = node("div", undefined, "line-actions");
  const pin = button("", () => togglePin(record), "plain");
  setupPin(pin, record);
  actions.append(link("Find on CMF ↗", originLookup(record)), pin);
  card.append(actions);
  return card;
}

function getFilters() {
  return Object.fromEntries(filterFields.map(key => [key, $(`filter-${key}`)?.value || ""]));
}

function renderYears(rows, selected) {
  const years = new Map();
  for (const row of rows) if (row.year) years.set(row.year, (years.get(row.year) || 0) + 1);
  const max = Math.max(0, ...years.values());
  const controls = [...years].sort(([a], [b]) => b.localeCompare(a)).map(([year, count]) => {
    const control = button("", () => {
      $("filter-year").value = selected === year ? "" : year;
      page = 0;
      render();
      [...$("years").children].find(b => b.dataset.year === year)?.focus();
    });
    control.dataset.year = year;
    control.setAttribute("aria-pressed", String(selected === year));
    const meter = node("meter");
    meter.min = 0;
    meter.max = max;
    meter.value = count;
    meter.setAttribute("aria-hidden", "true");
    control.append(node("span", year), node("span", format.format(count)), meter);
    return control;
  });
  $("years").replaceChildren(...(controls.length ? controls : [node("p", "No fiscal years in these results.", "muted")]));
}

function compareYears(a, b, descending) {
  if (!a.year || !b.year) return Number(!a.year) - Number(!b.year);
  return (descending ? -1 : 1) * a.year.localeCompare(b.year);
}

function render() {
  if (!active) return;
  const filters = getFilters();
  const comparison = searchRows(records, $("query").value, { ...filters, year: "" });
  const matches = filters.year ? comparison.filter(row => row.year === filters.year) : comparison;
  const order = $("sort").value;
  if (order !== "source") matches.sort(order === "name" ?
    (a, b) => a.title.localeCompare(b.title) :
    (a, b) => compareYears(a, b, order === "recent"));
  page = Math.min(page, Math.max(0, Math.ceil(matches.length / pageSize) - 1));
  const limit = Math.ceil(matches.length / pageSize);
  const cards = matches.slice(page * pageSize, (page + 1) * pageSize).map(renderCard);
  if (!matches.length) {
    const empty = node("div", undefined, "panel");
    empty.append(node("h3", "No project rows match"), node("p", "Try a shorter search or clear a filter."), button("Clear search and filters", clearSearch, "plain"));
    cards.push(empty);
  }
  $("cards").replaceChildren(...cards);
  $("result-count").textContent = `${format.format(matches.length)} matching ${matches.length === 1 ? "row" : "rows"}`;
  $("pages").hidden = limit < 2;
  $("previous").disabled = page === 0;
  $("next").disabled = page >= limit - 1;
  $("page-number").textContent = `Page ${page + 1} of ${limit || 1}`;
  renderYears(comparison, filters.year);
  renderQueue();
}

$("file").addEventListener("change", event => {
  load(event.target.files[0]);
  event.target.value = "";
});
$("change-mapping").addEventListener("click", () => {
  editMapping(active, active.mapping);
  $("header-row").focus();
});
$("cancel-mapping").addEventListener("click", () => {
  draft = null;
  $("mapping-panel").hidden = true;
  $("load-note").textContent = active ? `Opened ${active.file.name}.` : "";
  $(active ? "change-mapping" : "file").focus();
});
$("header-row").addEventListener("change", event => {
  try {
    const table = tableFrom(draft.rows, Number(event.target.value));
    editMapping({ ...draft, table });
    $("header-row").focus();
  } catch (error) { $("mapping-error").textContent = error.message; }
});
$("mapping-form").addEventListener("submit", event => {
  event.preventDefault();
  if (!draft) return;
  const mapping = Object.fromEntries(Object.keys(fieldLabels).map(key => {
    const value = $(`map-${key}`).value;
    return [key, value === "" ? -1 : Number(value)];
  }));
  if (mapping.title < 0) {
    $("mapping-error").textContent = "Choose the project title column.";
    return;
  }
  try {
    datasetReady(draft, mapping);
    $("query").focus();
  } catch (error) { $("mapping-error").textContent = error.message; }
});
$("clear-file").addEventListener("click", () => {
  loadId++;
  active = draft = null;
  records = [];
  pinned.clear();
  $("mapping-panel").hidden = true;
  $("explorer").hidden = true;
  $("welcome").hidden = false;
  $("load-note").textContent = "";
  for (const id of ["file-info", "cards", "years", "queue", "record-data", "record-title", "record-source", "record-actions", "header-row", "mapping-fields", "mapping-error"]) {
    $(id).replaceChildren();
  }
  $("file").focus();
});
$("query").addEventListener("input", () => { page = 0; render(); });
$("sort").addEventListener("change", () => { page = 0; render(); });
$("clear-search").addEventListener("click", clearSearch);
$("previous").addEventListener("click", () => { page--; render(); $("results-heading").focus(); });
$("next").addEventListener("click", () => { page++; render(); $("results-heading").focus(); });
for (const suggestion of $("suggestions").querySelectorAll("[data-search]")) {
  suggestion.addEventListener("click", () => {
    $("query").value = suggestion.dataset.search;
    page = 0;
    render();
    $("query").focus();
  });
}
