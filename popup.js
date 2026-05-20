import {
  loadSites,
  addSite,
  removeSite,
  updateSite,
  getClientId,
  setClientId,
} from "./storage.js";
import { fetchOtp, getAuthToken, signOut, getRedirectUri } from "./gmail.js";

const sitesEl = document.getElementById("sites");
const emptyEl = document.getElementById("empty-state");
const addForm = document.getElementById("add-form");
const addDetails = document.getElementById("add-details");
const summaryText = addDetails.querySelector(".summary-text");
const summaryIconUse = addDetails.querySelector(".summary-icon use");
const saveLabel = document.getElementById("save-btn").querySelector(".save-label");
const saveIconUse = document.getElementById("save-btn").querySelector(".save-icon use");
const cancelEditBtn = document.getElementById("cancel-edit-btn");
const authBtn = document.getElementById("auth-btn");
const authLabel = authBtn.querySelector(".auth-label");
const authIcon = authBtn.querySelector("use");
const globalError = document.getElementById("global-error");
const template = document.getElementById("site-template");

const viewHome = document.getElementById("view-home");
const viewSettings = document.getElementById("view-settings");
const settingsBtn = document.getElementById("settings-btn");
const settingsDot = document.getElementById("settings-dot");
const backBtn = document.getElementById("back-btn");
const settingsForm = document.getElementById("settings-form");
const clientIdInput = document.getElementById("f-client-id");
const redirectUriEl = document.getElementById("redirect-uri");
const copyRedirectBtn = document.getElementById("copy-redirect-btn");
const setupBanner = document.getElementById("setup-banner");
const settingsStatus = document.getElementById("settings-status");
const helpSection = document.getElementById("help-section");

const fInputs = {
  label: document.getElementById("f-label"),
  sender: document.getElementById("f-sender"),
  regex: document.getElementById("f-regex"),
  window: document.getElementById("f-window"),
};

let signedIn = false;
let editingId = null;

// ----- Auth state -----

async function refreshAuthState() {
  try {
    await getAuthToken({ interactive: false });
    signedIn = true;
    authLabel.textContent = "Sign out";
    authIcon.setAttribute("href", "#i-logout");
  } catch {
    signedIn = false;
    authLabel.textContent = "Sign in";
    authIcon.setAttribute("href", "#i-login");
  }
}

authBtn.addEventListener("click", async () => {
  clearGlobalError();
  authBtn.disabled = true;
  try {
    if (signedIn) {
      await signOut();
    } else {
      await getAuthToken({ interactive: true });
    }
    await refreshAuthState();
  } catch (err) {
    showGlobalError(err.message);
  } finally {
    authBtn.disabled = false;
  }
});

// ----- Site rendering -----

async function render() {
  const sites = await loadSites();
  sitesEl.querySelectorAll(".site").forEach((n) => n.remove());

  if (sites.length === 0) {
    emptyEl.hidden = false;
    return;
  }
  emptyEl.hidden = true;

  for (const site of sites) {
    sitesEl.appendChild(buildSiteNode(site));
  }
}

function buildSiteNode(site) {
  const node = template.content.firstElementChild.cloneNode(true);
  node.dataset.id = site.id;

  const faviconEl = node.querySelector(".site-favicon");
  faviconEl.src = faviconUrl(site.sender);
  faviconEl.alt = site.label;

  node.querySelector(".site-label").textContent = site.label;
  node.querySelector(".site-window").textContent = `${site.windowMinutes}m`;
  node.querySelector(".site-sender").textContent = site.sender;

  const fetchBtn = node.querySelector(".fetch-btn");
  const editBtn = node.querySelector(".edit-btn");
  const removeBtn = node.querySelector(".remove-btn");
  const resultEl = node.querySelector(".site-result");
  const codeBtn = resultEl.querySelector(".code");
  const copyBtn = resultEl.querySelector(".copy-btn");
  const tsTextEl = resultEl.querySelector(".timestamp-text");
  const errEl = node.querySelector(".site-error");
  const errText = errEl.querySelector(".banner-text");

  const showBanner = (msg, severity = "info") => {
    errText.textContent = msg;
    errEl.classList.toggle("banner-error", severity === "error");
    errEl.hidden = false;
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(codeBtn.textContent);
      copyBtn.classList.add("copied");
      setTimeout(() => copyBtn.classList.remove("copied"), 1500);
    } catch (err) {
      showBanner(`Copy failed: ${err.message}`, "error");
    }
  };

  const doFetch = async () => {
    if (node.classList.contains("loading")) return;
    errEl.hidden = true;
    resultEl.hidden = true;
    node.classList.add("loading");
    fetchBtn.disabled = true;
    try {
      const r = await fetchOtp(site);
      if (!r.found) {
        showBanner(
          r.reason === "no-match"
            ? `No email from ${site.sender} in the last ${site.windowMinutes} min.`
            : "Found an email, but the regex didn't match.",
          "info",
        );
      } else {
        codeBtn.textContent = r.code;
        tsTextEl.textContent = formatAgo(r.timestamp);
        resultEl.hidden = false;
        copyBtn.classList.remove("copied");
        node.setAttribute("aria-label", "Copy OTP");
        node.title = "Click to copy";
      }
      await refreshAuthState();
    } catch (err) {
      showBanner(err.message, "error");
    } finally {
      node.classList.remove("loading");
      fetchBtn.disabled = false;
    }
  };

  // Card click: copy the code if we have one, otherwise fetch.
  const onCardActivate = () => {
    if (!resultEl.hidden && codeBtn.textContent) {
      copyCode();
    } else {
      doFetch();
    }
  };

  node.addEventListener("click", (e) => {
    if (e.target.closest(".remove-btn, .edit-btn, .copy-btn, .code-btn, .fetch-btn")) return;
    onCardActivate();
  });
  node.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && !e.target.closest("button")) {
      e.preventDefault();
      onCardActivate();
    }
  });

  fetchBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    doFetch();
  });

  editBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    enterEditMode(site);
  });

  copyBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    copyCode();
  });

  codeBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    copyCode();
  });

  removeBtn.addEventListener("click", async (e) => {
    e.stopPropagation();
    await removeSite(site.id);
    await render();
  });

  // Expose doFetch so the boot sequence can auto-trigger it.
  node._doFetch = doFetch;

  return node;
}

