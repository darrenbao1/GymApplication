import { PlanEditor } from "@/components/plan-editor";
export default async function EditPlanPage({
  searchParams,
}: {
  searchParams: Promise<{ day?: string }>;
}) {
  const day = Number((await searchParams).day);
  return (
    <PlanEditor mode="edit" initialDay={Number.isInteger(day) ? day : 0} />
  );
}
