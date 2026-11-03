/**
 * The "back shortly" page served during the maintenance window.
 *
 * Entirely self-contained: inline CSS, system font fallbacks for Fraunces
 * and Inter, no scripts, images or stylesheets, so it makes no requests of
 * its own (the app, the database and the CDN may all be mid-move). The CSP
 * sent with it in response.ts enforces that.
 *
 * Copy lives here, not in lib/i18n/bundles/en.ts: the proxy answers before
 * the app renders and should not bundle the whole dictionary for six lines.
 * It is English-only like the rest of the site; move it to t() when a second
 * locale ships.
 *
 * Brand: bone canvas, ink text, lowercase Fraunces wordmark at weight 300
 * with tight tracking (Design System v2 §04). Secondary text uses ink-soft
 * rather than stone, because stone on bone is 4.2:1, below AA for body text.
 * Calm and plain: no countdown, no spinner. Logical properties only.
 */

export const MAINTENANCE_COPY = {
  title: "haat · Back shortly",
  eyebrow: "Scheduled maintenance",
  heading: "Back shortly.",
  body: "We're making some improvements behind the scenes. Your account, orders and saved pieces are safe.",
  retry: "Check back in about half an hour.",
  contactLead: "Need us sooner? Write to",
  apiMessage: "haat is closed for scheduled maintenance. Try again in about 30 minutes.",
} as const;

const SERIF = 'Fraunces, Georgia, "Times New Roman", ui-serif, serif';
const SANS =
  'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", ui-sans-serif, system-ui, sans-serif';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function maintenancePageHtml(opts: { contactEmail?: string } = {}): string {
  const c = MAINTENANCE_COPY;
  const email = opts.contactEmail?.trim();
  const contact = email
    ? `<p class="contact">${escapeHtml(c.contactLead)} <a href="mailto:${escapeHtml(encodeURI(email))}">${escapeHtml(email)}</a>.</p>`
    : "";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(c.title)}</title>
<style>
:root{color-scheme:light}
*,*::before,*::after{box-sizing:border-box}
html,body{margin:0}
body{min-block-size:100vh;min-block-size:100dvh;display:flex;align-items:center;justify-content:center;padding-block:64px;padding-inline:24px;background:#F5F1EA;color:#14110C;font-family:${SANS};font-size:17px;line-height:1.6;-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
main{max-inline-size:34rem;text-align:center}
.wordmark{display:inline-block;margin-block:0 48px;font-family:${SERIF};font-weight:300;font-size:40px;line-height:1;letter-spacing:-0.04em;color:#14110C}
.eyebrow{margin-block:0 12px;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#2A2620}
h1{margin-block:0 20px;font-family:${SERIF};font-weight:400;font-size:clamp(30px,6vw,44px);line-height:1.15;letter-spacing:-0.01em}
p{margin-block:0 12px;color:#2A2620}
.contact{margin-block-start:32px;font-size:15px}
a{color:#14110C;text-decoration:underline;text-underline-offset:3px}
a:focus-visible{outline:2px solid #14110C;outline-offset:3px}
</style>
</head>
<body>
<main>
<div class="wordmark">haat</div>
<p class="eyebrow">${escapeHtml(c.eyebrow)}</p>
<h1>${escapeHtml(c.heading)}</h1>
<p>${escapeHtml(c.body)}</p>
<p>${escapeHtml(c.retry)}</p>
${contact}
</main>
</body>
</html>
`;
}
