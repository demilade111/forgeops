import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { Prisma, type PrismaClient } from "../../../database/prisma-client/client.js";
import { HttpError } from "../../../lib/http-error.js";
import { deploymentsRepository } from "../../deployments/repositories/deployments.repository.js";

const push = z.object({
  ref: z.string(),
  after: z.string().regex(/^[0-9a-f]{40}$/),
  deleted: z.boolean().optional(),
  repository: z.object({ id: z.number().int() }),
  installation: z.object({ id: z.number().int() }),
});

export function signatureMatches(secret: string, body: Buffer, header: string | undefined) {
  const expected = Buffer.from(`sha256=${createHmac("sha256", secret).update(body).digest("hex")}`);
  const given = Buffer.from(header ?? "");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export function webhooksService(db: PrismaClient, secret: string) {
  const deployments = deploymentsRepository(db);

  async function firstDelivery(id: string) {
    try {
      await db.webhookDelivery.create({ data: { id } });
      return true;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return false;
      }
      throw error;
    }
  }

  return {
    async receive(headers: { event?: string; delivery?: string; signature?: string }, raw: Buffer) {
      if (!signatureMatches(secret, raw, headers.signature)) {
        throw new HttpError(401, "BAD_SIGNATURE", "Webhook signature does not match");
      }
      if (headers.event !== "push") return { deployed: 0, reason: "ignored event" };
      if (!headers.delivery) throw new HttpError(400, "NO_DELIVERY_ID", "Missing delivery id");
      if (!(await firstDelivery(headers.delivery))) return { deployed: 0, reason: "duplicate" };

      const parsed = push.safeParse(JSON.parse(raw.toString("utf8")));
      if (!parsed.success) return { deployed: 0, reason: "not a branch push" };
      const event = parsed.data;
      if (event.deleted || !event.ref.startsWith("refs/heads/")) {
        return { deployed: 0, reason: "not a branch push" };
      }
      const branch = event.ref.slice("refs/heads/".length);

      const services = await db.service.findMany({
        where: {
          repositoryId: BigInt(event.repository.id),
          branch,
          autoDeploy: true,
          deletingAt: null,
          project: {
            deletingAt: null,
            organization: {
              githubInstallations: { some: { installationId: BigInt(event.installation.id) } },
            },
          },
        },
        select: { id: true },
      });

      let deployed = 0;
      for (const { id } of services) {
        try {
          const created = await deployments.create(
            id,
            null,
            `push:${headers.delivery}`,
            undefined,
            false,
            event.after,
          );
          if (created) deployed++;
        } catch (error) {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            continue;
          }
          throw error;
        }
      }
      return { deployed, reason: deployed ? "deployed" : "no matching services" };
    },
  };
}
