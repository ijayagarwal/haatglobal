import { env } from "@/lib/env";
import { IndiaPostProvider } from "./indiapost";

export function createIndiaPostProviderFromEnv(): IndiaPostProvider {
  const apiKey = env.INDIAPOST_API_KEY;
  const baseUrl = env.INDIAPOST_BASE_URL;
  if (!apiKey || !baseUrl) {
    throw new Error(
      "IndiaPostProvider requested but credentials are missing. Set LOGISTICS_PROVIDER=indiapost only with INDIAPOST_API_KEY + INDIAPOST_BASE_URL populated.",
    );
  }
  return new IndiaPostProvider({ apiKey, baseUrl });
}
