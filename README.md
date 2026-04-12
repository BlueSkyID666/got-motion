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
