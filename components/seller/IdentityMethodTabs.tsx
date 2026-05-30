import Link from "next/link";
import { AadhaarForm } from "./AadhaarForm";
import { PanForm } from "./PanForm";

/**
 * <IdentityMethodTabs /> — Aadhaar (default) vs PAN tabs.
 *
 * Tabs are <Link> elements with a search-param target; selection state is in
 * the URL, not React state. Server-rendered; refresh-safe; shareable URLs.
 * The body underneath swaps in the right client form. Spec §10 S-01.
 */

export function IdentityMethodTabs({
  active,
  sellerPhone,
  sellerName,
}: {
  active: "aadhaar" | "pan";
  sellerPhone?: string | null;
  sellerName?: string | null;
}) {
  return (
    <div>
      <div role="tablist" className="border-mist mb-6 flex gap-1 border-b">
        <TabLink href="/seller/signup/identity?method=aadhaar" active={active === "aadhaar"}>
          Aadhaar OTP
        </TabLink>
        <TabLink href="/seller/signup/identity?method=pan" active={active === "pan"}>
          PAN + cheque
        </TabLink>
      </div>

      <div className="rounded-card border-mist bg-paper border p-5 md:p-6">
        {active === "aadhaar" ? (
          <AadhaarForm defaultPhone={sellerPhone} />
        ) : (
          <PanForm defaultName={sellerName} />
        )}
      </div>

      <p className="text-caption text-stone mt-6">
        Either path verifies you. Aadhaar OTP is faster; PAN + cheque is for sellers without Aadhaar
        at hand. You can change your mind any time.
      </p>
    </div>
  );
}

function TabLink({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      role="tab"
      aria-selected={active}
      className={
        active
          ? "border-ink text-ink -mb-px border-b-2 px-4 py-3 text-body font-medium"
          : "text-stone hover:text-ink -mb-px border-b-2 border-transparent px-4 py-3 text-body transition-colors"
      }
    >
      {children}
    </Link>
  );
}
