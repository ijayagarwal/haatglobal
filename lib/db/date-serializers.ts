/**
 * Date serialization for raw SQL on postgres.js — pure, so it's unit-tested.
 *
 * drizzle-orm's postgres-js driver replaces postgres.js's timestamp
 * serializers with pass-throughs, because drizzle serializes column values
 * itself (a timestamp column's Date becomes an ISO string before it reaches
 * the driver). A JS Date interpolated straight into a raw sql`` template
 * skips that column mapping, reaches postgres.js still a Date, and the query
 * dies ("Failed query … params: <Date>") — which is exactly how the admin
 * dashboard fell over in production while PGlite-backed tests passed.
 *
 * installDateSerializers() puts Date → ISO back for those type ids, after
 * drizzle() has run. Values drizzle already serialized are strings and pass
 * through untouched, so column-mapped queries are unaffected.
 */

/** postgres.js type ids drizzle overrides with a pass-through serializer. */
export const DRIZZLE_PASSTHROUGH_TYPE_IDS = [
  1184, 1082, 1083, 1114, 1182, 1185, 1115, 1231,
] as const;

export function serializeDateParam(value: unknown): unknown {
  return value instanceof Date ? value.toISOString() : value;
}

export function installDateSerializers(client: {
  options: { serializers: Record<number, (value: unknown) => unknown> };
}): void {
  for (const id of DRIZZLE_PASSTHROUGH_TYPE_IDS) {
    client.options.serializers[id] = serializeDateParam;
  }
}
