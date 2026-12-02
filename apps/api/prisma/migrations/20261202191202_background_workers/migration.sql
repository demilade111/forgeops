-- AlterEnum
ALTER TYPE "ServiceType" ADD VALUE 'worker';

-- AlterTable
ALTER TABLE "Service" ALTER COLUMN "port" DROP NOT NULL;
