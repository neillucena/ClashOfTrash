# Clash of Trash: Windows desktop build (Electron)

Wraps the same static build the Android app uses (`../www`) in Electron. Supabase is called straight from the
page, exactly like the Android app. The Android/Capacitor project and the web server are untouched.

## Build the .exe

From the project root, double-click `build-windows-exe.bat` (or run it in a terminal). Output goes to `electron/dist`:

- `ClashOfTrash-Setup-<version>.exe`: installer (per-user, no admin needed)
- `ClashOfTrash-<version>-portable.exe`: single file, no install

Or by hand:

```
cd electron
npm install
npm run dist
```

## Try it without packaging

```
cd electron
npm install
npm start
```

F12 / Ctrl+Shift+I opens DevTools in this mode. A packaged build opens them only if launched with `--devtools`.

## After you change the game

`../www` is generated from `public/` by `npm run build:mobile` (root folder, needs `SUPABASE_URL` and
`SUPABASE_ANON_KEY`). Regenerate it, then rebuild the exe (`build-windows-exe.bat refresh` does both).
Re-run `npm run mobile:sync` too if you also want the Android app updated.

## Shortcuts in the app

F11 fullscreen, Esc leaves fullscreen, F5 / Ctrl+R reload.

## Troubleshooting

- `Cannot create symbolic link ... required privilege is not held`: turn on Windows Developer Mode
  (Settings > System > For developers) or run the terminal as Administrator, then build again.
- Windows SmartScreen says "unknown publisher": the exe is not code-signed. Click More info > Run anyway,
  or buy a code-signing certificate and add it to the `build.win` section of `package.json`.
- Newer Electron: versions 40+ need Node 22.12+ to install. This project uses Electron 39 so it works on Node 20.

## Auto-update (launcher)

The installed app (the `Setup` exe) opens a small launcher, checks the update server, downloads a newer
version if there is one, installs it and restarts. If there is no update, no internet, or the check takes
more than 12 seconds, the game simply opens. The portable exe does not self-update.

### One-time setup

1. Pick where the update files live. Easiest is a **public** GitHub repo (it can be a new, empty one just for
   releases). Edit `build.publish[0].url` in `package.json`:
   `https://github.com/YOUR-GITHUB-NAME/YOUR-REPO/releases/latest/download`
   Any other static host also works (same folder URL). Supabase Storage's free plan caps files at 50 MB, so it
   is too small for the 100 MB installer.
2. Build and install this first version once on each PC (`build-windows-exe.bat`, then run the Setup exe).
   Only builds made after the URL is set can update themselves.

### Releasing an update

1. Update the game: `npm run build:mobile` in the project root (or `build-windows-exe.bat refresh`).
2. In `electron/`, run `npm run bump` (raises the version, e.g. 1.1.0 to 1.1.1). The version MUST go up or
   nobody sees an update.
3. Build: `build-windows-exe.bat`.
4. On GitHub: Releases > Draft a new release, tag it `v1.1.1`, and upload these three files from `electron/dist`:
   - `ClashOfTrash-Setup-1.1.1.exe`
   - `ClashOfTrash-Setup-1.1.1.exe.blockmap`
   - `latest.yml`
   then click Publish. (The release must be published and not marked pre-release; `latest.yml` must be in it.)

Next time players open the game, the launcher downloads only the changed parts and restarts into the new version.
