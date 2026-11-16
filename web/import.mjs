export const maxFileSize = 50 * 1024 * 1024;
const maxXml = 100 * 1024 * 1024;
const maxRows = 100_000;
const maxColumns = 120;

function normalize(value) {
  return String(value ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase("en-CA");
}
const headerKey = value => normalize(value).replace(/[^a-z0-9]+/g, " ").trim();
export const fieldLabels = {
  title: "Project title",
  applicant: "Applicant or production company",
  year: "Fiscal year",
  program: "Program",
  type: "Content type",
  platform: "Platform",
  delivery: "Delivery method",
  activity: "Activity",
  genre: "Genre",
  status: "Funding status",
  region: "Region",
  amount: "Commitment",
};
const aliases = {
  title: ["project title", "title of project", "title name", "project name", "title", "project", "titre du projet", "nom du projet", "titre", "projet"],
  applicant: ["applicant company", "applicant name", "funding applicant", "name of applicant", "applicant legal name", "applicant", "recipient name", "production company", "production companies", "production company name", "company name", "company", "producer", "demandeur", "requerant", "societe de production", "entreprise", "beneficiaire"],
  year: ["fiscal year", "financial year", "funding year", "year funded", "year", "exercice financier", "exercice", "annee financiere", "annee"],
  program: ["program name", "funding program", "program", "programme"],
  type: ["content type", "project type", "production type", "type of content", "type de contenu", "type"],
  platform: ["platform", "plateforme"],
  delivery: ["delivery method", "mode de diffusion", "mode de distribution"],
  activity: ["activity", "project activity", "activite"],
  genre: ["genre"],
  status: ["status", "funding status", "decision status", "statut", "etat"],
  region: ["region of production", "production region", "province", "region", "region de production"],
  amount: ["commitment", "cmf commitment", "funding commitment", "total commitment", "funding amount", "amount", "engagement", "montant"],
};

export function suggestMapping(headers) {
  const keys = headers.map(headerKey);
  return Object.fromEntries(Object.entries(aliases).map(([key, alternatives]) => {
    const index = alternatives.map(value => keys.indexOf(value)).find(value => value >= 0);
    return [key, index ?? -1];
  }));
}

function locateDelimiter(text) {
  const counts = { ",": 0, ";": 0, "\t": 0 };
  let quoted = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    if (!quoted && (ch === "\r" || ch === "\n") && Object.values(counts).some(Boolean)) break;
    if (!quoted && Object.hasOwn(counts, ch)) counts[ch]++;
  }
  return Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
}

export function parseCSV(text) {
  text = text.replace(/^\uFEFF/, "").replace(/^sep=[,;\t]\r?\n/i, "");
  const separator = locateDelimiter(text);
  let rows = [], row = [], field = "", quoted = false;
  const pushField = () => {
    if (row.length === maxColumns) throw new Error("This file exceeds the 120-column limit.");
    row.push(field);
    field = "";
  };
  const pushRow = () => {
    pushField();
    if (row.some(cell => cell.trim())) {
      if (rows.length === maxRows + 1) throw new Error("Export a smaller slice of the database (100,000 rows at most).");
      rows.push(row);
    }
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field === "") quoted = true;
    else if (ch === separator) pushField();
    else if (ch === "\r" || ch === "\n") {
      pushRow();
      if (ch === "\r" && text[i + 1] === "\n") i++;
    } else field += ch;
  }
  if (quoted) throw new Error("The CSV has an unfinished quoted field.");
  if (row.length || field) pushRow();
  return rows;
}

