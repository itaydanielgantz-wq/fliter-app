import { Glass } from "@/components/Glass";
import { AppShell } from "@/components/AppShell";
import { requireAppUser } from "@/lib/auth";
import { PROMOTION_WEEKS, type PromotionPost } from "@/lib/promotion/posts";
import { formatIsraelDate } from "@/lib/tenant/format";
import { facebookKey, type Approval } from "@/lib/promotion/schedule";
import { createClient } from "@/lib/supabase/server";
import { ApprovePost } from "./approve-post";
import { CopyPost } from "./copy-post";

export const metadata = { title: "קידום העסק · פליטר" };

type Plan = { key: string; date: string; approval: Approval | null };

/** `plan`: only a Facebook post has one. Muse posts it to the business page; LinkedIn is copied by hand. */
function Post({ network, post, plan }: { network: string; post: PromotionPost; plan?: Plan }) {
  const approval = plan?.approval;
  const title = `${network}: ${post.title}`;
  return (
    <article className="card stack" aria-label={title}>
      <Glass />
      <div className="promo-head">
        <h3 className="card-title">{title}</h3>
        <span className={`status${approval ? " status-closed" : ""}`}>
          {approval?.posted_at
            ? `פורסם ב-${formatIsraelDate(approval.posted_at)}`
            : approval
              ? `מאושר ל-${formatIsraelDate(approval.publish_on)}`
              : "טיוטה"}
        </span>
      </div>
      <p className="promo-text">{post.text}</p>
      <p className="muted" style={{ margin: 0 }}>
        תמונה: {post.image}
        {post.source ? (
          <>
            {" "}
            מקור לבדיקה:{" "}
            <a href={post.source.href} target="_blank" rel="noopener noreferrer">
              {post.source.label}
            </a>
          </>
        ) : null}
      </p>
      <CopyPost text={post.text} title={title} />
      {plan && !approval?.posted_at ? (
        <ApprovePost postKey={plan.key} date={approval?.publish_on ?? plan.date} approved={Boolean(approval)} title={title} />
      ) : null}
    </article>
  );
}

// Promoting the Fliter company itself, not an apartment. Nothing is published from here: an approved Facebook post shows
// on Tal's Muse link on its day, and the rest are copied and put up by hand.
export default async function PromotionPage() {
  const user = await requireAppUser();
  const supabase = await createClient();
  const { data } = await supabase.from("promotion_approvals").select("post_key, publish_on, posted_at");
  const approvals = new Map(((data ?? []) as Approval[]).map((a) => [a.post_key, a]));
  return (
    <AppShell current="/promotion" user={user}>
      <header className="page-header">
        <h1>קידום העסק</h1>
      </header>
      <div className="stack">
        <p className="muted" style={{ margin: 0 }}>
          פוסט אחד בשבוע בכל רשת. פוסט לפייסבוק שאישרתם מופיע ביום שלו בקישור של Muse, לפרסום בעמוד העסקי. בלינקדין מעתיקים
          את הטקסט ומפרסמים מהפרופיל של טל. עד האישור הפוסטים הם טיוטות.
        </p>
        {PROMOTION_WEEKS.map((week) => (
          <section key={week.start} className="stack" aria-labelledby={`week-${week.start}`}>
            <h2 id={`week-${week.start}`} className="promo-week">
              שבוע של <span className="ltr">{formatIsraelDate(week.start)}</span>
            </h2>
            <div className="grid-2">
              <Post network="פייסבוק" post={week.facebook} plan={{ key: facebookKey(week.start), date: week.start, approval: approvals.get(facebookKey(week.start)) ?? null }} />
              <Post network="לינקדין" post={week.linkedin} />
            </div>
          </section>
        ))}
      </div>
    </AppShell>
  );
}
