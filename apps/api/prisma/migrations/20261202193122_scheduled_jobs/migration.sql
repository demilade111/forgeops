-- CreateEnum
CREATE TYPE "JobRunStatus" AS ENUM ('queued', 'running', 'succeeded', 'failed');

-- CreateEnum
CREATE TYPE "JobRunTrigger" AS ENUM ('schedule', 'manual');

-- AlterEnum
ALTER TYPE "ServiceType" ADD VALUE 'job';

-- AlterTable
ALTER TABLE "Service" ADD COLUMN     "schedule" TEXT;

-- CreateTable
CREATE TABLE "JobRun" (
    "id" UUID NOT NULL,
    "serviceId" UUID NOT NULL,
    "trigger" "JobRunTrigger" NOT NULL,
    "status" "JobRunStatus" NOT NULL DEFAULT 'queued',
    "scheduledFor" TIMESTAMP(3) NOT NULL,
    "image" TEXT,
    "exitCode" INTEGER,
    "log" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "JobRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "JobRun_status_createdAt_idx" ON "JobRun"("status", "createdAt");

-- CreateIndex
CREATE INDEX "JobRun_serviceId_createdAt_idx" ON "JobRun"("serviceId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "JobRun_serviceId_trigger_scheduledFor_key" ON "JobRun"("serviceId", "trigger", "scheduledFor");

-- AddForeignKey
ALTER TABLE "JobRun" ADD CONSTRAINT "JobRun_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;
