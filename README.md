# Murdoku App

A browser-based way to play Murdoku logic-puzzle PDFs without drawing over them during a Discord screenshare.

This started when a friend and I wanted an easier way to play the Murdoku puzzles available online. I opened my Pi coding agent and created this abomination. A complete videcoded slop that worked very well for us to play.

## What it does

- Presents playable Murdoku boards in the browser.
- Lets you place suspects, mark cells, and add crosses while solving.
- Supports undo and automatic local progress saving.
- Checks solutions when a board provides one.
- Discovers board definitions automatically from the `boards/` directory.

## Development

This project uses React, TypeScript, Vite, and pnpm.

```bash
pnpm install
pnpm dev
```

Useful commands:

```bash
pnpm build   # Type-check and create a production build
pnpm lint    # Run Oxlint
pnpm preview # Preview the production build locally
```

## Local board data

Board-specific TypeScript definitions and generated artwork are intentionally kept local and ignored by Git:

```text
boards/<slug>.ts
public/boards/<slug>/
```

To add a board locally, add its definition and assets in those locations. No central registry is required; the app discovers valid board definitions automatically. The shared `boards/types.ts` file remains tracked.

## Board generation skill

This repository includes a board-generator skill for your clanker at `.agents/skills/murdoku-board-generator/`. Give it a game-board PDF or image and an optional solution PDF; it extracts the board artwork, legends, suspect cards, and solution data, then generates the local assets and TypeScript definition needed to make the board playable.
