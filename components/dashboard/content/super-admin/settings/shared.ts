export const PRIMARY_BUTTON =
  "btn btn-primary";

export const CARD_BODY = "px-[15px] py-4 sm:px-[19px] sm:py-5";

export type Notify = (type: "success" | "error", message: string) => void;

/** Sends JSON to a settings API; failures carry the server's message and field. */
export async function sendSettings<T>(
  url: string,
  method: "PATCH" | "POST",
  body: unknown
): Promise<{ ok: true; data: T } | { ok: false; message: string; field?: string }> {
  try {
    const res = await fetch(url, {
      method,
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);
    if (res.ok) return { ok: true, data: data as T };
    return { ok: false, message: data?.message ?? "Something went wrong. Please try again.", field: data?.field };
  } catch {
    return { ok: false, message: "Network error. Please try again." };
  }
}
