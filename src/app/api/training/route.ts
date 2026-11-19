import { getAuth } from "@/lib/auth";
import {
  applyTrainingCommand,
  getTrainingData,
  TrainingError,
} from "@/lib/training-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const MAX_BYTES = 256 * 1024;
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function readBody(request: Request) {
  if (!request.headers.get("content-type")?.includes("application/json"))
    throw new TrainingError("Send JSON data.", 415);
  const reader = request.body?.getReader();
  if (!reader) throw new TrainingError("Missing request data.", 400);
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw new TrainingError("This request is too large.", 413);
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new TrainingError("Invalid JSON data.", 400);
  }
}

async function handle(request: Request, write: boolean) {
  try {
    const session = await getAuth().api.getSession({
      headers: request.headers,
    });
    if (!session) return json({ error: "Sign in to continue." }, 401);
    if (write) {
      const expectedOrigin = new URL(process.env.BETTER_AUTH_URL!).origin;
      if (request.headers.get("origin") !== expectedOrigin)
        return json({ error: "This request is not allowed." }, 403);
      return json(
        await applyTrainingCommand(session.user.id, await readBody(request)),
      );
    }
    return json(await getTrainingData(session.user.id));
  } catch (error) {
    if (error instanceof TrainingError)
      return json({ error: error.message }, error.status);
    console.error(
      "Training request failed",
      error instanceof Error ? error.name : "Unknown error",
    );
    return json({ error: "Could not save your data. Please try again." }, 500);
  }
}

export async function GET(request: Request) {
  return handle(request, false);
}
export async function POST(request: Request) {
  return handle(request, true);
}
