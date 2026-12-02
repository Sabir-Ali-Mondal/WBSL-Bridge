const apiBaseUrl = process.env.NEXT_PUBLIC_API_URL;
const wsBaseUrl = process.env.NEXT_PUBLIC_WS_URL;

if (!apiBaseUrl || !wsBaseUrl) {
  throw new Error(
    "Frontend server URLs are missing. Configure WBSL_API_BASE_URL and " +
      "WBSL_WS_BASE_URL in the repository-root .env.",
  );
}

const apiUrl = new URL(apiBaseUrl);
const wsUrl = new URL(wsBaseUrl);

if (!["http:", "https:"].includes(apiUrl.protocol)) {
  throw new Error("WBSL_API_BASE_URL must use http or https.");
}
if (!["ws:", "wss:"].includes(wsUrl.protocol)) {
  throw new Error("WBSL_WS_BASE_URL must use ws or wss.");
}

export const SERVER_CONFIG = Object.freeze({
  apiBaseUrl: apiUrl.toString().replace(/\/+$/, ""),
  apiOrigin: apiUrl.origin,
  wsBaseUrl: wsUrl.origin,
});
