import { z } from "zod";
import { readDraft } from "@/lib/contracts/drafts-server";
import { createClient } from "@/lib/supabase/server";

// "קורא את החוזים…": the upload page reads its new drafts here, one draft per request and a few at a time.
// (The browser runs Server Actions one after another, so they can't run in parallel; a route handler can.)
// Only Tal and Li; anyone else gets 401 as JSON (no redirect: this is called with fetch).
// One contract per request keeps each request well inside a hosting time limit.
export const maxDuration = 300;

const Id = z.uuid();

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  // Same-origin only: a POST from another site is refused even before the session is looked at.
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return json({ error: "forbidden" }, 403);

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return json({ error: "unauthorized" }, 401);
  const { data: isAppUser } = await supabase.rpc("is_app_user");
  if (isAppUser !== true) return json({ error: "unauthorized" }, 401);

  const id = Id.safeParse((await params).id);
  if (!id.success) return json({ error: "not_found" }, 404);
  // RLS client: contract_drafts and the private bucket are open only to Tal and Li.
  return json({ result: await readDraft(supabase, id.data) });
}
