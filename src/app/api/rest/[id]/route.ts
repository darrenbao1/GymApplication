import { getAuth } from "@/lib/auth";
import {
  privateError,
  privateJson,
  readJson,
  requireOrigin,
} from "@/lib/api-request";
import {
  acknowledgeRestReturn,
  restIsActive,
  restReturnTarget,
} from "@/lib/push-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await getAuth().api.getSession({
      headers: request.headers,
    });
    if (!session) return privateJson({ active: false }, 401);
    const { id } = await params;
    if (new URL(request.url).searchParams.get("return") === "1")
      return privateJson({
        target: await restReturnTarget(session.user.id, id),
      });
    return privateJson({
      active: id.length <= 100 && (await restIsActive(session.user.id, id)),
    });
  } catch (error) {
    return privateError(error);
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await getAuth().api.getSession({
      headers: request.headers,
    });
    if (!session) return privateJson({ target: null }, 401);
    requireOrigin(request);
    const { id } = await params;
    return privateJson({
      target: await acknowledgeRestReturn(
        session.user.id,
        id,
        await readJson(request),
      ),
    });
  } catch (error) {
    return privateError(error);
  }
}
