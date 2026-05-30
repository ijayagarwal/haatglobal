import Link from "next/link";

export const metadata = { title: "Admin" };

export default function AdminHomePage() {
  return (
    <div>
      <h1 className="font-serif text-h1 mb-6">Admin</h1>
      <p className="text-body text-stone mb-8 max-w-prose">
        Ops queues + audit live here. Today the listings review queue is the only operational
        surface — the rest of the admin tools land in Phase 6.
      </p>
      <ul className="flex flex-col gap-3">
        <li>
          <Link
            href="/admin/listings/review"
            className="text-ink text-body underline underline-offset-4"
          >
            Listings — review queue →
          </Link>
        </li>
      </ul>
    </div>
  );
}
