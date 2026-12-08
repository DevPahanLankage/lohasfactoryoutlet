import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAppOrigin } from "@/lib/env/server";
import { safeAuthDestination } from "@/lib/validation/auth";
import { mutateCart } from "@/features/commerce/server/services";

export async function GET(request: NextRequest) {
  const origin = getAppOrigin();
  const code = request.nextUrl.searchParams.get("code");
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      try {
        await mutateCart({ action: "resolve" });
      } catch {
        /* Sign-in remains valid; the bag page can retry the merge. */
      }
      return NextResponse.redirect(
        new URL(
          safeAuthDestination(request.nextUrl.searchParams.get("next")),
          origin,
        ),
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }
  }
  return NextResponse.redirect(new URL("/login", origin), {
    headers: { "Cache-Control": "private, no-store" },
  });
}
