import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import request from "supertest";
import { beforeAll, beforeEach, expect, it, vi } from "vitest";
import { createApp } from "../../../app.js";
import { createService, resetDb, testDb, testKey } from "../../../../tests/helpers/db.js";
import type { GitHubClient } from "../../github/clients/github.client.js";
import { createJobRunner } from "../jobs/jobs.runner.js";

const image = "forgeops-test-job:1";

beforeAll(() => {
  const dir = mkdtempSync(join(tmpdir(), "forgeops-job-image-"));
  writeFileSync(
    join(dir, "Dockerfile"),
    'FROM busybox:1.37\nCMD echo "hello $GREETING" && exit ${CODE:-0}\n',
  );
  execFileSync("docker", ["build", "-q", "-t", image, dir]);
}, 180_000);

beforeEach(resetDb);

async function job(env: Record<string, string> = {}, { deployed = true } = {}) {
  const service = await createService(undefined, env);
  await testDb.service.update({
    where: { id: service.id },
    data: { type: "job", port: null, healthCheckPath: "", schedule: "*/5 * * * *" },
  });
  if (deployed) {
    await testDb.deployment.create({
      data: {
        serviceId: service.id,
        status: "succeeded",
        trigger: "manual",
        idempotencyKey: "k1",
        image,
        finishedAt: new Date("2026-12-02T09:00:00Z"),
      },
    });
  }
  return service;
}

const runner = createJobRunner(testDb, { encryptionKey: testKey, timeoutMs: 60_000 });
const runsOf = (serviceId: string) =>
  testDb.jobRun.findMany({ where: { serviceId }, orderBy: { createdAt: "asc" } });

it("runs a queued job once, keeping its output and exit code", async () => {
  const service = await job({ GREETING: "from a job" });
  await testDb.jobRun.create({
    data: { serviceId: service.id, trigger: "manual", scheduledFor: new Date() },
  });

  await runner();

  const [run] = await runsOf(service.id);
  expect(run).toMatchObject({ status: "succeeded", exitCode: 0, image, error: null });
  expect(run!.log).toContain("hello from a job");
});

it("marks a run failed with the command's exit code", async () => {
  const service = await job({ CODE: "3" });
  await testDb.jobRun.create({
    data: { serviceId: service.id, trigger: "manual", scheduledFor: new Date() },
  });

  await runner();

  expect((await runsOf(service.id))[0]).toMatchObject({
    status: "failed",
    exitCode: 3,
    error: "The command exited with code 3",
  });
});

it("runs each scheduled slot once, and only after the job is deployed", async () => {
  const service = await job();
  const notDeployed = await job({}, { deployed: false });
  const now = new Date("2026-12-02T10:07:00Z");

  await runner(now);
  await runner(now);
  await runner(new Date("2026-12-02T10:09:00Z"));

  const runs = await runsOf(service.id);
  expect(runs.map((r) => [r.trigger, r.scheduledFor.toISOString(), r.status])).toEqual([
    ["schedule", "2026-12-02T10:05:00.000Z", "succeeded"],
  ]);
  expect(await runsOf(notDeployed.id)).toEqual([]);
});

it("skips a slot missed by more than the grace period", async () => {
  const service = await job();
  await testDb.service.update({ where: { id: service.id }, data: { schedule: "0 * * * *" } });
  await runner(new Date("2026-12-02T10:07:00Z"));
  expect(await runsOf(service.id)).toEqual([]);
});

const github = {
  authorizeUrl: () => "",
  installUrl: () => "",
  userInstallations: vi.fn(async () => []),
  listRepositories: vi.fn(async () => []),
  inspectSource: vi.fn(async () => ({ repositoryId: 777 })),
  branchCommit: vi.fn(async () => null),
  sourceArchive: vi.fn(async () => null),
} satisfies GitHubClient;

const app = createApp({ db: testDb, github, encryptionKey: testKey, rateLimits: false });

async function signedIn() {
  const agent = request.agent(app);
  await agent
    .post("/api/auth/signup")
    .send({ email: "dev@example.com", password: "a-long-password" });
  const orgId = (await agent.get("/api/me")).body.organizations[0].id as string;
  await testDb.gitHubInstallation.create({
    data: { installationId: 42n, accountLogin: "demilade111", organizationId: orgId },
  });
  const projectId = (
    await agent.post("/api/projects").send({ organizationId: orgId, name: "shop" })
  ).body.id as string;
  return { agent, projectId };
}

const newJob = {
  name: "cleanup",
  type: "job",
  repository: "demilade111/forgeops-sample-api",
  branch: "main",
  schedule: "0 3 * * *",
};

it("creates a job with a schedule, and rejects bad or missing schedules", async () => {
  const { agent, projectId } = await signedIn();

  for (const [change, message] of [
    [{ schedule: undefined }, "Schedule is required for a scheduled job"],
    [{ schedule: "every day" }, "Schedule must be a 5-part cron expression"],
    [{ schedule: "0 0 3 * * *" }, "Schedule must be a 5-part cron expression"],
  ] as const) {
    const res = await agent
      .post(`/api/projects/${projectId}/services`)
      .send({ ...newJob, ...change });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain(message);
  }

  const res = await agent.post(`/api/projects/${projectId}/services`).send(newJob);
  expect(res.status).toBe(201);
  expect(res.body).toMatchObject({ type: "job", schedule: "0 3 * * *", port: null });
});

it("lists runs with the next run time, and runs now only once deployed", async () => {
  const { agent, projectId } = await signedIn();
  const { id } = (await agent.post(`/api/projects/${projectId}/services`).send(newJob)).body;

  const listed = await agent.get(`/api/services/${id}/runs`);
  expect(listed.status).toBe(200);
  expect(new Date(listed.body.nextRunAt).getUTCHours()).toBe(3);
  expect(listed.body.runs).toEqual([]);

  const early = await agent.post(`/api/services/${id}/runs`).send({});
  expect(early.status).toBe(409);
  expect(early.body.error.code).toBe("NOT_DEPLOYED");

  await testDb.deployment.create({
    data: { serviceId: id, status: "succeeded", trigger: "manual", idempotencyKey: "k", image },
  });
  const queued = await agent.post(`/api/services/${id}/runs`).send({});
  expect(queued.status).toBe(202);
  expect(queued.body).toMatchObject({ trigger: "manual", status: "queued" });

  const again = await agent.post(`/api/services/${id}/runs`).send({});
  expect(again.body.error.code).toBe("RUN_IN_PROGRESS");
});