function unpackWorkbook(buffer) {
  const bytes = new Uint8Array(buffer);
  const data = new DataView(buffer);
  let end = bytes.length - 22;
  while (end >= Math.max(0, bytes.length - 65_557)) {
    if (data.getUint32(end, true) === 0x06054b50 &&
        end + 22 + data.getUint16(end + 20, true) === bytes.length) break;
    end--;
  }
  if (end < Math.max(0, bytes.length - 65_557)) throw new Error("The XLSX archive is incomplete.");
  const count = data.getUint16(end + 10, true);
  if (count > 2000) throw new Error("The XLSX contains too many entries.");
  let index = data.getUint32(end + 16, true);
  const entries = new Map();
  const decoder = new TextDecoder();
  for (let i = 0; i < count; i++) {
    if (index + 46 > end || data.getUint32(index, true) !== 0x02014b50) throw new Error("The XLSX directory is invalid.");
    const nameSize = data.getUint16(index + 28, true);
    const next = index + 46 + nameSize + data.getUint16(index + 30, true) + data.getUint16(index + 32, true);
    if (next > end) throw new Error("A workbook entry is incomplete.");
    const name = decoder.decode(bytes.subarray(index + 46, index + 46 + nameSize));
    entries.set(name, {
      flags: data.getUint16(index + 8, true), method: data.getUint16(index + 10, true),
      packed: data.getUint32(index + 20, true), size: data.getUint32(index + 24, true),
      offset: data.getUint32(index + 42, true),
    });
    index = next;
  }
  return async path => {
    const entry = entries.get(path);
    if (!entry) return null;
    const { flags, method, packed, size, offset } = entry;
    if (flags & 1) throw new Error("Password-protected workbooks cannot be read.");
    if (size > maxXml || packed > maxFileSize) throw new Error("The workbook is too large. Export a smaller set of results.");
    if (offset + 30 > end || data.getUint32(offset, true) !== 0x04034b50) throw new Error("An XLSX entry could not be read.");
    const start = offset + 30 + data.getUint16(offset + 26, true) + data.getUint16(offset + 28, true);
    if (start + packed > end) throw new Error("A workbook entry exceeds the archive size.");
    const raw = bytes.subarray(start, start + packed);
    if (method === 0) {
      if (raw.length !== size) throw new Error("An XLSX entry has the wrong size.");
      return decoder.decode(raw);
    }
    if (method !== 8) throw new Error("This workbook uses an unsupported compression format.");
    let inflate;
    try { inflate = new DecompressionStream("deflate-raw"); }
    catch { throw new Error("This browser cannot open XLSX. Save the export as CSV, or open it in a current browser."); }
    const reader = new Blob([raw]).stream().pipeThrough(inflate).getReader();
    let length = 0;
    let result = "";
    const text = new TextDecoder();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.length;
        if (length > size) throw new Error("An XLSX entry expanded beyond its declared size.");
        result += text.decode(value, { stream: true });
      }
    } finally { await reader.cancel().catch(() => {}); }
    if (length !== size) throw new Error("The workbook entry was truncated.");
    return result + text.decode();
  };
}

function readXML(text) {
  if (!text || /<!doctype/i.test(text)) throw new Error("A required workbook part is missing or unsupported.");
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("The workbook contains invalid XML.");
  return doc;
}
const elements = (node, name) => [...node.getElementsByTagNameNS("*", name)];
const first = (node, name) => node.getElementsByTagNameNS("*", name)[0];
const combinedText = node => elements(node, "t").map(t => t.textContent).join("");

