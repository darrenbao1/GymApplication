ALTER TABLE "LoggedWorkout" ADD COLUMN "startedAt" TIMESTAMP(3), ADD COLUMN "durationSeconds" INTEGER;

CREATE TABLE "PushDevice" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "endpoint" TEXT NOT NULL,
  "p256dh" TEXT NOT NULL,
  "auth" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PushDevice_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PushDevice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "PushDevice_endpoint_key" ON "PushDevice"("endpoint");
CREATE INDEX "PushDevice_userId_idx" ON "PushDevice"("userId");

CREATE TABLE "RestTimer" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "draftId" TEXT NOT NULL,
  "deviceId" TEXT,
  "exerciseKey" TEXT NOT NULL,
  "exerciseName" TEXT NOT NULL,
  "setIndex" INTEGER NOT NULL,
  "endsAt" TIMESTAMP(3) NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "cancelledAt" TIMESTAMP(3),
  "acknowledgedAt" TIMESTAMP(3),
  "claimedAt" TIMESTAMP(3),
  "deliveredAt" TIMESTAMP(3),
  "deliveryError" TEXT,
  CONSTRAINT "RestTimer_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RestTimer_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "RestTimer_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "WorkoutDraft"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "RestTimer_setIndex_check" CHECK ("setIndex" >= 0 AND "setIndex" < 30)
);
CREATE INDEX "RestTimer_userId_cancelledAt_acknowledgedAt_idx" ON "RestTimer"("userId", "cancelledAt", "acknowledgedAt");
CREATE INDEX "RestTimer_endsAt_claimedAt_idx" ON "RestTimer"("endsAt", "claimedAt");
CREATE UNIQUE INDEX "RestTimer_one_active_per_user" ON "RestTimer"("userId") WHERE "cancelledAt" IS NULL AND "acknowledgedAt" IS NULL;
