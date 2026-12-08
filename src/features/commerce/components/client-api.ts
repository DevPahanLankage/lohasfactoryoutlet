"use client";
export async function commerceFetch<T>(
  path: string,
  input?: unknown,
): Promise<T> {
  const response = await fetch(path, {
    method: input === undefined ? "GET" : "POST",
    credentials: "same-origin",
    cache: "no-store",
    ...(input === undefined
      ? {}
      : {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        }),
  });
  const data = await response.json();
  if (!response.ok)
    throw new Error(data.error ?? "Please try again in a moment.");
  return data as T;
}
export const bagChanged = () =>
  window.dispatchEvent(new Event("lohas-bag-changed"));
