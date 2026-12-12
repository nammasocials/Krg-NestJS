import { Injectable } from "@nestjs/common";
import type { Content, TableCell, TDocumentDefinitions } from "pdfmake/interfaces";
import { formatDate, inr, logoDataUrl, pdfmake } from "../common/pdf/pdf-kit";
import { STATE_NAMES } from "../customers/state-codes";
import { BusinessLogoService } from "../settings/business-logo.service";
import { BusinessProfileService } from "../settings/business-profile.service";
import type { Invoice } from "./invoice.schema";
import { InvoicesService } from "./invoices.service";

// Still exported from here: the spec and older imports use these names.
export { formatDate, inr };

const rupee = (paise: number) => `₹${inr(paise)}`;
const GREY = "#555555";
const LINE = "#d0d5dd";

@Injectable()
export class InvoicePdfService {
  constructor(
    private readonly invoices: InvoicesService,
    private readonly profiles: BusinessProfileService,
    private readonly logos: BusinessLogoService,
  ) {}

  async render(id: string): Promise<{ buffer: Buffer; fileName: string }> {
    const invoice = (await this.invoices.get(id)).toJSON() as Invoice;
    const profile = (await this.profiles.get()).toJSON();
    const logo = await logoDataUrl(this.logos);
    const doc = this.definition(invoice, profile, logo);
    const buffer = Buffer.from(await pdfmake.createPdf(doc).getBuffer());
    return { buffer, fileName: `${invoice.invoiceNo.replace(/[^A-Za-z0-9._-]+/g, "-")}.pdf` };
  }

  private definition(
    inv: Invoice,
    profile: { name: string; gstin: string; address: string; invoiceFooter?: string },
    logo: string | undefined,
  ): TDocumentDefinitions {
    const intra = inv.supplyType === "INTRA";
    const cancelled = inv.status === "CANCELLED";
    const c = inv.customer;
    const stateName = STATE_NAMES[c.stateCode] ?? c.stateCode;

    const head: Content = {
      columns: [
        {
          width: "*",
          columns: [
            ...(logo ? [{ image: logo, fit: [60, 60] as [number, number], width: 64 }] : []),
            {
              width: "*",
              stack: [
                { text: profile.name, style: "biz" },
                { text: profile.address, color: GREY, margin: [0, 2, 0, 0] },
                { text: `GSTIN ${profile.gstin}`, color: GREY, margin: [0, 2, 0, 0] },
              ],
            },
          ],
          columnGap: 10,
        },
        {
          width: "auto",
          alignment: "right",
          stack: [
            { text: "TAX INVOICE", style: "title" },
            { text: inv.invoiceNo, bold: true, fontSize: 12, margin: [0, 4, 0, 0] },
            { text: `Date: ${formatDate(inv.invoiceDate)}`, color: GREY, margin: [0, 2, 0, 0] },
            { text: intra ? "Same state (CGST + SGST)" : "Other state (IGST)", color: GREY },
            ...(cancelled ? [{ text: "CANCELLED", color: "#b42318", bold: true, margin: [0, 2, 0, 0] as [number, number, number, number] }] : []),
          ],
        },
      ],
    };

    const billTo: Content = {
      margin: [0, 16, 0, 12],
      stack: [
        { text: "BILLED TO", fontSize: 8, color: GREY },
        { text: c.name, bold: true, fontSize: 11, margin: [0, 2, 0, 0] },
        { text: `${c.address.line}, ${c.address.city} ${c.address.pincode}`, color: GREY },
        { text: `GSTIN ${c.gstin} · ${stateName}`, color: GREY },
      ],
    };

    const th = (text: string, alignment: "left" | "right" = "right"): TableCell => ({ text, bold: true, fontSize: 8, color: GREY, alignment });
    const rows: TableCell[][] = inv.items.map((it) => [
      { text: String(it.lineNo) },
      { text: it.name },
      { text: it.hsnCode },
      { text: `${it.quantity} ${it.unit}`, alignment: "right" },
      { text: inr(it.unitPrice), alignment: "right" },
      { text: inr(it.taxableAmount), alignment: "right" },
      { text: `${inr(it.cgstAmount + it.sgstAmount + it.igstAmount)}\n${it.gstRate}%`, alignment: "right" },
      { text: inr(it.lineTotal), alignment: "right", bold: true },
    ]);
    const items: Content = {
      table: {
        headerRows: 1,
        widths: [16, "*", 52, 46, 54, 56, 48, 62],
        body: [[th("#", "left"), th("PRODUCT", "left"), th("HSN", "left"), th("QTY"), th("PRICE"), th("TAXABLE"), th("GST"), th("TOTAL")], ...rows],
      },
      layout: {
        hLineWidth: (i, node) => (i === 0 || i === node.table.body.length ? 0 : 0.5),
        vLineWidth: () => 0,
        hLineColor: () => LINE,
        paddingTop: () => 5,
        paddingBottom: () => 5,
      },
      fontSize: 9,
    };

    const t = inv.totals;
    const line = (label: string, value: string, bold = false): TableCell[] => [
      { text: label, bold, alignment: "left" },
      { text: value, bold, alignment: "right" },
    ];
    const totalRows: TableCell[][] = [line("Subtotal", rupee(t.subtotal))];
    if (intra) totalRows.push(line("CGST", rupee(t.cgst)), line("SGST", rupee(t.sgst)));
    else totalRows.push(line("IGST", rupee(t.igst)));
    totalRows.push(line("Round off", `${t.roundOff < 0 ? "-" : "+"}${rupee(Math.abs(t.roundOff))}`));
    totalRows.push(line("Total", rupee(t.grandTotal), true));
    const totals: Content = {
      margin: [0, 10, 0, 0],
      columns: [
        { width: "*", text: "" },
        { width: 200, table: { widths: ["*", "auto"], body: totalRows }, layout: "noBorders", fontSize: 10 },
      ],
    };

    const foot: Content[] = [];
    if (cancelled && inv.cancelReason) foot.push({ text: `Cancelled: ${inv.cancelReason}`, color: "#b42318", margin: [0, 14, 0, 0] });
    if (profile.invoiceFooter) foot.push({ text: profile.invoiceFooter, color: GREY, margin: [0, 14, 0, 0] });
    if (inv.notes) foot.push({ text: inv.notes, margin: [0, 8, 0, 0] });

    return {
      pageSize: "A4",
      pageMargins: [36, 36, 36, 48],
      defaultStyle: { font: "Roboto", fontSize: 9.5 },
      styles: { biz: { fontSize: 14, bold: true }, title: { fontSize: 16, bold: true, color: "#1d4ed8" } },
      info: { title: inv.invoiceNo, author: profile.name },
      watermark: cancelled ? { text: "CANCELLED", color: "#b42318", opacity: 0.08, bold: true } : undefined,
      content: [head, { canvas: [{ type: "line", x1: 0, y1: 8, x2: 523, y2: 8, lineWidth: 0.5, lineColor: LINE }] }, billTo, items, totals, ...foot],
      footer: (page, pages) => ({ text: `Page ${page} of ${pages}`, alignment: "center", fontSize: 8, color: GREY, margin: [0, 16, 0, 0] }),
    };
  }
}
