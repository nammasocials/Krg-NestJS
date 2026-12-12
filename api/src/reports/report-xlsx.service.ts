import { Injectable } from "@nestjs/common";
import ExcelJS from "exceljs";
import { formatDateTimeIst } from "../common/pdf/pdf-kit";
import { type BusinessHeader, formatCell, guardFormula } from "./report-format";
import type { Cell, ReportColumn, ReportContext, ReportResult, ReportRow } from "./report.types";

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const FORMATS: Partial<Record<ReportColumn["type"], string>> = {
  money: "#,##0.00",
  int: "#,##0",
  date: "dd mmm yyyy",
  datetime: "dd mmm yyyy hh:mm",
};

/** A cell as the spreadsheet stores it: numbers stay numbers (money in rupees), dates stay dates. */
export function xlsxValue(column: ReportColumn, value: Cell | undefined): ExcelJS.CellValue {
  if (value === null || value === undefined || value === "") return null;
  switch (column.type) {
    case "money":
      return typeof value === "number" ? value / 100 : guardFormula(String(value));
    case "int":
      return typeof value === "number" ? value : guardFormula(String(value));
    case "date":
      return new Date(`${String(value)}T00:00:00.000Z`);
    case "datetime":
      // Spreadsheets have no time zone: store the India wall-clock time.
      return new Date(new Date(String(value)).getTime() + IST_OFFSET_MS);
    default:
      return guardFormula(String(value));
  }
}

/** A worksheet name: at most 31 characters and none of `: \ / ? * [ ]`. */
export const sheetName = (title: string) => title.replace(/[:\\/?*[\]]/g, " ").slice(0, 31) || "Report";

/** Draws any `ReportResult` as a workbook: business details, title and filters on top, a frozen header row. */
@Injectable()
export class ReportXlsxService {
  async render(report: ReportResult, ctx: ReportContext, business: BusinessHeader): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    wb.creator = business.name || "Krg";
    wb.created = ctx.generatedAt;
    const ws = wb.addWorksheet(sheetName(report.title));
    const widths = report.columns.map((c) => c.label.length);

    const line = (value: string, style: Partial<ExcelJS.Font> = {}) => {
      const cell = ws.addRow([guardFormula(value)]).getCell(1);
      cell.font = style;
    };
    if (business.name) line(business.name, { bold: true, size: 14 });
    if (business.address) line(business.address, { color: { argb: "FF555555" } });
    if (business.gstin) line(`GSTIN ${business.gstin}`, { color: { argb: "FF555555" } });
    line(report.title, { bold: true, size: 13, color: { argb: "FF1D4ED8" } });
    for (const f of report.filters) line(f);
    for (const n of report.notes) line(n, { italic: true, color: { argb: "FF555555" } });
    line(`Generated on ${formatDateTimeIst(ctx.generatedAt)} by ${ctx.generatedBy}`, { color: { argb: "FF555555" } });
    ws.addRow([]);

    const header = this.block(ws, report.columns, report.rows, report.totals, widths);
    ws.views = [{ state: "frozen", ySplit: header }];

    for (const s of report.sections ?? []) {
      ws.addRow([]);
      line(s.title, { bold: true, size: 11 });
      this.block(ws, s.columns, s.rows, undefined, widths);
    }

    report.columns.forEach((_c, i) => {
      ws.getColumn(i + 1).width = Math.min(Math.max(widths[i] + 2, 10), 50);
    });
    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  /** Writes a header row, the rows and an optional totals row. Returns the header row's number. */
  private block(ws: ExcelJS.Worksheet, columns: ReportColumn[], rows: ReportRow[], totals: ReportRow | undefined, widths: number[]): number {
    const head = ws.addRow(columns.map((c) => c.label));
    head.font = { bold: true };
    head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F4F7" } };
    columns.forEach((c, i) => {
      if (c.type === "money" || c.type === "int") head.getCell(i + 1).alignment = { horizontal: "right" };
    });

    const put = (data: ReportRow, bold: boolean) => {
      const row = ws.addRow(columns.map((c) => xlsxValue(c, data[c.key])));
      columns.forEach((c, i) => {
        const cell = row.getCell(i + 1);
        const fmt = FORMATS[c.type];
        if (fmt) cell.numFmt = fmt;
        if (bold) cell.font = { bold: true };
        widths[i] = Math.max(widths[i] ?? 0, formatCell(c, data[c.key]).length);
      });
      if (bold) row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F4F7" } };
    };
    for (const r of rows) put(r, false);
    if (totals) put(totals, true);
    return head.number;
  }
}
