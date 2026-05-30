// No-op replacement for the `server-only` package under vitest. The real
// package throws when imported from a Client Component module; vitest's
// runner is treated as one, which blocks tests of server-side modules. The
// production guarantee is preserved via the real package at build time.
export {};
