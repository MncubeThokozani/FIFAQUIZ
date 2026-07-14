const REMOTE_API_BASE_URL = "https://fifaquiz-api-127m.onrender.com";
const LOCAL_API_BASE_URL = "http://localhost:3000";

function stripTrailingSlashes(value: string): string {
  return value.replace(/\/+$/, "");
}

function toCableUrl(apiBaseUrl: string): string {
  const cableBaseUrl = apiBaseUrl.replace(/^https:/, "wss:").replace(/^http:/, "ws:");
  return `${stripTrailingSlashes(cableBaseUrl)}/cable`;
}

function isDeprecatedKoyebUrl(value: string): boolean {
  return value.includes("koyeb.app");
}

function normalizeHttpApiUrl(value: string): string {
  let normalized = stripTrailingSlashes(value);

  if (normalized.endsWith("/cable")) {
    normalized = normalized.slice(0, -"/cable".length);
  }

  if (normalized.startsWith("wss://")) {
    return normalized.replace(/^wss:/, "https:");
  }

  if (normalized.startsWith("ws://")) {
    return normalized.replace(/^ws:/, "http:");
  }

  return normalized;
}

function normalizeCableUrl(value: string, apiBaseUrl: string): string {
  const normalized = stripTrailingSlashes(value);

  if (normalized.startsWith("wss://") || normalized.startsWith("ws://")) {
    return normalized.endsWith("/cable") ? normalized : `${normalized}/cable`;
  }

  return toCableUrl(normalizeHttpApiUrl(normalized || apiBaseUrl));
}

function resolveApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL;

  if (configured && !isDeprecatedKoyebUrl(configured)) {
    return normalizeHttpApiUrl(configured);
  }

  return import.meta.env.DEV ? LOCAL_API_BASE_URL : REMOTE_API_BASE_URL;
}

function resolveActionCableUrl(apiBaseUrl: string): string {
  const configured = import.meta.env.VITE_ACTION_CABLE_URL;

  if (configured && !isDeprecatedKoyebUrl(configured)) {
    return normalizeCableUrl(configured, apiBaseUrl);
  }

  return toCableUrl(apiBaseUrl);
}

export const API_BASE_URL = resolveApiBaseUrl();

export const ACTION_CABLE_URL = resolveActionCableUrl(API_BASE_URL);
