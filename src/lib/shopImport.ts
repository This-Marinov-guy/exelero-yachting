// Bulk product import: the template, a CSV reader and row checks shared by the account page and the import API.
export const IMPORT_COLUMNS = ["sku", "name", "category", "price", "stock", "description", "image_urls", "published"] as const;
export const IMPORT_TEMPLATE = `${IMPORT_COLUMNS.join(",")}
ZK-GLV-1130,Superwarm Neoprene Gloves,Accessories,67.95,10,"3 mm insulated neoprene gloves for cold-water sailing.",https://example.com/gloves-front.jpg|https://example.com/gloves-back.jpg,yes
ZK-SCK-1130,Superwarm Neoprene Socks,Accessories,59.95,0,,,no
`;
export const MAX_IMPORT_ROWS = 500;
export const MAX_IMPORT_IMAGES = 9;

export type ImportRow = {
  line: number;
  sku: string;
  name?: string;
  category?: string;
  price?: number;
  stock?: number;
  description?: string;
  image_urls?: string[];
  published?: boolean;
};

// RFC 4180 CSV with quoted fields; Excel in many European locales saves with semicolons.
export function parseCsv(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, "");
  const firstLine = source.slice(0, source.search(/\r?\n|$/));
  const delimiter = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') { cell += '"'; i++; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell === "") quoted = true;
    else if (char === delimiter) { row.push(cell); cell = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += char;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const cellText = (value: unknown) => value === null || value === undefined ? "" : String(value).trim();

function parseRow(cells: Record<string, string>, line: number): { row?: ImportRow; error?: string } {
  const at = `Row ${line}`;
  const sku = cells.sku;
  if (!sku) return { error: `${at}: add a SKU. It is how a later import finds this product again.` };
  if (sku.length > 60) return { error: `${at}: shorten the SKU to 60 characters.` };
  const row: ImportRow = { line, sku };
  if (cells.name) {
    if (cells.name.length > 160) return { error: `${at}: shorten the name to 160 characters.` };
    row.name = cells.name;
  }
  if (cells.category) row.category = cells.category.slice(0, 80);
  if (cells.description) row.description = cells.description.slice(0, 10000);
  if (cells.price) {
    const price = Number(cells.price.replace(/[€\s]/g, "").replace(",", "."));
    if (!Number.isFinite(price) || price < 0 || price > 1_000_000 || Math.abs(Math.round(price * 100) - price * 100) > 1e-6) return { error: `${at}: enter the price in euros, such as 24.90.` };
    row.price = price;
  }
  if (cells.stock) {
    const stock = Number(cells.stock);
    if (!Number.isInteger(stock) || stock < 0 || stock > 100_000) return { error: `${at}: enter the stock as a whole number, 0 or more.` };
    row.stock = stock;
  }
  if (cells.published) {
    const value = cells.published.toLowerCase();
    if (["yes", "y", "true", "1"].includes(value)) row.published = true;
    else if (["no", "n", "false", "0"].includes(value)) row.published = false;
    else return { error: `${at}: write yes or no under published.` };
  }
  if (cells.image_urls) {
    const urls = cells.image_urls.split(/[|\n]/).map(url => url.trim()).filter(Boolean);
    if (urls.length > MAX_IMPORT_IMAGES) return { error: `${at}: use at most ${MAX_IMPORT_IMAGES} image links.` };
    if (urls.some(url => !/^https:\/\/[^\s]+$/i.test(url))) return { error: `${at}: image links must start with https:// and be separated by |.` };
    row.image_urls = urls;
  }
  return { row };
}

// Takes the sheet as rows of cells (CSV or Excel). Empty cells mean "keep the current value" when a SKU already exists.
export function readImportRows(table: unknown[][], firstLine = 2): { rows: ImportRow[]; errors: string[] } {
  const [header = [], ...body] = table;
  const columns = header.map(value => cellText(value).toLowerCase().replace(/\s+/g, "_"));
  if (!columns.includes("sku")) return { rows: [], errors: ["The first row must hold the column names from the template, including sku."] };
  const rows: ImportRow[] = [], errors: string[] = [], seen = new Set<string>();
  body.forEach((cells, index) => {
    if (!cells.some(value => cellText(value))) return;
    const record = Object.fromEntries(columns.map((column, i) => [column, cellText(cells[i])]));
    const { row, error } = parseRow(record, index + firstLine);
    if (error) errors.push(error);
    else if (seen.has(row!.sku.toLowerCase())) errors.push(`Row ${row!.line}: SKU ${row!.sku} appears twice in this file.`);
    else { seen.add(row!.sku.toLowerCase()); rows.push(row!); }
  });
  if (rows.length + errors.length > MAX_IMPORT_ROWS) return { rows: [], errors: [`Import at most ${MAX_IMPORT_ROWS} products at a time.`] };
  return { rows, errors };
}
