import { AppShell } from "@/components/AppShell";
import { requireAppUser } from "@/lib/auth";
import { PROMOTION_WEEKS, type PromotionPost } from "@/lib/promotion/posts";
import { formatIsraelDate } from "@/lib/tenant/format";
import { CopyPost } from "./copy-post";

export const metadata = { title: "קידום העסק · פליטר" };

function Post({ network, post }: { network: string; post: PromotionPost }) {
  const title = `${network}: ${post.title}`;
  return (
    <article className="card stack" aria-label={title}>
      <div className="promo-head">
        <h3 className="card-title">{title}</h3>
        <span className="status">טיוטה</span>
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
    </article>
  );
}

// Promoting the Fliter company itself, not an apartment. Nothing is published from here: Tal copies a post and
// puts it up himself.
export default async function PromotionPage() {
  const user = await requireAppUser();
  return (
    <AppShell current="/promotion" user={user}>
      <header className="page-header">
        <h1>קידום העסק</h1>
      </header>
      <div className="stack">
        <p className="muted" style={{ margin: 0 }}>
          פוסט אחד בשבוע בכל רשת. מעתיקים את הטקסט ומפרסמים לבד: בפייסבוק מהעמוד העסקי, בלינקדין מהפרופיל של טל. הפוסטים
          הם טיוטות עד שטל ולי מאשרים את הנוסח.
        </p>
        {PROMOTION_WEEKS.map((week) => (
          <section key={week.start} className="stack" aria-labelledby={`week-${week.start}`}>
            <h2 id={`week-${week.start}`} className="promo-week">
              שבוע של <span className="ltr">{formatIsraelDate(week.start)}</span>
            </h2>
            <div className="grid-2">
              <Post network="פייסבוק" post={week.facebook} />
              <Post network="לינקדין" post={week.linkedin} />
            </div>
          </section>
        ))}
      </div>
    </AppShell>
  );
}
