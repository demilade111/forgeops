import type { PrismaClient, Service } from "../../../database/prisma-client/client.js";
import { HttpError } from "../../../lib/http-error.js";
import { nextSlot } from "../../../lib/schedule.js";
import { jobsRepository } from "../repositories/jobs.repository.js";

export function jobsService(db: PrismaClient) {
  const repo = jobsRepository(db);

  const requireJob = (service: Service) => {
    if (service.type !== "job") {
      throw new HttpError(400, "NOT_A_JOB", "Only scheduled jobs have runs");
    }
  };

  return {
    async list(service: Service) {
      requireJob(service);
      return {
        nextRunAt: service.schedule ? nextSlot(service.schedule, new Date()) : null,
        runs: await repo.list(service.id),
      };
    },

    async runNow(service: Service) {
      requireJob(service);
      const live = await db.deployment.findFirst({
        where: { serviceId: service.id, status: "succeeded" },
      });
      if (!live) throw new HttpError(409, "NOT_DEPLOYED", "Deploy this job before running it");
      const active = await db.jobRun.count({
        where: { serviceId: service.id, status: { in: ["queued", "running"] } },
      });
      if (active > 0) throw new HttpError(409, "RUN_IN_PROGRESS", "A run is already in progress");
      await repo.enqueue(service.id, "manual", new Date());
      return (await repo.list(service.id))[0];
    },
  };
}
