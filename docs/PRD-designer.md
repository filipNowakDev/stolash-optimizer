# PRD: Stolash Designer — parametric cabinets and room layout

| | |
|---|---|
| Status | Draft, not ready to implement (open questions in section 12) |
| Builds on | [PRD.md](PRD.md), the v1 optimizer |
| Document version | 0.5 |
| Specified in detail | Phases 1 to 4; the room and later phases only named |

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
| 3 | Custom boxes, built board by board | 2 |
| 4 | Composition: placed copies of boxes, shared parameters, one cut list | 2 |
| 5 | Room layout: walls, openings, worktops, rotation of boxes | 4 |
| 6 | Hardware and drilling: hinges, runners, drawer boxes, connectors | 1 |
| 7 | Shared library, accounts | 2, PRD.md section 16 |

Design is two steps: make a box on one screen, then put boxes together on another. A wardrobe, a kitchen run and later a room are compositions of boxes.

Each phase gets its own detailed section before it is built. The order of 5 and 6 is open.

### Out of scope

- Photorealistic rendering.
- Curved edges, for now. Shaped boards and angles use straight edges (section 8).
- CNC output. Revisit with phase 6.
- Appliance and decor catalogues from manufacturers.
- Reading or writing PRO100 project files.
- Structural checks such as shelf deflection.

## 3. Principles

1. **The model is the product, 3D is a view of it.** All geometry comes from pure functions that run and are tested without a browser.
2. **A cabinet is a generator of boards.** It stores parameters and produces ordinary boards. A hand-placed board (phase 3) is the same type.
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

### Two bodies (split)

`split` (mm from the floor to the joint, 0 for one body) makes a cabinet of a lower and an upper body in one box: the sides and the back are cut at the joint (`side-left`, `side-left-upper`, `back`, `back-upper`, …) and the top is doubled (`top-lower` under the joint, `bottom-upper` over it, the joint between them). It works with legs, with sides to the floor and without either, as the joint is measured from the floor. **Fronts are never changed by it**: doors keep their size and place, as do drawer fronts. Shelves are made for each body (`shelf-upper-1`). The back of a grooved or rebated box reaches into the slot of its own body's top or bottom. A blind front cannot be combined with a split.

A custom box that has the boards `side-left`, `side-right`, `bottom` and `top` (a converted carcass, an open cabinet, the wardrobe) has the same option in its settings (`splitBox.ts`); it cuts `side-left`, `side-right`, `divider` and `back`. Shelves are not moved: check that none lies in the double top. The joint follows the legs. A joint that leaves no room is refused. The settings (and the carcass form) have a button that removes the split again.

With a compartment picked on the drawing board, **the lower / upper board of the compartment into the joint** turns the fixed board across the whole box that bounds it into the joint: the double top is centred on that board, so the joint is under the gap between the fronts of the compartments over and under it, and what was measured from the board (fronts, drawer stacks) is measured from the joint to the same place, so no front moves. Drawers of the two compartments are laid out again (as many, of the same kind) and shelves spaced between their edges spread over what is left. Fronts next to the joint are measured from it, so changing the gaps (`reveal`, `doorGap`) regenerates their sizes as it does elsewhere. Removing the split leaves one shelf (`shelf-joint`) in the middle of the joint where fronts were measured from it. Not offered for the box's own top and bottom, for a board that does not reach side to side, or when the box is split already.

### Validation

The cabinet is not generated, and the field says why, when:

- any board dimension is 0 or less,
- `grooveDepth ≥ T`,
- doors are inset and `shelfSetback < Tf`,
- a shelf count does not fit in the clear height,
- with a split, either body has no clear height left for its top, bottom and shelves, or a blind front is set.

A board too large for the sheet is not a design error. The optimizer already reports it.

## 7. Phase 1: screens

- A **Design** view next to the current cut-list page, reached from the header.
- Left: parameter form. Right: 3D view with orbit, zoom, front/side/top views, and a switch to hide the fronts.
- Below: the board list with name, material, dimensions, quantity and banded edges. Selecting a row highlights the board.
- **Make cut lists** replaces the current part list with the cabinet's parts and goes to Set up, as a file import does (PRD.md section 6). The Columns tab has nothing to show for a designed list.
- The last edited cabinet and its materials are stored and restored on reload.
- All strings in English and Polish. Part names are fixed when the parts are produced and then behave as imported data.

## 8. Phases 2 to 4: library, custom boxes and composition

### Model

