---
name: murdoku-board-generator
description: Generate a playable Murdoku game board from a local PDF or image, optionally using a solution PDF. Extract the board artwork, object legends, and one combined suspect/clue image per person into local assets, then create the board-specific TypeScript definition discovered automatically by the SPA.
compatibility: Requires the repository's pnpm toolchain. PDF sources should have Poppler utilities (pdfinfo, pdftoppm, and pdftotext) available; image inspection can use Python/Pillow when available.
---

# Murdoku board generator

Turn a supplied Murdoku PDF/image into the separate visual pieces and typed configuration required by this repository. The gameplay page is generic: it renders the extracted board image and extracted suspect cards, then supplies labels, crosses, placement, undo, and localStorage behavior. Do not use the complete source PDF as the gameplay background.

## Inputs

Accept a local source path, usually a PDF or PNG/JPEG, plus any metadata the user supplied:

- a slug, such as `red-board`;
- display title and subtitle;
- grid dimensions;
- printed difficulty;
- optional Note/Nota text;
- people names and their label IDs;
- optional theme, status, and solved state;
- an optional solution PDF containing the letter positions for each person.

If the source does not make the people order or grid dimensions unambiguous, inspect it and ask before generating incorrect data. Do not invent suspect names when they can be read from the source.

## Repository contract

This repository expects these files:

```text
public/boards/<slug>/board.png
public/boards/<slug>/objects-occupiable.png
public/boards/<slug>/objects-non-occupiable.png
public/boards/<slug>/people/<person-id>.png
public/boards/<slug>/avatars/<person-id>.png
boards/<slug>.ts
boards/types.ts
```

The definition must satisfy `BoardDefinition` from `boards/types.ts`:

```ts
import type { BoardDefinition } from './types'

const people = [
  {
    id: 'A',
    name: 'Ana',
    image: '/boards/red-board/people/a.png',
    avatar: '/boards/red-board/avatars/a.png',
  },
]

export const redBoard = {
  slug: 'red-board',
  title: 'Display title',
  subtitle: 'Optional subtitle',
  image: '/red-board-preview.png',
  boardImage: '/boards/red-board/board.png',
  occupiableObjectsImage: '/boards/red-board/objects-occupiable.png',
  nonOccupiableObjectsImage: '/boards/red-board/objects-non-occupiable.png',
  previewPosition: 'center',
  size: 12,
  dimensions: '12×12',
  suspects: people.length,
  difficulty: 'DIFÍCIL',
  note: 'O lago pode ser ocupado.',
  status: 'DIFÍCIL',
  theme: 'green',
  solution: {
    A: 14,
  },
  storageKey: 'murdoku-grid-game-state-v1-red-board',
  people,
} satisfies BoardDefinition
```

`image` is used only by the board library preview. `boardImage` is the extracted gameplay board and must contain only the board/grid artwork, not the complete PDF page. Each `people` entry supplies one combined extracted person image containing the portrait/name and clue, plus an `avatar` image containing only the portrait artwork for placed-person tokens. IDs are explicit source data; do not derive them from the array index. This supports special IDs such as `V` for Verônica.

No registry file is needed. The SPA discovers every `.ts` file directly inside the root `boards/` directory at build time and keeps only valid `BoardDefinition` exports. `boards/types.ts` is included in the glob but has no runtime board export, so it is ignored. An empty set of board definition files in `boards/` is also valid.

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

For an image source, record its dimensions with `file` or Pillow. Use the image-reading tool to inspect the rendered source. Text extraction helps identify names, clue text, printed difficulty, and any `Note`/`Nota` text, but visual inspection is authoritative for crop coordinates.

Do not add `/tmp` artifacts to the repository.

If a solution PDF is supplied, render it separately at the same resolution. Locate each person's letter in the solution grid and record its zero-based row-major cell index (`row * size + column`). Also read the solid fill color of each person's solution marker, ignoring its darker outline, white letter, and shadows. The shared solution color map is currently:

```text
A #a55142   B #348345   C #5cabb3   D #7384c1
E #684980   F #6c384a   G #df774e   H #4f57a0
I #a3345f   J #cec5b2   K #8f94aa   L #c0a6cc
M #aa9d7e   N #a09c5a   O #484b4c   V #f1c995
```

