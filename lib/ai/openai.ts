import "server-only";

/**
 * OpenAiProvider — the concrete OpenAI implementation of LlmProvider.
 *
 * Selected when AI_PROVIDER=openai. Drop-in interchangeable with
 * AnthropicProvider behind lib/ai/provider.ts; no call site knows which
 * backend is live.
 *
 * Model routing (overridable via env — see lib/env.ts):
 *   quality   → OPENAI_MODEL_QUALITY   (default gpt-4o)      first-pass listing creator
 *   balanced  → OPENAI_MODEL_BALANCED  (default gpt-4o)      high-volume generation, search re-rank
 *   fast      → OPENAI_MODEL_FAST      (default gpt-4o-mini) classification, moderation scans
 *
 * Notes vs. the Anthropic wrapper:
 *   • System prompt is the first `system` message (OpenAI has no separate
 *     system field on chat.completions). Prompt caching is automatic on
 *     OpenAI for prefixes ≥1024 tokens — no explicit cache_control to set;
 *     the cached prefix count comes back as usage.prompt_tokens_details.
 *   • Structured JSON goes through `chat.completions.parse()` with
 *     `zodResponseFormat`, the OpenAI analogue of Anthropic's
 *     messages.parse() — schema enforcement lives in the SDK, never a
 *     manual JSON.parse on the text.
 *   • The `think` flag is a no-op here: gpt-4o-class models don't expose a
 *     thinking budget. Reasoning-model support (reasoning_effort) can slot
 *     in later without touching call sites.
 *
 * Errors propagate as typed SDK exceptions (OpenAI.RateLimitError, etc.)
 * for the caller to branch on; we never string-match error messages.
 */

import OpenAI from "openai";
import { zodResponseFormat } from "openai/helpers/zod";
import type { z } from "zod";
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
  quality: env.OPENAI_MODEL_QUALITY,
  balanced: env.OPENAI_MODEL_BALANCED,
  fast: env.OPENAI_MODEL_FAST,
};

let cached: OpenAI | null = null;
function getClient(): OpenAI {
  if (!cached) {
    cached = new OpenAI({ apiKey: env.OPENAI_API_KEY });
  }
  return cached;
}

function toUserContent(content: LlmContent[]): OpenAI.Chat.Completions.ChatCompletionContentPart[] {
  return content.map((c): OpenAI.Chat.Completions.ChatCompletionContentPart => {
    if (c.type === "text") return { type: "text", text: c.text };
    if (c.source.type === "url") {
      return { type: "image_url", image_url: { url: c.source.url } };
    }
    // Base64 images ride as a data: URL — OpenAI accepts them anywhere a
    // remote image_url is accepted.
    return {
      type: "image_url",
      image_url: { url: `data:${c.source.mediaType};base64,${c.source.data}` },
    };
  });
}

function messagesFor(
  system: string,
  user: LlmContent[],
): OpenAI.Chat.Completions.ChatCompletionMessageParam[] {
  return [
    { role: "system", content: system },
    { role: "user", content: toUserContent(user) },
  ];
}

function extractUsage(usage: OpenAI.Completions.CompletionUsage | undefined): LlmUsage {
  return {
    inputTokens: usage?.prompt_tokens ?? 0,
    outputTokens: usage?.completion_tokens ?? 0,
    // OpenAI reports the cached prefix count under prompt_tokens_details;
    // it has no separate cache-write bucket (caching is implicit).
    cacheReadTokens: usage?.prompt_tokens_details?.cached_tokens ?? 0,
    cacheCreateTokens: 0,
  };
}

export class OpenAiProvider implements LlmProvider {
  async complete(opts: LlmCompleteOptions): Promise<{ text: string; usage: LlmUsage }> {
    const client = getClient();
    const model = MODEL_BY_TIER[opts.tier ?? "balanced"];

    const traced = await withLangfuseTrace({
      name: opts.traceName ?? "ai.complete",
      model,
      metadata: { tier: opts.tier ?? "balanced", maxTokens: opts.maxTokens ?? 4000 },
      run: async () => {
        const response = await client.chat.completions.create({
          model,
          max_completion_tokens: opts.maxTokens ?? 4000,
          messages: messagesFor(opts.system, opts.user),
        });

        const text = response.choices[0]?.message?.content ?? "";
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
        const response = await client.chat.completions.parse({
          model,
          max_completion_tokens: opts.maxTokens ?? 4000,
          messages: messagesFor(opts.system, opts.user),
          response_format: zodResponseFormat(opts.schema as z.ZodType, "result"),
        });

        const choice = response.choices[0];
        const parsed = choice?.message?.parsed as T | null | undefined;
        if (parsed == null) {
          throw new Error(
            `OpenAiProvider.completeJson: model returned no parseable output (finish_reason=${choice?.finish_reason}).`,
          );
        }

        return { data: parsed, usage: extractUsage(response.usage) };
      },
    });

    return traced.result;
  }
}
