# PRD: Stolash Designer — parametric cabinets and room layout

| | |
|---|---|
| Status | Draft, not ready to implement (open questions in section 12) |
| Builds on | [PRD.md](PRD.md), the v1 optimizer |
| Document version | 0.3 |
| Specified in detail | Phases 1 to 3; the room and later phases only named |

This document adds a furniture designer to the optimizer. It does not change classification, packing or board layout (PRD.md sections 11–13). The designer is a second source of parts, next to the PRO100 file.

All numbers marked as defaults are proposals until checked against cabinets the workshop has built (section 12).

## 1. Problem

Today a design is made in PRO100, exported as a formatka list and imported here. A standard cabinet is redrawn each time, and the construction rules (what runs through, groove depth, front gaps) live in the designer's head.

The goal is to design sheet-material furniture in the app, from a library of parametric cabinets or board by board, and to get the cut lists without an export step.

## 2. Phases

| Phase | Delivers | Needs |
|---|---|---|
| 1 | One parametric box: parameters, 3D preview, cut list | — |
| 2 | Box library | 1 |
| 3 | Composition: placed copies of boxes, shared parameters, one cut list | 2 |
| 4 | Room layout: walls, openings, worktops, rotation of boxes | 3 |
| 5 | Free boards with snapping | 1 |
| 6 | Hardware and drilling: hinges, runners, drawer boxes, connectors | 1 |
| 7 | Shared library, accounts | 2, PRD.md section 16 |

Design is two steps: make a box on one screen, then put boxes together on another. A wardrobe, a kitchen run and later a room are compositions of boxes.

Each phase gets its own detailed section before it is built. The order of 4, 5 and 6 is open.

### Out of scope

- Photorealistic rendering.
- Curved, angled or shaped parts. Every board is a rectangular box aligned to the axes of its assembly.
- CNC output. Revisit with phase 6.
- Appliance and decor catalogues from manufacturers.
- Reading or writing PRO100 project files.
- Structural checks such as shelf deflection.

## 3. Principles

1. **The model is the product, 3D is a view of it.** All geometry comes from pure functions that run and are tested without a browser.
2. **A cabinet is a generator of boards.** It stores parameters and produces ordinary boards. A hand-placed board (phase 5) is the same type.
3. **Finished sizes.** A board's dimensions include its edge banding, which matches PRD.md assumption 5.
4. **Local first.** Everything works with no server. Data can be exported to a file.
5. **No construction numbers in code.** Defaults live in one place, as in `src/core/settings.ts`.

## 4. Units and coordinates

- Millimetres, stored as numbers. Cut dimensions are rounded half-up to 0.1 mm when parts are produced.
- Right-handed axes: **X** to the right, **Y** up, **Z** towards the viewer.
- A cabinet's origin is its rear, left, bottom corner. A cabinet is placed in a room by a position and a rotation about Y.

## 5. Domain model

```ts
type Axis = 'x' | 'y' | 'z';
type Face = '-x' | '+x' | '-y' | '+y' | '-z' | '+z';

interface Material {
  id: string;
  name: string;        // becomes Part.material
  thickness: number;
  hasGrain: boolean;   // becomes grainLock[name]
  color: string;       // preview only
}

interface Board {
  id: string;          // stable across regeneration, e.g. "side-left", "shelf-2"
  role: BoardRole;     // side, top, bottom, rail, shelf, back, door, free
  materialId: string;
  position: Record<Axis, number>;  // minimum corner
  size: Record<Axis, number>;
  thicknessAxis: Axis; // size[thicknessAxis] equals the material thickness
  grainAxis: Axis;     // never the thickness axis
  banded: Face[];      // narrow faces only
}

interface Cabinet {
  schemaVersion: 1;
  id: string;
  name: string;
  template: 'carcass';
  params: CarcassParams;
}
```

A cabinet's boards are derived, never stored. What is stored is the template name and its parameters.

### Board to part

The optimizer's `Part` (`src/core/types.ts`) is produced as follows. With `w` the axis that is neither thickness nor grain:

| `Part` field | Value |
|---|---|
| `name` | Role name in the active language, prefixed with the cabinet name |
| `material` | `Material.name` |
| `thickness` | `Material.thickness` |
| `length` | `size[grainAxis]` |
| `width` | `size[w]` |
| `quantity` | Number of boards identical in all other fields |
| `edges.left`, `edges.right` | Banded face `-w`, `+w` |
| `edges.bottom`, `edges.top` | Banded face `-grainAxis`, `+grainAxis` |