Use these exact colors for matching labels. If a new label is present or the solution PDF establishes a different color, update `PERSON_COLORS` in `src/game/colors.ts` rather than assigning random colors in the board file. The solution PDF is an input for extraction only; do not ship the PDF or add a PDF reference to the app.

### 2. Extract the board artwork

Measure the outer board rectangle in the rendered full-page image as `(x, y, width, height)`. Crop that rectangle into:

```text
public/boards/<slug>/board.png
```

Include the board's grid, room labels, terrain, and printed objects. Include the outer border only if it is part of the board artwork. Do not include the PDF title, instructions, advertisements, or suspect list.

The generic gameplay UI places its interactive grid over the entire extracted board image. The crop should therefore be tight and should preserve the board's aspect ratio. If the board has transparent corners or an irregular shape, preserve them in the PNG rather than reverting to the full page.

For a square board, set `size` to the number of rows/columns. If a new source is rectangular, do not silently use the larger dimension; extend `BoardDefinition` and the generic game component to use `rows`/`columns` first, then generate the definition.

If the source has an object legend, crop exactly two combined legend images: one containing all objects that can be occupied and one containing all objects that cannot be occupied. Save them as `objects-occupiable.png` and `objects-non-occupiable.png`. Do not split individual objects. Reference both files from the board definition.

### 3. Capture note and metadata

If the source contains a `Note` or `Nota`, copy only its note text into the board definition's optional `note` field. The generic gameplay page renders it as a warning bubble above the suspect cards. Also set `difficulty` from the printed source value instead of guessing from the board theme.

### 4. Extract people cards and avatars

For each suspect/person, crop one combined image containing the portrait card, printed name, and clue bubble into:

```text
public/boards/<slug>/people/<id-lowercase>.png
```

Also crop only the portrait artwork inside the portrait frame, excluding the card border, name, and clue bubble, into:

```text
public/boards/<slug>/avatars/<id-lowercase>.png
```

Do not create separate portrait and clue assets. The gameplay UI uses the combined image as the clickable suspect card and the avatar image for placed-person tokens. Keep both crops readable, avoid neighboring people, and keep the `people` order identical to the source.

When the source has an ID/name mismatch, use the requested or printed label explicitly. For example, Verônica can have `id: 'V'` even when she is the last item in the list.

### 5. Generate the board TypeScript file

Create `boards/<slug>.ts` with `satisfies BoardDefinition`. Keep all board-specific facts in this file:

- title and subtitle;
- preview, gameplay, and object-legend image paths;
- grid size;
- people IDs/names;
- combined suspect-card asset paths;
- difficulty, optional note, and theme/status metadata;
- unique storage key;
- optional solution mapping from each person ID to its zero-based cell index;
- solution colors verified against `PERSON_COLORS` in `src/game/colors.ts`.

Do not add board-specific conditionals, portrait paths, names, crop coordinates, solution logic, or PDF references to `src/App.tsx`. The generic page shows a `Check` button after every person is placed when `solution` is present.

### 6. Verify

Do not edit or create a board registry file. Vite discovers every TypeScript file directly inside `boards/` at build time, so adding or removing a board file automatically changes the available boards. Run:

```bash
pnpm build
pnpm lint
```

Verify manually:

- `/` contains the new board card;
- `/<slug>` shows the extracted board only, not the complete PDF;
- the board is large and centered in the gameplay area;
- any source note appears as a warning bubble above the suspect cards;
- both object legend images appear above the board;
- when a solution was supplied, placing every suspect reveals the `Check` button;
- `Check` reports the correct result for the extracted solution and rejects an incorrect placement;
- every extracted suspect card selects the expected person;
- placed labels use the same colors as the corresponding markers in the solution PDF;
- labels, crosses, person placement, undo, and localStorage work;
- refreshing the new route retains its state;
- another board's state is unaffected;
- there are no duplicate slugs or storage keys;
- no board registry file is required; an empty set of board definition files is valid.

## Important constraints

- Keep all generated artwork local to this repository.
- Do not use a remote image URL or upload flow.
- Never manually edit `pnpm-lock.yaml`.
- Use `pnpm` for dependency changes.
- Prefer typed definitions and `unknown` when validating parsed data; never introduce `any`.
- Preserve the generic game logic. A board file describes data and asset paths; it does not implement React UI or mouse handlers.
