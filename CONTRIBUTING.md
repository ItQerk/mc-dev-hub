# Contributing

Thanks for helping! MC Dev Hub is licensed under GPL-3.0-or-later and contributions are accepted under the same license.

## Setup

```
npm install
npm start          # builds and starts the app
npm run typecheck  # must pass before you open a pull request
npm test           # logic tests; UI tests need Chromium (see README)
```

Code lives in `src/main` (Electron main process), `src/preload`, `src/renderer` (UI) and `src/shared`
(types used by both sides, including the typed IPC channels).

## Guidelines

- Keep pull requests focused and describe what and why.
- User-visible text goes to `lang/en.json` and `lang/pl.json` (same keys in both). Never hard-code UI text.
- Anything that downloads, executes or opens something must go through the helpers in `src/main/security.ts`
  (host allowlist, checksum verification, clean environment).
- Do not add third-party images, fonts, icons or sounds unless they are your own work or their license allows
  redistribution. List author, source URL and license in `THIRD_PARTY_NOTICES.md`.
- Translations: copy `lang/en.json` to `lang/<code>.json`, set `_name` and translate the values.

## Security problems

Please report them privately, see [SECURITY.md](SECURITY.md).

## Changelog

Every change that users can notice gets one line in [CHANGELOG.md](CHANGELOG.md) under `## [Unreleased]`, in the same pull request.
The format is [Keep a Changelog](https://keepachangelog.com/en/1.1.0/):

- Group entries under `### Added`, `### Changed`, `### Fixed`, `### Security`, `### Removed` or `### Deprecated`.
- Write for users, not for developers: say what is different for them, not which file you touched.
  Good: `Fixed the console freezing when a server prints a very long line.` Bad: `Refactor append().`
- One line per change, start with a verb, link the issue if there is one (`(#12)`). Use `code` for names and **bold** sparingly.
- Do not edit released versions or add dates yourself: `npm version patch|minor|major` moves the entries
  from Unreleased into the new version and stamps the date.
- Version numbers: **patch** for fixes only, **minor** for new features, **major** for breaking changes.
