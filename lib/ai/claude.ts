import "server-only";

/**
 * AnthropicProvider — the concrete Claude implementation of LlmProvider.
 *
 * Model routing (Spec §15.2):
 *   quality   → claude-opus-4-8     (first-pass listing creator, highest stakes)
 *   balanced  → claude-sonnet-4-6   (high-volume listing generation, search re-rank)
 *   fast      → claude-haiku-4-5    (classification, fraud / restricted-goods scans)
 *
 * Defaults:
 *   • Adaptive thinking is ON (`{type: "adaptive"}`) — Claude decides depth.
 *     Callers opt out per call when latency matters more than quality.
 *   • System prompt is marked for prompt caching (5-minute TTL) so repeated
 *     listing-creator calls within a session reuse the prefix at ~0.1×.
 *   • Structured JSON goes through `messages.parse()` + Zod, never a manual
 *     JSON.parse on the response text — Anthropic's helper handles schema
 *     enforcement and tolerates the model's escaping quirks.
 *
 * Errors propagate as typed SDK exceptions (Anthropic.RateLimitError, etc.)
 * for the caller to branch on; we never string-match error messages.
 */

import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { env } from "@/lib/env";
import { withLangfuseTrace } from "@/lib/observability/langfuse";
import type {
  LlmCompleteOptions,
  LlmContent,
  LlmJsonOptions,
  LlmModelTier,
  LlmProvider,
  LlmUsage,
} from "./provider";

const MODEL_BY_TIER: Record<LlmModelTier, string> = {
  quality: "claude-opus-4-8",
  balanced: "claude-sonnet-4-6",
  fast: "claude-haiku-4-5",
};

let cached: Anthropic | null = null;
function getClient(): Anthropic {
  if (!cached) {
    cached = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  }
  return cached;
}

function toApiContent(content: LlmContent[]): Anthropic.ContentBlockParam[] {
  return content.map((c): Anthropic.ContentBlockParam => {
    if (c.type === "text") return { type: "text", text: c.text };
    if (c.source.type === "url") {
      return { type: "image", source: { type: "url", url: c.source.url } };
    }
    return {
      type: "image",
      source: {
        type: "base64",
        media_type: c.source.mediaType,
        data: c.source.data,
      },
    };
  });
}

function extractUsage(usage: Anthropic.Usage): LlmUsage {
  return {
    inputTokens: usage.input_tokens,
    outputTokens: usage.output_tokens,
    cacheReadTokens: usage.cache_read_input_tokens ?? 0,
    cacheCreateTokens: usage.cache_creation_input_tokens ?? 0,
  };
}

export class AnthropicProvider implements LlmProvider {
  async complete(opts: LlmCompleteOptions): Promise<{ text: string; usage: LlmUsage }> {
    const client = getClient();
    const model = MODEL_BY_TIER[opts.tier ?? "balanced"];

    const traced = await withLangfuseTrace({
      name: opts.traceName ?? "ai.complete",
      model,
      metadata: { tier: opts.tier ?? "balanced", maxTokens: opts.maxTokens ?? 4000 },
      run: async () => {
        const response = await client.messages.create({
          model,
          max_tokens: opts.maxTokens ?? 4000,
          ...(opts.think === false ? {} : { thinking: { type: "adaptive" } }),
          system: [
            {
              type: "text",
              text: opts.system,
              cache_control: { type: "ephemeral" },
            },
          ],
          messages: [{ role: "user", content: toApiContent(opts.user) }],
        });

        const text = response.content
          .filter((b): b is Anthropic.TextBlock => b.type === "text")
          .map((b) => b.text)
          .join("\n");

        return { text, usage: extractUsage(response.usage) };
      },
    });

    return traced.result;
  }

  async completeJson<T>(opts: LlmJsonOptions<T>): Promise<{ data: T; usage: LlmUsage }> {
    const client = getClient();
    const model = MODEL_BY_TIER[opts.tier ?? "balanced"];

    const traced = await withLangfuseTrace({
      name: opts.traceName ?? "ai.completeJson",
      model,
      metadata: { tier: opts.tier ?? "balanced", maxTokens: opts.maxTokens ?? 4000 },
      run: async () => {
        const response = await client.messages.parse({
          model,
          max_tokens: opts.maxTokens ?? 4000,
          ...(opts.think === false ? {} : { thinking: { type: "adaptive" } }),
          system: [
            {
              type: "text",
              text: opts.system,
              cache_control: { type: "ephemeral" },
            },
          ],
          messages: [{ role: "user", content: toApiContent(opts.user) }],
          output_config: { format: zodOutputFormat(opts.schema) },
        });

        if (!response.parsed_output) {
          throw new Error(
            `AnthropicProvider.completeJson: model returned no parseable output (stop_reason=${response.stop_reason}).`,
          );
        }

        return {
          data: response.parsed_output as T,
          usage: extractUsage(response.usage),
        };
      },
    });

    return traced.result;
  }
}
