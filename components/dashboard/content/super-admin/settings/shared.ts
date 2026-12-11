export const PRIMARY_BUTTON =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-[13px] font-semibold text-white " +
  "shadow-md shadow-primary/30 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg " +
  "disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50";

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
