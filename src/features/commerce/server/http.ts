import "server-only";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { CommerceError } from "./security";
export const privateHeaders = {
  "Cache-Control": "private, no-store",
  Pragma: "no-cache",
  "X-Content-Type-Options": "nosniff",
};
export function commerceResponse(data: unknown, status = 200) {
  return Response.json(data, { status, headers: privateHeaders });
}
export function commerceError(error: unknown) {
  if (error instanceof CommerceError)
    return commerceResponse({ error: error.message }, error.status);
  if (error instanceof z.ZodError)
    return commerceResponse(
      {
        error: error.issues[0]?.message ?? "Check the entered details.",
        fields: error.flatten().fieldErrors,
      },
      400,
    );
  if (error instanceof AppError)
    return commerceResponse(
      { error: "Access is required." },
      error.code === "UNAUTHENTICATED" ? 401 : 403,
    );
  return commerceResponse(
    { error: "This service is temporarily unavailable. Please try again." },
    503,
  );
}