// ----- Add / edit form -----

function setFormMode(mode, site = null) {
  if (mode === "edit" && site) {
    editingId = site.id;
    fInputs.label.value = site.label;
    fInputs.sender.value = site.sender;
    fInputs.regex.value = site.regex;
    fInputs.window.value = site.windowMinutes;
    summaryText.textContent = `Editing: ${site.label}`;
    summaryIconUse.setAttribute("href", "#i-edit");
    saveLabel.textContent = "Save changes";
    saveIconUse.setAttribute("href", "#i-save");
    cancelEditBtn.hidden = false;
  } else {
    editingId = null;
    addForm.reset();
    fInputs.regex.value = "\\b\\d{4,8}\\b";
    fInputs.window.value = "10";
    summaryText.textContent = "Add site";
    summaryIconUse.setAttribute("href", "#i-plus");
    saveLabel.textContent = "Save site";
    saveIconUse.setAttribute("href", "#i-plus");
    cancelEditBtn.hidden = true;
  }
}

function enterEditMode(site) {
  setFormMode("edit", site);
  addDetails.open = true;
  fInputs.label.focus();
  addDetails.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

cancelEditBtn.addEventListener("click", () => {
  setFormMode("add");
  addDetails.open = false;
});

addForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  clearGlobalError();

  const payload = {
    label: fInputs.label.value.trim(),
    sender: fInputs.sender.value.trim(),
    regex: fInputs.regex.value.trim(),
    windowMinutes: Number(fInputs.window.value),
  };

  try {
    new RegExp(payload.regex);
  } catch {
    showGlobalError("Regex is invalid.");
    return;
  }

  if (editingId) {
    await updateSite(editingId, payload);
  } else {
    await addSite(payload);
  }

  setFormMode("add");
  addDetails.open = false;
  await render();
});

// ----- Helpers -----

function faviconUrl(email) {
  const domain = email.split("@")[1] || "";
  // Use Google's favicon service. Falls back gracefully if unreachable.
  return `https://www.google.com/s2/favicons?sz=64&domain=${encodeURIComponent(domain)}`;
}

function formatAgo(ts) {
  const seconds = Math.floor((Date.now() - ts) / 1000);
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ago`;
}

function showGlobalError(msg) {
  globalError.querySelector(".banner-text").textContent = msg;
  globalError.hidden = false;
}

function clearGlobalError() {
  globalError.hidden = true;
}

// ----- Settings view -----

function showSettings() {
  viewHome.hidden = true;
  viewSettings.hidden = false;
  clientIdInput.focus();
}

function showHome() {
  viewSettings.hidden = true;
  viewHome.hidden = false;
}

settingsBtn.addEventListener("click", () => {
  if (viewSettings.hidden) showSettings();
  else showHome();
});

backBtn.addEventListener("click", showHome);

async function refreshSettingsState() {
  const clientId = await getClientId();
  clientIdInput.value = clientId;

  const configured = Boolean(clientId);
  setupBanner.hidden = configured;
  settingsDot.hidden = configured;
  authBtn.disabled = !configured;
  if (!configured) helpSection.open = true;

  if (configured) {
    settingsStatus.textContent = "configured";
    settingsStatus.className = "settings-status ok";
  } else {
    settingsStatus.textContent = "not set";
    settingsStatus.className = "settings-status warn";
  }
  return configured;
}

redirectUriEl.textContent = getRedirectUri();

copyRedirectBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(getRedirectUri());
    copyRedirectBtn.classList.add("copied");
    setTimeout(() => copyRedirectBtn.classList.remove("copied"), 1500);
  } catch (err) {
    showGlobalError(`Copy failed: ${err.message}`);
  }
});

settingsForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  clearGlobalError();
  await setClientId(clientIdInput.value);
  await refreshSettingsState();
  await refreshAuthState();
  showHome();
});

// ----- Boot -----

(async function boot() {
  const configured = await refreshSettingsState();
  await refreshAuthState();
  await render();

  // First-run: jump straight into Settings so the client ID input is front-and-centre.
  if (!configured) {
    showSettings();
    return;
  }

  if (signedIn) {
    sitesEl.querySelectorAll(".site").forEach((n) => n._doFetch?.());
  }
})();
