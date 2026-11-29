/** Deadline includes response body parsing. Caller cancellation remains distinct from timeout. */
export async function readRequest<T>(url: string, read: (response: Response) => Promise<T>, init: RequestInit = {}, timeoutMs = 15_000): Promise<T> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (init.signal?.aborted) cancel();
  else init.signal?.addEventListener("abort", cancel, { once: true });
  const timer = setTimeout(() => controller.abort(new DOMException("Read timed out", "TimeoutError")), timeoutMs);
  try {
    const value = await read(await fetch(url, { cache: "no-store", ...init, signal: controller.signal }));
    if (controller.signal.aborted) throw controller.signal.reason;
    return value;
  } catch (error) {
    if (init.signal?.aborted) throw new DOMException("Read canceled", "AbortError");
    if (controller.signal.reason?.name === "TimeoutError")
      throw new Error("La lectura tardó demasiado. Reintenta para volver a cargar los datos.");
    throw error;
  } finally {
    clearTimeout(timer);
    init.signal?.removeEventListener("abort", cancel);
  }
}
