import type { UserTicketRow } from "@/lib/help/ticket-queries";

/**
 * Customer-facing ticket status. The labels are deliberately not the raw
 * enum: "in_progress" means *we answered and it's with you*, which reads as
 * "Replied" from the customer's side, not "in progress".
 */
export function TicketStatusPill({ status }: { status: UserTicketRow["status"] }) {
  const map: Record<UserTicketRow["status"], { label: string; classes: string }> = {
    open: { label: "With us", classes: "bg-bone text-ink border border-mist" },
    in_progress: { label: "Replied", classes: "bg-sage/10 text-sage border border-sage/30" },
    resolved: { label: "Resolved", classes: "bg-sage/10 text-sage border border-sage/30" },
    closed: { label: "Closed", classes: "bg-mist/40 text-stone" },
  };
  const { label, classes } = map[status];
  return (
    <span className={`text-caption inline-flex items-center rounded-full px-2 py-0.5 ${classes}`}>
      {label}
    </span>
  );
}
