import { getAuth } from "@/lib/auth";
import { privateJson, readJson, requireOrigin } from "@/lib/api-request";
import { friends } from "@/lib/friends";
import { TrainingError } from "@/lib/training-validation";

async function handle(request: Request) {
  try {
    const session = await getAuth().api.getSession({
      headers: request.headers,
    });
    if (!session) return privateJson({ error: "Sign in to continue." }, 401);
    if (request.method === "POST") requireOrigin(request);
    return privateJson(
      await friends(
        session.user.id,
        request.method === "POST" ? await readJson(request, 8192) : undefined,
      ),
    );
  } catch (error) {
    if (error instanceof TrainingError)
      return privateJson({ error: error.message }, error.status);
    return privateJson(
      { error: "Friends is unavailable. Try again later." },
      500,
    );
  }
}
async function social(request: Request) {
  const response = await handle(request);
  response.headers.set("X-GymTracker-Social", "groups-v1");
  return response;
}
export { social as GET, social as POST };
