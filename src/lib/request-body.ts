import { AppError, ValidationError } from "@/lib/errors";

export async function readBoundedBody(request: Request, maxBytes = 64 * 1024): Promise<string> {
  const length = request.headers.get("content-length");
  if (length && (!/^\d+$/.test(length) || Number(length) > maxBytes)) {
    throw new AppError("Request body too large", 413, "PAYLOAD_TOO_LARGE");
  }
  const reader = request.body?.getReader();
  if (!reader) return "";
  let total = 0;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let output = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return output + decoder.decode();
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new AppError("Request body too large", 413, "PAYLOAD_TOO_LARGE");
      }
      output += decoder.decode(value, { stream: true });
    }
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new ValidationError("Invalid request body");
  } finally {
    reader.releaseLock();
  }
}
export async function readBoundedJson(request: Request): Promise<unknown> {
  const raw = await readBoundedBody(request);
  try { return JSON.parse(raw); } catch { throw new ValidationError("Invalid JSON in request body"); }
}
