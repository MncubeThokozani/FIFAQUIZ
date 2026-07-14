const REMOTE_API_BASE_URL = "https://fifaquiz-api-127m.onrender.com";
const LOCAL_API_BASE_URL = "http://localhost:3000";

function stripTrailingSlashes(value: string): string {
  return value.replace(/\/+$/, "");
}

function toCableUrl(apiBaseUrl: string): string {
  const cableBaseUrl = apiBaseUrl.replace(/^https:/, "wss:").replace(/^http:/, "ws:");
  return `${cableBaseUrl}/cable`;
}

function isDeprecatedKoyebUrl(value: string): boolean {
  return value.includes("koyeb.app");
}

function resolveApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL;

  if (configured && !isDeprecatedKoyebUrl(configured)) {
    return stripTrailingSlashes(configured);
  }

  return import.meta.env.DEV ? LOCAL_API_BASE_URL : REMOTE_API_BASE_URL;
}

function resolveActionCableUrl(apiBaseUrl: string): string {
  const configured = import.meta.env.VITE_ACTION_CABLE_URL;

  if (configured && !isDeprecatedKoyebUrl(configured)) {
    return stripTrailingSlashes(configured);
  }

  return toCableUrl(apiBaseUrl);
}

export const API_BASE_URL = resolveApiBaseUrl();

export const ACTION_CABLE_URL = resolveActionCableUrl(API_BASE_URL);
