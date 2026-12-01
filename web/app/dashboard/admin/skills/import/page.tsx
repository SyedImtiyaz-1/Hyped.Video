import { notFound } from "next/navigation";
import { Card } from "@/components/ui/card";
import { PageBody, PageHeader } from "@/components/ui/page";
import { getDb } from "@/lib/db";
import { skillsUser } from "@/lib/skills";
import { ImportSkills } from "../import-skills";

export const metadata = { title: "Import · Skills" };
export const dynamic = "force-dynamic";

/** Import, as its own page in the admin menu (Taibanaz, 1 Dec 2026): pick a skill folder, or runner/skills whole. */
export default async function ImportSkillsPage() {
  const user = await skillsUser();
  if (!user) notFound();
  const empty = (await (await getDb()).skillVersion.count()) === 0;
  return (
    <>
      <PageHeader
        title="Import skills"
        description="Bring skill folders in from your computer. Each becomes a new version, so nothing that's there is replaced."
        actions={<ImportSkills empty after="/dashboard/admin/skills" />}
      />
      <PageBody className="space-y-4">
        <Card className="space-y-3 px-5 py-4 text-sm text-gray-900">
          <p>
            <b className="text-gray-1000">One skill:</b> pick its folder, the one with <code className="font-mono text-[13px]">SKILL.md</code> in it. It becomes the next version of
            that skill, as a draft you can edit and send for review.
          </p>
          <p>
            <b className="text-gray-1000">All of them:</b> pick the repo&apos;s <code className="font-mono text-[13px]">runner/skills</code> folder.
            {empty ? (
              <>
                {" "}
                <code className="font-mono text-[13px]">brag-slim</code> becomes version 1 of every scenario, recorded as live (it&apos;s what production runs today), and
                Hyped&apos;s own skills become version 2.
              </>
            ) : (
              " Each skill in it becomes a new draft version."
            )}
          </p>
          {user.role !== "admin" && <p>Only an admin can record a version as live; yours come in as drafts.</p>}
          <p>Nothing here changes what production runs.</p>
        </Card>
      </PageBody>
    </>
  );
}
