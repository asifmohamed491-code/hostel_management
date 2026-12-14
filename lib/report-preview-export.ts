// Client-side export of the PREVIEW reports (Phase 1). Uses the project's existing
// xlsx and jspdf libraries, loaded only when a button is clicked. No server involved.
import { downloadBlob } from "@/lib/report-export";

export type Cell = string | number;
export interface Section {
  heading: string;
  head: string[];
  body: Cell[][];
}

const stamp = () => new Date().toISOString().slice(0, 10);
export const previewFileName = (slug: string, ext: "pdf" | "xlsx") => `${slug}-PREVIEW-${stamp()}.${ext}`;

export async function exportExcel(slug: string, sections: Section[]): Promise<void> {
  const XLSX = await import("xlsx");
  const workbook = XLSX.utils.book_new();
  const note = [["PREVIEW DATA: demo values, not from the hostel database."]];
  sections.forEach((s, i) => {
    const sheet = XLSX.utils.aoa_to_sheet([...(i === 0 ? note : []), s.head, ...s.body]);
    XLSX.utils.book_append_sheet(workbook, sheet, s.heading.slice(0, 31));
  });
  const data = XLSX.write(workbook, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
  downloadBlob(new Blob([data], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), previewFileName(slug, "xlsx"));
}

export async function exportPdf(slug: string, title: string, sections: Section[]): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;
  const doc = new jsPDF({ orientation: "landscape" });
  doc.setFontSize(16);
  doc.text(title, 14, 16);
  doc.setFontSize(9);
  doc.setTextColor(160, 90, 0);
  doc.text("PREVIEW DATA: demo values, not from the hostel database.", 14, 22);
  doc.setTextColor(0);
  let y = 28;
  for (const s of sections) {
    doc.setFontSize(11);
    doc.text(s.heading, 14, y);
    autoTable(doc, { head: [s.head], body: s.body.map((r) => r.map(String)), startY: y + 3, styles: { fontSize: 8 }, headStyles: { fillColor: [109, 74, 255] } });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
    if (y > 180) {
      doc.addPage();
      y = 16;
    }
  }
  downloadBlob(doc.output("blob"), previewFileName(slug, "pdf"));
}
