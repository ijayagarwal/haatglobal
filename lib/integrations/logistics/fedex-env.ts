import { env } from "@/lib/env";
import { FedExProvider } from "./fedex";

export function createFedExProviderFromEnv(): FedExProvider {
  const apiKey = env.FEDEX_API_KEY;
  const apiSecret = env.FEDEX_API_SECRET;
  const accountNumber = env.FEDEX_ACCOUNT_NUMBER;
  const baseUrl = env.FEDEX_BASE_URL;
  if (!apiKey || !apiSecret || !accountNumber || !baseUrl) {
    throw new Error(
      "FedExProvider requested but credentials are missing. Set LOGISTICS_PROVIDER=fedex only with FEDEX_API_KEY + FEDEX_API_SECRET + FEDEX_ACCOUNT_NUMBER + FEDEX_BASE_URL populated.",
    );
  }
  return new FedExProvider({ apiKey, apiSecret, accountNumber, baseUrl });
}
