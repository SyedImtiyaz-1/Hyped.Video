import { Plus, Upload } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { SkillLint } from "@launchreel/core/skills";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { PageBody, PageHeader } from "@/components/ui/page";
import { getDb } from "@/lib/db";
import { allSkills, skillsUser } from "@/lib/skills";
import { isAdmin } from "@/lib/user";
import { LiveVersion } from "../live-version";
import { kb, STATUS_TONE, statusLabel } from "./status";

export const metadata = { title: "Skills" };
export const dynamic = "force-dynamic";

/** The skills pipeline's home (docs/SKILLS_PIPELINE.md): every skill with its live version and the newest one. */
export default async function SkillsPage() {
  const user = await skillsUser();
  if (!user) notFound();
  const db = await getDb();
  const [versions, live, skills] = await Promise.all([
    db.skillVersion.findMany({ orderBy: { version: "desc" }, select: { id: true, skillId: true, version: true, folder: true, status: true, lint: true, bytes: true, updatedAt: true, authorId: true, authorName: true, note: true, reviewNote: true, reviewedBy: true, submittedAt: true } }),
    db.skillLive.findMany(),
    allSkills(),
  ]);
  const empty = versions.length === 0;
  const admin = user.role === "admin";
  // What needs someone: versions waiting for review (an admin reviews others'; a contributor sees their own), and a
  // contributor's drafts sent back with changes to make.
  const waiting = versions.filter((v) => v.status === "review" && (admin || v.authorId === user.id));
  const sentBack = versions.filter((v) => v.status === "draft" && v.reviewNote && v.authorId === user.id);
  const slotName = (id: string) => skills.find((s) => s.id === id)?.name ?? id;

  return (
    <>
      <PageHeader
        title="Skills"
        description="The instructions the video agent follows, one skill per kind of video. Write a version, test it, compare it with the live one, then publish."
        actions={
          // Import and Add, each opening its page (Taibanaz, 1 Dec 2026).
          <>
            <ButtonLink href="/admin/skills/import" size="sm" variant={empty ? "primary" : "secondary"}>
              <Upload className="size-4" />
              Import
            </ButtonLink>
            {!empty && (
              <ButtonLink href="/admin/skills/new" size="sm" variant="primary">
                <Plus className="size-4" />
                Add
              </ButtonLink>
            )}
          </>
        }
      />
      <PageBody className="space-y-6">
        {/* What hyped.video runs, for the site's admins (Taibanaz, 8 Dec 2026): is a merged fix live yet? */}
        {isAdmin(user.id) && <LiveVersion />}
        {(waiting.length > 0 || sentBack.length > 0) && (
          <Card className="overflow-hidden">
            <CardHeader
              title={admin ? "Waiting for review" : "Your versions in review"}
              description={admin ? "Open one to approve it or ask for changes. Nobody reviews their own version." : "An admin reviews each one. Drafts sent back show what to change."}
            />
            <ul className="divide-y divide-gray-alpha-400 text-sm">
              {[...sentBack, ...waiting].map((v) => (
                <li key={v.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3">
                  <Link href={`/admin/skills/${v.skillId}/v/${v.version}`} className="font-medium text-gray-1000 hover:underline">
                    {slotName(v.skillId)} v{v.version}
                  </Link>
                  <Badge tone={v.status === "review" ? STATUS_TONE.review : "red"}>{v.status === "review" ? statusLabel(v.status) : "changes asked"}</Badge>
                  <span className="text-gray-900">by {v.authorName ?? "someone"}</span>
                  <span className="min-w-0 flex-1 truncate text-gray-900">{v.status === "review" ? (v.note ?? "") : `${v.reviewedBy ?? "An admin"}: ${v.reviewNote}`}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}
        {empty && (
          <Card className="px-5 py-4 text-sm text-gray-900">
            No versions yet. Open <b className="text-gray-1000">Import</b> and pick the repo&apos;s <code className="font-mono text-[13px]">runner/skills</code> folder:
            <code className="font-mono text-[13px]"> brag-slim</code> becomes version 1 of every scenario, recorded as live (it&apos;s what production runs today), and
            Hyped&apos;s own skills become version 2.
          </Card>
        )}
        <Card className="overflow-hidden">
          <CardHeader title="Every skill" description="Scenarios pick the story; the core and the review are read by all of them." />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-alpha-400 text-left text-xs text-gray-900">
                  <th className="px-5 py-2.5 font-medium">Skill</th>
                  <th className="px-5 py-2.5 font-medium">Live</th>
                  <th className="px-5 py-2.5 font-medium">Newest</th>
                  <th className="px-5 py-2.5 font-medium">Check</th>
                  <th className="px-5 py-2.5 text-right font-medium">Versions</th>
                </tr>
              </thead>
              <tbody>
                {skills.map((slot) => {
                  const mine = versions.filter((v) => v.skillId === slot.id);
                  const pointer = live.find((l) => l.skillId === slot.id);
                  const liveVersion = mine.find((v) => v.id === pointer?.liveVersionId);
                  const newest = mine[0];
                  const lint = newest?.lint as SkillLint | undefined;
                  return (
                    <tr key={slot.id} className="border-b border-gray-alpha-400 last:border-0 hover:bg-gray-alpha-100">
                      <td className="px-5 py-3">
                        <Link href={`/admin/skills/${slot.id}`} className="font-medium text-gray-1000 hover:underline">
                          {slot.name}
                        </Link>
                        {slot.kind === "shared" && <span className="ml-2 text-xs text-gray-900">shared</span>}
                        {slot.added && <span className="ml-2 text-xs text-gray-900">added by {slot.addedBy}</span>}
                        <div className="text-xs text-gray-900">{slot.about}</div>
                      </td>
                      <td className="px-5 py-3 whitespace-nowrap">
                        {liveVersion ? (
                          <span>
                            v{liveVersion.version} <span className="font-mono text-xs text-gray-900">{liveVersion.folder}</span>
                          </span>
                        ) : (
                          <span className="text-gray-900">—</span>
                        )}
                      </td>
                      <td className="px-5 py-3 whitespace-nowrap">
                        {newest ? (
                          <span className="inline-flex items-center gap-2">
                            v{newest.version}
                            <Badge tone={STATUS_TONE[newest.status] ?? "gray"}>{statusLabel(newest.status)}</Badge>
                            <span className="font-mono text-xs text-gray-900">{newest.folder}</span>
                          </span>
                        ) : (
                          <span className="text-gray-900">No versions</span>
                        )}
                      </td>
                      <td className="px-5 py-3 whitespace-nowrap text-xs">
                        {lint ? (
                          <span className={lint.ok ? "text-gray-900" : "text-red-900"}>
                            {lint.ok ? "Passes" : `${lint.errors.length} to fix`}
                            {lint.warnings.length > 0 && ` · ${lint.warnings.length} to look at`} · {kb(newest.bytes)}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-5 py-3 text-right tabular-nums">{mine.length}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
        <p className="text-xs text-gray-900">
          {admin
            ? "Contributors draft and send versions for review; admins approve them or ask for changes. Testing, scores, compare and publish come next (docs/SKILLS_PIPELINE.md). Nothing here changes what production runs yet."
            : "Start a draft from any version, change it, and send it for review when its check passes. An admin approves it or asks for changes. Nothing here changes what production runs yet."}
        </p>
      </PageBody>
    </>
  );
}
