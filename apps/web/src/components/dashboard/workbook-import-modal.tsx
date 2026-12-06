"use client";
import {useEffect,useMemo,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {FileSpreadsheet,Loader2,Save,Upload,X} from "lucide-react";
import {API_URL} from "@/lib/client-api";
import {authHeaders,dashboardFetch} from "@/lib/session";
import styles from "./workbook-import-modal.module.css";

type ImportCellIssue = { sheet: string; row: number; column: string; cell: string; value: string; message: string; fix: string; productRow?: number };

type ImportPreviewRow = { cells: string[]; rowNumber: number; imagesCount: number; action: string; thumbnail?: string };
type ImportPreview = {
  sheet: string;
  columns: string[];
  issues: ImportCellIssue[];
  summary: {
    totalRows: number;
    validRows: number;
    invalidRows: number;
    imagesCount: number;
    wouldImport: number;
    skipped?: number;
  };
  globalErrors: string[];
  rows: ImportPreviewRow[];
};

const ingredientFilters = [
  { value: "all", label: "عرض الكل" },
  { value: "new", label: "جديد", empty: "لا توجد مكونات جديدة" },
  { value: "skipped", label: "تجاوز", empty: "لا توجد مكونات سيتم تجاوزها" },
  { value: "invalid", label: "غير صالح", empty: "لا توجد مكونات غير صالحة" }
] as const;
type IngredientFilter = typeof ingredientFilters[number]["value"];

function ingredientRowFilter(action: string): Exclude<IngredientFilter, "all"> {
  if (action === "CREATE") return "new";
  if (action === "INVALID") return "invalid";
  return "skipped";
}

export function WorkbookImportModal({ onClose, onImported, ingredientMarket }: { ingredientMarket?: string; onClose: () => void; onImported: (count: number) => void }) {
  const ingredients = ingredientMarket !== undefined;
  const endpoint = ingredients ? "/admin/library/ingredients/import" : "/dashboard/products/import";
  const scope = ingredients ? "?marketId=" + encodeURIComponent(ingredientMarket!) : "";
  const selectedFile = useRef<File | null>(null);
  const pending = useRef(false);
  const ingredientDialog = useRef<HTMLDialogElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [filter, setFilter] = useState<IngredientFilter>("all");
  const [status, setStatus] = useState<"idle" | "previewing" | "importing" | "error">("idle");
  const [message, setMessage] = useState("");

  const importBlockReason = getImportBlockReason(file, preview, ingredients);
  const canImport = Boolean(file && preview && !importBlockReason);
  const workbookErrors = useMemo(() => {
    const located = new Set(preview?.issues.map(issue => issue.message));
    return [...new Set(preview?.globalErrors)].filter(message => !located.has(message));
  }, [preview]);
  const ingredientBusy = ingredients && (status === "previewing" || status === "importing");

  useEffect(() => {
    const dialog = ingredientDialog.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [ingredients]);

  async function downloadTemplate() {
    setMessage("");
    try {
      const response = await dashboardFetch(`${API_URL}/dashboard/products/import/template`, {
        headers: authHeaders(),
        cache: "no-store"
      });
      if (!response.ok) throw new Error("تعذر تحميل نموذج Excel.");

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "products-import-template.xlsx";
      anchor.click();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      setStatus("error");
      setMessage(error instanceof Error ? error.message : "تعذر تحميل نموذج Excel.");
    }
  }

  async function previewFile(nextFile = file) {
    if (!nextFile) {
      setStatus("error");
      setMessage("اختر ملف Excel أولاً.");
      return;
    }

    if (ingredients) pending.current = true;
    setStatus("previewing");
    setMessage("");
    const formData = new FormData();
    formData.append("file", nextFile);

    try {
      const response = await dashboardFetch(`${API_URL}${endpoint}/preview${scope}`, {
        method: "POST",
        headers: authHeaders(),
        body: formData
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(readApiErrorMessage(payload, "تعذر قراءة ملف Excel."));

      if (selectedFile.current !== nextFile) return;
      setPreview(unwrapData<ImportPreview>(payload));
      setStatus("idle");
    } catch (error) {
      if (selectedFile.current !== nextFile) return;
      setStatus("error");
      setPreview(null);
      setMessage(error instanceof Error ? error.message : "تعذر قراءة ملف Excel.");
    } finally {
      if (ingredients) pending.current = false;
    }
  }

  async function importFile() {
    if (pending.current) return;
    if (!file || !preview || !canImport) {
      setStatus("error");
      setMessage(importBlockReason || "اختر ملف Excel صالح قبل الاستيراد.");
      return;
    }

    pending.current = true;
    setStatus("importing");
    setMessage("");
    const formData = new FormData();
    formData.append("file", file);

    try {
      const response = await dashboardFetch(`${API_URL}${endpoint}${scope}`, {
        method: "POST",
        headers: authHeaders(),
        body: formData
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(readApiErrorMessage(payload, "تعذر استيراد المنتجات."));

      const result = unwrapData<{ importedCount: number }>(payload);
      if (!Number.isFinite(result.importedCount) || result.importedCount < (ingredients ? 0 : 1)) {
        throw new Error("انتهى الاستيراد بدون إضافة منتجات. تأكد أن الملف يحتوي صفوف صالحة.");
      }
      onImported(result.importedCount);
    } catch (error) {
      setStatus("error");
      setMessage(error instanceof Error ? error.message : "تعذر استيراد المنتجات.");
    } finally {
      pending.current = false;
    }
  }

  function selectFile(nextFile: File | null) {
    if (status === "importing" || pending.current) return;
    selectedFile.current = nextFile;
    setFile(nextFile);
    setPreview(null);
    setFilter("all");
    setMessage("");
    if (nextFile) void previewFile(nextFile);
  }

  if (ingredients) return typeof document === "undefined" ? null : createPortal(
    <dialog ref={ingredientDialog} className={styles.dialog} dir="rtl"
      aria-labelledby="ingredient-import-title" data-preview={Boolean(file || preview)}
      onCancel={event => {event.preventDefault(); if (status !== "importing") onClose();}}>
      <header className={styles.header}>
        <div className={styles.title}>
          <h2 id="ingredient-import-title">استيراد المكونات من Excel</h2>
          <button type="button" className={styles.close} disabled={status === "importing"} onClick={onClose} aria-label="إغلاق"><X size={20}/></button>
        </div>
        <div className={styles.fileBar} onDragOver={event => event.preventDefault()} onDrop={event => {
          event.preventDefault();
          if (event.dataTransfer.files[0]) selectFile(event.dataTransfer.files[0]);
        }}>
          <input ref={fileInput} hidden accept=".xlsx" type="file" disabled={ingredientBusy} onChange={event => {
            const next = event.target.files?.[0];
            event.target.value = "";
            if (next) selectFile(next);
          }}/>
          <FileSpreadsheet size={22} aria-hidden="true"/>
          <div className={styles.fileName} role="status">
            {file ? <bdi>{file.name}</bdi> : "ملف Excel ‏(.xlsx)"}
            {status === "previewing" && <span>جارٍ تحليل الملف…</span>}
          </div>
          <button type="button" className={styles.fileButton} disabled={ingredientBusy} onClick={() => fileInput.current?.click()}>
            {status === "previewing" ? <Loader2 className={styles.spinner} size={16}/> : <Upload size={16}/>}
            {file ? "تغيير الملف" : "اختيار ملف"}
          </button>
        </div>
        {preview && <IngredientPreviewFilters summary={preview.summary} filter={filter} onFilter={setFilter} />}
      </header>

      <div className={styles.body} aria-busy={status === "previewing"}>
        {message && <p className={styles.notice} role="alert">{message}</p>}
        {preview && <WorkbookPreviewGrid key={filter} preview={preview} ingredientFilter={filter}
          workbookErrors={workbookErrors} />}
      </div>

      <footer className={styles.footer}>
        {preview && <p role="status" className={importBlockReason ? styles.notice : styles.importCount}>
          {importBlockReason || <>سيُستورد من الملف <strong>{preview.summary.wouldImport}</strong> مكوّنًا جديدًا</>}
        </p>}
        <div className={styles.actions}>
          <button type="button" disabled={status === "importing"} onClick={onClose}>إلغاء</button>
          <button type="button" className={styles.submit} disabled={!canImport || ingredientBusy} onClick={() => void importFile()}>
            {status === "importing" && <Loader2 className={styles.spinner} size={16}/>}
            {status === "importing" ? "جارٍ الاستيراد…" : "استيراد المكونات"}
          </button>
        </div>
      </footer>
    </dialog>,
    document.body
  );

  return (
    <div className="modal-backdrop" onMouseDown={status === "importing" ? undefined : onClose}>
      <section className="confirm-dialog product-import-modal" role="dialog" aria-label="استيراد منتجات Excel" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-title-row">
          <h2>استيراد منتجات Excel</h2>
          <button className="icon-button" type="button" disabled={status === "importing"} onClick={onClose} aria-label="إغلاق">×</button>
        </div>
        <div className="import-actions">
          <button className="secondary-action" type="button" onClick={() => void downloadTemplate()}>
            <FileSpreadsheet size={18} />
            تحميل نموذج Excel
          </button>
          <label
            className="import-dropzone"
            tabIndex={0}
            role="button"
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                event.currentTarget.querySelector("input")?.click();
              }
            }}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              selectFile(event.dataTransfer.files?.[0] ?? null);
            }}
          >
            <input accept=".xlsx" type="file" disabled={status === "importing"} onChange={(event) => selectFile(event.target.files?.[0] ?? null)} />
            <Upload size={22} />
            <span>{file ? file.name : "اسحب ملف .xlsx هنا أو اختره"}</span>
          </label>
        </div>

        {message ? <p className="form-message">{message}</p> : null}
        {preview ? (
          <div className="import-preview">
            <div className="restaurant-panel-meta">
              <span>عرض {preview.summary.totalRows} صف</span>
              <span>صالح: {preview.summary.validRows}</span>
              <span>غير صالح: {preview.summary.invalidRows}</span>
              <span>الصور: {preview.summary.imagesCount}</span>
              <span dir="auto">{preview.sheet}</span>
            </div>
            {importBlockReason ? <p className="form-message import-block-message">{importBlockReason}</p> : null}
            {workbookErrors.length ? (
              <ul className="import-error-list">
                {workbookErrors.map((error) => <li key={error}>{error}</li>)}
              </ul>
            ) : null}
            <WorkbookPreviewGrid key={file?.name} preview={preview} />
          </div>
        ) : null}

        <div className="confirm-actions">
          <button className="secondary-action" type="button" disabled={status === "importing"} onClick={onClose}>إلغاء</button>
          <button className="primary-action" type="button" disabled={!canImport || status === "importing"} onClick={() => void importFile()}>
            {status === "importing" || status === "previewing" ? <Loader2 className="spin" size={18} /> : <Save size={18} />}
            استيراد المنتجات
          </button>
        </div>
      </section>
    </div>
  );
}

function IngredientPreviewFilters({ summary, filter, onFilter }: {
  summary: ImportPreview["summary"];
  filter: IngredientFilter;
  onFilter: (filter: IngredientFilter) => void;
}) {
  const counts = { all: summary.totalRows, new: summary.wouldImport, skipped: summary.skipped ?? 0, invalid: summary.invalidRows };
  return (
    <div className={styles.toolbar} dir="rtl">
      <div className={styles.filters} role="group" aria-label="تصفية معاينة المكونات">
        {ingredientFilters.map(({ value, label }) => (
          <button key={value} type="button" aria-pressed={filter === value} onClick={() => onFilter(value)}>
            {label} <bdi>{counts[value]}</bdi>
          </button>
        ))}
      </div>
      <span className={styles.images}>الصور <bdi>{summary.imagesCount}</bdi></span>
    </div>
  );
}

function unwrapData<T>(payload: unknown): T {
  const record = payload && typeof payload === "object" ? payload as { data?: T } : {};
  return (record.data ?? payload) as T;
}

function getImportBlockReason(file: File | null, preview: ImportPreview | null, ingredients: boolean) {
  if (!file) return "";
  if (!preview) return "بانتظار قراءة ملف Excel.";
  if (preview.globalErrors.length) return preview.globalErrors[0];
  if (preview.summary.invalidRows > 0) return `يوجد ${preview.summary.invalidRows} صف غير صالح. أصلح الأخطاء الظاهرة في الجدول ثم أعد الاستيراد.`;
  if (ingredients && !preview.summary.wouldImport) return "لا توجد مكونات جديدة للاستيراد.";
  if (preview.summary.validRows < 1) return "لا يوجد منتجات صالحة للاستيراد داخل الملف.";
  return "";
}

const rowActions: Record<string,string> = { UPDATE:"تحديث", CREATE:"إضافة", EXISTS:"موجود مسبقًا — سيتم تجاوزه", DIFFERENT:"موجود — البيانات مختلفة أو تعذّر مطابقة الصورة؛ سيُتجاوز", ARCHIVED:"مؤرشف — سيتم تجاوزه", DUPLICATE:"مكرر داخل الملف — سيتم تجاوزه", INVALID:"خطأ يحتاج تصحيحًا" };
const ingredientSkipReasons: Record<string, string> = {
  EXISTS: "موجود مسبقًا",
  DIFFERENT: "موجود ببيانات مختلفة أو تعذّر مطابقة صورته",
  ARCHIVED: "مؤرشف",
  DUPLICATE: "مكرر داخل الملف"
};

function WorkbookPreviewGrid({ preview, ingredientFilter, workbookErrors = [] }: {
  preview: ImportPreview; ingredientFilter?: IngredientFilter; workbookErrors?: string[];
}) {
  const [position, setPosition] = useState(0);
  const grid = useRef<HTMLDivElement>(null);
  const { sheet, columns } = preview;
  const issues = ingredientFilter === "new" || ingredientFilter === "skipped" ? [] : preview.issues;
  const rows = preview.rows.map((row, index) => ({ row, number: ingredientFilter ? index + 1 : row.rowNumber }))
    .filter(({ row }) => !ingredientFilter || ingredientFilter === "all" || ingredientRowFilter(row.action) === ingredientFilter);
  const emptyFilter = ingredientFilters.find(option => option.value === ingredientFilter && "empty" in option);
  const index = Math.min(position, Math.max(0, issues.length - 1));
  const current = issues[index];
  const cells = useMemo(() => {
    const map = new Map<string, ImportCellIssue[]>();
    for (const issue of issues) {
      if (issue.sheet !== sheet) continue;
      const list = map.get(issue.cell) ?? [];
      list.push(issue);
      map.set(issue.cell, list);
    }
    return map;
  }, [issues, sheet]);
  function gridAddress(issue: ImportCellIssue) {
    if (issue.sheet === sheet) return issue.column.charCodeAt(0) - 65 < columns.length ? issue.cell : null;
    return issue.productRow ? "K"+issue.productRow : null;
  }
  function reveal(next: number) {
    setPosition(next);
    const issue = issues[next];
    const address = gridAddress(issue);
    if (address) grid.current?.querySelector<HTMLElement>(`[data-excel-cell="${address}"]`)
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  const issuePanel = current && <div className={ingredientFilter ? styles.issue : "excel-issue"} aria-live="polite">
      <div className="excel-issue-controls">
        <strong>الخطأ {index+1} من {issues.length}</strong>
        <button type="button" disabled={!index} onClick={() => reveal(index-1)}>السابق</button>
        <button type="button" disabled={index+1 >= issues.length} onClick={() => reveal(index+1)}>التالي</button>
        {gridAddress(current) && <button type="button" onClick={() => reveal(index)}>عرض الموضع</button>}
      </div>
      <div><bdi dir="ltr">{current.sheet} · {current.cell}</bdi> — القيمة <bdi>{current.value || "فارغة"}</bdi>
        {current.sheet !== sheet && current.productRow && <> · صف الصنف {current.productRow}</>}</div>
      <div>{current.message} {current.fix}</div>
    </div>;
  return <>
    {!ingredientFilter && issuePanel}
    <div className={ingredientFilter ? styles.scroll : "excel-preview-scroll"} ref={grid} role="region" aria-label="معاينة خلايا Excel" tabIndex={0}>
      {ingredientFilter && issuePanel}
      {workbookErrors.length > 0 && <ul className={styles.issue}>{workbookErrors.map(error => <li key={error}>{error}</li>)}</ul>}
      <table className={ingredientFilter ? styles.table : "excel-preview-grid"}>
        {ingredientFilter && <colgroup><col/><col/><col/><col/><col/></colgroup>}
        <thead><tr><th scope="col">{ingredientFilter ? "الرقم" : "الصف"}</th>{columns.map((label,i) => {
          const column = String.fromCharCode(65+i);
          return <th key={column} scope="col" data-excel-cell={column+"1"} data-invalid={cells.has(column+"1") || undefined}>
            {ingredientFilter ? <>{label} <bdi className={styles.columnLetter}>{column}</bdi></> : <><bdi>{column}</bdi> · {label}</>}</th>;
        })}<th scope="col">{ingredientFilter ? "الحالة" : "العملية"}</th></tr></thead>
        <tbody>{rows.map(({ row, number }) => <tr key={row.rowNumber}>
          <th scope="row" className={ingredientFilter ? styles.number : undefined}>{number}</th>
          {row.cells.map((value,i) => {
            const cell = String.fromCharCode(65+i) + row.rowNumber;
            const problems = cells.get(cell);
            return <td key={cell} data-excel-cell={cell} data-invalid={problems ? true : undefined}>
              <bdi>{value}</bdi>{i === 0 && row.thumbnail && <img width={48} height={48} style={{objectFit:"contain"}} src={row.thumbnail} alt={row.cells[2]}/>}
              {i === 0 && !row.thumbnail && row.imagesCount > 0 && <span>صور مضمّنة ({row.imagesCount})</span>}
              {problems?.map((issue,n) => <small key={n}><bdi>{cell}</bdi> · {issue.message} {issue.fix}</small>)}</td>;
          })}
          <td>{ingredientFilter ? <IngredientRowStatus action={row.action}/> : rowActions[row.action] ?? "إضافة"}</td>
        </tr>)}</tbody>
      </table>
      {rows.length === 0 && emptyFilter && "empty" in emptyFilter && <p className={styles.empty} role="status">{emptyFilter.empty}</p>}
    </div>
  </>;
}

function IngredientRowStatus({action}: {action: string}) {
  const state = ingredientRowFilter(action);
  const reason = ingredientSkipReasons[action];
  return <div className={styles.rowStatus}>
    <span data-state={state}>{state === "new" ? "إضافة" : state === "invalid" ? "غير صالح" : "تجاوز"}</span>
    {reason && <small>{reason}</small>}
  </div>;
}

function readApiErrorMessage(payload: unknown, fallback: string) {
  const record = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
  const data = record.data && typeof record.data === "object" ? record.data as Record<string, unknown> : {};
  const preview = (record.preview && typeof record.preview === "object" ? record.preview : data.preview) as ImportPreview | undefined;
  const message = record.message ?? record.error ?? data.message;

  if (Array.isArray(message)) return message.join(" | ");
  if (typeof message === "string" && message.trim()) return message;
  if (preview?.globalErrors?.length) return preview.globalErrors.join(" | ");
  return fallback;
}
