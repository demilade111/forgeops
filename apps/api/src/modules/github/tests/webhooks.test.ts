import { createHmac } from "node:crypto";
import request from "supertest";
import { beforeEach, expect, it } from "vitest";
import { createApp } from "../../../app.js";
import { createService, resetDb, testDb } from "../../../../tests/helpers/db.js";

const secret = "test-webhook-secret";
const app = createApp({ db: testDb, rateLimits: false, webhookSecret: secret });
const sha = "9f2c41e000000000000000000000000000000000";

beforeEach(async () => {
  await resetDb();
  await testDb.webhookDelivery.deleteMany();
});

async function autoDeployService({ autoDeploy = true } = {}) {
  const service = await createService();
  await testDb.service.update({ where: { id: service.id }, data: { autoDeploy } });
  const { installationId } = await testDb.gitHubInstallation.findFirstOrThrow({
    where: {
      organizationId: (await testDb.project.findUniqueOrThrow({ where: { id: service.projectId } }))
        .organizationId,
    },
  });
  return { service, installationId: Number(installationId) };
}

function send(body: object, { event = "push", delivery = "d-1", key = secret } = {}) {
  const raw = JSON.stringify(body);
  return request(app)
    .post("/api/webhooks/github")
    .set("Content-Type", "application/json")
    .set("X-GitHub-Event", event)
    .set("X-GitHub-Delivery", delivery)
    .set("X-Hub-Signature-256", `sha256=${createHmac("sha256", key).update(raw).digest("hex")}`)
    .send(raw);
}

const pushTo = (installationId: number, ref = "refs/heads/main") => ({
  ref,
  after: sha,
  repository: { id: 777 },
  installation: { id: installationId },
});

it("deploys the pushed commit for services with auto-deploy on, once per delivery", async () => {
  const { service, installationId } = await autoDeployService();

  const first = await send(pushTo(installationId));
  const again = await send(pushTo(installationId));

  expect(first.status).toBe(202);
  expect(first.body).toEqual({ deployed: 1, reason: "deployed" });
  expect(again.body).toEqual({ deployed: 0, reason: "duplicate" });
  const deployments = await testDb.deployment.findMany({ where: { serviceId: service.id } });
  expect(deployments).toMatchObject([{ trigger: "push", commitSha: sha, status: "queued" }]);
  expect(await testDb.outbox.count()).toBe(1);
});

it("refuses a body signed with the wrong secret", async () => {
  const { installationId } = await autoDeployService();
  const res = await send(pushTo(installationId), { key: "wrong" });
  expect(res.status).toBe(401);
  expect(await testDb.deployment.count()).toBe(0);
});

it("ignores other events, other branches, tags, other installations and auto-deploy off", async () => {
  const { installationId } = await autoDeployService();
  const off = await autoDeployService({ autoDeploy: false });

  expect((await send(pushTo(installationId), { event: "ping", delivery: "a" })).body.reason).toBe(
    "ignored event",
  );
  await send(pushTo(installationId, "refs/heads/dev"), { delivery: "b" });
  await send(pushTo(installationId, "refs/tags/v1"), { delivery: "c" });
  await send(pushTo(installationId + 1), { delivery: "d" });
  await send(pushTo(off.installationId), { delivery: "e" });

  expect(await testDb.deployment.count()).toBe(0);
});
