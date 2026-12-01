"use client";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/input";
import { cn } from "@/lib/cn";

const FIELD = "w-full rounded-md border border-gray-alpha-400 bg-background-100 px-3 text-sm text-gray-1000 outline-none focus:border-gray-alpha-600";
// The same rule as the server's (lib/skills.ts, skillIdFor), to show the folder as they type.
const idFor = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30)
    .replace(/-+$/, "");

/** Name and purpose of a new skill; on Add, the editor opens on its version 1 draft. */
export function AddSkill() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = idFor(name);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await fetch("/api/admin/skills", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, about }) }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { skillId?: string; version?: number; error?: string } | null;
    if (!res?.ok || !body?.skillId) {
      setBusy(false);
      setError(body?.error ?? "Couldn't add the skill. Try again.");
      return;
    }
    router.push(`/admin/skills/${body.skillId}/v/${body.version}`);
  };

  return (
    <form onSubmit={add} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <Card className="space-y-5 p-5">
        <div>
          <Label htmlFor="skill-name">Name</Label>
          <input id="skill-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="e.g. Podcast clips" className={cn(FIELD, "h-10")} />
          {id && <p className="mt-1.5 font-mono text-xs text-gray-900">Folder: hyped-{id}</p>}
        </div>
        <div>
          <Label htmlFor="skill-about">What is it for?</Label>
          <textarea
            id="skill-about"
            value={about}
            onChange={(e) => setAbout(e.target.value)}
            maxLength={300}
            rows={3}
            placeholder="e.g. Turns a long podcast episode into three 30-second vertical clips with captions and a hook."
            className={cn(FIELD, "resize-none py-2")}
          />
          <p className="mt-1.5 text-xs text-gray-900">This becomes the skill&apos;s description, which is how the agent picks it. One or two sentences.</p>
        </div>
        {error && <p className="text-sm text-red-900">{error}</p>}
        <Button type="submit" variant="primary" disabled={busy || name.trim().length < 2 || about.trim().length < 10}>
          <Plus className="size-4" />
          {busy ? "Adding…" : "Add skill"}
        </Button>
      </Card>
      <Card className="space-y-3 self-start p-5 text-sm text-gray-900">
        <p className="font-medium text-gray-1000">What happens next</p>
        <ol className="list-decimal space-y-1.5 pl-4">
          <li>The skill starts as version 1, a draft with a starter SKILL.md.</li>
          <li>Write it in the editor: when to use it, the story, the look. Add files if it needs them.</li>
          <li>Send it for review. An admin other than you approves it.</li>
        </ol>
        <p>The video agent starts using a new skill once it's tested and published, the pipeline's next steps.</p>
      </Card>
    </form>
  );
}
