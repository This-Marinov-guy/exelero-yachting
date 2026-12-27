import assert from "node:assert/strict";
import { test } from "node:test";
import { IMPORT_TEMPLATE, parseCsv, readImportRows } from "../src/lib/shopImport.ts";

test("the downloadable template imports cleanly", () => {
  const { rows, errors } = readImportRows(parseCsv(IMPORT_TEMPLATE));
  assert.deepEqual(errors, []);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0].image_urls, ["https://example.com/gloves-front.jpg", "https://example.com/gloves-back.jpg"]);
  assert.equal(rows[0].price, 67.95);
  assert.equal(rows[1].published, false);
  assert.equal(rows[1].image_urls, undefined);
});

test("quoted cells keep commas, quotes and line breaks", () => {
  assert.deepEqual(parseCsv('sku,description\r\nA,"Big, ""warm""\nglove"\r\n'), [["sku", "description"], ["A", 'Big, "warm"\nglove']]);
});

test("semicolon files from European Excel and euro prices with commas are read", () => {
  const { rows, errors } = readImportRows(parseCsv("SKU;Name;Price\nA1;Rope;€ 12,50\n"));
  assert.deepEqual(errors, []);
  assert.equal(rows[0].price, 12.5);
});

test("bad rows are reported with their row number and duplicates are refused", () => {
  const { rows, errors } = readImportRows([["sku", "price", "image_urls"], ["A", "abc", ""], ["", "1", ""], ["B", "1", "http://x.test/a.jpg"], ["C", "2", ""], ["c", "3", ""]]);
  assert.equal(rows.length, 1);
  assert.match(errors[0], /^Row 2: enter the price/);
  assert.match(errors[1], /^Row 3: add a SKU/);
  assert.match(errors[2], /^Row 4: image links must start with https/);
  assert.match(errors[3], /^Row 6: SKU c appears twice/);
});

test("empty cells are left out so existing values are kept", () => {
  const { rows } = readImportRows([["sku", "name", "stock"], ["A", "", ""]]);
  assert.deepEqual(rows[0], { line: 2, sku: "A" });
});
