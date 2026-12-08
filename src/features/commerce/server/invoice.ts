import "server-only";
import "regenerator-runtime/runtime.js";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFPage,
} from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { formatLkr, moneyToMinorUnits } from "@/lib/money";
import { invoiceSchema, type Invoice } from "../contracts";

let fontFiles: Promise<Buffer[]> | undefined;
const loadFonts = () =>
  (fontFiles ??= Promise.all(
    [
      "NotoSans-Regular.ttf",
      "NotoSansSinhala-Regular.ttf",
      "NotoSansTamil-Regular.ttf",
    ].map((name) => readFile(join(process.cwd(), "public", "fonts", name))),
  ));
/** Only call with commerce_invoice's authorized, verified-paid projection. All
 * seller, buyer, items and totals originate from immutable snapshots. */
export async function renderInvoice(raw: Invoice) {
  const invoice = invoiceSchema.parse(raw);
  if (!invoice.order.invoice || invoice.order.payment?.status !== "succeeded")
    throw new Error("A verified paid invoice is required.");
  const minor = moneyToMinorUnits,
    items = invoice.order.items;
  if (
    !items.length ||
    items.some(
      (i) =>
        minor(i.unit_price) * BigInt(i.quantity) - minor(i.discount_total) !==
        minor(i.line_total),
    ) ||
    items.reduce((n, i) => n + minor(i.line_total), 0n) !==
      minor(invoice.subtotal) - minor(invoice.discount_total) ||
    minor(invoice.subtotal) -
      minor(invoice.discount_total) +
      minor(invoice.delivery_fee) +
      minor(invoice.tax_total) !==
      minor(invoice.grand_total) ||
    invoice.grand_total !== invoice.order.grand_total
  )
    throw new Error("Invoice snapshot totals do not reconcile.");
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const fonts = await Promise.all(
      (await loadFonts()).map((bytes) =>
        pdf.embedFont(bytes, { subset: true }),
      ),
    ),
    wordmark = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const sets = fonts.map((f) => new Set(f.getCharacterSet())),
    ink = rgb(0.15, 0.15, 0.13),
    muted = rgb(0.37, 0.35, 0.31),
    line = rgb(0.85, 0.83, 0.79);
  const runText = (text: string) => {
    const runs: { font: PDFFont; text: string }[] = [];
    for (const character of text.normalize("NFC")) {
      const point = character.codePointAt(0)!,
        index = sets.findIndex((s) => s.has(point)),
        font = fonts[index < 0 ? 0 : index]!;
      const safe = index < 0 ? "?" : character;
      const previous = runs.at(-1);
      if (previous?.font === font) previous.text += safe;
      else runs.push({ font, text: safe });
    }
    return runs;
  };
  const width = (text: string, size: number) =>
    runText(text).reduce(
      (n, r) => n + r.font.widthOfTextAtSize(r.text, size),
      0,
    );
  let page: PDFPage,
    y = 0;
  const pages: PDFPage[] = [];
  const text = (
    value: string,
    x: number,
    top: number,
    size = 9,
    color = ink,
  ) => {
    let left = x;
    for (const run of runText(value)) {
      page.drawText(run.text, { x: left, y: top, size, font: run.font, color });
      left += run.font.widthOfTextAtSize(run.text, size);
    }
  };
  const wrap = (value: string, max: number, size = 9) => {
    const lines: string[] = [];
    let current = "";
    for (const word of value.replace(/[\r\n]+/g, " ").split(/\s+/)) {
      if (!word) continue;
      const candidate = current ? `${current} ${word}` : word;
      if (width(candidate, size) <= max) {
        current = candidate;
        continue;
      }
      if (current) lines.push(current);
      current = "";
      for (const char of word) {
        if (width(current + char, size) > max && current) {
          lines.push(current);
          current = "";
        }
        current += char;
      }
    }
    if (current) lines.push(current);
    return lines;
  };
  const paragraph = (
    value: string,
    x: number,
    top: number,
    max = 230,
    size = 9,
  ) => {
    const lines = wrap(value, max, size);
    lines.forEach((v, i) => text(v, x, top - i * 14, size));
    return top - lines.length * 14;
  };
  const rule = (top: number) =>
    page.drawLine({
      start: { x: 46, y: top },
      end: { x: 549, y: top },
      thickness: 0.6,
      color: line,
    });
  function newPage() {
    page = pdf.addPage([595, 842]);
    pages.push(page);
    y = 790;
    page.drawText("LOHAS.", {
      x: 46,
      y: y - 10,
      size: 30,
      font: wordmark,
      color: ink,
    });
    text("FACTORY OUTLET", 47, y - 27, 6.5, muted);
    text("INVOICE", 418, y - 4, 11);
    text(invoice.invoice_number, 418, y - 22, 8);
    rule(y - 43);
    y -= 66;
  }
  const ensure = (height: number) => {
    if (y - height < 65) {
      newPage();
      text(`Order ${invoice.order.order_number} / continued`, 46, y, 9, muted);
      y -= 30;
      tableHeader();
    }
  };
  function tableHeader() {
    text("DESCRIPTION", 46, y, 7, muted);
    text("QTY", 333, y, 7, muted);
    text("UNIT PRICE", 373, y, 7, muted);
    text("LINE TOTAL", 477, y, 7, muted);
    y -= 13;
    rule(y);
    y -= 22;
  }
  newPage();
  const seller = invoice.seller,
    buyer = invoice.buyer;
  y = paragraph(
    String(seller.business_name ?? "LOHAS Factory Outlet"),
    46,
    y,
    280,
    10,
  );
  y = paragraph(String(seller.address ?? ""), 46, y, 290, 8);
  y = paragraph(
    [seller.phone, seller.email]
      .filter((v) => typeof v === "string" && v)
      .join(" · "),
    46,
    y,
    290,
    8,
  );
  text(`Order ${invoice.order.order_number}`, 365, 776 - 66, 8);
  text(
    new Date(invoice.issued_at).toLocaleString("en-GB", {
      timeZone: "Asia/Colombo",
    }),
    365,
    776 - 82,
    8,
  );
  y -= 25;
  rule(y);
  y -= 25;
  text("BILLED TO", 46, y, 7, muted);
  text(
    invoice.order.fulfilment_method === "pickup" ? "STORE PICKUP" : "DELIVERY",
    316,
    y,
    7,
    muted,
  );
  y -= 20;
  let left = paragraph(
    String(buyer.name ?? invoice.order.customer_name),
    46,
    y,
    240,
    10,
  );
  left = paragraph(
    String(buyer.email ?? invoice.order.email),
    46,
    left,
    240,
    8,
  );
  left = paragraph(
    String(buyer.phone ?? invoice.order.phone),
    46,
    left,
    240,
    8,
  );
  const address =
    buyer.address && typeof buyer.address === "object"
      ? (buyer.address as Record<string, unknown>)
      : invoice.order.shipping_address;
  let right = y;
  for (const [key, value] of Object.entries(address)) {
    if (key !== "method" && typeof value === "string" && value)
      right = paragraph(value, 316, right, 230, 8);
  }
  y = Math.min(left, right) - 32;
  tableHeader();
  for (const item of invoice.order.items) {
    const heading = wrap(item.product_name, 270, 9),
      detail = wrap(
        [
          item.brand_name,
          `${item.colour_name} / ${item.size_name}`,
          `SKU ${item.sku}`,
        ]
          .filter(Boolean)
          .join(" · "),
        270,
        7.5,
      );
    const height = (heading.length + detail.length) * 14 + 18;
    ensure(height);
    heading.forEach((v, i) => text(v, 46, y - i * 14, 9));
    detail.forEach((v, i) =>
      text(v, 46, y - (heading.length + i) * 14, 7.5, muted),
    );
    text(String(item.quantity), 337, y, 9);
    text(formatLkr(item.unit_price), 373, y, 8);
    text(formatLkr(item.line_total), 477, y, 8);
    y -= height;
    rule(y);
    y -= 18;
  }
  ensure(175);
  y -= 8;
  for (const [label, value] of [
    ["Products subtotal", invoice.subtotal],
    ["Promotion discount", invoice.discount_total],
    ["Delivery / pickup", invoice.delivery_fee],
    ["TOTAL · LKR", invoice.grand_total],
  ] as const) {
    text(label, 330, y, 9);
    const formatted = formatLkr(value);
    text(formatted, 549 - width(formatted, 9), y, 9);
    y -= 24;
  }
  y -= 15;
  paragraph(
    "Payment at issue: Paid (verified by the payment provider).",
    46,
    y,
    500,
    8,
  );
  y -= 20;
  paragraph(
    `Current payment state: ${invoice.order.payment_status.replaceAll("_", " ")}.`,
    46,
    y,
    500,
    8,
  );
  for (const [i, p] of pages.entries()) {
    page = p;
    rule(45);
    text("LOHAS Factory Outlet · Snapshot invoice", 46, 29, 7, muted);
    text(`${i + 1} / ${pages.length}`, 510, 29, 7, muted);
  }
  const snapshot = JSON.stringify(invoice);
  await pdf.attach(Buffer.from(snapshot, "utf8"), "invoice-snapshot.json", {
    mimeType: "application/json",
    description: "Original immutable order and financial snapshot",
  });
  pdf.setTitle(`LOHAS invoice ${invoice.invoice_number}`);
  pdf.setAuthor("LOHAS Factory Outlet");
  pdf.setSubject(`Order ${invoice.order.order_number}`);
  pdf.setKeywords([
    "LOHAS",
    createHash("sha256").update(snapshot).digest("hex"),
  ]);
  return Buffer.from(await pdf.save());
}
