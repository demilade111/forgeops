import { useEffect, useState, type FormEvent } from "react";
import { Clock, Cog, Globe, Loader2, Plus, X, type LucideIcon } from "lucide-react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { githubApi } from "@/features/github";
import { projectsApi } from "@/features/projects";
import { servicesApi } from "@/features/services/api/services.api";
import { SchedulePicker } from "@/features/services/components/SchedulePicker";
import type { NewService } from "@/features/services/types/services.types";
import { useLoad } from "@/hooks/useLoad";
import { useRequest } from "@/hooks/useRequest";
import { cn } from "@/lib/utils";
import { useCrumbs } from "@/stores/crumbs.store";

const select =
  "border-input h-9 w-full rounded-lg border bg-transparent px-2.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-[12rem_1fr] sm:gap-6">
      <div>
        <Label>{label}</Label>
        {hint && <p className="text-muted-foreground mt-1.5 text-xs leading-relaxed">{hint}</p>}
      </div>
      <div>{children}</div>
    </div>
  );
}

type Kind = NewService["type"];

const kinds: { type: Kind; icon: LucideIcon; title: string; text: string }[] = [
  {
    type: "web",
    icon: Globe,
    title: "Web service",
    text: "An app that answers HTTP requests, with its own HTTPS URL.",
  },
  {
    type: "worker",
    icon: Cog,
    title: "Background worker",
    text: "A long-running process with no URL, like a queue consumer.",
  },
  {
    type: "job",
    icon: Clock,
    title: "Scheduled job",
    text: "A command that runs on a schedule, then exits.",
  },
];

function KindPicker({ value, onChange }: { value: Kind; onChange: (kind: Kind) => void }) {
  return (
    <div role="radiogroup" aria-label="Service type" className="grid gap-3 sm:grid-cols-3">
      {kinds.map(({ type, icon: Icon, title, text }) => {
        const selected = value === type;
        return (
          <button
            key={type}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(type)}
            className={cn(
              "bg-card flex flex-col gap-2 rounded-lg border p-4 text-left transition-colors",
              selected ? "border-primary ring-primary/20 ring-3" : "hover:border-foreground/30",
            )}
          >
            <span className="flex items-center gap-2 text-sm font-medium">
              <Icon className="text-muted-foreground size-4" />
              {title}
            </span>
            <span className="text-muted-foreground text-xs leading-relaxed">{text}</span>
          </button>
        );
      })}
    </div>
  );
}

