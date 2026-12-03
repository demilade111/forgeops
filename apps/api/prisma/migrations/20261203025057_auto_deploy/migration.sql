-- AlterEnum
ALTER TYPE "DeploymentTrigger" ADD VALUE 'push';

-- AlterTable
ALTER TABLE "Service" ADD COLUMN     "autoDeploy" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "WebhookDelivery" (
    "id" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WebhookDelivery_pkey" PRIMARY KEY ("id")
);
