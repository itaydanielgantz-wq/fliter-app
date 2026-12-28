import Link from "next/link";
import { Glass } from "@/components/Glass";
import { AppShell } from "@/components/AppShell";
import { requireAppUser } from "@/lib/auth";
import { formatAddress } from "@/lib/properties/address";
import { isStuckReading } from "@/lib/contracts/drafts";
import { createClient } from "@/lib/supabase/server";
import { ReadButton } from "./read-button";

export const metadata = { title: "חוזים לבדיקה · פליטר" };
// "נסו לקרוא שוב" / "קרא עכשיו" read one contract with Claude in a Server Action on this page.
export const maxDuration = 300;

const DRAFT_STATUS_LABELS = {
  waiting: "ממתין",
  reading: "בקריאה",
  ready: "מוכן לבדיקה",
  failed: "נכשל",
} as const;

type OpenStatus = keyof typeof DRAFT_STATUS_LABELS;

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("he-IL", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Jerusalem" }).format(
    new Date(iso),
  );
}

// The review queue: one row per uploaded contract that is not yet approved or cancelled.
export default async function ContractQueuePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireAppUser();
  const { saved, uploadFailed } = await searchParams;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("contract_drafts")
    .select("id, original_name, status, created_at, read_started_at, new_property, properties(address, unit, floor, city)")
    .in("status", ["waiting", "reading", "ready", "failed"])
    .order("created_at", { ascending: true });
  const drafts = (data ?? []) as unknown as {
    id: string;
    original_name: string;
    status: OpenStatus;
    created_at: string;
    read_started_at: string | null;
    new_property: boolean;
    properties: { address: string; unit: string | null; floor: string | null; city: string } | null;
  }[];

  return (
    <AppShell current="/contracts/new" user={user}>
      <header className="page-header">
        <h1>חוזים לבדיקה</h1>
        <div className="btn-row">
          <Link className="btn btn-secondary" href="/contracts/new">
            <Glass kind="soft" />
            העלאת חוזה שכירות חדש
          </Link>
        </div>
      </header>
      <div className="stack">
        {saved === "1" && (
          <p className="notice" role="status">
            החוזה נשמר בכרטיס הדירה, עם הדיירים והבטוחות.
          </p>
        )}
        {typeof uploadFailed === "string" && (
          <p className="notice notice-error" role="alert">
            חלק מהקבצים לא הועלו ({uploadFailed}). נסו להעלות אותם שוב.
          </p>
        )}
        {error ? (
          <p className="notice notice-error" role="alert">
            לא הצלחנו לטעון את רשימת החוזים. נסו לרענן את הדף.
          </p>
        ) : drafts.length === 0 ? (
          <p className="muted">אין חוזים שמחכים לבדיקה.</p>
        ) : (
          <div className="table-wrap">
            <table className="table table-stack">
              <thead>
                <tr>
                  <th scope="col">קובץ</th>
                  <th scope="col">דירה</th>
                  <th scope="col">הועלה</th>
                  <th scope="col">מצב</th>
                  <th scope="col">פעולות</th>
                </tr>
              </thead>
              <tbody>
                {drafts.map((d) => (
                  <tr key={d.id}>
                    <td data-label="קובץ">{d.original_name}</td>
                    <td data-label="דירה">
                      {d.properties ? (
                        formatAddress(d.properties)
                      ) : d.new_property ? (
                        "דירה חדשה"
                      ) : (
                        <span className="status status-attention">לא נבחרה דירה</span>
                      )}
                    </td>
                    <td data-label="הועלה">
                      <span className="ltr">{formatDate(d.created_at)}</span>
                    </td>
                    <td data-label="מצב">
                      <span className={`status status-draft-${d.status}`}>{DRAFT_STATUS_LABELS[d.status]}</span>
                    </td>
                    <td data-label="פעולות">
                      <div className="btn-row">
                        <Link className="btn btn-primary" href={`/contracts/queue/${d.id}`}>
                          <Glass kind="action" />
                          בדיקה
                        </Link>
                        {d.status === "failed" && (
                          <ReadButton draftId={d.id} label="נסו לקרוא שוב" fileName={d.original_name} />
                        )}
                        {(d.status === "waiting" || isStuckReading(d.status, d.read_started_at)) && (
                          <ReadButton draftId={d.id} label="קרא עכשיו" fileName={d.original_name} />
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AppShell>
  );
}
