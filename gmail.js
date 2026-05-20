// Gmail API client + OAuth (via launchWebAuthFlow) + OTP extraction.
//
// We use `chrome.identity.launchWebAuthFlow` instead of `getAuthToken` so the
// client ID can live in extension storage (user-provided) rather than the
// manifest. Token comes back via the implicit flow, cached in local storage.

import { getClientId, getToken, setToken, clearToken } from "./storage.js";

const GMAIL_BASE = "https://gmail.googleapis.com/gmail/v1/users/me";
const SCOPE = "https://www.googleapis.com/auth/gmail.readonly";

export function getRedirectUri() {
  return chrome.identity.getRedirectURL();
}

// ----- OAuth -----

function buildAuthUrl(clientId, interactive) {
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  u.searchParams.set("client_id", clientId);
  u.searchParams.set("response_type", "token");
  u.searchParams.set("redirect_uri", getRedirectUri());
  u.searchParams.set("scope", SCOPE);
  if (!interactive) u.searchParams.set("prompt", "none");
  return u.toString();
}

function parseTokenFromUrl(url) {
  const u = new URL(url);
  // OAuth returns errors as ?error= or in the fragment.
  const fragment = new URLSearchParams(u.hash.slice(1));
  const query = u.searchParams;
  const err = fragment.get("error") || query.get("error");
  if (err) {
    const desc = fragment.get("error_description") || query.get("error_description");
    throw new Error(desc ? `${err}: ${desc}` : err);
  }
  const token = fragment.get("access_token");
  const expiresIn = Number(fragment.get("expires_in")) || 3600;
  if (!token) throw new Error("No access token in response");
  return { token, expiresIn };
}

async function runAuthFlow({ interactive }) {
  const clientId = await getClientId();
  if (!clientId) {
    throw new Error(
      "No Google client ID configured. Open Settings and paste your OAuth client ID.",
    );
  }
  const responseUrl = await chrome.identity.launchWebAuthFlow({
    url: buildAuthUrl(clientId, interactive),
    interactive,
  });
  if (!responseUrl) throw new Error("Sign-in cancelled.");
  const { token, expiresIn } = parseTokenFromUrl(responseUrl);
  await setToken(token, expiresIn);
  return token;
}

export async function getAuthToken({ interactive = true } = {}) {
  // 1. Cached token, if still valid.
  const cached = await getToken();
  if (cached) return cached;

  // 2. Silent refresh — won't show UI if user already consented.
  if (interactive) {
    try {
      return await runAuthFlow({ interactive: false });
    } catch {
      // Fall through to interactive.
    }
  }

  return runAuthFlow({ interactive });
}

export async function signOut() {
  try {
    const cached = await getToken();
    if (cached) {
      // Best-effort server-side revoke.
      await fetch(`https://oauth2.googleapis.com/revoke?token=${cached}`, {
        method: "POST",
      }).catch(() => {});
    }
  } finally {
    await clearToken();
  }
}

// ----- API calls with 401 retry -----

async function gmailFetch(path, token) {
  const res = await fetch(`${GMAIL_BASE}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) {
    await clearToken();
    const fresh = await getAuthToken({ interactive: true });
    const retry = await fetch(`${GMAIL_BASE}${path}`, {
      headers: { Authorization: `Bearer ${fresh}` },
    });
    if (!retry.ok) throw new Error(`Gmail API ${retry.status}`);
    return retry.json();
  }
  if (!res.ok) throw new Error(`Gmail API ${res.status}`);
  return res.json();
}

// ----- OTP fetch flow -----

export async function fetchOtp({ sender, regex, windowMinutes }) {
  const token = await getAuthToken({ interactive: true });

  const q = `from:${sender} newer_than:${windowMinutes}m`;
  const listResp = await gmailFetch(
    `/messages?q=${encodeURIComponent(q)}&maxResults=5`,
    token,
  );

  const messages = listResp.messages || [];
  if (messages.length === 0) {
    return { found: false, reason: "no-match" };
  }

  for (const { id } of messages) {
    const msg = await gmailFetch(`/messages/${id}?format=full`, token);
    const body = extractBody(msg.payload);
    const code = applyRegex(body, regex);
    if (code) {
      return {
        found: true,
        code,
        timestamp: Number(msg.internalDate),
      };
    }
  }

  return { found: false, reason: "regex-miss" };
}

// ----- Body extraction -----

function extractBody(payload) {
  const plain = findPart(payload, "text/plain");
  if (plain) return decodeBase64Url(plain);
  const html = findPart(payload, "text/html");
  if (html) return stripHtml(decodeBase64Url(html));
  return "";
}

function findPart(payload, mimeType) {
  if (!payload) return null;
  if (payload.mimeType === mimeType && payload.body?.data) {
    return payload.body.data;
  }
  if (payload.parts) {
    for (const part of payload.parts) {
      const found = findPart(part, mimeType);
      if (found) return found;
    }
  }
  return null;
}

function decodeBase64Url(data) {
  const normalized = data.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "===".slice((normalized.length + 3) % 4);
  try {
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder("utf-8").decode(bytes);
  } catch {
    return "";
  }
}

function stripHtml(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function applyRegex(body, pattern) {
  let re;
  try {
    re = new RegExp(pattern);
  } catch {
    throw new Error("Invalid regex");
  }
  const match = body.match(re);
  if (!match) return null;
  return match[1] ?? match[0];
}
