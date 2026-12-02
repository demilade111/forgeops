import type { Request, Response } from "express";
import type { PrismaClient } from "../../../database/prisma-client/client.js";
import { memberOrganizationIds } from "../../auth/middleware/auth.middleware.js";
import { findOwnedService } from "../../projects/services/projects.service.js";
import { jobsService } from "../services/jobs.service.js";

type IdRequest = Request<{ id: string }>;

export function jobsController(db: PrismaClient) {
  const jobs = jobsService(db);
  const owned = (req: IdRequest, res: Response) =>
    findOwnedService(db, req.params.id, memberOrganizationIds(res));

  return {
    async list(req: IdRequest, res: Response) {
      res.json(await jobs.list(await owned(req, res)));
    },

    async runNow(req: IdRequest, res: Response) {
      res.status(202).json(await jobs.runNow(await owned(req, res)));
    },
  };
}
