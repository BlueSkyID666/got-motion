# Got Motion

Modern Marble Blast-style arcade prototype with a standalone external level editor.

## Requirements

- Node.js `22.15.0`
- npm

If you use `nvm`, run:

```bash
nvm use
```

On a fresh machine:

```bash
npm install
```

## Run The Game

```bash
npm run game
```

Open:

```text
http://127.0.0.1:5173/
```

## Run The Level Editor

```bash
npm run editor
```

Open:

```text
http://127.0.0.1:5173/editor.html
```

## Production Preview

```bash
npm run build
npm run preview:game
```

Or for the editor:

```bash
npm run build
npm run preview:editor
```

## Cross-Machine Workflow

Use real level files for anything you want to move between machines.

- `Save Draft` and autosave live in browser storage and do not sync automatically.
- `Save File` or `Download JSON` creates portable `.level.json` files.
- Place shipped routes in `src/game/content/serialized/levels/`.

Recommended flow:

1. Edit a route in the external editor.
2. Save it as a `.level.json` file.
3. Commit that file to git.
4. Pull on the other machine.

## Project Structure

- `index.html`: main game entrypoint
- `editor.html`: standalone level editor entrypoint
- `src/game/`: runtime orchestration, simulation, progression
- `src/editor/`: external level editor
- `src/game/content/serialized/`: JSON-backed level format and registry

More architecture notes live in [src/README.md](./src/README.md).

## Install as a Desktop App

Got Motion ships as a Progressive Web App. After the GitHub Pages workflow has deployed (every push to `main` triggers it), the live build is at:

> **https://jhando95.github.io/got-motion/**

To install it as a desktop app:

### Windows (Chrome or Edge)

1. Open Chrome or Edge and visit the URL above.
2. The address bar will show a small **install icon** on the right side (a monitor with a down-arrow). Click it.
3. Click **Install** in the popup.
4. Got Motion now lives in your Start Menu and on your desktop. Launching it opens the game in a standalone window with no browser chrome.

If the install icon isn't visible, open the browser's **three-dot menu → Install Got Motion**.

### macOS (Chrome or Edge)

Same as Windows. The installed app shows up in `~/Applications` and Spotlight.

### iOS / Android

1. Open the URL in Safari (iOS) or Chrome (Android).
2. **Share → Add to Home Screen** (iOS) or **three-dot menu → Add to Home Screen** (Android).
3. Got Motion appears as a launcher icon on the home screen.

### Why it works

The app ships with a Web App Manifest (`public/manifest.webmanifest`) and a service worker (`public/sw.js`) that caches the built bundle. After your first visit while online, the game loads instantly and works fully offline (except for the Community tab, which still needs an internet connection to talk to Supabase).

### How the auto-deploy works

The PWA is auto-deployed by `.github/workflows/deploy-pages.yml` on every push to `main`. The workflow uses `actions/configure-pages@v5` with `enablement: true`, so the very first run **automatically enables Pages on the repository** — no manual settings click required.

After the first push to `main`, wait ~2 minutes and visit https://jhando95.github.io/got-motion/ to confirm the deploy succeeded. The Actions tab on github.com shows the build + deploy progress.

If a deploy ever fails, the **Actions** tab on github.com surfaces the error. Common cause: the build fails because of a TypeScript error — fix it and push again.

## Community Hosting Setup

Got Motion's Community feature uses [Supabase](https://supabase.com) for the backend. To enable it locally:

1. Create a free Supabase account at https://supabase.com (no credit card required).
2. Create a new project (any region).
3. In the Supabase dashboard, go to **Settings → API**. Copy the **Project URL** and the **anon public** key.
4. Create a `.env` file at the repo root by copying `.env.example`:
   ```bash
   cp .env.example .env
   ```
   Paste your Project URL and anon key into the `.env` file.
5. Apply the database migration: in the Supabase dashboard, go to **SQL Editor → New query**, paste the contents of `supabase/migrations/20260414_community_levels.sql`, click **Run**.
6. Configure auth providers: **Authentication → Providers**. Enable GitHub, Google, and Discord. For each:
   - Create an OAuth app at the provider's developer console (GitHub: https://github.com/settings/developers; Google: https://console.cloud.google.com; Discord: https://discord.com/developers)
   - Use the callback URL Supabase gives you on each provider's setup page
   - Paste the resulting Client ID and Client Secret into Supabase
7. **Authentication → URL Configuration**: add `http://localhost:5173/**` and `http://127.0.0.1:5173/**` to the redirect URLs.

8. Verify the setup with:

   ```bash
   npm run verify:community
   ```

   This is a read-only check that your `.env`, tables, RLS, and RPC are wired up correctly. Nothing is written to your project. Re-run anytime you change the config.

9. To avoid landing on an empty Community tab on first visit, sign in and publish one or two of your own Forge levels as seed content. (The `Publish` button appears on each entry in the Forge hub once you're signed in.) Two seed levels — one easy, one harder — is enough to make the tab feel alive.

Restart `npm run game` and the Community tab should now show real published levels.

If Community is not configured, the tab still loads but shows an "offline" banner instead of crashing. The rest of the game works normally without Supabase.
