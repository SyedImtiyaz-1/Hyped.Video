import { NextResponse } from "next/server";
import { agentEngines } from "@/lib/agent-run";
import { requireUser } from "@/lib/user";

/** Which models Ask AI's agent may run on here, and the default (OpenAI unless the site says otherwise). */
export async function GET() {
  await requireUser();
  return NextResponse.json(agentEngines());
}
