import { notFound } from "next/navigation";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { PageBody, PageHeader } from "@/components/ui/page";
import { getDb } from "@/lib/db";
import { adminUser } from "@/lib/skills";
import { adminIds } from "@/lib/user";
import { TeamManager } from "./team-manager";

export const metadata = { title: "Team · Skills" };
export const dynamic = "force-dynamic";

/**
 * The skills team (Taibanaz, 1 Dec 2026): people invited by email as contributors (draft and send versions for review)
 * or admins (also review, import and manage the team). The owners in ADMIN_USER_IDS are admins from the site's settings.
 */
export default async function SkillsTeamPage() {
  const user = await adminUser();
  if (!user) notFound();
  const db = await getDb();
  const [members, owners] = await Promise.all([
    db.skillMember.findMany({ orderBy: [{ role: "asc" }, { email: "asc" }] }),
    db.user.findMany({ where: { id: { in: adminIds() } }, select: { email: true } }),
  ]);

  return (
    <>
      <PageHeader
        title="Skills team"
        description="Invite the people who write skills. Contributors draft versions and send them for review; admins also review them, import and manage this team."
        actions={<ButtonLink href="/dashboard/admin/skills" size="sm">All skills</ButtonLink>}
      />
      <PageBody className="space-y-6">
        <TeamManager
          me={user.email?.toLowerCase() ?? ""}
          members={members.map((m) => ({ email: m.email, role: m.role, invitedBy: m.invitedBy, since: m.createdAt.toISOString() }))}
        />
        <Card className="overflow-hidden">
          <CardHeader title="Owners" description="Admins set in the site's settings (ADMIN_USER_IDS). They're always on the team." />
          <ul className="divide-y divide-gray-alpha-400 text-sm">
            {owners.length ? (
              owners.map((o, i) => (
                <li key={o.email ?? i} className="px-5 py-3 text-gray-1000">
                  {o.email ?? "An owner without an email"}
                </li>
              ))
            ) : (
              <li className="px-5 py-3 text-gray-900">None signed in yet.</li>
            )}
          </ul>
        </Card>
      </PageBody>
    </>
  );
}
