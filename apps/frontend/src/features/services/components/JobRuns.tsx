import { useEffect, useState } from "react";
import { ChevronRight, Clock, Hand, Loader2, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Service } from "@/features/projects";
import { servicesApi } from "@/features/services/api/services.api";
import type { JobRun } from "@/features/services/types/services.types";
import { useLoad } from "@/hooks/useLoad";
import { useRequest } from "@/hooks/useRequest";
import { duration, timeAgo } from "@/lib/format";
import { describeSchedule } from "@/lib/schedule";
import { cn } from "@/lib/utils";

const statusStyle = {
  queued: ["Queued", "bg-secondary text-muted-foreground"],
  running: ["Running", "bg-heat/10 text-heat"],
  succeeded: ["Succeeded", "bg-ok/10 text-ok"],
  failed: ["Failed", "bg-fail/10 text-fail"],
} as const;

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

function RunRow({ run }: { run: JobRun }) {
  const [open, setOpen] = useState(false);
  const [label, style] = statusStyle[run.status];
  const detail = run.error ?? (run.exitCode !== null ? `Exited with code ${run.exitCode}` : null);
  return (
    <li>
      <button
        type="button"
        disabled={!run.log && !detail}
        onClick={() => setOpen(!open)}
        className="hover:bg-secondary/50 grid w-full grid-cols-[1rem_1fr_auto] items-center gap-3 px-5 py-3 text-left text-sm disabled:cursor-default disabled:hover:bg-transparent sm:grid-cols-[1rem_12rem_1fr_6rem_6rem]"
      >
        <ChevronRight
          className={cn(
            "text-muted-foreground size-4 transition-transform",
            open && "rotate-90",
            !run.log && !detail && "invisible",
          )}
        />
        <span className="flex items-center gap-2">
          {run.trigger === "schedule" ? (
            <Clock className="text-muted-foreground size-3.5" />
          ) : (
            <Hand className="text-muted-foreground size-3.5" />
          )}
          {run.trigger === "schedule" ? "Scheduled" : "Run now"}
        </span>
        <span className="text-muted-foreground hidden sm:block">
          {when(run.trigger === "schedule" ? run.scheduledFor : run.createdAt)}
        </span>
        <span className="text-muted-foreground hidden font-mono text-xs sm:block">
          {duration(run.startedAt, run.finishedAt) ?? "-"}
        </span>
        <span
          className={cn("justify-self-end rounded-full px-2 py-0.5 text-xs font-medium", style)}
        >
          {label}
        </span>
      </button>
      {open && (
        <div className="space-y-2 px-5 pb-4">
          {detail && <p className="text-fail text-sm">{detail}</p>}
          {run.log && (
            <pre className="bg-muted/60 max-h-80 overflow-auto rounded-md p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap">
              {run.log}
            </pre>
          )}
        </div>
      )}
    </li>
  );
}

export function JobRuns({ service, deployed }: { service: Service; deployed: boolean }) {
  const runs = useLoad(() => servicesApi.getJobRuns(service.id), [service.id]);
  const list = runs.data?.runs ?? [];
  const busy = list.some((r) => r.status === "queued" || r.status === "running");
  const runNow = useRequest(() => servicesApi.runJobNow(service.id), { onSuccess: runs.reload });
  const { reload } = runs;

  useEffect(() => {
    const timer = setInterval(reload, busy ? 2000 : 15_000);
    return () => clearInterval(timer);
  }, [busy, reload]);

  return (
    <section className="bg-card overflow-hidden rounded-lg border">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b p-6">
        <dl className="grid grid-cols-2 gap-x-10 gap-y-1 sm:grid-cols-3">
          <dt className="text-muted-foreground text-sm">Schedule</dt>
          <dt className="text-muted-foreground text-sm">Next run</dt>
          <dt className="text-muted-foreground hidden text-sm sm:block">Last run</dt>
          <dd className="text-sm font-medium">{describeSchedule(service.schedule ?? "")}</dd>
          <dd className="text-sm">
            {deployed && runs.data?.nextRunAt ? when(runs.data.nextRunAt) : "After first deploy"}
          </dd>
          <dd className="hidden text-sm sm:block">
            {list[0] ? timeAgo(list[0].createdAt) : "Never"}
          </dd>
        </dl>
        <div className="flex flex-col items-end gap-1">
          <Button
            variant="outline"
            className="h-9 bg-transparent"
            onClick={() => runNow.send()}
            disabled={!deployed || busy || runNow.isLoading}
          >
            {runNow.isLoading || busy ? <Loader2 className="animate-spin" /> : <Play />}
            {busy ? "Running" : "Run now"}
          </Button>
          {runNow.error && <p className="text-fail text-xs">{runNow.error}</p>}
        </div>
      </div>
      <div>
        <h2 className="px-5 pt-4 pb-2 text-sm font-medium">Run history</h2>
        {list.length === 0 ? (
          <p className="text-muted-foreground px-5 pb-6 text-sm">
            {deployed
              ? "No runs yet. The next one starts on schedule, or press Run now."
              : "Deploy this job to start its schedule."}
          </p>
        ) : (
          <ol className="divide-y border-t">
            {list.map((run) => (
              <RunRow key={run.id} run={run} />
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
