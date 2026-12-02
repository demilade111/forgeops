import { Router } from "express";
import type { PrismaClient } from "../../../database/prisma-client/client.js";
import { createRequireAuth } from "../../auth/middleware/auth.middleware.js";
import { jobsController } from "../controllers/jobs.controller.js";

export function createJobsRouter(db: PrismaClient) {
  const jobs = jobsController(db);
  const router = Router();

  router.use("/services/:id/runs", createRequireAuth(db));
  router.get("/services/:id/runs", jobs.list);
  router.post("/services/:id/runs", jobs.runNow);

  return router;
}
