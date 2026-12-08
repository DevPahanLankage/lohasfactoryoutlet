export type ErrorCode = "UNAUTHENTICATED" | "FORBIDDEN" | "VALIDATION" | "UNAVAILABLE";

export class AppError extends Error {
  constructor(public readonly code: ErrorCode, message: string) { super(message); this.name = "AppError"; }
}

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: ErrorCode; message: string } };
