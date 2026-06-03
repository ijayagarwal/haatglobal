import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatCurrency, formatDate } from "@/lib/i18n/format";

/**
 * <RecentOrdersTable /> — the dashboard "Recent orders" section.
 *
 * Renders a clean table of the last N (default 5) orders, or a brand-voice
 * empty state when none. The row shape is the contract the orders table
 * will satisfy when it lands at P3.C056-060. The shape lives here so we
 * don't have to re-touch the dashboard to wire that up.
 */

export type RecentOrderRow = {
  orderNumber: string;
  placedAt: Date;
  buyerName: string;
  buyerCountryCode: string | null;
  itemsCount: number;
  totalInr: number; // paise
  status: "placed" | "packed" | "shipped" | "in_transit" | "delivered" | "cancelled" | "refunded";
};

const STATUS_LABEL: Record<RecentOrderRow["status"], string> = {
  placed: "Placed",
  packed: "Packed",
  shipped: "Shipped",
  in_transit: "In transit",
  delivered: "Delivered",
  cancelled: "Cancelled",
  refunded: "Refunded",
};

export function RecentOrdersTable({ rows }: { rows: RecentOrderRow[] }) {
  if (rows.length === 0) {
    return (
      <Card>
        <EmptyState
          title="Your first order will arrive soon."
          description="In the meantime, make sure your listings are complete and your story is told."
        />
      </Card>
    );
  }

  return (
    <Card>
      <div className="-mx-6 overflow-x-auto">
        <table className="w-full text-start">
          <thead>
            <tr className="text-caption text-stone border-mist border-b">
              <Th>Order</Th>
              <Th>Buyer</Th>
              <Th>Items</Th>
              <Th>Total</Th>
              <Th>Status</Th>
              <Th aria-label="actions" />
            </tr>
          </thead>
          <tbody className="divide-mist divide-y">
            {rows.map((row) => (
              <tr key={row.orderNumber} className="text-body-sm">
                <Td>
                  <p className="text-ink font-mono">#{row.orderNumber}</p>
                  <p className="text-caption text-stone mt-0.5">{formatDate(row.placedAt)}</p>
                </Td>
                <Td>
                  <p className="text-ink">{row.buyerName}</p>
                  {row.buyerCountryCode && (
                    <p className="text-caption text-stone mt-0.5">{row.buyerCountryCode}</p>
                  )}
                </Td>
                <Td className="text-stone">{row.itemsCount}</Td>
                <Td className="text-ink font-mono">
                  {formatCurrency(row.totalInr, "INR", { hideDecimals: true })}
                </Td>
                <Td className="text-stone">{STATUS_LABEL[row.status]}</Td>
                <Td>
                  <Link
                    href={`/seller/orders/${row.orderNumber}`}
                    className="text-ink underline-offset-4 hover:underline"
                  >
                    Open →
                  </Link>
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function Th({
  children,
  ...rest
}: { children?: React.ReactNode } & React.ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th scope="col" className="px-6 py-3 font-medium uppercase tracking-[0.3px]" {...rest}>
      {children}
    </th>
  );
}

function Td({ children, className = "" }: { children?: React.ReactNode; className?: string }) {
  return <td className={`px-6 py-4 align-top ${className}`}>{children}</td>;
}
