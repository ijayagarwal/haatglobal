/**
 * <TrustStrip /> — small honest signals row on the public artisan page.
 * Design System v2 §09 B-06.
 *
 * Each stat is wired to a real `sellers` rollup field. We render what's true:
 *   • totalOrders shown only after the seller has at least one
 *   • avgRating shown only after ≥ 5 reviews (P5 wires the count check)
 *   • onTimeDeliveryRate shown when set (P4 will populate)
 *
 * No follower count yet — that surfaces at Phase 5 with social signals.
 */

type Props = {
  totalOrders: number;
  avgRating: number | null;
  onTimeDeliveryRate: number | null;
};

export function TrustStrip({ totalOrders, avgRating, onTimeDeliveryRate }: Props) {
  const items = [
    totalOrders > 0 ? { label: "Orders shipped", value: String(totalOrders) } : null,
    avgRating !== null ? { label: "Average rating", value: `${avgRating.toFixed(1)} ★` } : null,
    onTimeDeliveryRate !== null
      ? {
          label: "On time",
          value: `${Math.round(onTimeDeliveryRate * 100)}%`,
        }
      : null,
  ].filter((x): x is { label: string; value: string } => x !== null);

  if (items.length === 0) {
    return (
      <p className="text-body-sm text-stone italic">
        A new shop — be among the first to order, and yours will be the first kind word here.
      </p>
    );
  }

  return (
    <dl className="text-ink flex flex-wrap items-baseline gap-x-10 gap-y-4">
      {items.map((item) => (
        <div key={item.label}>
          <dt className="text-caption text-stone uppercase tracking-[1.5px]">{item.label}</dt>
          <dd className="font-serif text-[28px] leading-none tracking-[-0.5px]">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
