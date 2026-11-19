import { getDb } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    // Check both schemas, not just whether Postgres accepts connections.
    const db = getDb();
    await db.user.findFirst({ select: { id: true } });
    await db.trainingPlan.findFirst({ select: { id: true } });
    await db.trainingCycle.findFirst({ select: { id: true } });
    await db.restTimer.findFirst({ select: { id: true } });
    await db.pushDevice.findFirst({ select: { id: true } });
    return Response.json(
      { status: "ready" },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { status: "unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
