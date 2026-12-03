import { z } from "zod";
import { isSchedule } from "../../../lib/schedule.js";

const slug = (label: string) =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .regex(/^[a-z0-9][a-z0-9-]{0,62}$/, `${label} must use lowercase letters, numbers and dashes`);

const sourceDirectory = z
  .string({ error: "Source directory must be text" })
  .trim()
  .transform((d) => d.replace(/^(\.\/|\/)+/, "").replace(/\/+$/, ""))
  .refine(
    (d) => d === "" || (/^[\w.-]+(\/[\w.-]+)*$/.test(d) && !/(^|\/)\.{1,2}(\/|$)/.test(d)),
    "Source directory must be a folder inside the repository, like api",
  );

const envValue = z
  .string()
  .max(8192, "Env var values must be at most 8192 characters")
  .refine((value) => !/[\r\n]/.test(value), "Env var values cannot contain line breaks");
const envVarsOf = <T extends z.ZodType>(value: T) =>
  z
    .record(z.string(), value, { error: "Env vars must be an object of names and values" })
    .refine(
      (vars) => Object.keys(vars).every((name) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(name)),
      "Env var names use letters, numbers and underscores",
    );

const serviceFields = {
  repository: z
    .string({ error: "Repository is required" })
    .trim()
    .regex(/^[\w.-]+\/[\w.-]+$/, "Repository must look like owner/name"),
  branch: z
    .string({ error: "Branch is required" })
    .trim()
    .regex(/^(?![/-])(?!.*\.\.)[\w./-]{1,255}$/, "Enter a valid branch name"),
  sourceDirectory,
  healthCheckPath: z
    .string({ error: "Health check path must be text" })
    .trim()
    .max(255, "Health check path must be at most 255 characters")
    .regex(
      /^(\/[\w\-.~/%?=&]*)?$/,
      "Health check path must start with /, like /health/ready, or be empty",
    ),
  schedule: z
    .string({ error: "Schedule must be text" })
    .trim()
    .refine(isSchedule, "Schedule must be a 5-part cron expression in UTC, like 0 * * * *"),
  port: z
    .number({ error: "Port must be a number" })
    .int("Port must be a whole number")
    .min(1, "Port must be between 1 and 65535")
    .max(65535, "Port must be between 1 and 65535"),
};

export const projectBody = z.object({ organizationId: z.unknown(), name: slug("Project name") });

export const createServiceBody = z
  .object({
    ...serviceFields,
    name: slug("Service name"),
    type: z
      .enum(["web", "worker", "job"], { error: "Type must be web, worker or job" })
      .default("web"),
    buildMethod: z
      .literal("dockerfile", { error: "Only Dockerfile builds are supported for now" })
      .default("dockerfile"),
    sourceDirectory: sourceDirectory.default(""),
    port: serviceFields.port.optional(),
    schedule: serviceFields.schedule.optional(),
    healthCheckPath: serviceFields.healthCheckPath.default("/health/ready"),
    envVars: envVarsOf(envValue).default({}),
  })
  .refine((s) => s.type !== "web" || s.port !== undefined, {
    message: "Port is required for a web service",
    path: ["port"],
  })
  .refine((s) => s.type !== "job" || s.schedule !== undefined, {
    message: "Schedule is required for a scheduled job",
    path: ["schedule"],
  })
  .transform((s) =>
    s.type === "web"
      ? { ...s, port: s.port!, schedule: null }
      : { ...s, port: null, healthCheckPath: "", schedule: s.type === "job" ? s.schedule! : null },
  );

export const updateServiceBody = z
  .object({
    ...serviceFields,
    autoDeploy: z.boolean({ error: "Auto-deploy must be true or false" }),
    envVars: envVarsOf(envValue.nullable()),
  })
  .partial();
