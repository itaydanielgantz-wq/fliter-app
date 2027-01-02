import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

/** "tal" and "li" have the same rights. The role picks their alerts and their morning screen.
 * An "admin" in app_users has the same rights and sees Li's, the fuller one. */
export type AppRole = "tal" | "li";
export type AppUser = { id: string; name: string; role: AppRole; /** Only an admin deletes an archived apartment for good (the database checks it again). */ isAdmin: boolean };

/**
 * The signed-in app user (Tal or Li). Signed out: redirects to /login.
 * Signed in but not in app_users: redirects to /no-access ("אין לך גישה").
 * Verifies the session with getClaims() (never trusts getSession() on the server).
 */
export const requireAppUser = cache(async (): Promise<AppUser> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) redirect("/login");

  // RLS: app_users is readable only by app users, so a stranger gets no row.
  const { data: row } = await supabase.from("app_users").select("user_id, name, role").eq("user_id", userId).maybeSingle();
  if (!row) redirect("/no-access");
  return { id: row.user_id as string, name: row.name as string, role: row.role === "tal" ? "tal" : "li", isAdmin: row.role === "admin" };
});
