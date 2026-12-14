# Security policy

## Supported versions

Only the latest release receives security fixes. The app can update itself from GitHub Releases.

## Reporting a vulnerability

Please do not open a public issue. Use GitHub's private reporting instead:
**Security tab -> Report a vulnerability**
(https://github.com/ItQerk/mc-dev-hub/security/advisories/new).

Include the version, what you found and how to reproduce it. I will answer as soon as I can and credit you
in the fix unless you prefer to stay anonymous.

## Scope

In scope: download and checksum verification, the update mechanism, the Electron window hardening (IPC, preload,
CSP, external links), file handling inside instance folders.

Out of scope: malicious plugins or server jars that you run yourself. Servers are not sandboxed and plugins run
with your user rights (see the Security section of the README).
