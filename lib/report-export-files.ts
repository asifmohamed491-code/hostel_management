// Client-side PDF and Excel files for the Warden reports. The sections are built by the
// pages from the SAME API response the screen shows (fetched with all=1, so every filtered
// row is included). Uses the project's existing xlsx and jspdf libraries, loaded on click.
import { downloadBlob } from "@/lib/report-export";

export type Cell = string | number;
export interface Section {
  heading: string;
  head: string[];
  body: Cell[][];
}
export interface ExportMeta {
  title: string;
  generatedAt: Date;
  /** Plain-text description of the filters, e.g. "Block: Block A; Floor: 1". */
  filters: string;
  /** Shown when the export was cut at the row limit. */
  note?: string;
}

const dateOf = (d: Date) => d.toISOString().slice(0, 10);
export const reportFileName = (slug: string, ext: "pdf" | "xlsx", d = new Date()) => `${slug}-${dateOf(d)}.${ext}`;
const header = (m: ExportMeta) => [`${m.title}`, `Generated: ${m.generatedAt.toLocaleString("en-IN")}`, `Filters: ${m.filters || "None"}`, ...(m.note ? [m.note] : [])];

export async function exportExcel(slug: string, meta: ExportMeta, sections: Section[]): Promise<void> {
  const XLSX = await import("xlsx");
  const workbook = XLSX.utils.book_new();
  sections.forEach((s, i) => {
    const sheet = XLSX.utils.aoa_to_sheet([...(i === 0 ? header(meta).map((l) => [l]) : []), s.head, ...s.body]);
    XLSX.utils.book_append_sheet(workbook, sheet, s.heading.slice(0, 31));
  });
  const data = XLSX.write(workbook, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
  downloadBlob(new Blob([data], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), reportFileName(slug, "xlsx", meta.generatedAt));
}

export async function exportPdf(slug: string, meta: ExportMeta, sections: Section[]): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;
  const doc = new jsPDF({ orientation: "landscape" });
  doc.setFontSize(16);
  doc.text(meta.title, 14, 16);
  doc.setFontSize(9);
  header(meta).slice(1).forEach((line, i) => doc.text(line, 14, 22 + i * 5));
  let y = 22 + (header(meta).length - 1) * 5 + 4;
  for (const s of sections) {
    if (y > 175) {
      doc.addPage();
      y = 16;
    }
    doc.setFontSize(11);
    doc.text(s.heading, 14, y);
    autoTable(doc, { head: [s.head], body: s.body.map((r) => r.map(String)), startY: y + 3, styles: { fontSize: 8 }, headStyles: { fillColor: [109, 74, 255] } });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  }
  downloadBlob(doc.output("blob"), reportFileName(slug, "pdf", meta.generatedAt));
}
