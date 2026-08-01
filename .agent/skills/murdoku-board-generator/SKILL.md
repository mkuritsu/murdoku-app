---
name: murdoku-board-generator
description: Generate and register a playable Murdoku game board from a local PDF or image. Extract the board artwork, suspect portraits, and clue cards into local assets, then create the board-specific TypeScript definition required by the SPA.
compatibility: Requires the repository's pnpm toolchain. PDF sources should have Poppler utilities (pdfinfo, pdftoppm, and pdftotext) available; image inspection can use Python/Pillow when available.
---

# Murdoku board generator

Turn a supplied Murdoku PDF/image into the separate visual pieces and typed configuration required by this repository. The gameplay page is generic: it renders the extracted board image and extracted suspect cards, then supplies labels, crosses, placement, undo, and localStorage behavior. Do not use the complete source PDF as the gameplay background.

## Inputs

Accept a local source path, usually a PDF or PNG/JPEG, plus any metadata the user supplied:

- a slug, such as `red-board`;
- display title and subtitle;
- grid dimensions;
- people names and their label IDs;
- optional theme, status, and solved state.

If the source does not make the people order or grid dimensions unambiguous, inspect it and ask before generating incorrect data. Do not invent suspect names when they can be read from the source.

## Repository contract

This repository expects these files:

```text
public/boards/<slug>/board.png
public/boards/<slug>/people/<person-id>.png
public/boards/<slug>/people/<person-id>-clue.png    # optional
src/boards/<slug>.ts
src/boards/index.ts
```

The definition must satisfy `BoardDefinition` from `src/boards/types.ts`:

```ts
import type { BoardDefinition } from './types'

const people = [
  {
    id: 'A',
    name: 'Ana',
    portrait: '/boards/red-board/people/a.png',
    clueImage: '/boards/red-board/people/a-clue.png',
  },
]

export const redBoard = {
  slug: 'red-board',
  title: 'Display title',
  subtitle: 'Optional subtitle',
  image: '/red-board-preview.png',
  boardImage: '/boards/red-board/board.png',
  previewPosition: 'center',
  size: 12,
  dimensions: '12×12',
  suspects: people.length,
  status: 'ESPECIALISTA',
  theme: 'green',
  storageKey: 'murdoku-grid-game-state-v1-red-board',
  people,
} satisfies BoardDefinition
```

`image` is used only by the board library preview. `boardImage` is the extracted gameplay board and must contain only the board/grid artwork, not the complete PDF page. Each `people` entry supplies the extracted portrait card and, when available, its clue card. IDs are explicit source data; do not derive them from the array index. This supports special IDs such as `V` for Verônica.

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

For an image source, record its dimensions with `file` or Pillow. Use the image-reading tool to inspect the rendered source. Text extraction helps identify names and clue text, but visual inspection is authoritative for crop coordinates.

Do not add `/tmp` artifacts to the repository.

### 2. Extract the board artwork

Measure the outer board rectangle in the rendered full-page image as `(x, y, width, height)`. Crop that rectangle into:

```text
public/boards/<slug>/board.png
```

Include the board's grid, room labels, terrain, and printed objects. Include the outer border only if it is part of the board artwork. Do not include the PDF title, instructions, advertisements, or suspect list.

The generic gameplay UI places its interactive grid over the entire extracted board image. The crop should therefore be tight and should preserve the board's aspect ratio. If the board has transparent corners or an irregular shape, preserve them in the PNG rather than reverting to the full page.

For a square board, set `size` to the number of rows/columns. If a new source is rectangular, do not silently use the larger dimension; extend `BoardDefinition` and the generic game component to use `rows`/`columns` first, then generate the definition.

### 3. Extract people and clues

For each suspect/person, crop the portrait card into:

```text
public/boards/<slug>/people/<id-lowercase>.png
```

The portrait crop should include the printed portrait and name but not the clue bubble beneath it. If the source has a separate clue bubble/card, crop it into:

```text
public/boards/<slug>/people/<id-lowercase>-clue.png
```

Keep each crop readable at the size of a sidebar card. The gameplay UI uses each portrait directly as a clickable button, so no full-page hit-area overlay is needed. Keep the `people` order identical to the source and ensure every entry points at the correct extracted image.

When the source has an ID/name mismatch, use the requested or printed label explicitly. For example, Verônica can have `id: 'V'` even when she is the last item in the list.

### 4. Generate the board TypeScript file

Create `src/boards/<slug>.ts` with `satisfies BoardDefinition`. Keep all board-specific facts in this file:

- title and subtitle;
- preview and gameplay image paths;
- grid size;
- people IDs/names;
- portrait/clue asset paths;
- theme/status metadata;
- unique storage key.

Do not add board-specific conditionals, portrait paths, names, crop coordinates, or PDF references to `src/App.tsx`.

### 5. Register and verify

Update `src/boards/index.ts`, then run:

```bash
pnpm build
pnpm lint
```

Verify manually:

- `/` contains the new board card;
- `/<slug>` shows the extracted board only, not the complete PDF;
- the board is large and centered in the gameplay area;
- every extracted portrait selects the expected person;
- labels, crosses, person placement, undo, and localStorage work;
- refreshing the new route retains its state;
- another board's state is unaffected;
- there are no duplicate slugs or storage keys.

## Important constraints

- Keep all generated artwork local to this repository.
- Do not use a remote image URL or upload flow.
- Never manually edit `pnpm-lock.yaml`.
- Use `pnpm` for dependency changes.
- Prefer typed definitions and `unknown` when validating parsed data; never introduce `any`.
- Preserve the generic game logic. A board file describes data and asset paths; it does not implement React UI or mouse handlers.
