import { z } from "zod";
import { NextResponse } from "next/server";
import { getAppOrigin } from "@/lib/env/server";
export async function GET(request: Request) {
  const id = z.uuid().safeParse(new URL(request.url).searchParams.get("order"));
  // status/success/provider-reference query values are deliberately ignored.
  return NextResponse.redirect(
    new URL(
      id.success ? `/orders/${id.data}` : "/orders/access",
      getAppOrigin(),
    ),
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
