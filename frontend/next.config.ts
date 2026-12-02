import path from "node:path";
import type { NextConfig } from "next";
import { loadEnvConfig } from "@next/env";

const frontendDir = process.cwd();
const rootDir = path.resolve(frontendDir, "..");
const isDevelopment = process.env.NODE_ENV === "development";

const frontendEnv = {
  ...loadEnvConfig(frontendDir, isDevelopment, console, true).combinedEnv,
};
const rootEnv = {
  ...loadEnvConfig(rootDir, isDevelopment, console, true).combinedEnv,
};

const apiBaseUrl =
  rootEnv.WBSL_API_BASE_URL || frontendEnv.NEXT_PUBLIC_API_URL;
const legacyWsUrl = frontendEnv.NEXT_PUBLIC_WS_URL;
const wsBaseUrl =
  rootEnv.WBSL_WS_BASE_URL ||
  (legacyWsUrl ? new URL(legacyWsUrl).origin : undefined);

if (!apiBaseUrl || !wsBaseUrl) {
  throw new Error(
    "Set WBSL_API_BASE_URL and WBSL_WS_BASE_URL in the repository-root .env. " +
      "Legacy frontend/.env.local NEXT_PUBLIC_* values are accepted temporarily.",
  );
}

const allowedDevOrigins = (rootEnv.WBSL_NEXT_ALLOWED_DEV_ORIGINS || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

if (allowedDevOrigins.length === 0) {
  const legacyHost = frontendEnv.NEXT_PUBLIC_API_HOST;
  const apiHost = new URL(apiBaseUrl).hostname;
  const fallbackHost = legacyHost?.split(":")[0] || apiHost;
  allowedDevOrigins.push(fallbackHost);
}

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_API_URL: apiBaseUrl.replace(/\/+$/, ""),
    NEXT_PUBLIC_WS_URL: wsBaseUrl.replace(/\/+$/, ""),
  },
  allowedDevOrigins,
};

export default nextConfig;
