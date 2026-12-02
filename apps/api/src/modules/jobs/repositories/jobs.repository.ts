import type { JobRunTrigger, PrismaClient } from "../../../database/prisma-client/client.js";

const live = { where: { status: "succeeded" }, orderBy: { createdAt: "desc" }, take: 1 } as const;

export const jobsRepository = (db: PrismaClient) => ({
  scheduledJobs: () =>
    db.service.findMany({
      where: { type: "job", deletingAt: null, schedule: { not: null } },
      select: {
        id: true,
        schedule: true,
        deployments: { ...live, select: { finishedAt: true } },
      },
    }),

  enqueue: (serviceId: string, trigger: JobRunTrigger, scheduledFor: Date) =>
    db.jobRun.createMany({ data: [{ serviceId, trigger, scheduledFor }], skipDuplicates: true }),

  async claimNext() {
    const [run] = await db.$queryRaw<{ id: string }[]>`
      UPDATE "JobRun" SET status = 'running', "startedAt" = now()
      WHERE id = (
        SELECT id FROM "JobRun" WHERE status = 'queued'
        ORDER BY "createdAt" LIMIT 1 FOR UPDATE SKIP LOCKED
      )
      RETURNING id`;
    if (!run) return null;
    return db.jobRun.findUniqueOrThrow({
      where: { id: run.id },
      include: {
        service: { include: { deployments: { ...live, select: { image: true } } } },
      },
    });
  },

  finish: (
    id: string,
    data: {
      status: "succeeded" | "failed";
      image?: string;
      exitCode?: number;
      log?: string;
      error?: string;
    },
  ) => db.jobRun.update({ where: { id }, data: { ...data, finishedAt: new Date() } }),

  failStale: (before: Date) =>
    db.jobRun.updateMany({
      where: { status: "running", startedAt: { lt: before } },
      data: {
        status: "failed",
        error: "The worker stopped while this run was going",
        finishedAt: new Date(),
      },
    }),

  list: (serviceId: string) =>
    db.jobRun.findMany({ where: { serviceId }, orderBy: { createdAt: "desc" }, take: 50 }),
});
