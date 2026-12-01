import { notFound } from "next/navigation";
import { ButtonLink } from "@/components/ui/button";
import { PageBody, PageHeader } from "@/components/ui/page";
import { skillsUser } from "@/lib/skills";
import { AddSkill } from "./add-skill";

export const metadata = { title: "Add a skill · Skills" };
export const dynamic = "force-dynamic";

/**
 * Add (Taibanaz, 1 Dec 2026): a new skill beside the built-in ones. Name it and say what it's for; it starts as a
 * version 1 draft with a starter SKILL.md, opened in the editor.
 */
export default async function AddSkillPage() {
  if (!(await skillsUser())) notFound();
  return (
    <>
      <PageHeader
        title="Add a skill"
        description="A new kind of video for the agent: name it, say what it's for, then write it in the editor and send it for review."
        actions={
          <ButtonLink href="/admin/skills" size="sm">
            All skills
          </ButtonLink>
        }
      />
      <PageBody>
        <AddSkill />
      </PageBody>
    </>
  );
}
