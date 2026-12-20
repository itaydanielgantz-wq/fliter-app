import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { ContractFieldsSchema, type ContractFields } from "@/lib/ai/schemas";
import { requireAppUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ReviewForm } from "./review-form";

export const metadata = { title: "בדיקת חוזה · פליטר" };

const SIGNED_URL_SECONDS = 10 * 60;

// Review form for one uploaded contract. Nothing is saved until "אשר ושמור"; leaving the page saves nothing.
export default async function ReviewContractPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireAppUser();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const supabase = await createClient();
  const { data: draft } = await supabase
    .from("contract_drafts")
    .select("id, path, original_name, status, extracted")
    .eq("id", id)
    .maybeSingle();
  if (!draft || draft.status === "approved" || draft.status === "cancelled") notFound();

  // The contract lives in the private bucket: open it only through a signed URL that lasts 10 minutes.
  const { data: signed } = await supabase.storage.from("private").createSignedUrl(draft.path as string, SIGNED_URL_SECONDS);

  const checked = draft.extracted ? ContractFieldsSchema.safeParse(draft.extracted) : null;
  const extracted: ContractFields | null = checked?.success ? checked.data : null;

  return (
    <AppShell current="/contracts/new" user={user}>
      <header className="page-header">
        <h1>בדיקת חוזה</h1>
        <div className="btn-row">
          {signed?.signedUrl && (
            <a className="btn btn-secondary" href={signed.signedUrl} target="_blank" rel="noopener noreferrer">
              צפייה בקובץ
            </a>
          )}
          <Link className="btn btn-secondary" href="/contracts/queue">
            חזרה לרשימה
          </Link>
        </div>
      </header>
      <div className="stack">
        <p className="muted">
          קובץ: <span>{draft.original_name as string}</span>
        </p>
        {!extracted && (draft.status === "waiting" || draft.status === "reading") && (
          <p className="notice notice-warning" role="status">
            החוזה עוד לא נקרא. אפשר לחזור לרשימה וללחוץ &quot;קרא עכשיו&quot;, או למלא ידנית.
          </p>
        )}
        {!extracted && draft.status !== "waiting" && draft.status !== "reading" && (
          <p className="notice notice-error" role="alert">
            לא הצלחתי לקרוא, מלאו ידנית
          </p>
        )}
        {extracted && !extracted.isLease && (
          <p className="notice notice-warning" role="alert">
            זה לא נראה כמו חוזה שכירות
          </p>
        )}
        <ReviewForm draftId={draft.id as string} extracted={extracted} />
      </div>
    </AppShell>
  );
}
