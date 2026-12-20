import { NextResponse, type NextRequest } from "next/server";
import { requireAppUser } from "@/lib/auth";
import { hebrewErrorPage } from "@/lib/http/hebrew-page";
import { createClient } from "@/lib/supabase/server";

const SIGNED_URL_SECONDS = 10 * 60;

/**
 * "פתח" on a lease document: redirects to a signed URL from the private bucket that lasts 10 minutes.
 * Optional `?page=N` adds `#page=N`, so the browser's PDF viewer opens on that page (contract Q&A citations).
 * Only Tal and Li: requireAppUser() redirects anyone else, and RLS hides the row from them anyway.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ docId: string }> }) {
  await requireAppUser();
  const { docId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(docId)) return hebrewErrorPage("המסמך לא נמצא", 404);

  const supabase = await createClient();
  const { data: doc } = await supabase.from("lease_documents").select("path").eq("id", docId).maybeSingle();
  if (!doc) return hebrewErrorPage("המסמך לא נמצא", 404);

  const { data: signed } = await supabase.storage.from("private").createSignedUrl(doc.path as string, SIGNED_URL_SECONDS);
  if (!signed?.signedUrl) return hebrewErrorPage("לא הצלחנו לפתוח את המסמך", 502);

  const pageParam = request.nextUrl.searchParams.get("page");
  const page = pageParam && /^\d{1,5}$/.test(pageParam) && Number(pageParam) > 0 ? Number(pageParam) : null;
  const target = page ? `${signed.signedUrl}#page=${page}` : signed.signedUrl;
  return NextResponse.redirect(target, 307);
}