Edge label and thickness are `null` in phase 1, so the workshop settings apply. Choosing an edge product per material is a later addition.

`grainLock[Material.name]` is `Material.hasGrain`. The user can still change it on the Materials tab.

## 6. Phase 1: carcass template

One box-shaped cabinet, wall or base. Legs, plinth, worktop and drawers are not part of it.

### Parameters

| Parameter | Values | Default |
|---|---|---|
| `W`, `H` | Outer width and height of the carcass | 600, 720 |
| `D` | Outer depth including the back, excluding overlay fronts | 560 |
| `carcassMaterial` | Material, thickness `T` | 18 mm |
| `frontMaterial` | Material, thickness `Tf` | 18 mm |
| `backMaterial` | Material, thickness `Tb` | 3 mm |
| `joint` | `sidesThrough`, `topBottomThrough` | `sidesThrough` |
| `topStyle` | `panel`, `rails` (two rails of depth `railDepth`) | `panel` |
| `railDepth` | mm | 100 |
| `back` | `overlay`, `groove`, `none` | `overlay` |
| `backMargin` | Overlay back: inset from each outer edge | 0 |
| `grooveDepth` | mm | 8 |
| `grooveOffset` | From the rear edge to the rear face of the back | 16 |
| `backClearance` | Taken off the grooved back once per dimension | 1 |
| `shelves` | Count, 0 or more | 1 |
| `shelfType` | `adjustable`, `fixed` | `adjustable` |
| `shelfClearance` | Each side, adjustable shelves only | 1 |
| `shelfSetback` | From the front edge of the carcass | 20 |
| `doors` | 0, 1, 2 | 1 |
| `doorMount` | `overlay`, `inset` | `overlay` |
| `reveal` | Overlay: from the carcass outline. Inset: from the opening | 2 |
| `doorGap` | Between two doors | 3 |

### Formulas

Carcass board depth `Dc` is `D − Tb` with an overlay back, otherwise `D`. Boards other than the back start at `z = D − Dc`.

| Board | Qty | Size | Grain | Banded |
|---|---|---|---|---|
| Side, `sidesThrough` | 2 | `H` × `Dc` | vertical | front |
| Top, bottom, `sidesThrough` | 1 + 1 | `W − 2T` × `Dc` | width | front |
| Side, `topBottomThrough` | 2 | `H − 2T` × `Dc` | vertical | front |
| Top, bottom, `topBottomThrough` | 1 + 1 | `W` × `Dc` | width | front |
| Rail (replaces the top) | 2 | top width × `railDepth` | width | front rail: front. Rear rail: none |
| Shelf | `shelves` | `W − 2T − 2c` × `Ds − shelfSetback` | width | front |
| Back, `overlay` | 1 | `W − 2·backMargin` × `H − 2·backMargin` | vertical | none |
| Back, `groove` | 1 | `W − 2T + 2g − k` × `H − 2T + 2g − k` | vertical | none |
| Door, `overlay` | `n` | `(W − 2r − (n−1)·doorGap) / n` × `H − 2r` | vertical | all four |
| Door, `inset` | `n` | `(W − 2T − 2r − (n−1)·doorGap) / n` × `H − 2T − 2r` | vertical | all four |

Sizes are written width × height for backs and doors, height × depth for sides, and width × depth for horizontal boards.

- `c` is `shelfClearance` for adjustable shelves, 0 for fixed.
- `Ds` is the clear depth in front of the back: `Dc − grooveOffset − Tb` with a grooved back, otherwise `Dc`. The shelf's front edge is `shelfSetback` behind the carcass front.
- `g` is `grooveDepth`, `k` is `backClearance`, `r` is `reveal`, `n` is `doors`.
- Shelves are spaced evenly in the clear height. Position affects the preview only.
- Rails take the place of the top, one flush with the front and one flush with the rear. With a grooved back the rear rail position needs checking against a real cabinet.
- The groove itself is a machining operation. Phase 1 lists it as a note on the cabinet and does not put it in the cut list.

### Validation

The cabinet is not generated, and the field says why, when:

