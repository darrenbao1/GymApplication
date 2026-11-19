import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { getTrainingData } from "@/lib/training-service";
import { TrainingProvider } from "@/components/training-provider";
import { AppShell } from "@/components/app-shell";
import { RestTimerLifecycle } from "@/components/workout-timers";

export const dynamic = "force-dynamic";

export default async function TrainingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  let initialProfile: unknown;
  try {
    initialProfile = JSON.parse(
      (await cookies()).get("socialgym_setup")?.value || "null",
    );
  } catch {
    /* Ignore invalid pre-login preferences. */
  }
  const data = await getTrainingData(session.user.id, initialProfile);
  return (
    <TrainingProvider initial={data}>
      <RestTimerLifecycle />
      <AppShell>{children}</AppShell>
    </TrainingProvider>
  );
}
