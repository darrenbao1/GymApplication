import { TrainingError } from "./training-validation";

export function requireOrigin(request: Request) {
  const expected = new URL(process.env.BETTER_AUTH_URL!).origin;
  if (request.headers.get("origin") !== expected)
    throw new TrainingError("This request is not allowed.", 403);
}

export async function readJson(request: Request, maximum = 16_384) {
  if (!request.headers.get("content-type")?.includes("application/json"))
    throw new TrainingError("Send JSON data.", 415);
  const reader = request.body?.getReader();
  if (!reader) throw new TrainingError("Missing request data.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maximum) {
      await reader.cancel();
      throw new TrainingError("This request is too large.", 413);
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new TrainingError("Invalid JSON data.");
  }
}

export const privateJson = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
export function privateError(error: unknown) {
  if (error instanceof TrainingError)
    return privateJson({ error: error.message }, error.status);
  console.error(
    "Notification request failed",
    error instanceof Error ? error.name : "Unknown error",
  );
  return privateJson({ error: "Could not update notification settings." }, 500);
}