- any board dimension is 0 or less,
- `grooveDepth ≥ T`,
- doors are inset and `shelfSetback < Tf`,
- a shelf count does not fit in the clear height.

A board too large for the sheet is not a design error. The optimizer already reports it.

## 7. Phase 1: screens

- A **Design** view next to the current cut-list page, reached from the header.
- Left: parameter form. Right: 3D view with orbit, zoom, front/side/top views, and a switch to hide the fronts.
- Below: the board list with name, material, dimensions, quantity and banded edges. Selecting a row highlights the board.
- **Make cut lists** replaces the current part list with the cabinet's parts and goes to Set up, as a file import does (PRD.md section 6). The Columns tab has nothing to show for a designed list.
- The last edited cabinet and its materials are stored and restored on reload.
- All strings in English and Polish. Part names are fixed when the parts are produced and then behave as imported data.

## 8. Phases 2 and 3: library and composition

### Model

```ts
interface Box {
  schemaVersion: 1;
  id: string;
  name: string;
  template: 'carcass';
  params: CarcassParams;
  links?: Partial<Record<NumericParam, { parameter: string; offset: number }>>;  // phase 3
}

interface PlacedBox extends Box {
  sourceId?: string;                 // library box it was copied from, for reference only
  placement: Placement;
}

type Placement =
  | { kind: 'free'; position: Record<Axis, number> }
  | { kind: 'attached'; to: string; side: '-x' | '+x' | '-y' | '+y'; offset: Record<Axis, number> };

interface Composition {
  schemaVersion: 1;
  id: string;
  name: string;
  parameters: { id: string; name: string; value: number }[];
  boxes: PlacedBox[];
}
```

`Box` replaces `Cabinet` of section 5.

### Phase 2: box library

- The Design screen edits one box. It has a name and can be saved, saved as a new box, opened and deleted.
- A box needs a name to be saved. Its name prefixes its part names.
- Opening another box or starting a new one asks first when there are unsaved changes. Deleting always asks.
- The box being edited is restored on reload, saved or not.
- Storage is behind its own `LibraryStore` interface with asynchronous methods. It starts on `localStorage`, which is enough for parameter sets, and moves to IndexedDB if the data outgrows it. `ProjectStore` stays as it is.
- Export and import as a JSON file. This is the backup, and the way to share until phase 7.
- Ids are UUIDs and every stored object has `schemaVersion`.

### Phase 3: composition

- A second screen places boxes from the library side by side and on top of each other, with snapping to faces and the floor, and exact position fields.
- **Placing copies the box.** Later changes to the library box do not reach the copy, and changes to a placed box do not reach the library.
- A placed box can be edited with the same form as in the library. This changes that box only.
- Overlapping boxes are marked. Rotation arrives with the room in phase 4.
- **Make cut lists** covers every box in the composition. Parts of different boxes keep their own names and share strips.
- Doors, worktops, plinths and filler strips that span several boxes are not part of phase 3.

### Attachment

Boxes stay together when sizes change.

- **Snapping attaches by default.** A box snapped to the left, right, top or bottom of another follows that face when either box changes size. The user can place without attaching, or detach later, and the box then keeps its current position.
- A box is attached to at most one other box, and cannot be attached to one that follows it. Attached boxes form chains that start at a free box.
- Aligned by default: side by side, bottoms and backs are level; stacked, left edges and backs are level. `offset` shifts from that alignment. Along the side's own direction it is a gap.
- With `a` the box attached to, on side `+x`: `x = a.x + a.W + offset.x`, `y = a.y + offset.y`, `z = a.z + offset.z`. The other sides follow the same rule. Sizes are carcass outlines, so overlay doors do not push neighbours.
- A box grows to the right, up and forward from its position, except that one attached on `-x` or `-y` grows away from the face it is attached to.
- Deleting a box frees the boxes attached to it, where they are.
- Attachment moves one box with another. It does not resize anything. A box that then overlaps a third one is marked.

### Shared parameters

For changing many boxes at once, for example every depth.

