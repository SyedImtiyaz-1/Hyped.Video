// Cloudflare's builds of hyped-web and hyped-render (Workers Builds, on every merge to main) report what happened as
// events on the `hyped-builds` queue (an event subscription per Worker). A failed or canceled build emails ALERT_EMAIL,
// so a broken merge is seen the same day (Taibanaz, 8 Dec 2026). Nothing is deployed when a build fails: the live
// version stays as it was.

type BuildEvent = {
  type?: string;
  source?: { workerName?: string };
  payload?: {
    buildUuid?: string;
    status?: string;
    createdAt?: string;
    stoppedAt?: string | null;
    buildTriggerMetadata?: { branch?: string; commitHash?: string; commitMessage?: string; author?: string };
  };
  metadata?: { accountId?: string };
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

export async function handleBuildEvents(batch: MessageBatch<unknown>, env: Env): Promise<void> {
  for (const msg of batch.messages) {
    const event = (msg.body ?? {}) as BuildEvent;
    const outcome = event.type?.split(".").pop(); // cf.workersBuilds.worker.build.failed → failed
    if (outcome === "failed" || outcome === "canceled") {
      try {
        await sendBuildAlert(env, event, outcome);
      } catch (err) {
        console.error(`build alert not sent: ${String(err).slice(0, 300)}`);
        msg.retry();
        continue;
      }
    }
    msg.ack(); // started and succeeded need nobody
  }
}

async function sendBuildAlert(env: Env, event: BuildEvent, outcome: "failed" | "canceled") {
  const worker = event.source?.workerName ?? "a Worker";
  const p = event.payload ?? {};
  const git = p.buildTriggerMetadata ?? {};
  const commit = (git.commitHash ?? "").slice(0, 7) || "unknown commit";
  const logs = event.metadata?.accountId && event.source?.workerName && p.buildUuid
    ? `https://dash.cloudflare.com/${event.metadata.accountId}/workers/services/view/${event.source.workerName}/production/builds/${p.buildUuid}`
    : null;
  const text = [
    `Cloudflare's build of ${worker} ${outcome === "failed" ? "failed" : "was canceled"}: ${commit} on ${git.branch ?? "?"}${git.commitMessage ? `, "${git.commitMessage.split("\n")[0].slice(0, 120)}"` : ""}${git.author ? ` by ${git.author}` : ""}.`,
    "Nothing was deployed: hyped.video keeps the version it had.",
    "",
    logs ? `Build logs: ${logs}` : "Build logs: Cloudflare → Workers & Pages → the Worker → Deployments.",
    `Started ${p.createdAt ?? "?"}, stopped ${p.stoppedAt ?? "?"}.`,
    "",
    "Fix it on a branch and merge again; docs/DEPLOY.md has the rules.",
  ].join("\n");
  await env.EMAIL.send({
    to: env.ALERT_EMAIL,
    from: { email: env.EMAIL_FROM, name: `${env.BRAND_NAME} alerts` },
    subject: `${env.BRAND_NAME}: ${worker} build ${outcome} (${commit})`,
    text,
    html: `<pre style="font:13px/1.5 ui-monospace,Menlo,monospace;white-space:pre-wrap">${esc(text)}</pre>`,
  });
}
