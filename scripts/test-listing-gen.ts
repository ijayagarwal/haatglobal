/**
 * AI Listing Creator smoke test (P2.C055).
 *
 * Hits the real Claude API and runs one listing generation against a
 * hardcoded sample. Validates the output against the Zod schema, prints
 * timing + token usage, and exits non-zero on any failure.
 *
 *   npm run ai:smoke:listing
 *
 * Costs a small fraction of a cent per run. Re-run when:
 *   • The system prompt changes (verify brand voice still lands).
 *   • The Zod schema changes (verify model still hits the shape).
 *   • An SDK upgrade lands (verify messages.parse + zodOutputFormat still wire).
 *
 * The script intentionally does NOT go through lib/ai/index.ts (which is
 * `server-only` for production hygiene) — it constructs the Anthropic
 * client inline so it runs cleanly under tsx outside the Next runtime.
 * The prompt + schema files it imports are pure (no server-only) and are
 * the same artifacts the production provider uses.
 */

import { config } from "dotenv";

config({ path: ".env.local" });

import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { buildListingPrompt } from "../lib/ai/prompts/listing";
import { listingOutputSchema } from "../lib/ai/schemas/listing";

const SAMPLE = {
  category: {
    slug: "handwoven-textiles",
    nameEn: "Handwoven Textiles",
    descriptionEn: "Silks of Banaras, cottons of Bhagalpur, weaves with names.",
  },
  sellerName: "Priya Sharma",
  description: `Banarasi silk shawl. Hand-woven on a traditional jacquard loom over twelve weeks in
the Mubarakpur cluster near Varanasi. Pure mulberry silk warp and weft. The motif is a soft
cream floral on a deep madder-red ground; brass-coloured zari thread at the borders. Approx
2.2 metres long, 0.8 metres wide. Drapes as a stole or folds over a coat for autumn wear.`,
};

// "balanced" → claude-sonnet-4-6 (high-volume listing generation per spec §15.2).
const MODEL = "claude-sonnet-4-6";

async function main() {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error("ANTHROPIC_API_KEY is not set in .env.local");
  }

  console.log("→ AI Listing Creator smoke test");
  console.log(`  model: ${MODEL}`);

  const { system, user } = buildListingPrompt(SAMPLE);
  console.log(`  system prompt: ${system.length.toLocaleString()} chars`);
  console.log(`  user content blocks: ${user.length}`);

  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

  const started = Date.now();
  const response = await client.messages.parse({
    model: MODEL,
    max_tokens: 4000,
    thinking: { type: "adaptive" },
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    messages: [
      {
        role: "user",
        content: user.map((c) =>
          c.type === "text"
            ? { type: "text" as const, text: c.text }
            : c.source.type === "url"
              ? {
                  type: "image" as const,
                  source: { type: "url" as const, url: c.source.url },
                }
              : {
                  type: "image" as const,
                  source: {
                    type: "base64" as const,
                    media_type: c.source.mediaType,
                    data: c.source.data,
                  },
                },
        ),
      },
    ],
    output_config: { format: zodOutputFormat(listingOutputSchema) },
  });
  const elapsed = (Date.now() - started) / 1000;

  console.log(`\n✓ generation completed in ${elapsed.toFixed(1)}s`);
  console.log(
    `  tokens: in=${response.usage.input_tokens} out=${response.usage.output_tokens}` +
      ` cache-read=${response.usage.cache_read_input_tokens ?? 0}` +
      ` cache-create=${response.usage.cache_creation_input_tokens ?? 0}`,
  );
  console.log(`  stop_reason: ${response.stop_reason}`);

  if (!response.parsed_output) {
    console.error("\n✗ model returned no parseable output");
    process.exit(1);
  }

  console.log("\n--- output ---");
  console.log(JSON.stringify(response.parsed_output, null, 2));

  const reparsed = listingOutputSchema.safeParse(response.parsed_output);
  if (!reparsed.success) {
    console.error("\n✗ schema re-validation failed:", reparsed.error.issues);
    process.exit(1);
  }
  console.log("\n✓ schema re-validation passed.");

  if (elapsed > 60) {
    console.warn(`⚠ over plan budget: ${elapsed.toFixed(1)}s > 60s`);
  }
}

main().catch((err) => {
  console.error("\n✗ smoke test failed:", err);
  process.exit(1);
});