```ts
interface Box {
  schemaVersion: 1;
  id: string;
  name: string;
  template: 'carcass';
  params: CarcassParams;
  links?: Partial<Record<NumericParam, { parameter: string; offset: number }>>;  // phase 4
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

### Phase 3: custom boxes

For what the templates cannot express. A box is either `carcass` (parameters) or `custom` (a list of boards). Both live in the same library.

- A custom box has an outer size and the three material thicknesses.
- A board has a material, an orientation, a grain direction, banded faces and an optional name.
- **A board stores where it starts and ends, not its size.** Along its thickness: one face and the direction it lies in. In its plane: two ends on each axis.
- A face or end is measured from the box outline (start, end, or a share of the way) or from a face of another board, plus an offset. One end may instead be a fixed length from the other.
- So boards follow the boxes and boards around them when sizes change. A board that must not move is measured from the box start.
- A parametric box can be converted to a custom one. The result follows its size and thicknesses as the template did, but the template's choices no longer apply. The conversion is one way and gets a new id.
- Boards that cannot be worked out (no size, a circular or missing reference) are reported and block the cut list.
- Boards taking the same space are listed, not blocked: a back in its grooves does that on purpose.
- Removing a board keeps the boards measured from it where they are.
- Shelves of a converted box keep their share of the height. Boards added by hand are not spaced automatically.
- Dragging happens in flat front, side and top views (below), not in the 3D view.

### Shapes and angles

Needed for fillers under a sloped roof, for a 45° corner in a room, and for any shape cut from a board. Built in this order:

1. **Board shapes** (built). A board may have its own outline: a simple polygon in its plane. Each point is measured inwards from an edge of the board's rectangle, so the shape follows the board when it is resized.
2. **Cut planes.** A box has planes, such as a roof slope or an angled wall, that trim every board crossing them.
3. **Tilted and turned boards**, for a top along the roof or a diagonal front, with bevel angles noted.
4. **Turned boxes** in a composition and room, including 45°.

For shaped boards:

- The optimizer receives the **enclosing rectangle**. The part name says it is shaped, and different shapes never share a part row.
- Each distinct shape has a **dimensioned drawing**: points from the corner of the rectangle, edge lengths, angles of slanted edges and which edges are banded. Drawings print from the Design screen.
- A banded edge lying on a side of the rectangle is that side's banding in the cut list. A slanted or inner banded edge appears only on the drawing.
- An outline needs three or more points, inside the rectangle, with edges that do not cross.
- Overlap checking compares the outlines, so a board passing through a cut away corner is not an overlap.

**Corner cupboard.** The carcass template can have a **blind front** on the left or right: a fixed front over part of the opening, with **no divider behind it**, so shelves run the full width. `blindWidth` is from the outer face of the box to the free edge of the blind front. It sits either level with the door (front material, `doorGap` to the door) or inside the carcass behind it (carcass material, thickness `T`; the door covers its edge as it covers a side, and `shelfSetback` must be at least `T`). Doors share the rest of the opening. **New corner cupboard** starts at 1100 wide with 600 blind. Diagonal 45° corner cupboards are not built.

**New wardrobe** is a ready-made custom box, 1200 × 2200 × 600: full height sides, top, bottom on an 80 mm plinth, a middle divider, hanging space under one shelf on the left, four shelves on the right, an overlaid back and two doors. The hanging rail, hinges and other hardware are not modelled.

Rotating a custom board:

- A **quarter turn**, as seen from the front, side or top, keeps size, shape, grain and banding. The board turns about its middle and is kept inside the box where it fits. Boards measured from it stay where they are.
- A **tilt** is any angle, clockwise as seen in one of the three views, about the board's middle. Cut size and cut list do not change. One tilt per board; compound angles are not offered.
- Nothing is measured from a tilted board and it does not snap. Overlap checking uses where it really is.
- Bevel angles for the edges of a tilted board are not worked out yet.

### Drag editing

- Custom boxes have front, side and top views. A board is dragged to move it; the points of a shaped board are dragged to reshape it.
- A dragged face that comes close to the box outline or another board's face snaps to it and is measured from it afterwards. Otherwise the offset changes.
- Moves are in whole millimetres. Exact values stay editable in the form.
- The drawing board and the 3D view fit the window together. Doors can be hidden from the drawing board, for both views.
- A new shelf spans the widest bay between the uprights at its height.

### Gaps

A custom box has four gap settings, kept with it: round the fronts (default 2), between fronts (3), beside removable shelves (1 each side) and shelf setback from the front (20). The parametric box has the same numbers under Fronts and Shelves. Changing one moves the fronts or shelves already there and is used for new ones: an edge at the outside of the box follows the first, an edge facing another front or a shared board follows the second (half each side). A front edge set flush on purpose stays flush. Values from 0 to 50. Drawer box clearances are not settings.

### Drawer types

Each kind of drawer is one `DrawerType` (`src/design/core/drawerType.ts`), listed in `DRAWER_TYPES` (`drawerTypes.ts`): id, name, nominal lengths, depth and height it needs, whether it can be internal, its internal front choices, and the boards and hardware it makes. The menu, doors over drawers and loading old boxes all go through it, so a new product family is added there alone. Ids are stored on the boards (`board`, `merivobox-N` … `merivobox-E`) and must not change.

### Back styles

For the parametric box and for custom boxes (box settings):

- **Overlaid** (nakładane): nailed on the rear edges, behind the carcass; optional inset from the outline.
- **Rebate** (wpuszczane we frez, felc): the sides, top and bottom run the full depth and have a rebate along the rear edge as deep as the back is thick, so the back sits **flush**. `rebateWidth` (default 8) is how far it reaches into the board thickness; 1 mm total clearance.
- **Slot** (frez szczelinowy): full depth boards with a slot at a **distance from the rear edge**, `grooveDepth` deep.
- **None.**

Milling is not part of the cut list; it is stated under the parts. On a custom box the style is read from the boards, and choosing another moves the back, the depth of the carcass and where inner boards start. Drawers are not refilled: do that if the clear depth changes.

### Compartment editing

Editing by compartment rather than by board, on the front view of a custom box.

- Compartments are the gaps between uprights and **fixed** flat boards. They are worked out, not stored.
- A **removable shelf** is inside a compartment and divides nothing. It has 1 mm clearance at each side and is drawn dashed. The shelf number in the menu adds these; **Split** and dragging add fixed boards. Any flat board can be switched between the two. An adjustable shelf of the carcass template converts to a removable one.
- **Drag across** a compartment to divide it: mostly up or down makes an upright, sideways a shelf. It snaps to the middle, and keeps its proportion when the box changes size.
- **Click** a compartment to fill it: a typed number of evenly spaced shelves, a door or two doors, or remove the door. A door covers an outer board whole and half of a board shared with a neighbour.
- **Delete** a compartment, with its drawers, removable shelves and own doors: either **join** it with a neighbour (the board between goes, if it borders no other compartments) or **cut it out**, making the box narrower or lower. Cutting out needs a compartment running the whole height or width; the others keep their sizes.
- **Split** buttons halve the picked compartment side by side or top and bottom.
- **Width and height** of the picked compartment can be typed. The board shared with the next compartment on the right (or above) moves, failing that the one on the left (or below), failing that the box size changes; the menu says which. A moved board is measured from the compartment's other side afterwards, so the size holds when the box changes. A size that leaves no room next door is refused. Drawers and shelves spaced inside a resized compartment keep their heights: fill it again.
- Numbers of shelves and drawers are **typed**, and 0 removes them. The shelf number replaces the removable shelves of the picked compartment, and any drawers there; drawers likewise replace removable shelves. A new upright cuts a removable shelf in two. Drawers apply to the picked compartment and can be **external** (own fronts, replacing a door) or **internal** (no fronts), MERIVOBOX included; internal is offered first where there is a door.
- **Shift or Ctrl+click** (or "Pick several") picks more than one compartment or drawer. Doors then cover the rectangle round all of them.
- **Doors over drawers** make them inner drawers: their own fronts go, and putting drawers into a compartment that has a door does the same. MERIVOBOX N has no inner drawer and is refused. A door with an inner drawer behind it needs **Blum CLIP top 155° zero protrusion hinges** (Polish: zawiasy z zerowym uskokiem; catalogue 2024/2025, page 84), listed as hardware per door; the number of hinges and order numbers are not worked out. An inner MERIVOBOX drawer is listed as such; its front is listed as hardware with the length to cut it to (Blum catalogue pages 258-259, 262, 270-273): a metal **front piece** with fixing set, inside width − 126, for M and K; for E also either a **cross rail** (inside width − 111) or, for a **full front**, a grooved front piece and a glass design element (inside width − 104, 142.5 high). The choice is offered for internal E; a door added later gives the rail. Latch sets and BOXCOVER are not listed, and removing the door does not give the fronts back (undo does).
- **Door and fixed front:** part of the picked opening is closed by a fixed front (left or right, its width typed), the rest by a door, with no upright behind the joint. The door hangs **on the fixed front** with Blum CLIP top BLUMOTION 95° blind corner hinges, 79B9950 (listed as hardware; number taken from retailer listings, not checked against Blum's catalogue, and the gap it needs is not checked either), or on the cabinet side with ordinary ones. The fixed front keeps its width when the box grows. Drawers cannot share the opening. Mounting plates, hinge counts and the fixed front's own fixing are not listed.
- **Plinth construction:** a box (template or custom) may have a plinth, off by default, 100 mm when switched on (editable). **The box height includes it.** The sides are always outermost with the top and bottom between them (564 mm in a 600 mm box of 18 mm board), whatever joint was set. Two constructions: **adjustable legs** (the sides end level with the underside of the bottom; legs are listed as hardware, two pairs plus a pair for roughly each further 800 mm of width, an assumption; the plinth is chosen in the composition) or **sides to the floor, no legs** (the bottom sits between them, and a plinth board between the sides, is part of the box). The **offset of the plinth from the front** is typed in the box's design, 50 mm by default, for either construction; legs stand 50 mm behind it. On the wardrobe preset either replaces its fixed plinth board.
- **Plinth (cokół) in the composition:** chosen by sides (front, left, right, back). It **follows the outline, seen from above, of all the boxes on legs standing on the floor taken together**, so no piece ends up between them. **Front** means every box's front, whichever way it is turned, carried on past the end of a box in line with it; left, right and back mean that side of the whole. Faces less than 70 mm apart count as one line. A box's own front offset applies to its front, one offset (50 mm by default) to other faces. As tall as the legs, in front board material. Front and back pieces run through corners; the others butt into them. There is no piece against a side that reaches the floor. Pieces longer than 2750 mm (editable) are cut into equal ones. Slivers under 30 mm are left out. In the composition, a leg that would stand in the plinth or out beyond it (a box places its legs without knowing its neighbours) is moved back behind it, 10 mm clear. Not covered: joining boxes turned by angles other than quarter turns with the rest, floor clearance, clips.
- **Turning:** in the composition a box turns about the vertical, by 90° buttons or any typed angle. It takes the upright rectangle round it, doors and other fronts included, for attaching and dragging; overlaps are judged by the true plan. Its plinth turns with it. No tipping about other axes.
- **View from above:** boxes are dragged about the floor (the wall at the top, each front marked). Faces catch on the wall and on other boxes; against a box's side it attaches, and a stacked box stays on its support while over it.
- **Hinges:** two doors hang on opposite sides. A single door hangs on the side of the box it is nearer, and can be flipped. The opening lines start at the hinge side and meet at the opening edge, so those of a pair meet in the middle; "Open doors and drawers" swings the doors and pulls the drawers out in the 3D view.
- Pick a board to **delete** it. Shelves and uprights that ended on it reach to the next board, unless that would run them into something.
- Seen from the front, backs, doors and panels let clicks through to the compartment until picked from the board list.
- Compartment sizes and the box size are written on the front view. **Undo and redo** cover the box except its name; one drag is one step.
- **New cabinet to divide** starts with a carcass and a back and nothing inside.
- Not yet: hanging rail, flaps, glass fronts, typing a dimension on the drawing.

Drawers (**construction not yet confirmed by a workshop**):

- External drawers with equal overlaid fronts fill a compartment, replacing its door; internal ones have no fronts. Front heights are whole half millimetres; the remainder stays as a wider gap under the lowest. The boxes of one fill are all the same height.
- Each is a box of carcass board on side mounted ball-bearing runners: 13 mm each side, 15 mm under and 25 mm over the box. Two sides run the runner length; the front and back walls fit between them; a back material bottom is fixed underneath.
- The runner length is the longest of 250 to 600 (steps of 50) leaving 10 mm behind. It does not change with the box depth; refill the compartment for that.
- A drawer is deleted as one. Its boards are not compartment walls.
- Runners, handles and drilling of the board box are not listed.

**Blum MERIVOBOX** (standard cabinet, heights N, M, K and E) is the other drawer type. Numbers are from the Blum Catalogue and technical manual 2024/2025, pages 254 to 273 (checked against the Polish edition); base and back sizes agree with Blum assembly document MD-053/5, page 4. Height F (back 248) is not offered yet:

- Base and back are 16 mm chipboard, both inside width − 51 wide. Base depth is NL − 26. Back height is 60.5 (N), 83 (M), 121 (K) or 184 (E).
- NL is the longest for that height with NL + 3 inside the cabinet depth. A drawer needs 85.5 (N), 108 (M), 146 (K) or 209 (E) of height.
- Only the base, back and front are parts. Each drawer is listed as hardware to buy by height and NL; order numbers, load class (40 or 70 kg), colour, front fixings and drilling are not listed.
- From the planning drawings: the base's underside is **20 mm** above the floor of the drawer's space, so the base top is at 36 and the wooden back ends at 20 + its height (80.5, 103, 141, 204); the metal side runs from 12 up; its inner face is 28 mm from the cabinet side (2.5 over the base). Behind a door the space needed is **106 (M), 144 (K), 207 (E)** against 108, 146, 209 outside; an M with a catch set needs 111, not offered. Add 1 mm if runners are fitted before the carcass is assembled (not applied). Internal E drawers get a pair of **BOXCAP** side panels (pages 270-273), listed as hardware by nominal length (ZL4.<NL>S.E) and making their sides 168 mm high inside; boxes saved earlier get them when loaded. External drawers have none.
- The metal parts are drawn simplified. No Blum CAD models are included.

**REJS ULTRABOX** (heights H = 86, 118, 167 and 199, the height of the back) is the third kind, as soft close or as push-open. Numbers are from the maker's leaflet "UB ulotka A5 z push open" (`src/design/core/rejs.ts`):

- Runner lengths NL 300 to 550 in steps of 50; the longest with NL + 3 inside the cabinet depth, and NL + 3 + 9 behind a door.
- Base: width LW − 75, length NL − 24; back: width LW − 87, height H (LW is the inside width of the compartment). Both are 16 mm (confirmed by the workshop; not in the leaflet). The base's underside is **25 mm** above the floor of the drawer's space.
- Space needed (E, min.) from the floor of the space: **115, 150, 198, 230** for H = 86, 118, 167, 199; with the synchronizer **132, 167, 215, 247**. Push-open takes the synchronizer when the inside width is greater than NL (the leaflet says when the drawer's width is; the inside width is the safer reading), and the beam is cut to LW − 128 and listed.
- **Outer** drawers have a board front. **Inner** ones (soft close only; push-open is not made for behind a door) have the bought metal front, cut to LW − 98 from a 1200 mm length (TH03.1181.01), and from H = 167 a rail over it, cut to LW − 85 (TH03.1186.01); there is nothing to choose between. Both are cut-planned with 3 mm per cut like MERIVOBOX's. Each inner drawer also lists its front fixing set for its height (TH03.1182 to 1185.01).
- Hardware is one row per drawer with the maker's index (soft close TH03.1157 to 1180.01, push-open TH03.1208 to 1231.01, by height and NL); the colour (white 003 or graphite 924) is not chosen.
- Runner screws, 5 x 12, **33 and 49** above the floor of the space (50 and 66 with the synchronizer), the first **37** from the front of the cabinet side (46 behind a door) and the second **224** behind it (NL up to 400) or **256** (NL 450 and over). The leaflet gives the position of each bracket, not every screw in it, so one pair of rows is drilled to each.
- **Front holes** of an outer drawer: 15.5 from the inside face of the cabinet side (so the front's own edge is 15.5 plus the board thickness less the gap from the hole), at 47.5 (64.5 with the synchronizer) from the lower edge of the front, then 32, then 32 (H=118), 64 and 32 (H=167, 199) higher; H=86 has two. Hole diameter and depth are not in the leaflet: 5 x 12 is assumed.
- Not worked out: base and back screws, the side rail (reling prostokątny, H = 199) and the catch for inner drawers. Drawn simplified: metal sides 12 thick up to H, the metal front 80 high and the rail 12 (the leaflet gives their lengths only).

### Design screen layout

- **Left, the box as a whole:** library (starting points behind one button), box settings (size and board thicknesses, or the carcass choices), and the element list.
- **Middle, the box seen:** drawing board, 3D view (which can fill the window; Esc leaves), parts, cutting drawings.
- **Right, one element:** the settings of the picked element in sections (element, position and size, rotate, shape). Carcass boxes have no right panel. Below 1280 px it moves under the left column.
- **Element list:** rename in place (pencil or double-click; empty restores the default name), reorder by dragging or with the arrows, delete. The order is the order of parts in the cut list. A drawer is one row that opens.
- UI components are hand written on Tailwind until phase 4. **shadcn/ui comes in with composition** (decided 2026-11-29), which needs context menus, dialogs, dropdowns and tooltips.

### Phase 4: composition

- **Built.** A second screen (Composition) places boxes from the library, or new ones, side by side and on top of each other, with snapping to faces and the floor, and exact position fields. A new box is put to the right of the rest and attached there.
- Not yet in the first version: several saved compositions (one is kept and restored), undo, links carried by library boxes, links on fields other than width, height and depth in the interface.
- The add dialog is the first shadcn/ui component (`src/components/ui`, on `radix-ui`, with `clsx` and `tailwind-merge`).
- **Placing copies the box.** Later changes to the library box do not reach the copy, and changes to a placed box do not reach the library.
- A placed box can be edited with the same form as in the library. This changes that box only.
- Overlapping boxes are marked. Rotation arrives with the room in phase 5.
- **Make cut lists** covers every box in the composition. Parts of different boxes keep their own names and share strips.
- Doors, worktops, plinths and filler strips that span several boxes are not part of phase 4.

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
| `src/store` | Adds `LibraryStore` and, in phase 4, composition storage |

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
- **Dragging boards in 3D** (after phase 3) is mostly interaction design and is the hardest part to estimate.

## 12. Open questions

Answer these before the status changes to ready.

1. Which 3–5 real cabinets, with their correct cut lists, become acceptance cases? Scenarios A and B are computed from the formulas above and prove nothing about workshop practice.
2. Which joint, back style and top style are actually the usual ones, and are the default numbers right?
3. Does `D` include the back, as proposed?
4. Are drawers needed in phase 1? They are left to phase 6 because box sizes depend on the runner.
5. Are fronts made in-house or ordered finished? How should four-edge fronts appear?
6. How are backs bought, and on what sheet size?
7. Who uses the designer: the one workshop user, or others?
8. Is the room view (phase 5) for planning only, or to show clients?
9. Is room planning more urgent than hardware and free boards?

### Several designs at once

- **Compositions:** any number, listed on the composition screen: new, copy, delete (confirmed; one always remains), rename through the name field, click to edit. Changes save as they are made. The single composition of earlier versions becomes the first.
- **Ticking:** compositions, and boxes of the library (with "tick all"), can be ticked together: **cut lists** (one job, each design a source of its own) or **part-list export** in any format into one file; with several compositions the composition's name starts each part name. Library boxes can also be deleted together. A design that cannot be built blocks both until fixed. No quantity per design, no separate file per design.
- **Workspace file** (header menu): one JSON file with the box library, compositions, the open design, the cut-list job with its sources and choices, settings, column mapping and language. Opening adds saved boxes and compositions (same ids replaced) and puts the design, job and settings in place of those at hand, after a confirmation; results are recalculated. A library-only backup of the earlier form still opens; a file that is neither changes nothing.

### Drawer sizes one by one

Once a compartment has drawers, each can be given its own height (front height, or its share of the opening behind a door) and its own kind (board box or a MERIVOBOX height). Listed from the top; the lowest drawer not typed takes the rest, and typed heights must add up. A drawer that cannot be built at its height refuses the change. Unequal drawers get unequal box heights. Setting the number of drawers again makes them equal.


### Heights that hold, heights that share

Shelves one over another in a space, and drawers in a compartment, behave alike whenever that space changes size (box resized, linked parameter, gaps):

- A height **never set by hand** is an equal share of what is left. Splitting a compartment in the middle again re-spaces the whole column equally.
- A height **set by hand** stays in millimetres: typed as the compartment's height, typed as a drawer's height, or made by dragging a shelf (or dropping a new one off the middle), which sets the space under it.
- Something always gives way: when every height has been set, a neighbour (for drawers the lowest) goes back to sharing.
- Deleting a shelf joins the spaces round it. Setting the number of shelves or drawers starts again with equal ones.
- A typed height of a drawer is cleared by emptying its field. Shelf heights have no such reset other than setting the number again or splitting afresh.
- Boxes saved before this keep scaling as they did until their shelves or drawers are set again.

### Materials and finish

Chosen per box in its settings, for body and fronts separately: a decor (presets or own name and colour), the board (laminated chipboard, blockboard, MDF), whether it has a grain direction, and for fronts that are not chipboard a milled pattern (frame, ribbed, horizontal lines). The part list names the material by board and decor and marks milled fronts in the part name; lacquered MDF fronts get no edge banding (an assumption). Drawings and the 3D view use the colour; patterns are drawn as lines on doors, drawer fronts and fixed fronts, for the picture only: no milling dimensions are produced. The composition's plinth takes the fronts' board of the first box on legs that has one. The back is not chosen here.

### Room inside drawers

Under the part list, for every drawer: usable height (from the drawer's bottom to whatever hangs over it), height of its sides, inner width and depth. Computed from the modelled boards; for bought systems the sides and runners are approximate, so a few millimetres should be spared. Drawers are numbered from the top, as in the element list and the size form (drawers made before this keep their old order in the list).

Internal drawers share the clear height inside their compartment so that each has the same usable room, the top one under the board above included (a bought drawer's internal front is drawn hanging 8 mm below its base, so drawers under another show that much less; its real height there is not from the catalogue); external ones share the height of their fronts, which lap over the boards round it. (Sharing the front height behind a door left the lowest and top internal drawers short by the board thickness less the reveal.) Drawers saved earlier, or made internal by adding a door over external ones, keep their positions until set again.

### Printable drawings

From the designer, **Drawings for printing**: A4 landscape sheets for the open box. Assembly views (front without fronts, front with fronts, side) with overall and chain dimensions and element numbers; an element list with fixings and hardware; one sheet per element with its outline, banded edges, holes (both faces and into edges), dimensions from the lower left corner and a hole table. Boards alike in size, name and drilling share a number.

Joints are chosen for the whole set: **confirmats** (7 x 50: 7 through, 5 pilot 40 deep) or **confirmats and dowels** (8 x 35: 13 into the face, 22 into the end). Offsets, all in `DRILLING` (`src/design/core/drilling.ts`) and common practice rather than a standard: joints 50 from each end, a third past 400, dowels 32 beside; a joint whose far side is covered gets dowels only. **32 mm grid** (on by default, for a multi-spindle drill; the workshop's is a Felder FD 21, 21 spindles, so 640 mm in one setting): along each joint the first hole is 37 from the front edge and every other a multiple of 32 from it (short joints: two holes 32 apart, centred); shelf pin rows are counted from the front of the side, in line with the hinge plates. Hinge heights are not snapped to a vertical grid, and runs longer than the machine's head (640 mm for 21 spindles) take more than one pass. Shelf pins 5 x 12, 37 from the shelf's front and rear, with rows 32 above and below. Hinges: 2 up to 900 mm door height, 3 to 1600, 4 to 2000, else 5; first and last 100 from the ends; cup 35 x 13 centred 22.5 from the edge, screws 45 apart and 9.5 further in; plate holes 5, 32 apart, 37 from the front of the side. MERIVOBOX (catalogue 2024/2025): front holes 10 x 12 at 33.5 and 32 higher (E also 128 above), 20.5 from the cabinet side; back and base screws; runner screws as 5 x 12 holes **54 above the floor of the drawer's space** (catalogue planning drawings, page 281; their minimum), 37, 69, 197, 229 from the front up to NL 350 and 37, 69, 261, 293 from 400 (assembly sheet MD-053/5 page 3). The optional stability screw at 19 is left out; add 1 mm if runners are fitted before the carcass is assembled (not applied).

Not covered: runner holes for board drawers (only their line is marked); plates for doors on a fixed front; back panel, plinth, leg, handle and rail holes; edge banding allowance; drawings of a whole composition.

### Board kinds, thickness and partial milling

- **Kinds:** laminated or veneered chipboard, lacquered MDF, veneered MDF, blockboard, veneered blockboard, plywood, solid glued wood; decor chosen apart, natural oak among the presets. Lacquered MDF and solid wood get no banding.
- **Thickness** of body and fronts is also set here (the same values as in the construction settings).
- **Milling:** frame, ribbed or horizontal lines, over the whole front or a share of it from the left, right, top or bottom, with a typed groove spacing. Set for the box, or per front in a custom box (including none). Faced boards show a warning that grooves reach the core. Instead of cutting into the front, a **glued-on milled panel** may be chosen (the only way on chipboard): the front stays whole and the panel is a part of its own, the size of the covered area, 8 mm thick unless typed, material "Milled panel <decor>", numbered on the drawings. Its glue, edge finishing and the extra thickness (hinges, gaps, handles) are not worked out. Solid fronts are the glued solid wood kind, milled.
- The part name says the pattern, the part and its width, and the spacing; the part drawing shows the area, grooves and sizes (dashed when on the face not drawn). **Groove profile and depth are not specified**, and handles are not modelled.

Drawers may have their own material and board thickness (custom boxes). It covers board drawer walls and the wooden base and back of bought drawers, whose 16 mm stays; board drawer bottoms remain the back board and drawer fronts follow the fronts. Unchosen, drawers use the body's material and thickness.

### Handles, TIP-ON and single fronts

- **Per box:** one choice for doors and one for drawer fronts: bar (hole spacing 96-320, as sold), knob, milled grip, TIP-ON, or not decided; model or colour, position (near top, middle, near bottom), distance from the opening side (doors, 40 by default) and from top or bottom (100 doors, 50 drawers).
- **Per front** (any box): its own handle and its own material (kind, decor, colour, grain); the rest follow the box. A custom box sets these on the element's panel; a template box, which has no elements to pick, lists its fronts under the handle settings. Choices are kept by board id, so setting a compartment's drawers again forgets theirs.
- Door bars are upright by the opening edge, drawer bars level and centred. Handle holes are 5 mm through the front on its drawing; handles and TIP-ONs are listed as hardware (TIP-ON BLUMOTION for MERIVOBOX; TIP-ON doors need hinges without a spring). Fixed fronts take none from the box. Order numbers, TIP-ON drilling and milled-grip profiles are not worked out. Example in mind: a tubular steel bar, 160 spacing, 8 mm rod.

The element panel names the board an element is really made of; its group field says which of the box's materials it takes, with that material shown. A front's own handle and material are set there.

A handle's colour can be picked from common finishes (brass, gold, bronze, copper, chrome, stainless steel; burgundy, cashmere, white, black, graphite, bottle green, navy), which also names it in the hardware list. The colour and name stay editable.

The milled part along an edge is given as a share of the front (%) or in millimetres. Millimetres stay the same when the front is resized, up to the front's full width or height.

Blockboard (płyta stolarska), veneered or not, is usually 19 mm and other boards 18 mm: choosing the kind moves the thickness along, unless it was set to something else by hand.

### Default settings

Opened from the menu: board thicknesses and materials (with front milling), back type and thickness, gaps and setbacks, the plinth under a box (whether new boxes have one, height, construction, setback), door and drawer handles with their colours, the plinth along a new composition, and the carcass joints and 32 mm grid of the drawings.

They are copied into new boxes and compositions; designs already made are not changed. A handle chosen later, and a plinth ticked later, also start from them. They are stored in the browser and travel in the workspace file.

### Reading the drawings

Assembly views give the overall height with the legs counted once, and beside it the leg height and the height of the carcass over them. Fronts carry their size, the width or height of a part-milled area with what stays flat, and the groove spacing. A tall box and every element are drawn on A4 portrait: a long element stands on end, measured from its lower left corner, with its width drawn larger than scale where that helps, grey lines from each dimension to its holes, and the table of holes on the following sheet.

### Side panels

A box may have a finished panel outside its left and right side: by default as thick as and of the material of the fronts, from the rear edge to the face of the fronts, from the top of the box down to the floor. Its material, thickness, reach in front and whether it covers the legs can be set. It is a part like any other (banded on its front edge only, the others being out of sight), counts towards the room the box takes in a composition, and where it reaches the floor no composition plinth runs along that side or through it. No fixing holes are drilled for it.

Every printed sheet names the project (typed in the drawings toolbar, the composition's name to begin with), the box with its size, and the sheet's number in the set; an element sheet lists which pieces of the box it stands for.

### Working with the views

- **Columns:** on wide screens the settings column and the element column stay in the window and scroll by themselves.
- **Height:** each view has a bar under it to drag (or arrow keys); the height is remembered in the browser, and a double-click restores it.
- **Zoom:** the drawing board and the composition's front and top views zoom with buttons or Ctrl and the wheel, and move with the middle button or Space and a drag; a plain drag keeps its old meaning.
- **Undo:** compositions have undo and redo (buttons, Ctrl+Z and Ctrl+Y). All changes made on one visit to a placed box's design are one step. Adding, removing and renaming compositions is not undone.

The composition's plinth is banded only on short ends left in sight: where it stops at an outer corner with no board or panel across it. Long edges, ends butting into another board or a box, and joints of a long run are left bare; so is a box's own plinth between its sides.

### Hinges against what is inside, and shelf holes

Hinges start evenly spaced and each moves to the nearest height that is clear: 40 mm from a drawer runner's screws, 25 mm past a shelf's faces, 12 mm from plate screws to other holes at that depth, 100 mm from each other and 60 mm from the door's ends. A door with a hinge that has no such height keeps the even one and is named on the list sheet. These are working allowances, not catalogue figures, and the drawer's own body is not checked.

A shelf gets one hole front and rear in each side. Spare holes 32 mm above and below are an option of the drawings and of the default settings, off to begin with.

A veneered, plywood, solid or blockboard surface, and a decor named after a wood, keeps the grain to begin with; the box's "has a grain" tick can still be taken off.

### Shelf depth

A shelf that divides (fixed) runs from the back, or from the back of the box where there is none, to the front edges of the sides. Only removable shelves stand back from the front by the setback, and only they follow when it is changed. Making a shelf removable or fixed moves its front accordingly. In a template with an inset door or blind front, fixed shelves keep the setback, to stay behind it. Boards of designs already saved are left as they are.

The composition's plinth may have a material of its own (decor, kind, name, colour); unset, it takes the front finish of the first box it covers that has one.

### Printing a composition

The composition has its own printable set: how it stands from the front (box numbers, widths, overall size) and from above (wall, plinth, overall width and depth), a list of the boxes with their sizes, the plinth's pieces and the hardware for all of it, then each box's sheets as printed from its design. Boxes of one design are drawn once, saying which numbers they are and how many. Sheets are numbered through the whole set.

Ticked compositions can be printed together: each with its own overview and box sheets under its own name, numbered through the one set. A composition set, of one or several, opens with a sheet of everything to buy besides boards, summed over all of it.

### Hardware table

What is to be bought besides boards is a table: drawer pieces and sets, a pair of runners for each drawer made of board (by the length of its side), hinges counted door by door by kind (ordinary, blind corner, zero protrusion, springless for TIP-ON) with a mounting plate each, handles and TIP-ONs, legs, confirmats, dowels and shelf supports. It is shown for a box, for a composition (summed box by box) and on the printed lists, under headings in this order: drawers, hinges, handles and TIP-ON, legs, fixings; by name within each. Confirmats and dowels follow the chosen joint. Runner makes and nominal lengths for board drawers are not chosen.

### Number of hinges

From Blum's chart of front height and weight, which is drawn for a door 600 wide. A door narrower than 590 goes by its weight, but takes no more than one hinge fewer than its height asks and never fewer than two (this allowance is ours, not Blum's). Otherwise the greater of the two: up to 750 mm or 6 kg 2 hinges, up to 1500 mm or 12 kg 3, up to 2100 mm or 17 kg 4, above that 5. The weight is estimated from the door's size and board kind (chipboard 680, MDF 760, blockboard 500, plywood 650, solid 700 kg/m³; these are working figures, not Blum's), with any glued-on panel and without the handle. A door over 2500 mm or 22 kg is named on the list sheet.

### Hinge plates and inner front lengths

A hinge and its mounting plate are one line. Zero-protrusion (155°) hinges take the standard cruciform 37/32 plates with 0 spacing (Blum catalogue 2024, en/85-87, 152-153), with an additional screw per that catalogue; no special plate.

Inner drawer front pieces are bought as lengths and cut: front piece ZV4.1042M and grooved ZV4.1042NN, 1042 mm; cross rail ZR4.1059U, 1059 mm (pl/258, 262, 270, 272). The hardware table counts lengths, not cuts, with a bracket set to each front (ZI4.0MS1 M, ZI4.1KS1 K, ZI4.2ES1 E with rail, ZI4.4ES1 E with glass). A cutting table lists which front, by box and drawer from the top, comes from which length, with 3 mm per cut; longest first, each into the length it leaves least of. It is planned over a box, over a composition, and over everything printed together. Glass is bought to size.

### Setback of inner drawers

A drawer behind a door stands back from the front of the box, whole, with its inner front, rail and BOXCAP: 10 mm by default, set per box under its gaps and in the default settings. Its runner holes move back with it, and its runner is chosen to fit the depth that is left. The figure is not Blum's. Drawers already designed move back too, keeping their runner length; where that no longer fits before the back, the design screen and the list sheet say so, and setting the drawers again picks a runner that does.

All printed sheets and tables are A4 portrait. An assembly sheet puts the side view beside the front view, or under it where both can then be drawn larger.

On an element sheet, positions past the middle of the part are dimensioned from the right edge, with a second 0 at the lower right corner; a height at which all holes are on that side is written on the right. The hole table still counts from the lower left corner.

Positions on an element sheet are running dimensions: a line from a ring at the 0 they are measured from, with an arrow at each position pointing away from it.
