import { useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { Link } from "react-router";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { authApi, useSession } from "@/features/auth";
import { useRequest } from "@/hooks/useRequest";
import { cn } from "@/lib/utils";

type Screen = { src: string; alt: string; width: number; height: number };

const screens = {
  deploy: {
    src: "/screens/deploy.webp",
    alt: "A ForgeOps deploy page: seven steps from finding the commit to going live, each with its own timing, and Build, Rollout and Health all passed",
    width: 1920,
    height: 1147,
  },
  types: {
    src: "/screens/service-types.webp",
    alt: "The Add a service page with three choices: web service, background worker and scheduled job",
    width: 1600,
    height: 596,
  },
  services: {
    src: "/screens/services.webp",
    alt: "A project with a live web service, a background worker and a scheduled job",
    width: 1600,
    height: 487,
  },
  autoDeploy: {
    src: "/screens/auto-deploy.webp",
    alt: "Service settings with the Auto-deploy on push switch turned on",
    width: 1600,
    height: 437,
  },
  jobs: {
    src: "/screens/job-runs.webp",
    alt: "A scheduled job with its schedule, next run, a Run now button and a run history with one failed run",
    width: 1600,
    height: 698,
  },
} satisfies Record<string, Screen>;

const tour: { title: string; text: string; screen: Screen }[] = [
  {
    title: "Pick what to run",
    text: "Point a service at a repo, a branch and a folder with a Dockerfile. Choose a web service for anything with a URL, a worker for a queue consumer, or a job for a cron task.",
    screen: screens.types,
  },
  {
    title: "Keep a whole app in one project",
    text: "The API, the worker that sends its emails and the nightly cleanup live side by side, each with its own deploys, logs and status.",
    screen: screens.services,
  },
  {
    title: "Deploy on every push",
    text: "Turn it on per service. GitHub signs each push, ForgeOps checks the signature, ignores retried deliveries and deploys the exact commit that was pushed.",
    screen: screens.autoDeploy,
  },
  {
    title: "Run jobs on a schedule",
    text: "Each run starts the live image, waits for it to exit and keeps the exit code and output. A slot runs once, even with two workers.",
    screen: screens.jobs,
  },
];

const failures: [string, string][] = [
  [
    "Before traffic",
    "A new version has to answer its health check before it gets a single request. If it does not, it is removed and the old one keeps serving.",
  ],
  [
    "After going live",
    "ForgeOps keeps checking for five minutes. Three failures in a row, or a crash, and it rolls back to the last image that worked.",
  ],
  [
    "When something breaks",
    "You get an email or a Slack message naming the step that failed, with the app's own log attached.",
  ],
];

function Cta({
  to,
  children,
  variant = "solid",
}: {
  to: string;
  children: ReactNode;
  variant?: "solid" | "outline";
}) {
  return (
    <Link
      to={to}
      className={cn(
        "inline-flex h-11 items-center justify-center gap-2 rounded-md px-5 font-medium transition-colors",
        variant === "solid" && "bg-primary hover:bg-primary/90 text-white",
        variant === "outline" && "hover:bg-secondary border",
      )}
    >
      {children}
    </Link>
  );
}

function Shot({
  screen,
  className,
  eager,
}: {
  screen: Screen;
  className?: string;
  eager?: boolean;
}) {
  return (
    <img
      src={screen.src}
      alt={screen.alt}
      width={screen.width}
      height={screen.height}
      loading={eager ? "eager" : "lazy"}
      className={cn("bg-card w-full rounded-lg border shadow-2xl shadow-black/40", className)}
    />
  );
}

function Tour() {
  const [open, setOpen] = useState(0);
  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,22rem)_1fr] lg:gap-14">
      <ol className="divide-y border-y">
        {tour.map((item, index) => {
          const active = open === index;
          return (
            <li key={item.title}>
              <button
                type="button"
                aria-expanded={active}
                onClick={() => setOpen(index)}
                className="flex w-full items-baseline justify-between gap-4 py-4 text-left"
              >
                <span className={cn("text-lg", active ? "font-medium" : "text-muted-foreground")}>
                  {item.title}
                </span>
                <span className="text-muted-foreground font-mono text-xs">
                  {String(index + 1).padStart(2, "0")}
                </span>
              </button>
              {active && (
                <div className="pb-5">
                  <p className="text-muted-foreground leading-relaxed">{item.text}</p>
                  <Shot screen={item.screen} className="mt-5 lg:hidden" />
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <div className="hidden items-start lg:flex">
        <Shot screen={tour[open]!.screen} />
      </div>
    </div>
  );
}

export function LandingPage() {
  const signedIn = useSession((s) => s.session.status === "signed-in");
  const clear = useSession((s) => s.clear);
  const logout = useRequest(authApi.logout, { onSuccess: clear });
  const start = signedIn ? "/app" : "/signup";

  return (
    <div className="bg-background text-foreground min-h-screen overflow-x-hidden">
      <header className="mx-auto flex h-20 max-w-[1200px] items-center justify-between px-5 sm:px-8">
        <div className="flex items-center gap-10">
          <Logo className="text-xl" />
          <nav className="text-muted-foreground hidden items-center gap-7 text-[0.95rem] md:flex">
            <a href="#how" className="hover:text-foreground">
              How it works
            </a>
            <a href="#failures" className="hover:text-foreground">
              When it breaks
            </a>
          </nav>
        </div>
        <div className="flex items-center gap-4">
          <ThemeToggle />
          {signedIn ? (
            <button
              type="button"
              onClick={() => logout.send()}
              disabled={logout.isLoading}
              className="text-muted-foreground hover:text-foreground text-[0.95rem]"
            >
              Log out
            </button>
          ) : (
            <Link
              to="/login"
              className="text-muted-foreground hover:text-foreground hidden text-[0.95rem] sm:block"
            >
              Log in
            </Link>
          )}
          <Link
            to={start}
            className="bg-primary hover:bg-primary/90 inline-flex h-10 items-center rounded-md px-4 text-[0.95rem] font-medium text-white"
          >
            {signedIn ? "Dashboard" : "Get started"}
          </Link>
        </div>
      </header>

      <section className="mx-auto max-w-[1200px] px-5 pt-14 sm:px-8 sm:pt-24">
        <h1 className="max-w-4xl text-[2.9rem] leading-[1.02] font-medium tracking-[-0.045em] sm:text-[5rem]">
          Every push becomes
          <br />a live URL
        </h1>
        <p className="text-muted-foreground mt-7 max-w-xl text-xl leading-relaxed">
          Connect a GitHub repo with a Dockerfile. ForgeOps builds it, runs it, checks it is healthy
          and only then sends it traffic. When a step breaks, it tells you which one.
        </p>
        <div className="mt-10 flex flex-col gap-3 sm:flex-row">
          <Cta to={start}>
            {signedIn ? "Open dashboard" : "Start for free"}
            <ChevronRight className="size-4" />
          </Cta>
          <Cta to="https://github.com/demilade111/forgeops" variant="outline">
            Read the code
          </Cta>
        </div>
        <figure className="mt-16 sm:mt-20">
          <Shot screen={screens.deploy} eager />
          <figcaption className="text-muted-foreground mt-4 font-mono text-xs">
            A real deploy of forgeops-sample-api: 54.1s from commit to live.
          </figcaption>
        </figure>
      </section>

      <section id="how" className="mx-auto max-w-[1200px] scroll-mt-8 px-5 py-28 sm:px-8">
        <h2 className="max-w-3xl text-4xl leading-[1.05] font-medium tracking-[-0.045em] sm:text-6xl">
          Web services, workers and jobs, from one repo.
        </h2>
        <div className="mt-14">
          <Tour />
        </div>
      </section>

      <section id="failures" className="border-y">
        <div className="mx-auto grid max-w-[1200px] gap-12 px-5 py-24 sm:px-8 lg:grid-cols-[1fr_2fr]">
          <h2 className="text-4xl leading-[1.05] font-medium tracking-[-0.045em] sm:text-5xl">
            Built for the deploy that goes wrong.
          </h2>
          <dl className="divide-y">
            {failures.map(([title, text]) => (
              <div key={title} className="grid gap-2 py-6 first:pt-0 sm:grid-cols-[12rem_1fr]">
                <dt className="font-medium">{title}</dt>
                <dd className="text-muted-foreground leading-relaxed">{text}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="mx-auto max-w-[1200px] px-5 py-24 sm:px-8">
        <div className="flex flex-col items-start justify-between gap-8 sm:flex-row sm:items-end">
          <h2 className="text-4xl leading-[1.05] font-medium tracking-[-0.045em] sm:text-5xl">
            Bring a repo.
            <br />
            Leave with a URL.
          </h2>
          <Cta to={start}>
            {signedIn ? "Open dashboard" : "Deploy your app"}
            <ChevronRight className="size-4" />
          </Cta>
        </div>
      </section>

      <footer className="text-muted-foreground mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-6 border-t px-5 py-10 text-sm sm:px-8">
        <Logo className="text-foreground text-lg" />
        <nav className="flex gap-6">
          <a href="#how" className="hover:text-foreground">
            How it works
          </a>
          <Link to="/login" className="hover:text-foreground">
            Log in
          </Link>
          <a href="https://github.com/demilade111/forgeops" className="hover:text-foreground">
            GitHub
          </a>
        </nav>
      </footer>
    </div>
  );
}
