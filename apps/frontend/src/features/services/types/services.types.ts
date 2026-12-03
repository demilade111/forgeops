export type NewService = {
  name: string;
  type: "web" | "worker" | "job";
  repository: string;
  branch: string;
  sourceDirectory: string;
  port?: number;
  healthCheckPath?: string;
  schedule?: string;
  envVars: Record<string, string>;
};

export type ServiceLogs = { deploymentId: string | null; running: boolean; log: string };

export type MetricSample = {
  takenAt: string;
  cpuPercent: number;
  memoryBytes: number;
  memoryLimit: number;
};

export type ServiceChanges = Partial<{
  branch: string;
  sourceDirectory: string;
  port: number;
  healthCheckPath: string;
  schedule: string;
  autoDeploy: boolean;
  envVars: Record<string, string | null>;
}>;

export type JobRun = {
  id: string;
  trigger: "schedule" | "manual";
  status: "queued" | "running" | "succeeded" | "failed";
  scheduledFor: string;
  exitCode: number | null;
  log: string | null;
  error: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
};

export type JobRuns = { nextRunAt: string | null; runs: JobRun[] };
