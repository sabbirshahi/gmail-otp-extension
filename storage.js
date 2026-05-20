// Persistence layer:
//   sync:  sites list, OAuth client ID (small, fine to sync across devices)
//   local: access token cache (per-device, never sync)

const KEY = "sites";
const CLIENT_ID_KEY = "clientId";
const TOKEN_KEY = "oauthToken";

export async function getClientId() {
  const result = await chrome.storage.sync.get(CLIENT_ID_KEY);
  return result[CLIENT_ID_KEY] || "";
}

export async function setClientId(clientId) {
  // Storing the cleaned value and invalidating any cached token on change.
  await chrome.storage.sync.set({ [CLIENT_ID_KEY]: clientId.trim() });
  await chrome.storage.local.remove(TOKEN_KEY);
}

export async function getToken() {
  const result = await chrome.storage.local.get(TOKEN_KEY);
  const t = result[TOKEN_KEY];
  if (!t || !t.value || Date.now() >= t.expiresAt) return null;
  return t.value;
}

export async function setToken(value, expiresInSeconds) {
  await chrome.storage.local.set({
    [TOKEN_KEY]: {
      value,
      // 60s safety margin
      expiresAt: Date.now() + Math.max(60, expiresInSeconds - 60) * 1000,
    },
  });
}

export async function clearToken() {
  await chrome.storage.local.remove(TOKEN_KEY);
}

export async function loadSites() {
  const result = await chrome.storage.sync.get(KEY);
  return Array.isArray(result[KEY]) ? result[KEY] : [];
}

export async function saveSites(sites) {
  await chrome.storage.sync.set({ [KEY]: sites });
}

export async function addSite(site) {
  const sites = await loadSites();
  const withId = { ...site, id: crypto.randomUUID() };
  sites.push(withId);
  await saveSites(sites);
  return withId;
}

export async function removeSite(id) {
  const sites = await loadSites();
  await saveSites(sites.filter((s) => s.id !== id));
}

export async function updateSite(id, patch) {
  const sites = await loadSites();
  const next = sites.map((s) => (s.id === id ? { ...s, ...patch } : s));
  await saveSites(next);
}

export async function getSite(id) {
  const sites = await loadSites();
  return sites.find((s) => s.id === id) || null;
}