- The user creates, renames and deletes parameters of a composition. Each has a name and a value in millimetres.
- Any numeric field of a box can hold its own value or be linked to a parameter, with an offset: `field = parameter + offset`. A shelf unit 20 mm shallower than the rest is `depth − 20`.
- Changing a parameter updates every linked box. A box that becomes invalid is marked, and blocks the cut list.
- Unlinking a field, or deleting the parameter, keeps the current value as the field's own.
- A library box may carry links, by parameter name, with its own value as the fallback. On placing it, a parameter of the same name in the composition wins. A missing one is created from the box's value.
- Version 1 links numbers only. Choices (back type, door mount), materials and formulas over several parameters are later additions.

## 9. Architecture

| Path | Contents |
|---|---|
| `src/design/core` | Model, carcass template, validation, board-to-part. Pure, no DOM, no 3D library |
| `src/design/ui` | Form, board list, 3D view |
| `src/store` | Adds `LibraryStore` and, in phase 3, composition storage |

- 3D: three.js with react-three-fiber, loaded only when the Design view opens, so the cut-list page stays as light as it is. Check the versions against React 19.3 before pinning.
- No CAD kernel. Boards are boxes.
- `src/design/core` may import types from `src/core`. `src/core` never imports from `src/design`.

## 10. Phase 1 acceptance

Default workshop settings, algorithm `optimized`, grain lock as set by the materials (carcass and front have grain, back has none).

### A. Base box, overlay back

`W` 600, `H` 720, `D` 560, all defaults.

| Board | Qty | Length × width × thickness | Banded |
|---|---|---|---|
| Side | 2 | 720 × 557 × 18 | one long edge |
| Top | 1 | 564 × 557 × 18 | one long edge |
| Bottom | 1 | 564 × 557 × 18 | one long edge |
| Shelf | 1 | 562 × 537 × 18 | one long edge |
| Back | 1 | 720 × 600 × 3 | none |
| Door | 1 | 716 × 596 × 18 | four edges |

Through the optimizer this gives:

- one L1 strip 2760 × 557 holding both sides, the top and the bottom,
- one L1 strip 2760 × 537 holding the shelf,
- one unbanded strip 2760 × 600 × 3 holding the back,
- the door as `finishedPart`.

### B. Wall box, grooved back, two inset doors

`W` 800, `H` 720, `D` 320, `back` `groove`, `shelves` 2, `doors` 2, `doorMount` `inset`, `doorGap` 2.

| Board | Qty | Length × width × thickness | Banded |
|---|---|---|---|
| Side | 2 | 720 × 320 × 18 | one long edge |
| Top | 1 | 764 × 320 × 18 | one long edge |
| Bottom | 1 | 764 × 320 × 18 | one long edge |
| Shelf | 2 | 762 × 281 × 18 | one long edge |
| Back | 1 | 699 × 779 × 3 | none |
| Door | 2 | 680 × 379 × 18 | four edges |

The back's length is its height, because `length` follows the grain axis even on a material without grain.

### C. Behaviour

1. Changing a parameter updates the preview and the board list without a button.
2. No two boards of a cabinet overlap, except a grooved back inside its grooves.
3. An invalid value shows its reason and keeps the last valid preview.
4. Reload restores the box.
5. The PRO100 import works as before, and PRD.md section 17 still passes.

## 11. Risks

- **Sheet size is one global setting.** A 3 mm back board usually comes in a different sheet from 18 mm board. Phase 1 may need sheet size per material, which changes the optimizer.
- **Backs go through the strip logic.** An unbanded back is ordered as part of a strip. If the wholesaler cuts backs to size, they need their own list.
- **Hardware data.** Manufacturer drawings and CAD files have their own terms of use. Check them before putting such data in the repository or a shared library.
- **Free board editing** (phase 5) is mostly interaction design and is the hardest phase to estimate.

## 12. Open questions

Answer these before the status changes to ready.

1. Which 3–5 real cabinets, with their correct cut lists, become acceptance cases? Scenarios A and B are computed from the formulas above and prove nothing about workshop practice.
2. Which joint, back style and top style are actually the usual ones, and are the default numbers right?
3. Does `D` include the back, as proposed?
4. Are drawers needed in phase 1? They are left to phase 6 because box sizes depend on the runner.
5. Are fronts made in-house or ordered finished? How should four-edge fronts appear?
6. How are backs bought, and on what sheet size?
7. Who uses the designer: the one workshop user, or others?
8. Is the room view (phase 4) for planning only, or to show clients?
9. Is room planning more urgent than hardware and free boards?