export async function readXLSX(buffer) {
  const read = unpackWorkbook(buffer);
  const workbook = readXML(await read("xl/workbook.xml"));
  const rels = readXML(await read("xl/_rels/workbook.xml.rels"));
  const sheet = elements(workbook, "sheet").find(el => !["hidden", "veryHidden"].includes(el.getAttribute("state")));
  if (!sheet) throw new Error("No visible worksheet was found.");
  const id = [...sheet.attributes].find(attr => attr.localName === "id" && attr.namespaceURI)?.value;
  const rel = elements(rels, "Relationship").find(el => el.getAttribute("Id") === id);
  const target = rel?.getAttribute("Target") || "";
  const resolved = new URL(target, "https://workbook.invalid/xl/workbook.xml");
  if (!target || resolved.origin !== "https://workbook.invalid" ||
      !resolved.pathname.startsWith("/xl/worksheets/") || rel?.getAttribute("TargetMode") === "External") {
    throw new Error("The workbook worksheet path is unsupported.");
  }
  const shared = await read("xl/sharedStrings.xml");
  const strings = shared ? elements(readXML(shared), "si").map(combinedText) : [];
  const page = readXML(await read(resolved.pathname.slice(1)));
  const rows = [];
  for (const row of elements(page, "row")) {
    const values = [];
    for (const cell of elements(row, "c")) {
      const ref = cell.getAttribute("r")?.match(/^[A-Z]+/)?.[0];
      const index = ref ? [...ref].reduce((number, ch) => number * 26 + ch.charCodeAt(0) - 64, 0) - 1 : values.length;
      if (index >= maxColumns) throw new Error("This worksheet exceeds the 120-column limit.");
      const stored = first(cell, "v")?.textContent ?? "";
      switch (cell.getAttribute("t")) {
        case "s": values[index] = /^\d+$/.test(stored) ? strings[Number(stored)] ?? "" : ""; break;
        case "inlineStr": values[index] = combinedText(cell); break;
        case "e": values[index] = ""; break;
        default: values[index] = stored;
      }
    }
    if (values.some(value => value.trim())) {
      if (rows.length === maxRows + 1) throw new Error("Export a smaller slice of the database (100,000 rows at most).");
      rows.push(values);
    }
  }
  return rows;
}

export async function readFile(file) {
  if (file.size > maxFileSize) throw new Error("Choose a file under 50 MiB, or export fewer years at once.");
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return readXLSX(buffer);
  if (/\.xlsx?$/i.test(file.name)) throw new Error("Choose a current XLSX export or a CSV file.");
  const codec = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" :
    bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "utf-8";
  let decoded;
  try { decoded = new TextDecoder(codec, { fatal: true }).decode(bytes); }
  catch { decoded = new TextDecoder("windows-1252").decode(bytes); }
  if (decoded.includes("\u0000")) throw new Error("The file does not look like a text CSV or Excel workbook.");
  return parseCSV(decoded);
}

export function tableFrom(rows, overrideHeader) {
  if (!rows.length || rows.every(row => row.length < 2)) throw new Error("No tabular data was found.");
  const candidate = rows.slice(0, 30).findIndex(row => {
    const mapping = suggestMapping(row);
    return mapping.title >= 0 && Object.values(mapping).filter(index => index >= 0).length >= 2;
  });
  const headerIndex = overrideHeader ?? (candidate >= 0 ? candidate : 0);
  const sourceHeaders = rows[headerIndex];
  if (!sourceHeaders) throw new Error("The selected header row is unavailable.");
  const width = rows.slice(headerIndex).reduce((max, row) => Math.max(max, row.length), 0);
  const headers = Array.from({length: width}, (_, index) => sourceHeaders[index]?.trim() || `Column ${index + 1}`);
  const contents = rows.slice(headerIndex + 1);
  if (!contents.length) throw new Error("This export contains headings but no project rows.");
  return { headers, contents, headerIndex, suggested: suggestMapping(headers) };
}

function clean(value) {
  const text = (value ?? "").trim();
  return /^(?:n\/a|s\/o|not applicable|\\N)$/i.test(text) ? "" : text;
}

export function buildIndex(contents, mapping) {
  return contents.flatMap((cells, id) => {
    const record = Object.fromEntries(Object.keys(fieldLabels).map(key => [key, clean(cells[mapping[key]])]));
    if (!record.title) return [];
    return [{ ...record, id, cells, haystack: normalize(cells.filter(Boolean).join(" ")) }];
  });
}

export function searchRows(records, query, filters = {}) {
  const tokens = [...normalize(query).matchAll(/"([^"]+)"|([^\s"]+)/gu)].map(match => match[1] || match[2]);
  const active = Object.entries(filters).filter(([, value]) => value);
  return records.filter(row => active.every(([key, value]) => row[key] === value) &&
    tokens.every(token => row.haystack.includes(token)));
}
