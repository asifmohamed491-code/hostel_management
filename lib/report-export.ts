// lib/report-export.ts
//
// Generate Report — export file builders (CSV, Excel, PDF) and the download
// helper. Client-side and pure: every function takes the ReportResponse that
// GET /api/super-admin/reports returns (fetched with all=1 so it holds EVERY
// filtered row) and produces a file. No data of its own, nothing is fetched
// here, and nothing about the report is hardcoded.
//
// Libraries: Excel reuses the project's existing `xlsx` (SheetJS) dependency;
// PDF uses `jspdf` + `jspdf-autotable` (client-side, multi-page tables with a
// repeating header). Both are imported on demand (first click on the matching
// button) so they never load with the page itself.

import type {
  ReportCategoryId,
  ReportCell,
  ReportColumn,
  ReportResponse,
  ReportSummaryItem,
} from "@/lib/super-admin-reports";

export type ExportFormat = "pdf" | "xlsx" | "csv";

const FILE_SLUG: Record<ReportCategoryId, string> = {
  attendance: "attendance-report",
  students: "student-report",
  "hostel-rooms": "hostel-room-report",
  wardens: "warden-report",
  overall: "overall-summary-report",
};

/** e.g. attendance-report-2026-12-06.pdf (date = the day of the export, local time). */
export function reportFileName(type: ReportCategoryId, format: ExportFormat, date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return `${FILE_SLUG[type]}-${day}.${format}`;
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Give the browser a moment to start the download before releasing the file.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// ------------------------------------------------------------ typed values
// The API sends display-ready strings ("12,345", "85%", "02 Jan 2026"). The
// patterns below are exactly what the server writes, so numbers, percentages
// and dates can be turned back into real values for Excel.

const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

function parseNumber(text: string): number | null {
  const t = text.trim();
  if (!/^-?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/.test(t)) return null;
  return Number(t.replace(/,/g, ""));
}

function parsePercent(text: string): number | null {
  const m = /^(\d+(?:\.\d+)?)%$/.exec(text.trim());
  return m ? Number(m[1]) / 100 : null;
}

function parseDate(text: string): Date | null {
  const m = /^(\d{1,2}) ([A-Za-z]{3}),? (\d{4})$/.exec(text.trim());
  if (!m) return null;
  const month = MONTHS[(m[2] ?? "").toLowerCase()];
  if (month === undefined) return null;
  return new Date(Date.UTC(Number(m[3]), month, Number(m[1])));
}

interface Typed {
  value: string | number | Date | null;
  /** Excel number format. */
  fmt?: string;
}

const FMT_INT = "#,##0";
const FMT_PCT = "0%";
const FMT_DATE = "dd mmm yyyy";

function typedCell(cell: ReportCell | undefined, col?: ReportColumn): Typed {
  if (cell === null || cell === undefined || cell === "") return { value: null };
  if (typeof cell === "number") return { value: cell, fmt: Number.isInteger(cell) ? FMT_INT : undefined };
  if (col?.format === "percent") {
    const p = parsePercent(cell);
    if (p !== null) return { value: p, fmt: FMT_PCT };
  }
  if (col?.format === "date") {
    const d = parseDate(cell);
    if (d) return { value: d, fmt: FMT_DATE };
  }
  return { value: cell };
}

function typedSummary(item: ReportSummaryItem): Typed {
  const p = parsePercent(item.value);
  if (p !== null) return { value: p, fmt: FMT_PCT };
  const n = parseNumber(item.value);
  if (n !== null) return { value: n, fmt: FMT_INT };
  return { value: item.value };
}

/** Summary items in display order, with a group heading wherever the group changes. */
function summaryByGroup(items: ReportSummaryItem[]): { group: string; items: ReportSummaryItem[] }[] {
  const out: { group: string; items: ReportSummaryItem[] }[] = [];
  for (const item of items) {
    const group = item.group ?? "";
    const last = out[out.length - 1];
    if (last && last.group === group) last.items.push(item);
    else out.push({ group, items: [item] });
  }
  return out;
}

// -------------------------------------------------------------------- CSV

/** Formula-injection guard: text that a spreadsheet could run as a formula is prefixed with ' . */
function csvText(text: string): string {
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

function csvField(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function csvLine(values: (string | number | null)[]): string {
  return values
    .map((v) => (v === null ? "" : csvField(typeof v === "number" ? String(v) : csvText(v))))
    .join(",");
}

/**
 * One CSV file per report: a header row followed by every filtered record.
 * The Overall Summary has no single table of records, so its CSV has the
 * summary figures first (Section, Metric, Value), a blank line, then the
 * block-wise table. UTF-8 with a BOM and CRLF line ends so Microsoft Excel
 * opens it correctly (accents/non-English names intact); commas, quotes and
 * line breaks inside values are quoted.
 */
export function buildCsv(report: ReportResponse): string {
  const lines: string[] = [];

  if (report.type === "overall") {
    lines.push(csvLine(["Section", "Metric", "Value"]));
    for (const item of report.summary) lines.push(csvLine([item.group ?? "Summary", item.label, item.value]));
    lines.push("");
  }

  if (report.table) {
    lines.push(csvLine(report.table.columns.map((c) => c.label)));
    for (const row of report.table.rows) {
      lines.push(
        csvLine(
          report.table.columns.map((c) => {
            const cell = row[c.key];
            return cell === undefined ? null : cell;
          })
        )
      );
    }
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

export function csvBlob(report: ReportResponse): Blob {
  return new Blob([buildCsv(report)], { type: "text/csv;charset=utf-8" });
}

// ------------------------------------------------------------------- XLSX

type Cell = string | number | Date | null;

/**
 * Excel workbook (one sheet): title, generated date, applied filters, summary
 * figures, notes, then the table with every filtered record. Numbers,
 * percentages and dates are real Excel values with number formats; the table
 * header row has an auto-filter.
 */
export async function buildXlsx(report: ReportResponse): Promise<ArrayBuffer> {
  const XLSX = await import("xlsx");
  const grid: Cell[][] = [];
  const formats = new Map<string, string>(); // "r,c" -> number format
  const widthSources: Cell[][] = [];

  const push = (row: Cell[], opts?: { fmts?: (string | undefined)[]; measure?: boolean }) => {
    const r = grid.length;
    grid.push(row);
    opts?.fmts?.forEach((fmt, c) => {
      if (fmt) formats.set(`${r},${c}`, fmt);
    });
    if (opts?.measure) widthSources.push(row);
    return r;
  };

  push([report.title]);
  push(["Generated", report.generatedAt]);
  push(["Applied filters"]);
  if (report.appliedFilters.length === 0) push(["", "None"]);
  for (const f of report.appliedFilters) push([f.label, f.value]);
  push([]);

  push(["Summary"]);
  for (const g of summaryByGroup(report.summary)) {
    if (g.group) push([g.group.toUpperCase()]);
    for (const item of g.items) {
      const t = typedSummary(item);
      push([item.label, t.value, item.caption ?? null], { fmts: [undefined, t.fmt], measure: true });
    }
  }

  if (report.notes.length > 0) {
    push([]);
    push(["Notes"]);
    for (const note of report.notes) push([note]);
  }

  let header = -1;
  let first = -1;
  let last = -1;
  if (report.table) {
    push([]);
    if (report.table.title) push([report.table.title]);
    const cols = report.table.columns;
    header = push(
      cols.map((c) => c.label),
      { measure: true }
    );
    first = header + 1;
    for (const row of report.table.rows) {
      const typed = cols.map((c) => typedCell(row[c.key], c));
      last = push(
        typed.map((t) => t.value),
        { fmts: typed.map((t) => t.fmt), measure: true }
      );
    }
  }

  const ws = XLSX.utils.aoa_to_sheet(grid, { cellDates: true });

  formats.forEach((fmt, key) => {
    const [r, c] = key.split(",").map(Number) as [number, number];
    const ref = XLSX.utils.encode_cell({ r, c });
    const cell = ws[ref];
    if (cell) cell.z = fmt;
  });

  // Column widths from the longest value in the summary + table (capped).
  const colCount = Math.max(...grid.map((r) => r.length), 1);
  ws["!cols"] = Array.from({ length: colCount }, (_, c) => {
    let max = 10;
    for (const row of widthSources) {
      const v = row[c];
      const len = v instanceof Date ? 12 : v === null || v === undefined ? 0 : String(v).length;
      if (len > max) max = len;
    }
    return { wch: Math.min(max + 2, 60) };
  });
  if (report.table && header >= 0 && last >= first) {
    ws["!autofilter"] = {
      ref: XLSX.utils.encode_range({ s: { r: header, c: 0 }, e: { r: last, c: report.table.columns.length - 1 } }),
    };
  }

  const wb = XLSX.utils.book_new();
  const sheetName = report.title.replace(/[\\/?*[\]:]/g, " ").slice(0, 31);
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  // type "array" -> an ArrayBuffer holding the .xlsx bytes
  return XLSX.write(wb, { type: "array", bookType: "xlsx", cellDates: true }) as ArrayBuffer;
}

export async function xlsxBlob(report: ReportResponse): Promise<Blob> {
  return new Blob([await buildXlsx(report)], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

// -------------------------------------------------------------------- PDF

// jsPDF's built-in fonts cover Windows-1252 only. Anything else (e.g. Tamil
// names) cannot be drawn there, so it is replaced with "?" in the PDF only —
// CSV, Excel and Print keep the full Unicode text.
function pdfText(value: string): string {
  return value
    .normalize("NFC")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[^\u0020-\u007E\u00A0-\u00FF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026\u20AC]/g, "?");
}

const PURPLE: [number, number, number] = [112, 76, 180];
const PURPLE_DARK: [number, number, number] = [76, 29, 149];
const LAVENDER: [number, number, number] = [246, 242, 255];
const LAVENDER_LINE: [number, number, number] = [221, 212, 244];
const INK: [number, number, number] = [31, 27, 46];
const MUTED: [number, number, number] = [110, 104, 128];

const STATUS_TEXT: Record<string, [number, number, number]> = {
  present: [4, 120, 87],
  active: [4, 120, 87],
  late: [180, 83, 9],
  "partially occupied": [180, 83, 9],
  absent: [185, 28, 28],
  full: PURPLE_DARK,
  available: [71, 85, 105],
  inactive: [71, 85, 105],
};

/**
 * Professional PDF: brand line, title, generated date, applied filters,
 * summary cards, notes and the complete table. Long tables flow across pages
 * with the header row repeated and rows never split; every page has a footer
 * with the report name and "Page X of Y". Landscape when the table is wide.
 */
export async function buildPdf(report: ReportResponse): Promise<Blob> {
  const [{ jsPDF }, autoTableModule] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const autoTable = autoTableModule.default;

  const columns = report.table?.columns ?? [];
  const landscape = columns.length > 6;
  const doc = new jsPDF({ orientation: landscape ? "landscape" : "portrait", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 12;
  const footerSpace = 14;
  const usable = pageW - margin * 2;
  let y = margin;

  const ensure = (needed: number) => {
    if (y + needed > pageH - footerSpace) {
      doc.addPage();
      y = margin;
    }
  };

  // ---- heading
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...PURPLE);
  doc.text("OASYS HOSTEL MANAGEMENT", margin, y + 3);
  y += 8;

  doc.setFontSize(19);
  doc.setTextColor(...INK);
  doc.text(pdfText(report.title), margin, y + 5);
  y += 10;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  doc.text(pdfText(`Generated: ${report.generatedAt}`), margin, y + 3);
  y += 7;

  // ---- applied filters
  const filterText =
    report.appliedFilters.length === 0
      ? "Filters: none"
      : "Filters: " + report.appliedFilters.map((f) => `${f.label}: ${f.value}`).join("   |   ");
  const filterLines = doc.splitTextToSize(pdfText(filterText), usable) as string[];
  doc.setFontSize(8.5);
  doc.setTextColor(...INK);
  for (const line of filterLines) {
    ensure(5);
    doc.text(line, margin, y + 3);
    y += 4.5;
  }
  y += 2;
  doc.setDrawColor(...LAVENDER_LINE);
  doc.setLineWidth(0.3);
  doc.line(margin, y, pageW - margin, y);
  y += 5;

  // ---- summary cards
  const perRow = landscape ? 6 : 3;
  const gap = 3;
  const cardW = (usable - gap * (perRow - 1)) / perRow;
  const cardH = 17;
  for (const g of summaryByGroup(report.summary)) {
    if (g.group) {
      ensure(cardH + 7);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.setTextColor(...PURPLE_DARK);
      doc.text(pdfText(g.group), margin, y + 3);
      y += 6;
    }
    for (let i = 0; i < g.items.length; i += perRow) {
      ensure(cardH + gap);
      g.items.slice(i, i + perRow).forEach((item, col) => {
        const x = margin + col * (cardW + gap);
        doc.setFillColor(...LAVENDER);
        doc.setDrawColor(...LAVENDER_LINE);
        doc.roundedRect(x, y, cardW, cardH, 2, 2, "FD");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(6.5);
        doc.setTextColor(...MUTED);
        doc.text(pdfText(item.label.toUpperCase()), x + 3, y + 5, { maxWidth: cardW - 6 });
        doc.setFontSize(13);
        doc.setTextColor(...INK);
        doc.text(pdfText(item.value), x + 3, y + 11.5, { maxWidth: cardW - 6 });
        if (item.caption) {
          doc.setFont("helvetica", "normal");
          doc.setFontSize(6.5);
          doc.setTextColor(...MUTED);
          doc.text(pdfText(item.caption), x + 3, y + 15, { maxWidth: cardW - 6 });
        }
      });
      y += cardH + gap;
    }
    y += g.group ? 1 : 0;
  }

  // ---- notes
  if (report.notes.length > 0) {
    y += 1;
    doc.setFont("helvetica", "italic");
    doc.setFontSize(8);
    doc.setTextColor(146, 64, 14);
    for (const note of report.notes) {
      const lines = doc.splitTextToSize(pdfText(`Note: ${note}`), usable) as string[];
      for (const line of lines) {
        ensure(4.5);
        doc.text(line, margin, y + 3);
        y += 4;
      }
      y += 1;
    }
  }

  // ---- table
  if (report.table) {
    y += 3;
    ensure(34); // never start the table in the last few lines of a page
    if (report.table.title) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.setTextColor(...INK);
      doc.text(pdfText(report.table.title), margin, y + 3);
      y += 6;
    }
    const body =
      report.table.rows.length === 0
        ? [[{ content: "No records match the current filters.", colSpan: columns.length, styles: { halign: "center" as const } }]]
        : report.table.rows.map((row) =>
            columns.map((c) => {
              const cell = row[c.key];
              return cell === null || cell === undefined || cell === "" ? "—" : pdfText(String(cell));
            })
          );

    autoTable(doc, {
      startY: y,
      head: [columns.map((c) => pdfText(c.label))],
      body,
      margin: { left: margin, right: margin, top: margin, bottom: footerSpace },
      theme: "grid",
      styles: {
        font: "helvetica",
        fontSize: 8,
        cellPadding: 1.8,
        textColor: INK,
        lineColor: LAVENDER_LINE,
        lineWidth: 0.2,
        overflow: "linebreak",
        valign: "middle",
      },
      headStyles: { fillColor: PURPLE, textColor: [255, 255, 255], fontStyle: "bold", halign: "left" },
      alternateRowStyles: { fillColor: [250, 248, 255] },
      columnStyles: Object.fromEntries(
        columns.map((c, i) => [i, { halign: c.align === "right" ? "right" : "left" }])
      ),
      showHead: "everyPage",
      rowPageBreak: "avoid",
      didParseCell: (data) => {
        if (data.section !== "body") return;
        const col = columns[data.column.index];
        if (col?.kind === "status") {
          const color = STATUS_TEXT[String(data.cell.raw).toLowerCase()];
          if (color) {
            data.cell.styles.textColor = color;
            data.cell.styles.fontStyle = "bold";
          }
        }
      },
    });
  }

  // ---- footer on every page
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setDrawColor(...LAVENDER_LINE);
    doc.setLineWidth(0.3);
    doc.line(margin, pageH - 10, pageW - margin, pageH - 10);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    doc.text(pdfText(`OASYS Hostel Management  -  ${report.title}`), margin, pageH - 6);
    doc.text(`Page ${i} of ${pages}`, pageW - margin, pageH - 6, { align: "right" });
  }

  return doc.output("blob");
}
