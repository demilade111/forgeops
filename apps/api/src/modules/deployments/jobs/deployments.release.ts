import { mkdir, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { StepFailure, run } from "./deployments.build.js";

export const appsNetwork = "forgeops-apps";
const routes = "/config/apps/http/servers/forgeops/routes";

type Route = { "@id"?: string; match?: { host?: string[] }[] };

export async function startContainer(
  name: string,
  image: string,
  serviceId: string,
  env: Record<string, string>,
  dir: string,
) {
  await mkdir(dir, { recursive: true });
  const envFile = join(dir, "env");
  const lines = Object.entries(env).map(([key, value]) => `${key}=${value}\n`);
  await writeFile(envFile, lines.join(""), { mode: 0o600 });
  await run("docker", ["rm", "-f", name], 60_000);
  const { code, log, timedOut } = await run(
    "docker",
    [
      "run",
      "-d",
      "--name",
      name,
      "--network",
      appsNetwork,
      "--restart",
      "unless-stopped",
      "--label",
      `forgeops.service=${serviceId}`,
      "--env-file",
      envFile,
      image,
    ],
    5 * 60_000,
  );
  if (timedOut || code !== 0) throw new StepFailure("Could not start the container", log);
}

async function caddy(adminUrl: string, path: string, method = "GET", body?: object) {
  const res = await fetch(`${adminUrl}${path}`, {
    method,
    headers: { "Content-Type": "application/json", Origin: new URL(adminUrl).origin },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  if (!res || (!res.ok && res.status !== 404)) {
    throw new StepFailure("Could not update the router", res ? await res.text() : undefined);
  }
  return res;
}

const probeHeaders = { response: { set: { "X-Forgeops-Probe": ["app"] } } };

export async function routeTo(
  adminUrl: string,
  id: string,
  host: string,
  upstream: string,
  probe = false,
) {
  const current = (await (await caddy(adminUrl, routes)).json()) as Route[];
  if (current.some((r) => r["@id"] !== id && r.match?.some((m) => m.host?.includes(host)))) {
    throw new StepFailure(`${host} is already used by another service`);
  }
  const route = {
    "@id": id,
    match: [{ host: [host] }],
    handle: [
      {
        handler: "reverse_proxy",
        upstreams: [{ dial: upstream }],
        ...(probe && { headers: probeHeaders }),
      },
    ],
  };
  if ((await caddy(adminUrl, `/id/${id}`, "PATCH", route)).status === 404) {
    await caddy(adminUrl, `${routes}/0`, "PUT", route);
  }
}

export async function removeRoute(adminUrl: string, id: string) {
  await caddy(adminUrl, `/id/${id}`, "DELETE");
}

export async function removeContainers(serviceId: string, keep?: string) {
  const list = await run(
    "docker",
    ["ps", "-a", "--filter", `label=forgeops.service=${serviceId}`, "--format", "{{.Names}}"],
    30_000,
  );
  if (list.code !== 0) throw new StepFailure("Could not list the app's containers", list.log);
  const names = list.log.split("\n").filter((name) => name && name !== keep);
  if (names.length === 0) return;
  const removed = await run("docker", ["rm", "-f", ...names], 60_000);
  if (removed.code !== 0)
    throw new StepFailure("Could not remove the app's containers", removed.log);
}

export type HealthCheck = {
  adminUrl: string;
  httpUrl: string;
  id: string;
  container: string;
  port: number;
  path: string;
  timeoutMs: number;
  intervalMs: number;
};

function probe(httpUrl: string, host: string, path: string) {
  return new Promise<{ status: number; fromApp: boolean } | null>((done) => {
    const req = request(`${httpUrl}${path || "/"}`, { headers: { host }, timeout: 5000 }, (res) => {
      res.resume();
      done({ status: res.statusCode ?? 0, fromApp: res.headers["x-forgeops-probe"] === "app" });
    });
    req.on("timeout", () => req.destroy());
    req.on("error", () => done(null));
    req.end();
  });
}

async function stillRunning(container: string) {
  const { code, log } = await run(
    "docker",
    ["inspect", "-f", "{{.State.Status}} {{.RestartCount}}", container],
    10_000,
  );
  return code === 0 && log.trim() === "running 0";
}

const appLogs = async (container: string) =>
  (await run("docker", ["logs", "--tail", "100", container], 10_000)).log.trim() ||
  "Your app printed nothing before it stopped. Check that the Dockerfile has a CMD or ENTRYPOINT that starts your server.";

export async function waitUntilStarted(container: string, settleMs: number, intervalMs = 250) {
  for (const deadline = Date.now() + settleMs; ; await sleep(intervalMs)) {
    if (!(await stillRunning(container))) {
      throw new StepFailure("Your app stopped while starting", await appLogs(container));
    }
    if (Date.now() >= deadline) return `Still running after ${settleMs / 1000}s`;
  }
}

export async function waitUntilHealthy(check: HealthCheck) {
  const { adminUrl, httpUrl, id, container, port, path, timeoutMs, intervalMs } = check;
  const routeId = `check-${id}`;
  const host = `${routeId}.forgeops.internal`;
  const target = `GET ${path || "/"}`;
  await caddy(adminUrl, `${routes}/0`, "PUT", {
    "@id": routeId,
    match: [{ host: [host] }],
    handle: [
      {
        handler: "reverse_proxy",
        upstreams: [{ dial: `${container}:${port}` }],
        headers: probeHeaders,
      },
    ],
  });
  try {
    let last = `${target} got no answer`;
    for (const deadline = Date.now() + timeoutMs; ; await sleep(intervalMs)) {
      if (!(await stillRunning(container))) {
        throw new StepFailure("Your app stopped during its health check", await appLogs(container));
      }
      const answer = await probe(httpUrl, host, path);
      if (answer?.fromApp) {
        last = `${target} returned ${answer.status}`;
        if (!path || (answer.status >= 200 && answer.status < 400)) return last;
      }
      if (Date.now() >= deadline) {
        throw new StepFailure(
          `Your app did not pass its health check within ${Math.round(timeoutMs / 1000)} seconds`,
          `${last}\n\n${await appLogs(container)}`,
        );
      }
    }
  } finally {
    await caddy(adminUrl, `/id/${routeId}`, "DELETE").catch(() => {});
  }
}

export type LiveCheck = Omit<HealthCheck, "timeoutMs" | "intervalMs" | "port"> & {
  port: number | null;
};

export async function checkLive({ adminUrl, httpUrl, id, container, port, path }: LiveCheck) {
  if (!(await stillRunning(container))) return { crashed: true, detail: "it stopped" };
  if (port === null) return null;
  const routeId = `watch-${id}`;
  const host = `${routeId}.forgeops.internal`;
  await routeTo(adminUrl, routeId, host, `${container}:${port}`, true);
  const answer = await probe(httpUrl, host, path);
  if (answer?.fromApp && (!path || (answer.status >= 200 && answer.status < 400))) return null;
  const target = `GET ${path || "/"}`;
  return {
    crashed: false,
    detail: answer?.fromApp ? `${target} returned ${answer.status}` : `${target} got no answer`,
  };
}
