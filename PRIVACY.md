# Privacy Policy

_Last updated: 2026-05-20_

Gmail OTP Fetcher is a browser extension that reads one-time-password (OTP)
emails from your own Gmail inbox and displays the extracted code in the
extension popup. This document describes exactly what the extension does with
your data.

## Data the extension accesses

- **Gmail messages** — the extension queries the Gmail API for messages
  matching the `from:` filter and look-back window that **you** configure for
  each site. Message bodies are fetched only on demand, parsed in memory to
  extract the OTP code via your regex, and then discarded. The full email body
  is never written to disk, displayed, or transmitted anywhere.
- **OAuth access token** — issued to **your own** Google Cloud OAuth client
  (you create it and paste the Client ID into the extension). The token is
  cached in `chrome.storage.local` so the extension does not have to prompt
  for sign-in on every fetch. Tokens expire after ~1 hour; the extension
  silently re-acquires them via `chrome.identity.launchWebAuthFlow`.

## Data the extension stores

- **`chrome.storage.sync`** (tied to your Chrome profile, synced by Google):
  the OAuth Client ID and your list of configured sites
  (label, sender, regex, look-back window).
- **`chrome.storage.local`** (per-device, never synced): the cached OAuth
  access token.

That is the entire scope of stored data. No analytics, no telemetry, no
crash reporting, no remote configuration.

## Data the extension transmits

- **To Google** — Gmail API requests over HTTPS, authorized by your access
  token, scoped to `https://www.googleapis.com/auth/gmail.readonly`
  (read-only).
- **To Google's favicon service** — a request to
  `https://www.google.com/s2/favicons` to display a small icon for each
  configured site. Only the sender domain is sent.
- **To no one else.** The extension has no backend, no third-party SDKs,
  and no outbound network calls beyond the two listed above.

## Sign-out and data deletion

- Click **Sign out** in the popup header to revoke the cached access token
  server-side (via Google's `/revoke` endpoint) and clear it locally.
- Remove the extension from `chrome://extensions` to delete all stored sites
  and credentials from `chrome.storage`.

## Source code

This extension is open source. Anything claimed above is verifiable in the
source: <https://github.com/sabbirshahi/gmail-otp-extension>.

## Contact

For questions or concerns, open an issue at
<https://github.com/sabbirshahi/gmail-otp-extension/issues>.
