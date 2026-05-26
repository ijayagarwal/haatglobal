/**
 * Structured logger. Minimal now (console + JSON context); upgraded to Pino
 * with Sentry transport in P1.C091-C092. Keep the interface stable so the
 * upgrade is drop-in: log.info(ctx, msg) / log.warn / log.error / log.debug.
 *
 * Use this instead of console.* everywhere (biome forbids bare console).
 */

type Ctx = Record<string, unknown>;

function emit(level: "info" | "warn" | "error" | "debug", ctx: Ctx | string, msg?: string) {
  const context = typeof ctx === "string" ? {} : ctx;
  const message = typeof ctx === "string" ? ctx : (msg ?? "");
  const line = { level, time: new Date().toISOString(), msg: message, ...context };
  // console.warn/error/info are allow-listed in biome.json — this is the sink.
  const sink = level === "error" ? console.error : level === "warn" ? console.warn : console.info;
  sink(JSON.stringify(line));
}

export const log = {
  info: (ctx: Ctx | string, msg?: string) => emit("info", ctx, msg),
  warn: (ctx: Ctx | string, msg?: string) => emit("warn", ctx, msg),
  error: (ctx: Ctx | string, msg?: string) => emit("error", ctx, msg),
  debug: (ctx: Ctx | string, msg?: string) => {
    if (process.env.NODE_ENV !== "production") emit("debug", ctx, msg);
  },
};
