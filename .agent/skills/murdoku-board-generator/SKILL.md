---
name: murdoku-board-generator
description: Generate and register a playable Murdoku game board from a local PDF or image. Use when adding a new board to this repository, especially when the source contains the board grid and a people/suspect list that must become interactive hit areas.
compatibility: Requires the repository's pnpm toolchain. PDF sources should have Poppler utilities (pdfinfo, pdftoppm, and pdftotext) available; image inspection can use Python/Pillow when available.
---

# Murdoku board generator

Turn a supplied Murdoku PDF/image into a board definition and the local asset required by the SPA. The generic game page already handles routing, labels, dragging, crosses, person placement, undo, and localStorage. Do not duplicate that behavior in a board file.

## Inputs

Accept a local source path, usually a PDF or PNG/JPEG, plus any metadata the user supplied:

- required or inferable slug, such as `red-board`;
- display title and subtitle;
- grid dimensions;
- people names and their label IDs;
- optional theme, status, and solved state.

If the source does not make the people order or grid dimensions unambiguous, inspect it and ask before registering incorrect hit areas. Do not invent suspect names when they can be read from the source.

## Repository contract

This repository expects these files:

```text
public/boards/<slug>.png       # rendered/copy of the source artwork
src/boards/<slug>.ts            # board-specific definition
src/boards/index.ts             # registry entry
```

The definition must satisfy `BoardDefinition` from `src/boards/types.ts`:

```ts
import type { BoardDefinition } from './types'

export const redBoard = {
  slug: 'red-board',
  title: 'Display title',
  subtitle: 'Optional subtitle',
  image: '/boards/red-board.png',
  previewPosition: 'center',
  size: 12,
  dimensions: '12×12',
  suspects: 12,
  status: 'ESPECIALISTA',
  theme: 'green',
  storageKey: 'murdoku-grid-game-state-v1-red-board',
  boardArea: {
    left: '53.45%',
    top: '30.1%',
    width: '44.6%',
    height: '57.72%',
  },
  people: [
    { id: 'A', name: 'Ana' },
    { id: 'B', name: 'Bruno' },
  ],
  hitAreas: [
    { left: '2%', top: '20%', width: '10%', height: '14%' },
    { left: '15%', top: '20%', width: '10%', height: '14%' },
  ],
} satisfies BoardDefinition
```

`people` and `hitAreas` are parallel arrays. The hit area at index `n` must select the person at `people[n]`. IDs are explicit source data; do not derive them from the array index. This supports special IDs such as `V` for Verônica.

`boardArea` and every `hitAreas` rectangle are percentages of the full source image, not percentages of the board crop. All four values are required, including `height`.

Register the new file in `src/boards/index.ts`:

```ts
import type { BoardDefinition } from './types'
import { redBoard } from './red-board'
import { greenBoard } from './green-board'

export { redBoard, greenBoard }

export const boardDefinitions: readonly BoardDefinition[] = [
  greenBoard,
  redBoard,
]
```

Use a unique `storageKey`. Existing game state is keyed by it, so never reuse another board's key.

## Workflow

### 1. Inspect the source

For a PDF, inspect metadata and text before rendering:

```bash
pdfinfo "$INPUT"
pdftotext -layout "$INPUT" /tmp/murdoku-board.txt
```

Render a working copy for visual coordinate inspection:

```bash
mkdir -p /tmp/murdoku-board
pdftoppm -png -r 160 -singlefile "$INPUT" /tmp/murdoku-board/source
```

For an image source, record its dimensions with `file` or Pillow. Use the image-reading tool to inspect the rendered source. Text extraction helps identify names, but visual inspection is authoritative for board and portrait coordinates.

Do not add `/tmp` artifacts to the repository.

### 2. Create the public asset

- For a PDF, put the rendered PNG at `public/boards/<slug>.png`.
- For an image source, copy it to the same location, converting to PNG only if it improves browser compatibility.
- Keep the complete page artwork if it contains both the people list and board. The game page overlays transparent controls on top of this artwork.
- Prefer a readable render around 150–200 DPI. Keep the image local; do not introduce a remote image URL or upload flow.

### 3. Measure the board overlay

Let the rendered image dimensions be `W × H`. Measure the outer game-board rectangle as pixel coordinates `(x, y, width, height)` and convert it to percentages:

```text
left   = 100 * x / W
 top   = 100 * y / H
width  = 100 * width / W
height = 100 * height / H
```

Put those values in `boardArea`. Count the actual rows/columns and set `size` to the supported square dimension. Confirm that the overlay's grid lines line up with the source grid at all four corners.

This repository currently models square boards with `size`. If a new source is rectangular, do not silently use the larger dimension. Extend `BoardDefinition` and the generic game component to use `rows`/`columns`, then update the definition and validation consistently.

### 4. Measure people hit areas

For each clickable person card or portrait, measure its rectangle in the same full-image coordinate system and convert it to percentages. Include the portrait/name card, not the clue text beneath it. Keep the order exactly aligned with `people`.

A selected person gets a colored outline and a placed person gets a gray overlay automatically; the board file only supplies geometry and identity.

### 5. Generate and register the board

Create `src/boards/<slug>.ts` with `satisfies BoardDefinition`, copy the asset, and update `src/boards/index.ts`. Do not add board-specific conditionals to `src/App.tsx`. If a new source needs behavior that the generic page does not support, improve the generic types/component first and keep the new board-specific values in its definition.

Set `dimensions` and `suspects` from the source, and choose a unique stable `storageKey`. Use one of the existing theme values unless the generic home page is intentionally extended with a new theme.

### 6. Verify

Run:

```bash
pnpm build
pnpm lint
```

Then verify:

- `/` contains the new board card;
- `/<slug>` loads the source artwork;
- the board overlay aligns with every tile;
- every portrait selects the expected person;
- labels, crosses, placement, undo, and localStorage work;
- refreshing the new route retains its state;
- another board's state is unaffected;
- there are no duplicate slugs or storage keys.

## Important constraints

- Keep board artwork and definitions local to this repository.
- Never manually edit `pnpm-lock.yaml`.
- Use `pnpm` for dependency changes.
- Prefer typed definitions and `unknown` when validating parsed data; never introduce `any`.
- Preserve the generic game logic. A board file should describe data, not implement mouse handlers or React UI.
