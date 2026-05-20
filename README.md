# Gmail OTP Fetcher

Chrome extension (Manifest V3) that reads one-time passwords from your Gmail
inbox and shows them in the popup with a one-click copy button.

No backend, no bundler — plain HTML/CSS/JS using ES modules. The OAuth client
ID lives in extension storage (entered through the popup's Settings panel), so
the same unpacked folder can be shared and each user supplies their own.

## How it works

1. The popup signs in via `chrome.identity.launchWebAuthFlow` with the Gmail
   `gmail.readonly` scope, using a **Web application** OAuth client whose ID
   you paste into Settings on first run.
2. For each site you configure (label + sender + regex + look-back window),
   it queries Gmail with `from:<sender> newer_than:<N>m`.
3. The newest matching message is fetched in full, the body is base64url-decoded
   (text/plain preferred, text/html stripped as fallback), and your regex is
   applied. If the regex has a capture group, that's returned; otherwise the
   full match.
4. Click the code or the copy icon to copy.

Configured sites and the client ID live in `chrome.storage.sync`; the cached
access token lives in `chrome.storage.local` (per-device, never synced).

## Setup

You need a Google Cloud OAuth client. **No manifest editing required** — paste
the client ID into the Settings panel.

### 1. Load the unpacked extension

1. Open `chrome://extensions`.
2. Toggle **Developer mode** on (top-right).
3. Click **Load unpacked** and select this folder.
4. The extension icon appears in the toolbar. Click it to open the popup —
   you'll see a yellow "Setup required" banner.
5. Expand **Settings**. Copy the **Authorized redirect URI** shown there —
   you'll paste it into Google Cloud in the next step. (It looks like
   `https://<extension-id>.chromiumapp.org/`.)

### 2. Create the Google Cloud project & OAuth client

1. Go to <https://console.cloud.google.com/> and create a new project (or
   reuse an existing one).
2. **APIs & Services → Library** → search **Gmail API** → **Enable**.
3. **APIs & Services → OAuth consent screen**:
   - User type: **External**
   - Fill in app name, support email, developer email.
   - On the **Scopes** step, add
     `https://www.googleapis.com/auth/gmail.readonly`.
   - On the **Test users** step, add your own Google account.
   - Save. Leave the publishing status as **Testing** — that's fine for
     personal use and avoids verification.
4. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application** _(not Chrome Extension)_
   - Name: anything (e.g. "Gmail OTP Fetcher")
   - Under **Authorized redirect URIs**, click **Add URI** and paste the
     redirect URI you copied from Settings.
   - Click **Create**. Copy the resulting **Client ID** (looks like
     `1234567890-abc...apps.googleusercontent.com`). You can ignore the
     client secret — we use the implicit flow.

### 3. Configure the extension

1. Back in the popup, paste the Client ID into the Settings field.
2. Click **Save settings**. The status pill flips to "configured" and the
   warning banner disappears.
3. Click **Sign in** in the header. Pick your Google account, click through
   the "Google hasn't verified this app" screen (it's still in Testing),
   and grant the read-only Gmail scope.
4. Expand **Add site**:
   - **Label** — e.g. `GitHub`
   - **Sender email** — `from:` filter, e.g. `noreply@github.com`
   - **Regex** — default `\b\d{4,8}\b` matches any 4–8 digit code. Use a
     capture group like `code is (\d{6})` to pull a specific code.
   - **Look back** — minutes of recent mail to search.
5. Save. Click the card (or its refresh icon) to fetch — or just close and
   reopen the popup, which auto-fetches every configured site.

## Files

- `manifest.json` — MV3 manifest, permissions, icons
- `popup.html` / `popup.css` / `popup.js` — UI
- `gmail.js` — `launchWebAuthFlow` OAuth + Gmail API client + body decode + regex
- `storage.js` — `chrome.storage` wrappers for sites, client ID, token cache
- `icons/` — toolbar/extension icons (16/48/128 PNG + source SVG)

## Troubleshooting

- **Yellow "Setup required" banner persists** — open Settings and paste a
  Client ID, then **Save settings**.
- **`redirect_uri_mismatch`** — the redirect URI on the Google Cloud OAuth
  client doesn't match the one shown in the extension's Settings panel.
  Common cause: you copied the URI before loading the unpacked extension, or
  the extension was reloaded from a different folder and got a new ID. Copy
  the URI from Settings again, paste it into the OAuth client's
  **Authorized redirect URIs**, save, then try sign-in again.
- **`invalid_client`** — the Client ID you pasted into Settings is wrong, or
  it belongs to a different project than the one with Gmail API enabled.
  Double-check the project picker (top-left of Google Cloud Console).
- **`access_denied`** — your Google account isn't on the consent screen's
  test-user list. Add it under **OAuth consent screen → Test users**.
- **"Sign-in cancelled"** — you closed the Google popup. Click **Sign in**
  again.
- **Gmail API 403** — Gmail API isn't enabled on the same project that owns
  the OAuth client.
- **No matches found** (gray info banner) — bump the look-back window or
  confirm the `from:` address is exact.

## Why a Web application client (not Chrome Extension)?

`chrome.identity.getAuthToken` requires the client ID to live in
`manifest.json` and only works with the **Chrome Extension** OAuth client
type. Hard-coding it would mean every user has to edit the manifest.

`chrome.identity.launchWebAuthFlow` is a generic OAuth flow — it works with a
**Web application** client whose redirect URI is the extension's
`https://<id>.chromiumapp.org/` URL. The client ID can come from anywhere,
including extension storage. Tradeoff: Chrome doesn't auto-refresh tokens for
us, so the extension caches the access token (1hr) and silently re-acquires
when it expires.

## Privacy

- Access tokens live in `chrome.storage.local`. Sign Out revokes the token
  server-side and clears it locally.
- Email bodies are fetched on demand, scanned in memory, and discarded —
  only the extracted code is shown.
- Site configs + your client ID sync via `chrome.storage.sync` (tied to your
  Chrome profile).
