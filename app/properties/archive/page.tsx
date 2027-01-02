import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { Glass } from "@/components/Glass";
import { requireAppUser } from "@/lib/auth";
import { dayText, instantDayText } from "@/lib/dates";
import { todayInIsrael } from "@/lib/leases/reminders";
import { formatAddress, type AddressParts } from "@/lib/properties/address";
import { keepUntil } from "@/lib/properties/archive";
import { createClient } from "@/lib/supabase/server";
import { DeleteButton, RestoreButton } from "./buttons";

export const metadata = { title: "ארכיון · פליטר" };

type Owner = { name: string };
type Row = AddressParts & { id: string; archived_at: string; owners: Owner | Owner[] | null };

// Apartments whose management ended. They can come back; only the admin can delete one for good.
export default async function ArchivePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireAppUser();
  const { moved, deleted } = await searchParams;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("properties")
    .select("id, address, city, unit, floor, archived_at, owners(name)")
    .not("archived_at", "is", null)
    .order("archived_at", { ascending: false })
    .order("address");
  const rows = (data ?? []) as unknown as Row[];
  const today = todayInIsrael();

  return (
    <AppShell current="/properties" user={user}>
      <header className="page-header">
        <h1>ארכיון</h1>
        <div className="btn-row">
          <Link className="btn btn-secondary" href="/properties">
            <Glass kind="soft" />
            חזרה לדירות
          </Link>
        </div>
      </header>
      <div className="stack">
        {moved ? (
          <p className="notice" role="status">
            {moved === "1" ? "הדירה עברה לארכיון, והקישור לדייר כבר לא פעיל." : "הדירות עברו לארכיון, והקישורים לדיירים כבר לא פעילים."}
          </p>
        ) : null}
        {deleted ? (
          <p className="notice" role="status">
            הדירה וכל הקבצים שלה נמחקו לצמיתות. עותקים מחוץ למערכת, כמו בדרייב או בקובצי ייצוא, צריך למחוק בנפרד.
          </p>
        ) : null}
        <p className="muted" style={{ margin: 0 }}>
          דירות שהניהול שלהן הסתיים. הן לא נספרות בלוח הבקרה ולא מתפרסמות, ואפשר להחזיר אותן בכל זמן. שום דבר לא נמחק לבד.
        </p>
        {error ? (
          <p className="notice notice-error" role="alert">
            לא הצלחנו לטעון את הארכיון. נסו לרענן את הדף.
          </p>
        ) : rows.length === 0 ? (
          <p className="muted">אין דירות בארכיון. מעבירים דירה מכרטיס הדירה, בכפתור &quot;סיום ניהול&quot;.</p>
        ) : (
          <div className="table-wrap">
            <table className="table table-stack">
              <thead>
                <tr>
                  <th scope="col">דירה</th>
                  <th scope="col">בעל הדירה</th>
                  <th scope="col">בארכיון מאז</th>
                  <th scope="col">לשמור עד</th>
                  <th scope="col">פעולות</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const owner = Array.isArray(r.owners) ? r.owners[0] : r.owners;
                  const until = keepUntil(r.archived_at);
                  return (
                    <tr key={r.id}>
                      <td data-label="דירה">
                        <Link href={`/properties/${r.id}`}>{formatAddress(r)}</Link>
                      </td>
                      <td data-label="בעל הדירה">{owner?.name ?? <span className="muted">לא ידוע</span>}</td>
                      <td data-label="בארכיון מאז">
                        <span className="ltr">{instantDayText(r.archived_at)}</span>
                      </td>
                      <td data-label="לשמור עד">
                        {until <= today ? (
                          <span className="status status-attention">עברו 7 שנים</span>
                        ) : (
                          <span className="ltr">{dayText(until)}</span>
                        )}
                      </td>
                      <td data-label="פעולות">
                        <div className="btn-row">
                          <RestoreButton propertyId={r.id} small />
                          {user.isAdmin ? <DeleteButton propertyId={r.id} address={formatAddress(r)} /> : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AppShell>
  );
}
