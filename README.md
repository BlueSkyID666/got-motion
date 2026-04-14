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

Restart `npm run game` and the Community tab should now show real published levels.

If Community is not configured, the tab still loads but shows an "offline" banner instead of crashing. The rest of the game works normally without Supabase.
