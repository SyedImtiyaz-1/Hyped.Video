"use client";
import { UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { cn } from "@/lib/cn";

type Member = { email: string; role: string; invitedBy: string; since: string };
const ROLES = [
  { id: "contributor", label: "Contributor", about: "Drafts versions and sends them for review" },
  { id: "admin", label: "Admin", about: "Also reviews, imports and manages the team" },
] as const;

/** Invite by email with a role, change a role, or take someone off the team. */
export function TeamManager({ me, members }: { me: string; members: Member[] }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"contributor" | "admin">("contributor");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const call = async (key: string, method: "POST" | "DELETE", body: object, done: string) => {
    setBusy(key);
    setMessage(null);
    const res = await fetch("/api/admin/skills/team", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    setBusy(null);
    if (!res?.ok) {
      const data = (await res?.json().catch(() => null)) as { error?: string } | null;
      setMessage({ tone: "error", text: data?.error ?? "That didn't go through. Try again." });
      return false;
    }
    setMessage({ tone: "ok", text: done });
    router.refresh();
    return true;
  };

  const invite = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = email.trim();
    if (!clean) return;
    const who = role === "admin" ? "an admin" : "a contributor";
    if (await call("invite", "POST", { email: clean, role }, `${clean} can now work on skills as ${who}. They sign in with that email.`)) setEmail("");
  };

  return (
    <Card className="overflow-hidden">
      <CardHeader title="Team" description="They sign in to Hyped with the email you invite; Skills then shows in their sidebar." />
      <form onSubmit={invite} className="flex flex-wrap items-center gap-2 border-b border-gray-alpha-400 px-5 py-3">
        <input
          id="invite-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="name@company.com"
          aria-label="Email to invite"
          className="min-w-[220px] flex-1 rounded-md border border-gray-alpha-400 bg-background-100 px-2.5 py-1.5 text-sm text-gray-1000 outline-none focus:border-gray-alpha-600"
        />
        <div role="radiogroup" aria-label="Role" className="flex rounded-md border border-gray-alpha-400 p-0.5">
          {ROLES.map((r) => (
            <button
              key={r.id}
              type="button"
              role="radio"
              aria-checked={role === r.id}
              title={r.about}
              onClick={() => setRole(r.id)}
              className={cn("rounded px-2.5 py-1 text-sm", role === r.id ? "bg-gray-alpha-200 text-gray-1000" : "text-gray-900 hover:text-gray-1000")}
            >
              {r.label}
            </button>
          ))}
        </div>
        <Button size="sm" variant="primary" type="submit" disabled={busy === "invite" || !email.trim()}>
          <UserPlus className="size-4" />
          {busy === "invite" ? "Inviting…" : "Invite"}
        </Button>
      </form>
      {message && <p className={cn("px-5 pt-3 text-xs", message.tone === "error" ? "text-red-900" : "text-gray-900")}>{message.text}</p>}
      {members.length === 0 ? (
        <p className="px-5 py-4 text-sm text-gray-900">Nobody invited yet.</p>
      ) : (
        <ul className="divide-y divide-gray-alpha-400 text-sm">
          {members.map((m) => {
            const other = m.role === "admin" ? "contributor" : "admin";
            const otherWho = other === "admin" ? "an admin" : "a contributor";
            return (
              <li key={m.email} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3">
                <span className="font-medium text-gray-1000">{m.email}</span>
                <Badge tone={m.role === "admin" ? "purple" : "gray"}>{m.role}</Badge>
                <span className="flex-1 text-xs text-gray-900">
                  Invited by {m.invitedBy} · {new Date(m.since).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                </span>
                {m.email !== me && (
                  <>
                    <Button size="sm" variant="tertiary" disabled={busy === m.email} onClick={() => call(m.email, "POST", { email: m.email, role: other }, `${m.email} is now ${otherWho}.`)}>
                      Make {other}
                    </Button>
                    <Button size="sm" variant="tertiary" disabled={busy === m.email} onClick={() => call(m.email, "DELETE", { email: m.email }, `${m.email} is off the team. Their versions stay.`)}>
                      Remove
                    </Button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
