# Blockjob — HTML game → macOS `.dmg` pipeline

Electron wrapper + GitHub Actions workflow. The `.dmg` is built on a `macos-latest`
runner because DMG authoring requires Apple's tooling and cannot run on Windows.

## Layout

- `main.js` — Electron main process (1280×720 window, loads `game/index.html`)
- `game/index.html` — the game. Drop the single-file HTML prototype here.
- `.github/workflows/dmg.yml` — builds `Blockjob-<version>-mac.dmg`

## Using it

Local test (any OS):

    npm install
    npm start

Release to players:

1. Push this repo to your GitHub account.
2. `git tag v0.1.0 && git push origin v0.1.0` (or run the workflow manually from
   the Actions tab via *Run workflow*).
3. Grab `Blockjob-0.1.0-mac.dmg` from the workflow artifact, or from the draft
   GitHub release that the workflow creates on tags.

Bump `version` in `package.json` before each tag so filenames don't collide.

## Notes on distribution

- Builds are **unsigned**. On macOS players right-click → *Open* the first time
  (Gatekeeper warning for apps without a Developer ID certificate, $99/yr Apple
  Developer Program).
- Add the icon by dropping `build/icon.icns` (with `build/icon.ico` for the
  Windows build) — electron-builder picks it up automatically.
- GitHub Actions free tier counts **macOS minutes at 10×** — a public repo is
  unmetered, a private repo burns ~10 min of quota per DMG. Prefer public.
