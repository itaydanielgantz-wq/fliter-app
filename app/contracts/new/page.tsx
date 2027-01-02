import Link from "next/link";
import { Glass } from "@/components/Glass";
import { AppShell } from "@/components/AppShell";
import { requireAppUser } from "@/lib/auth";
import { contractApartments } from "@/lib/contracts/apartments-server";
import { createClient } from "@/lib/supabase/server";
import { UploadForm } from "./upload-form";

export const metadata = { title: "חוזה שכירות חדש · פליטר" };
// The files go straight from the browser to storage and each contract is read in its own request
// (app/api/contracts/drafts/[id]/read), so the one Server Action here (createDrafts) only adds rows.
export const maxDuration = 60;

// "חוזה שכירות חדש": upload one or many contracts (PDF, Word or photos), each for its own apartment. Each goes to the review queue.
// The apartment card links here with ?property=<id>, and that apartment is picked already.
export default async function NewContractPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireAppUser();
  const { property } = await searchParams;
  const apartments = await contractApartments(await createClient());
  const picked = apartments?.find((a) => a.id === property)?.id ?? null;
  return (
    <AppShell current="/contracts/new" user={user}>
      <header className="page-header">
        <h1>חוזה שכירות חדש</h1>
        <div className="btn-row">
          <Link className="btn btn-secondary" href="/contracts/queue">
            <Glass kind="soft" />
            חוזים לבדיקה
          </Link>
        </div>
      </header>
      <div className="stack">
        <p className="muted">
          אפשר להעלות חוזה אחד או כמה חוזים יחד: קובץ <bdi dir="ltr">PDF</bdi> או צילום (<bdi dir="ltr">JPEG</bdi> או{" "}
          <bdi dir="ltr">PNG</bdi>). לכל חוזה
          בוחרים את הדירה שלו. אם כבר יש לדירה חוזה, הקובץ נשמר כנספח ומעדכן אותו. המערכת קוראת כל חוזה וממלאת טופס. שום דבר לא נשמר עד שלוחצים &quot;אשר ושמור&quot;.
        </p>
        {apartments ? (
          <UploadForm apartments={apartments} picked={picked} />
        ) : (
          <p className="notice notice-error" role="alert">
            לא הצלחנו לטעון את רשימת הדירות. נסו לרענן את הדף.
          </p>
        )}
      </div>
    </AppShell>
  );
}