export function NewServicePage({ organizationId }: { organizationId: string }) {
  const { projectId = "" } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const kind: Kind = kinds.find((k) => k.type === params.get("type"))?.type ?? "web";
  const [schedule, setSchedule] = useState("0 3 * * *");
  const web = kind === "web";
  const github = useLoad(() => githubApi.getGitHubStatus(organizationId), [organizationId]);
  const [repository, setRepository] = useState("");
  const [branch, setBranch] = useState("");
  const [env, setEnv] = useState<[string, string][]>([]);
  const create = useRequest(
    (service: NewService) => servicesApi.createService(projectId, service),
    {
      onSuccess: (service) => navigate(`/app/services/${service.id}`),
    },
  );
  const repos = github.data?.connected ? github.data.repositories : [];
  const { reload } = github;
  useEffect(() => {
    window.addEventListener("focus", reload);
    return () => window.removeEventListener("focus", reload);
  }, [reload]);
  const project = useLoad(() => projectsApi.getProject(projectId), [projectId]);
  useCrumbs(project.data ? [{ label: project.data.name, to: `/app/projects/${projectId}` }] : []);

  function pickRepository(fullName: string) {
    setRepository(fullName);
    setBranch(repos.find((r) => r.fullName === fullName)?.defaultBranch ?? "");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    create.send({
      name: String(form.get("name")).trim(),
      type: kind,
      repository,
      branch: branch.trim(),
      sourceDirectory: String(form.get("sourceDirectory")).trim(),
      ...(web && {
        port: Number(form.get("port")),
        healthCheckPath: String(form.get("healthCheckPath")).trim(),
      }),
      ...(kind === "job" && { schedule: schedule.trim() }),
      envVars: Object.fromEntries(env.filter(([key]) => key.trim())),
    });
  }

  return (
    <div className="max-w-3xl space-y-8">
      <div>
        <Link
          to={`/app/projects/${projectId}`}
          className="text-muted-foreground hover:text-foreground text-sm"
        >
          Back to project
        </Link>
        <h1 className="mt-1 text-3xl font-medium tracking-[-0.03em]">Add a service</h1>
        <p className="text-muted-foreground mt-1">
          ForgeOps checks the repository, branch and Dockerfile with GitHub before saving.
        </p>
      </div>

      <KindPicker
        value={kind}
        onChange={(next) => setParams(next === "web" ? {} : { type: next }, { replace: true })}
      />

      {github.data && !github.data.connected && (
        <p className="rounded-lg border px-5 py-4 text-sm">
          Connect GitHub on the{" "}
          <Link to="/app" className="underline underline-offset-4">
            projects page
          </Link>{" "}
          first.
        </p>
      )}

      <form onSubmit={submit} className="divide-y rounded-lg border">
        <div className="space-y-6 p-6">
          <Field
            label="Name"
            hint={`Lowercase letters, numbers and dashes.${web ? " Part of the URL." : ""}`}
          >
            <Input name="name" placeholder="api" className="h-9 font-mono" required />
          </Field>
          <Field
            label="Repository"
            hint={
              github.data?.connected
                ? "Missing one? Add it to the ForgeOps app on GitHub; this list refreshes when you come back."
                : undefined
            }
          >
            <select
              className={select}
              value={repository}
              onChange={(e) => pickRepository(e.target.value)}
              required
            >
              <option value="" disabled>
                {github.data ? "Choose a repository" : "Loading repositories..."}
              </option>
              {repos.map((repo) => (
                <option key={repo.id} value={repo.fullName}>
                  {repo.fullName}
                </option>
              ))}
            </select>
            {github.data?.connected && (
              <a
                href={github.data.manageUrl}
                target="_blank"
                rel="noreferrer"
                className="text-primary mt-2 inline-block text-xs underline-offset-4 hover:underline"
              >
                Manage repositories on GitHub
              </a>
            )}
          </Field>
          <Field label="Branch" hint="Every deploy builds the latest commit on this branch.">
            <Input
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              placeholder="main"
              className="h-9 font-mono"
              required
            />
          </Field>
          <Field
            label="Root directory"
            hint="The folder with your Dockerfile. Leave empty for the repository root."
          >
            <Input
              name="sourceDirectory"
              placeholder="(repository root)"
              className="h-9 font-mono"
            />
          </Field>
          {web && (
            <>
              <Field label="Port" hint="The port your app listens on.">
                <Input
                  name="port"
                  type="number"
                  min={1}
                  max={65535}
                  placeholder="8080"
                  className="h-9 max-w-32 font-mono"
                  required
                />
              </Field>
              <Field
                label="Health check path"
                hint="We call this path on your app before sending it traffic. Leave empty to accept any response."
              >
                <Input
                  name="healthCheckPath"
                  defaultValue="/health/ready"
                  className="h-9 font-mono"
                />
              </Field>
            </>
          )}
          {kind === "job" && (
            <Field
              label="Schedule"
              hint="When the job runs, in UTC. Each run starts your Dockerfile's command and waits for it to exit."
            >
              <SchedulePicker value={schedule} onChange={setSchedule} />
            </Field>
          )}
          {kind === "worker" && (
            <p className="text-muted-foreground rounded-md border border-dashed px-4 py-3 text-xs leading-relaxed">
              No port or health check needed. ForgeOps runs your Dockerfile&apos;s command and
              counts the worker healthy while it keeps running.
            </p>
          )}
        </div>
        <div className="space-y-4 p-6">
          <Field
            label="Environment variables"
            hint="Encrypted when saved. Only names are shown afterwards."
          >
            <div className="space-y-2">
              {env.map(([key, value], index) => (
                <div key={index} className="flex gap-2">
                  <Input
                    value={key}
                    onChange={(e) =>
                      setEnv(env.map((row, i) => (i === index ? [e.target.value, row[1]] : row)))
                    }
                    placeholder="NAME"
                    aria-label="Variable name"
                    className="h-9 font-mono"
                  />
                  <Input
                    value={value}
                    onChange={(e) =>
                      setEnv(env.map((row, i) => (i === index ? [row[0], e.target.value] : row)))
                    }
                    placeholder="value"
                    aria-label="Variable value"
                    type="password"
                    className="h-9 font-mono"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-9"
                    aria-label="Remove variable"
                    onClick={() => setEnv(env.filter((_, i) => i !== index))}
                  >
                    <X />
                  </Button>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 bg-transparent"
                onClick={() => setEnv([...env, ["", ""]])}
              >
                <Plus />
                Add variable
              </Button>
            </div>
          </Field>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3 px-6 py-4">
          {create.error && <p className="text-fail mr-auto text-sm">{create.error}</p>}
          <Button type="submit" className="h-9" disabled={create.isLoading}>
            {create.isLoading && <Loader2 className="animate-spin" />}
            {create.isLoading ? "Checking with GitHub..." : "Save service"}
          </Button>
        </div>
      </form>
    </div>
  );
}
