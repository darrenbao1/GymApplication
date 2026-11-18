CREATE TABLE "TrainingCycle" (
  "id" TEXT NOT NULL,
  "planId" TEXT NOT NULL,
  "number" INTEGER NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "timeZone" TEXT NOT NULL,
  "startDate" TEXT NOT NULL,
  "days" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "closedAt" TIMESTAMP(3),
  CONSTRAINT "TrainingCycle_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "TrainingCycle_planId_number_key" ON "TrainingCycle"("planId", "number");
CREATE UNIQUE INDEX "TrainingCycle_one_open_per_plan" ON "TrainingCycle"("planId") WHERE "closedAt" IS NULL;
CREATE INDEX "TrainingCycle_planId_closedAt_idx" ON "TrainingCycle"("planId", "closedAt");
ALTER TABLE "TrainingCycle" ADD CONSTRAINT "TrainingCycle_planId_fkey" FOREIGN KEY ("planId") REFERENCES "TrainingPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkoutDraft" ADD COLUMN "cycleId" TEXT, ADD COLUMN "cycleDayId" TEXT;
ALTER TABLE "LoggedWorkout" ADD COLUMN "cycleId" TEXT, ADD COLUMN "cycleDayId" TEXT;
ALTER TABLE "WorkoutDraft" ADD CONSTRAINT "WorkoutDraft_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "TrainingCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LoggedWorkout" ADD CONSTRAINT "LoggedWorkout_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "TrainingCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
