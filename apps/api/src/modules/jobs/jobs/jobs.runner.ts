import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PrismaClient } from "../../../database/prisma-client/client.js";
import { decrypt } from "../../../lib/encryption.js";
import { lastSlot } from "../../../lib/schedule.js";
import { run } from "../../deployments/jobs/deployments.build.js";
import { appsNetwork } from "../../deployments/jobs/deployments.release.js";
import { jobsRepository } from "../repositories/jobs.repository.js";

export function createJobRunner(
  db: PrismaClient,
  {
    encryptionKey,
    timeoutMs = 15 * 60_000,
    graceMs = 5 * 60_000,
  }: { encryptionKey: Buffer; timeoutMs?: number; graceMs?: number },
) {
  const repo = jobsRepository(db);

  async function enqueueDue(now: Date) {
    for (const job of await repo.scheduledJobs()) {
      const liveSince = job.deployments[0]?.finishedAt;
      if (!liveSince) continue;
      const slot = lastSlot(job.schedule!, now);
      if (slot <= liveSince || now.getTime() - slot.getTime() > graceMs) continue;
      await repo.enqueue(job.id, "schedule", slot);
    }
  }

  async function execute(jobRun: NonNullable<Awaited<ReturnType<typeof repo.claimNext>>>) {
    const image = jobRun.service.deployments[0]?.image;
    if (!image) {
      await repo.finish(jobRun.id, {
        status: "failed",
        error: "Deploy this job before running it",
      });
      return;
    }
    const name = `fojob-${jobRun.id}`;
    const dir = await mkdtemp(join(tmpdir(), "forgeops-job-"));
    try {
      const env = JSON.parse(decrypt(encryptionKey, jobRun.service.envVars)) as Record<
        string,
        string
      >;
      const envFile = join(dir, "env");
      await writeFile(
        envFile,
        Object.entries(env)
          .map(([key, value]) => `${key}=${value}\n`)
          .join(""),
        { mode: 0o600 },
      );
      const result = await run(
        "docker",
        [
          "run",
          "--name",
          name,
          "--network",
          appsNetwork,
          "--label",
          `forgeops.job=${jobRun.serviceId}`,
          "--env-file",
          envFile,
          image,
        ],
        timeoutMs,
      );
      const { log } = result;
      if (result.timedOut) {
        await repo.finish(jobRun.id, {
          status: "failed",
          image,
          log,
          error: `The run did not finish within ${Math.round(timeoutMs / 60_000)} minutes`,
        });
      } else if (result.code === 0) {
        await repo.finish(jobRun.id, { status: "succeeded", image, exitCode: 0, log });
      } else {
        await repo.finish(jobRun.id, {
          status: "failed",
          image,
          exitCode: result.code ?? undefined,
          log,
          error: `The command exited with code ${result.code}`,
        });
      }
    } catch (error) {
      console.error(error);
      await repo.finish(jobRun.id, { status: "failed", image, error: "Could not start the run" });
    } finally {
      await run("docker", ["rm", "-f", name], 60_000).catch(() => {});
      await rm(dir, { recursive: true, force: true });
    }
  }

  return async function tick(now = new Date()) {
    await repo.failStale(new Date(now.getTime() - timeoutMs - 60_000));
    await enqueueDue(now);
    for (let next = await repo.claimNext(); next; next = await repo.claimNext()) {
      await execute(next);
    }
  };
}
