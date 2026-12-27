"use client";

import { useRef, useState } from "react";
import { Download, FileUp } from "lucide-react";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "reactstrap";
import { IMPORT_COLUMNS, IMPORT_TEMPLATE, MAX_IMPORT_IMAGES, parseCsv, readImportRows, type ImportRow } from "@/lib/shopImport";
import styles from "../AdminShell.module.scss";
import panel from "../profile/CharterInquiries.module.scss";
import local from "./Shop.module.scss";

type Result = { line: number; sku: string; outcome: "created" | "updated" | "failed"; message?: string };
type Phase = "choose" | "reading" | "ready" | "importing" | "done";

const TEMPLATE_HREF = `data:text/csv;charset=utf-8,${encodeURIComponent(IMPORT_TEMPLATE)}`;

async function readTable(file: File): Promise<string[][]> {
  if (/\.xlsx$/i.test(file.name)) {
    const { readSheet } = await import("read-excel-file/browser");
    const rows = await readSheet(file);
    return rows.map(row => row.map(cell => cell === null || cell === undefined ? "" : String(cell)));
  }
  return parseCsv(await file.text());
}

export default function ShopImport({ isOpen, onClose }: { isOpen: boolean; onClose: (changed: boolean) => void }) {
  const [phase, setPhase] = useState<Phase>("choose");
  const [fileName, setFileName] = useState("");
  const [table, setTable] = useState<string[][]>([]);
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const [results, setResults] = useState<Result[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const stopRequested = useRef(false);

  function reset() {
    setPhase("choose"); setFileName(""); setTable([]); setRows([]); setProblems([]); setResults([]); setWarnings([]);
  }

  function close() {
    if (phase === "importing" || phase === "reading") return;
    onClose(results.some(result => result.outcome !== "failed"));
    reset();
  }

  async function choose(file: File | undefined) {
    if (!file) return;
    setFileName(file.name);
    setPhase("reading");
    try {
      const data = await readTable(file);
      const parsed = readImportRows(data);
      setTable(data); setRows(parsed.rows); setProblems(parsed.errors);
    } catch {
      setRows([]); setProblems(["This file could not be read. Save it as .csv or .xlsx from the template and choose it again."]);
    }
    setPhase("ready");
  }

  async function run(queue: ImportRow[]) {
    stopRequested.current = false;
    setPhase("importing");
    const done: Result[] = results.filter(result => !queue.some(row => row.line === result.line));
    setResults(done);
    for (const row of queue) {
      if (stopRequested.current) break;
      let result: Result;
      try {
        const response = await fetch("/api/admin/shop/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ header: table[0], cells: table[row.line - 1], line: row.line }),
        });
        const body = await response.json().catch(() => null);
        if (!response.ok) throw new Error(body?.error || "The server did not answer. Try again.");
        result = { line: row.line, sku: row.sku, outcome: body.created ? "created" : "updated" };
        if (body.warning) setWarnings(current => [...current, `Row ${row.line} (${row.sku}): ${body.warning}`]);
      } catch (error) {
        result = { line: row.line, sku: row.sku, outcome: "failed", message: error instanceof Error && !(error instanceof TypeError) ? error.message : "Your connection dropped. Try again." };
      }
      done.push(result);
      setResults([...done]);
    }
    setPhase("done");
  }

  const count = (outcome: Result["outcome"]) => results.filter(result => result.outcome === outcome).length;
  const failed = results.filter(result => result.outcome === "failed");
  const notRun = rows.filter(row => !results.some(result => result.line === row.line));

  return <Modal fade={false} isOpen={isOpen} toggle={close} size="lg" className={`${styles.dialog} ${panel.charterDialog}`} contentClassName={`${styles.legacy} ${panel.dialogContent}`} backdrop="static">
    <ModalHeader toggle={phase === "importing" || phase === "reading" ? undefined : close}>Import products</ModalHeader>
    <ModalBody className={panel.dialogBody}>
      {phase === "choose" && <div className={local.import}>
        <p>Add or update many products at once from a spreadsheet. Rows are matched to existing products by <strong>SKU</strong>: a known SKU updates that product, a new SKU adds one.</p>
        <ul>
          <li>Columns: {IMPORT_COLUMNS.join(", ")}. New products need at least sku, name and price.</li>
          <li><strong>image_urls</strong>: up to {MAX_IMPORT_IMAGES} https links separated by |. The first is the main photo. Photos are copied into our own storage, so the supplier&apos;s links are never shown in the shop.</li>
          <li>Leave a cell empty to keep the current value. Leave image_urls empty to keep the current photos, and import again later or use the editor to add them.</li>
          <li>Products marked published without a photo are saved as drafts until they get one.</li>
        </ul>
        <div className={local.importActions}>
          <a className="btn-border" href={TEMPLATE_HREF} download="shop-products-template.csv"><Download size={18} aria-hidden="true" />Download template</a>
          <label className={`btn-solid ${local.fileButton}`}>
            <input type="file" className="visually-hidden" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={event => { void choose(event.target.files?.[0]); event.target.value = ""; }} />
            <FileUp size={18} aria-hidden="true" />Choose .csv or .xlsx file
          </label>
        </div>
      </div>}

      {phase === "reading" && <p role="status" aria-busy="true">Reading {fileName}…</p>}

      {phase === "ready" && <div className={local.import} role="status">
        <p><strong>{rows.length ? `${rows.length} product${rows.length === 1 ? "" : "s"} ready to import` : "Nothing in this file can be imported"}</strong> from {fileName}.</p>
        {problems.length > 0 && <>
          <p>{rows.length ? "These rows will be skipped. Fix them in the sheet and import it again:" : "Fix these problems in the sheet and choose it again:"}</p>
          <ul className={local.importProblems}>{problems.map(problem => <li key={problem}>{problem}</li>)}</ul>
        </>}
      </div>}

      {phase === "importing" && <div className={local.import} role="status" aria-live="polite">
        <p><strong>Importing {Math.min(results.length + 1, rows.length)} of {rows.length}…</strong> Photos are copied from the supplier, so each product can take a few seconds. Keep this window open.</p>
        <progress className={local.importProgress} max={rows.length} value={results.length} aria-label="Import progress" />
      </div>}

      {phase === "done" && <div className={local.import} role="status">
        <p><strong>{count("created")} added, {count("updated")} updated{failed.length ? `, ${failed.length} failed` : ""}.</strong>{notRun.length ? ` Stopped before ${notRun.length} more.` : ""} New text is translated in the background.</p>
        {failed.length > 0 && <>
          <p>These rows were not saved:</p>
          <ul className={local.importProblems}>{failed.map(result => <li key={result.line}>Row {result.line} ({result.sku}): {result.message}</li>)}</ul>
        </>}
        {warnings.length > 0 && <ul className={local.importWarnings}>{warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>}
      </div>}
    </ModalBody>
    <ModalFooter>
      {phase === "ready" && <>
        <button type="button" className="btn-border" onClick={reset}>Choose another file</button>
        {rows.length > 0 && <button type="button" className="btn-solid" onClick={() => void run(rows)}>Import {rows.length} product{rows.length === 1 ? "" : "s"}</button>}
      </>}
      {phase === "importing" && <button type="button" className="btn-border" onClick={() => { stopRequested.current = true; }}>Stop after this product</button>}
      {phase === "done" && <>
        {failed.length + notRun.length > 0 && <button type="button" className="btn-border" onClick={() => void run(rows.filter(row => failed.some(result => result.line === row.line) || notRun.includes(row)))}>Retry {failed.length + notRun.length} row{failed.length + notRun.length === 1 ? "" : "s"}</button>}
        <button type="button" className="btn-solid" onClick={close}>Done</button>
      </>}
      {phase === "choose" && <button type="button" className="btn-border" onClick={close}>Cancel</button>}
    </ModalFooter>
  </Modal>;
}
