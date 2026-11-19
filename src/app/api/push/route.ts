import { getAuth } from "@/lib/auth";
import {
  privateError,
  privateJson,
  readJson,
  requireOrigin,
} from "@/lib/api-request";
import { readPushConfig } from "@/lib/push-validation";
import { pushDeviceEnabled, updatePushDevice } from "@/lib/push-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const session = await getAuth().api.getSession({
      headers: request.headers,
    });
    if (!session) return privateJson({ error: "Sign in to continue." }, 401);
    const config = readPushConfig();
    const id = new URL(request.url).searchParams.get("deviceId");
    const enabled = id ? await pushDeviceEnabled(session.user.id, id) : false;
    return privateJson({
      available: Boolean(config),
      publicKey: config?.publicKey ?? null,
      enabled,
    });
  } catch (error) {
    return privateError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await getAuth().api.getSession({
      headers: request.headers,
    });
    if (!session) return privateJson({ error: "Sign in to continue." }, 401);
    requireOrigin(request);
    await updatePushDevice(session.user.id, await readJson(request));
    return privateJson({ ok: true });
  } catch (error) {
    return privateError(error);
  }
}
