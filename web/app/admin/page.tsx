import { redirect } from "next/navigation";

/** The admin area opens on Skills (Taibanaz, 1 Dec 2026); the unit economics are at /admin/economics. */
export default function AdminHome() {
  redirect("/admin/skills");
}
