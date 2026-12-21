/** Escapes text for HTML. */
function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/**
 * A tiny Hebrew right-to-left HTML page for route-handler errors a person sees in the browser (a link opened in a
 * new tab, a download), instead of a bare left-to-right text line. Self-contained: no app CSS reaches it.
 */
export function hebrewErrorPage(message: string, status: number): Response {
  const text = escapeHtml(message);
  const html = `<!doctype html>
<html lang="he" dir="rtl">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${text} · פליטר</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#E8EAED;color:#141414;font:18px/1.6 "Open Sans Hebrew","Open Sans",Heebo,"Arial Hebrew","Noto Sans Hebrew",Arial,sans-serif}main{background:#fff;border:1px solid #E1E3E7;border-radius:20px;padding:32px;max-width:420px;margin:16px;text-align:start}a{color:#111111;font-weight:700}</style>
</head>
<body><main><h1 style="font-size:28px;margin:0 0 12px">${text}</h1><p style="margin:0"><a href="/">חזרה לדף הבית</a></p></main></body>
</html>`;
  return new Response(html, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

/** True for a normal browser page navigation (Accept asks for HTML), false for fetch() and download managers. */
export function wantsHtml(request: Request): boolean {
  return (request.headers.get("accept") ?? "").includes("text/html");
}
