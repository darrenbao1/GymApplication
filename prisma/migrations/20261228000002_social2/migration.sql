-- CreateTable
CREATE TABLE "GroupDay" (
    "membershipId" TEXT NOT NULL,
    "localDate" TEXT NOT NULL,
    "steps" INTEGER,
    "sleepMinutes" INTEGER,

    CONSTRAINT "GroupDay_pkey" PRIMARY KEY ("membershipId","localDate")
);

-- AddForeignKey
ALTER TABLE "GroupDay" ADD CONSTRAINT "GroupDay_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE CASCADE ON UPDATE CASCADE;
