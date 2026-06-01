import { env } from "@/lib/env";
import { DhlExpressProvider } from "./dhl";

export function createDhlProviderFromEnv(): DhlExpressProvider {
  const apiKey = env.DHL_API_KEY;
  const baseUrl = env.DHL_BASE_URL;
  const accountNumber = env.DHL_ACCOUNT_NUMBER;
  if (!apiKey || !baseUrl || !accountNumber) {
    throw new Error(
      "DhlExpressProvider requested but credentials are missing. Set LOGISTICS_PROVIDER=dhl only with DHL_API_KEY + DHL_BASE_URL + DHL_ACCOUNT_NUMBER populated.",
    );
  }
  return new DhlExpressProvider({ apiKey, baseUrl, accountNumber });
}
