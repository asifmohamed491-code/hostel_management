// ReportPrintLayout.tsx — the dedicated print layout for Generate Report.
//
// Rendered into <body> (via a portal from SuperAdminGenerateReport) ONLY while
// a print is in progress, with the complete report (every filtered row, fetched
// with all=1). It is invisible on screen. Under @media print every other
// element of the page (sidebar, top bar, buttons, the dashboard itself) is
// hidden and only this block prints, so the normal dashboard comes back
// untouched as soon as the print dialog closes and this block is unmounted.
//
// Print rules: table header repeats on every page, rows are never split across
// pages, summary cards stay whole, and Chromium-based browsers also get
// "Page X of Y" in the page margin.
"use client";

import type { ReportResponse, ReportSummaryItem } from "@/lib/super-admin-reports";

export const PRINT_ROOT_ID = "report-print-root";

function groups(items: ReportSummaryItem[]): { group: string; items: ReportSummaryItem[] }[] {
  const out: { group: string; items: ReportSummaryItem[] }[] = [];
  for (const item of items) {
    const group = item.group ?? "";
    const last = out[out.length - 1];
    if (last && last.group === group) last.items.push(item);
    else out.push({ group, items: [item] });
  }
  return out;
}

export function ReportPrintLayout({ report }: { report: ReportResponse }) {
  const columns = report.table?.columns ?? [];
  const landscape = columns.length > 6;

  const css = `
#${PRINT_ROOT_ID} { display: none; }
@media print {
  @page {
    size: A4 ${landscape ? "landscape" : "portrait"};
    margin: 12mm 12mm 14mm;
    @bottom-left { content: "OASYS Hostel Management - ${report.title.replace(/["\\]/g, "")}"; font: 8px system-ui, sans-serif; color: #6e6880; }
    @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 8px system-ui, sans-serif; color: #6e6880; }
  }
  html, body {
    height: auto !important;
    overflow: visible !important;
    background: #fff !important;
  }
  body > *:not(#${PRINT_ROOT_ID}) { display: none !important; }
  #${PRINT_ROOT_ID} {
    display: block !important;
    color: #1f1b2e;
    font: 11px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  #${PRINT_ROOT_ID} * { box-sizing: border-box; }
  #${PRINT_ROOT_ID} .rp-brand { color: #704cb4; font-size: 10px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; }
  #${PRINT_ROOT_ID} h1 { margin: 2px 0 2px; font-size: 22px; line-height: 1.2; }
  #${PRINT_ROOT_ID} .rp-meta { color: #6e6880; font-size: 11px; }
  #${PRINT_ROOT_ID} .rp-filters { display: flex; flex-wrap: wrap; gap: 4px 6px; margin: 8px 0 0; padding: 0; list-style: none; }
  #${PRINT_ROOT_ID} .rp-filters li { border: 1px solid #ddd4f4; border-radius: 999px; padding: 1px 8px; font-size: 10px; }
  #${PRINT_ROOT_ID} .rp-rule { margin: 10px 0 12px; border: 0; border-top: 1px solid #ddd4f4; }
  #${PRINT_ROOT_ID} h2 { margin: 12px 0 6px; font-size: 12px; color: #4c1d95; break-after: avoid; }
  #${PRINT_ROOT_ID} .rp-cards { display: grid; grid-template-columns: repeat(${landscape ? 6 : 3}, 1fr); gap: 8px; }
  #${PRINT_ROOT_ID} .rp-card { border: 1px solid #ddd4f4; border-radius: 8px; background: #f6f2ff; padding: 7px 9px; break-inside: avoid; page-break-inside: avoid; }
  #${PRINT_ROOT_ID} .rp-card-label { color: #6e6880; font-size: 8.5px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; }
  #${PRINT_ROOT_ID} .rp-card-value { margin-top: 2px; font-size: 18px; font-weight: 700; line-height: 1.15; }
  #${PRINT_ROOT_ID} .rp-card-caption { color: #6e6880; font-size: 9px; }
  #${PRINT_ROOT_ID} .rp-notes { margin: 10px 0 0; padding: 6px 10px 6px 22px; border: 1px solid #f3d9a4; border-radius: 6px; background: #fffbeb; color: #92400e; font-size: 10px; break-inside: avoid; }
  #${PRINT_ROOT_ID} table { width: 100%; border-collapse: collapse; font-size: 10px; }
  #${PRINT_ROOT_ID} thead { display: table-header-group; }
  #${PRINT_ROOT_ID} tfoot { display: table-footer-group; }
  #${PRINT_ROOT_ID} th { background: #704cb4; color: #fff; text-align: left; font-weight: 700; padding: 5px 6px; border: 1px solid #704cb4; }
  #${PRINT_ROOT_ID} td { padding: 4px 6px; border: 1px solid #ddd4f4; vertical-align: top; overflow-wrap: anywhere; }
  #${PRINT_ROOT_ID} tr { break-inside: avoid; page-break-inside: avoid; }
  #${PRINT_ROOT_ID} tbody tr:nth-child(even) td { background: #faf8ff; }
  #${PRINT_ROOT_ID} .rp-right { text-align: right; font-variant-numeric: tabular-nums; }
  #${PRINT_ROOT_ID} .rp-status { font-weight: 700; }
  #${PRINT_ROOT_ID} .rp-st-present, #${PRINT_ROOT_ID} .rp-st-active { color: #047857; }
  #${PRINT_ROOT_ID} .rp-st-late, #${PRINT_ROOT_ID} .rp-st-partially-occupied { color: #b45309; }
  #${PRINT_ROOT_ID} .rp-st-absent { color: #b91c1c; }
  #${PRINT_ROOT_ID} .rp-st-full { color: #4c1d95; }
  #${PRINT_ROOT_ID} .rp-st-available, #${PRINT_ROOT_ID} .rp-st-inactive { color: #475569; }
}
`;

  return (
    <div id={PRINT_ROOT_ID} aria-hidden="true">
      <style>{css}</style>

      <div className="rp-brand">OASYS Hostel Management</div>
      <h1>{report.title}</h1>
      <div className="rp-meta">Generated: {report.generatedAt}</div>
      <ul className="rp-filters">
        {report.appliedFilters.length === 0 ? (
          <li>No filters</li>
        ) : (
          report.appliedFilters.map((f) => (
            <li key={f.label}>
              {f.label}: <strong>{f.value}</strong>
            </li>
          ))
        )}
      </ul>
      <hr className="rp-rule" />

      {groups(report.summary).map((g) => (
        <section key={g.group || "summary"}>
          {g.group && <h2>{g.group}</h2>}
          <div className="rp-cards">
            {g.items.map((item) => (
              <div key={item.id} className="rp-card">
                <div className="rp-card-label">{item.label}</div>
                <div className="rp-card-value">{item.value}</div>
                {item.caption && <div className="rp-card-caption">{item.caption}</div>}
              </div>
            ))}
          </div>
        </section>
      ))}

      {report.notes.length > 0 && (
        <ul className="rp-notes">
          {report.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}

      {report.table && (
        <section>
          {report.table.title && <h2>{report.table.title}</h2>}
          <table>
            <thead>
              <tr>
                {columns.map((c) => (
                  <th key={c.key} className={c.align === "right" ? "rp-right" : undefined}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.table.rows.length === 0 ? (
                <tr>
                  <td colSpan={columns.length} style={{ textAlign: "center" }}>
                    No records match the current filters.
                  </td>
                </tr>
              ) : (
                report.table.rows.map((row, i) => (
                  <tr key={i}>
                    {columns.map((c) => {
                      const cell = row[c.key];
                      const empty = cell === null || cell === undefined || cell === "";
                      const text = empty ? "—" : String(cell);
                      const cls = [
                        c.align === "right" ? "rp-right" : "",
                        c.kind === "status" && !empty ? `rp-status rp-st-${text.toLowerCase().replace(/\s+/g, "-")}` : "",
                      ]
                        .filter(Boolean)
                        .join(" ");
                      return (
                        <td key={c.key} className={cls || undefined}>
                          {text}
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
