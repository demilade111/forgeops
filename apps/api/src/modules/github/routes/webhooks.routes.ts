import { Router, type Request } from "express";
import type { PrismaClient } from "../../../database/prisma-client/client.js";
import { HttpError } from "../../../lib/http-error.js";
import { webhooksService } from "../services/webhooks.service.js";

export function createWebhooksRouter(db: PrismaClient, secret: string | null) {
  const router = Router();
  router.post("/webhooks/github", async (req: Request & { rawBody?: Buffer }, res) => {
    if (!secret) throw new HttpError(503, "WEBHOOKS_NOT_CONFIGURED", "Webhooks are not set up");
    res.status(202).json(
      await webhooksService(db, secret).receive(
        {
          event: req.get("X-GitHub-Event"),
          delivery: req.get("X-GitHub-Delivery"),
          signature: req.get("X-Hub-Signature-256"),
        },
        req.rawBody ?? Buffer.alloc(0),
      ),
    );
  });
  return router;
}
