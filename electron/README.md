# Clash of Trash: Windows desktop build (Electron)

Wraps the same static build the Android app uses (`../www`) in Electron. Supabase is called straight from the
page, exactly like the Android app. The Android/Capacitor project and the web server are untouched.

## Build the .exe

From the project root, double-click `build-windows-exe.bat`. Output goes to `electron/dist`:

- `ClashOfTrash-Setup-<version>.exe`: installer (per-user, no admin needed)
- `ClashOfTrash-<version>-portable.exe`: single file, no install

Or by hand: `cd electron`, `npm install`, `npm run dist`.

Try it without packaging: `cd electron`, `npm install`, `npm start` (skips the launcher and plays from `./www`).

## How players get updates (launcher)

Every time the game opens, a small launcher window:

1. downloads `game-update/manifest.json` from your GitHub repo (address in `update-config.json`),
2. compares the SHA-256 of every game file with the player's copy,
3. downloads only the files that changed (into a staging folder, so a failed download never breaks the game),
4. swaps them in and opens the game.

If there is no internet, GitHub is down or anything fails, the game opens with the copy the player already has.
The player's copy lives in `%APPDATA%\Clash of Trash\www-content` (the exe ships the first copy).
Works for both the Setup and the portable exe.

### Sending an update

1. Change the game as usual.
2. Run `publish-update.bat` in the project root. Use `publish-update.bat refresh` if `public/` changed: it
   regenerates `www/` first (needs `SUPABASE_URL` and `SUPABASE_ANON_KEY` set). It builds `game-update/`,
   commits it and pushes it to GitHub.
3. Done. Players get it the next time they open the game. GitHub can take a few minutes to show new files.

The repo must be **public** for players to download from it. No version numbers to bump and no releases to
upload: the manifest hashes decide what changed.

### When a new exe is needed

Only when something outside the game files changes: `electron/main.js`, `launcher.html`, the icon, or the
Electron version. Then run `npm run bump` in `electron/` (so the version goes up), rebuild with
`build-windows-exe.bat`, and give players the new Setup exe. Installing it keeps their login and saves.

## Shortcuts in the app

F11 fullscreen, Esc leaves fullscreen, F5 / Ctrl+R reload, F12 or Ctrl+Shift+I developer tools.

## Troubleshooting

- `Cannot create symbolic link ... required privilege is not held`: turn on Windows Developer Mode
  (Settings > System > For developers) or run the terminal as Administrator, then build again.
- Windows SmartScreen says "unknown publisher": the exe is not code-signed. Click More info > Run anyway,
  or buy a code-signing certificate and add it to the `build.win` section of `package.json`.
- Newer Electron: versions 40+ need Node 22.12+ to install. This project uses Electron 39 so it works on Node 20.
- A player's game files look broken: delete `%APPDATA%\Clash of Trash\www-content` and reopen the game; it
  starts again from the built-in copy and re-downloads the updates.
