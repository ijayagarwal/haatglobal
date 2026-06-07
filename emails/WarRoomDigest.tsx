import { Heading, Section, Text } from "@react-email/components";
import { EmailLayout, emailStyles } from "./components/EmailLayout";

export type WarRoomDigestProps = {
  date: string;
  metrics: Array<{ label: string; value: number; caption?: string }>;
  queues: Array<{ label: string; value: number }>;
  disabledFlags: Array<{ key: string; description: string }>;
  dashboardUrl: string;
};

/**
 * Daily war-room digest — Plan P6.C072.
 *
 * Sent at 8am IST by the cron at
 * /api/v1/cron/war-room-email. Single line per number, no
 * cheerleading copy, no charts. The brand voice: read it in
 * thirty seconds, act on what's stuck.
 */
export function WarRoomDigest({
  date,
  metrics,
  queues,
  disabledFlags,
  dashboardUrl,
}: WarRoomDigestProps) {
  return (
    <EmailLayout preview={`haat war-room digest — ${date}`}>
      <Heading
        as="h1"
        style={{
          fontFamily: "Georgia, serif",
          fontSize: "22px",
          fontWeight: 400,
          color: emailStyles.INK,
          margin: "16px 0 4px",
        }}
      >
        Yesterday on haat
      </Heading>
      <Text style={{ fontSize: "13px", color: emailStyles.STONE, margin: "0 0 16px" }}>
        {date} · UTC day
      </Text>

      <Section style={{ marginBottom: "20px" }}>
        {metrics.map((m) => (
          <Text key={m.label} style={{ fontSize: "15px", color: emailStyles.INK, margin: "6px 0" }}>
            <strong>{m.label}</strong> · {formatValue(m.value)}
            {m.caption && <span style={{ color: emailStyles.STONE }}> ({m.caption})</span>}
          </Text>
        ))}
      </Section>

      <Section style={{ marginBottom: "20px" }}>
        <Text style={{ fontSize: "13px", color: emailStyles.STONE, margin: "0 0 6px" }}>
          What's stuck
        </Text>
        {queues.map((q) => (
          <Text key={q.label} style={{ fontSize: "15px", color: emailStyles.INK, margin: "4px 0" }}>
            {q.label}: <strong>{q.value}</strong>
          </Text>
        ))}
      </Section>

      {disabledFlags.length > 0 && (
        <Section style={{ marginBottom: "20px" }}>
          <Text style={{ fontSize: "13px", color: emailStyles.STONE, margin: "0 0 6px" }}>
            Feature flags currently OFF
          </Text>
          {disabledFlags.map((f) => (
            <Text key={f.key} style={{ fontSize: "13px", color: emailStyles.INK, margin: "4px 0" }}>
              <code style={{ color: emailStyles.STONE }}>{f.key}</code> — {f.description}
            </Text>
          ))}
        </Section>
      )}

      <Text style={{ fontSize: "13px", color: emailStyles.STONE, marginTop: "20px" }}>
        Live view: <a href={dashboardUrl}>{dashboardUrl}</a>
      </Text>
    </EmailLayout>
  );
}

function formatValue(v: number): string {
  if (Number.isInteger(v) && Math.abs(v) < 1_000_000) {
    return v.toLocaleString("en-IN");
  }
  return v.toString();
}

export default WarRoomDigest;
