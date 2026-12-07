# Privacy — PDF Toolbox

**Short version: your files never leave your device. There is nothing to
opt out of, because nothing is collected.**

## What happens to your files

- Every PDF you add is read into your browser tab's memory and processed
  there — merging, splitting, and compressing all run locally, in a Web
  Worker inside your browser.
- **No file, file name, file content, or file metadata is uploaded to any
  server.** There is no backend, no account, and no cloud storage.
- Closing the tab deletes everything from memory. There is no "delete my
  data" step because no data is ever retained.
- Encrypted PDFs: if a file needs a password, you type it into a dialog in
  your browser. The password lives only in tab memory for the session (so a
  repeat job on the same file works) and is never sent anywhere, stored on
  disk, or logged. Closing the tab forgets it.

## What the app does not do

- **No analytics, no tracking, no telemetry.** No usage events, no error
  reporting to a third party, no cookies for tracking.
- **No third-party requests at runtime.** All assets (code, fonts, PDF.js
  worker and CMaps) are self-hosted with the app. The page makes no network
  requests to any other origin while you use it. A Content Security Policy
  header restricts the page to its own origin.
- **No accounts, no registration.** The app works without signing in, and
  there is nothing to sign in to.

## How to verify this yourself (1 minute)

1. Open the app, open your browser's DevTools → Network tab.
2. Turn on offline mode (or disconnect from the network) after the page
   has loaded.
3. Add a PDF and run a merge, split, or compress. It works — because
   nothing needs the network.

You can also watch the Network tab during normal use: the only requests
are the app's own files from its own origin.

## What leaves the device

Nothing. The honest statement is "nothing leaves the device" — not "100%
private", because the app cannot control what your browser, operating
system, or network does outside this page. Within this page, your files
stay in your browser.

## If you host the app yourself

- Serve it over HTTPS and keep the Content Security Policy in place.
- Do not add analytics, error-reporting, or any third-party script without
  updating this document and the in-app Privacy dialog, and telling users
  clearly what changed.
- The app has no server component to configure and no database to secure.

## Questions

Open an issue at https://github.com/aboudeif/pdf-toolbox/issues.
