import { desc, eq, ilike, or } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { ambassadors, orders, products, sellers, users } from "@/lib/db/schema";
import { formatCurrency, formatDate } from "@/lib/i18n/format";

export const metadata = { title: "Search — Admin", robots: { index: false, follow: false } };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * /admin/search?q= — one box for everything: an order number, a buyer's
 * email, a seller's shop, a product, an ambassador code. An exact order
 * number jumps straight to the order.
 */
export default async function AdminSearchPage({ searchParams }: { searchParams: SearchParams }) {
  await requireAdmin("/admin/search");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  if (!q) {
    return (
      <div>
        <h1 className="font-serif text-h1">Search</h1>
        <p className="text-body-sm text-stone mt-2">
          Use the box at the top: order numbers, emails, phone numbers, shop names, product titles
          or ambassador codes.
        </p>
      </div>
    );
  }

  // Exact order number → straight to it.
  const [exact] = await db
    .select({ orderNumber: orders.orderNumber })
    .from(orders)
    .where(eq(orders.orderNumber, q.toUpperCase()))
    .limit(1);
  if (exact) redirect(`/admin/orders/${exact.orderNumber}`);

  const like = `%${q.replace(/[%_]/g, "")}%`;
  const [orderRows, userRows, sellerRows, productRows, ambassadorRows] = await Promise.all([
    db
      .select({
        orderNumber: orders.orderNumber,
        buyerEmail: orders.buyerEmail,
        status: orders.status,
        totalMinor: orders.totalMinor,
        currency: orders.currency,
        placedAt: orders.placedAt,
      })
      .from(orders)
      .where(or(ilike(orders.orderNumber, like), ilike(orders.buyerEmail, like)))
      .orderBy(desc(orders.placedAt))
      .limit(10),
    db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        type: users.type,
        phone: users.phone,
      })
      .from(users)
      .where(or(ilike(users.email, like), ilike(users.name, like), ilike(users.phone, like)))
      .limit(10),
    db
      .select({
        id: sellers.id,
        businessName: sellers.businessName,
        city: sellers.city,
        tier: sellers.tier,
      })
      .from(sellers)
      .where(or(ilike(sellers.businessName, like), ilike(sellers.city, like)))
      .limit(10),
    db
      .select({
        id: products.id,
        title: products.titleEn,
        slug: products.slug,
        status: products.status,
      })
      .from(products)
      .where(or(ilike(products.titleEn, like), ilike(products.slug, like)))
      .orderBy(desc(products.updatedAt))
      .limit(10),
    db
      .select({
        id: ambassadors.id,
        code: ambassadors.code,
        name: ambassadors.displayName,
        status: ambassadors.status,
      })
      .from(ambassadors)
      .where(or(ilike(ambassadors.code, like), ilike(ambassadors.displayName, like)))
      .limit(10)
      .catch(() => []),
  ]);
  const nothing =
    orderRows.length +
      userRows.length +
      sellerRows.length +
      productRows.length +
      ambassadorRows.length ===
    0;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-serif text-h1">Results for “{q}”</h1>
      {nothing && (
        <Card>
          <p className="text-body-sm text-stone">
            Nothing matches. Try part of an email or a shop name.
          </p>
        </Card>
      )}
      <Group title="Orders" show={orderRows.length > 0}>
        {orderRows.map((o) => (
          <Row key={o.orderNumber} href={`/admin/orders/${o.orderNumber}`}>
            <span className="font-mono">{o.orderNumber}</span>
            <span className="text-stone">
              {o.buyerEmail} · {o.status} ·{" "}
              {formatCurrency(o.totalMinor, o.currency, { fromMinor: true })} ·{" "}
              {formatDate(o.placedAt)}
            </span>
          </Row>
        ))}
      </Group>
      <Group title="People" show={userRows.length > 0}>
        {userRows.map((u) => (
          <Row key={u.id} href={`/admin/users/${u.id}`}>
            <span>{u.name ?? u.email ?? u.id}</span>
            <span className="text-stone">
              {u.email} {u.phone ? `· ${u.phone}` : ""} · {u.type}
            </span>
          </Row>
        ))}
      </Group>
      <Group title="Sellers" show={sellerRows.length > 0}>
        {sellerRows.map((s) => (
          <Row key={s.id} href={`/admin/sellers/${s.id}`}>
            <span>{s.businessName ?? "Unnamed shop"}</span>
            <span className="text-stone">
              {s.city ?? "—"} · {s.tier}
            </span>
          </Row>
        ))}
      </Group>
      <Group title="Products" show={productRows.length > 0}>
        {productRows.map((p) => (
          <Row key={p.id} href={`/admin/products?q=${encodeURIComponent(p.slug ?? p.title)}`}>
            <span>{p.title}</span>
            <span className="text-stone">{p.status}</span>
          </Row>
        ))}
      </Group>
      <Group title="Ambassadors" show={ambassadorRows.length > 0}>
        {ambassadorRows.map((a) => (
          <Row key={a.id} href={`/admin/ambassadors/${a.id}`}>
            <span>{a.name}</span>
            <span className="text-stone font-mono">
              {a.code} · {a.status}
            </span>
          </Row>
        ))}
      </Group>
    </div>
  );
}

function Group({
  title,
  show,
  children,
}: {
  title: string;
  show: boolean;
  children: React.ReactNode;
}) {
  if (!show) return null;
  return (
    <section>
      <h2 className="text-label text-stone mb-2 uppercase tracking-[1.5px]">{title}</h2>
      <Card inset="none">
        <ul className="divide-mist divide-y">{children}</ul>
      </Card>
    </section>
  );
}

function Row({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <li>
      <Link
        href={href}
        className="hover:bg-bone/40 flex flex-col gap-0.5 p-3 text-body-sm md:flex-row md:justify-between"
      >
        {children}
      </Link>
    </li>
  );
}
