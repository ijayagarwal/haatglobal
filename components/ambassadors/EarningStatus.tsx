/** Ambassador earning status, in words an ambassador uses. */
export function EarningStatus({
  status,
}: {
  status: "pending" | "approved" | "paid" | "reversed";
}) {
  const map = {
    pending: { label: "On its way", cls: "text-amber" },
    approved: { label: "Confirmed", cls: "text-sage" },
    paid: { label: "Paid", cls: "text-stone" },
    reversed: { label: "Reversed", cls: "text-brick" },
  } as const;
  const m = map[status];
  return <span className={`text-caption ${m.cls}`}>{m.label}</span>;
}

export function earningKindLabel(kind: "commission" | "resale_margin" | "adjustment"): string {
  return kind === "resale_margin"
    ? "Resale margin"
    : kind === "adjustment"
      ? "Adjustment"
      : "Commission";
}
