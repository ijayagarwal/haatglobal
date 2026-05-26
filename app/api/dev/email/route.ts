/**
 * GET /api/dev/email?template=welcome-buyer  — dev-only email preview.
 *
 * Renders a transactional template to HTML so the team can eyeball it in a
 * browser. 404 in production. Not a substitute for real client testing, but a
 * fast inner-loop check. Templates also write to .email-previews/ when sent
 * via the PreviewProvider (no RESEND_API_KEY).
 */

import { render } from "@react-email/render";
import { type NextRequest, NextResponse } from "next/server";
import { WelcomeBuyer } from "@/emails/WelcomeBuyer";
import { WelcomeSeller } from "@/emails/WelcomeSeller";
import { env } from "@/lib/env";

const TEMPLATES: Record<string, () => React.ReactElement> = {
  "welcome-buyer": () => WelcomeBuyer({ name: "Ananya" }),
  "welcome-seller": () => WelcomeSeller({ name: "Rajesh" }),
};

export async function GET(request: NextRequest) {
  if (env.NODE_ENV === "production") {
    return new NextResponse("Not found", { status: 404 });
  }

  const template = request.nextUrl.searchParams.get("template") ?? "welcome-buyer";
  const factory = TEMPLATES[template];
  if (!factory) {
    return NextResponse.json(
      { error: `Unknown template "${template}"`, available: Object.keys(TEMPLATES) },
      { status: 400 },
    );
  }

  const html = await render(factory());
  return new NextResponse(html, {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}
