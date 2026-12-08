import { readInvoice } from "@/features/commerce/server/services";
import { renderInvoice } from "@/features/commerce/server/invoice";
import { requireAdmin } from "@/features/auth/server/guards";
import { commerceError, privateHeaders } from "@/features/commerce/server/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    await requireAdmin({ redirect: false });
    const invoice = await readInvoice((await params).id, true),
      bytes = await renderInvoice(invoice);
    return new Response(bytes, {
      headers: {
        ...privateHeaders,
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${invoice.invoice_number.replace(/[^A-Za-z0-9-]/g, "")}.pdf"`,
      },
    });
  } catch (e) {
    return commerceError(e);
  }
}
