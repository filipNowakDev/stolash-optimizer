// What a kind of drawer has to say about itself (docs/PRD-designer.md section 8).
// Pure. To add one, write a DrawerType and put it in DRAWER_TYPES (drawerTypes.ts).
import type { Axis, BoardRole, Face, MaterialSlot } from './cabinet';
import type { CustomBoard, CustomParams, Placing, Ref } from './custom';

/** The metal or glass front choices of an internal drawer. */
export type InnerFront = 'rail' | 'full';

/** What a type is given to make the boards of one drawer. */
export interface DrawerBuild {
  params: CustomParams;
  /** The nominal length picked from `lengths`. */
  length: number;
  /** Whether it sits behind a door, without a board front of its own. */
  internal: boolean;
  /** The clear width of the compartment it stands in, mm. */
  opening: number;
  /** Height of the lowest point of the drawer, mm. */
  under: number;
  /** The height `room` allowed, the same for every drawer of one filling. */
  boxHeight: number;
  /** A height that grows with the box, anchored at the drawer's bottom or top. */
  lower: (mm: number) => Ref;
  upper: (mm: number) => Ref;
  /** A place measured inwards from one side of the compartment. */
  side: (side: 'left' | 'right', inset: number) => Ref;
  /** Adds a board of this drawer and returns its id. */
  add: (
    role: BoardRole,
    thicknessAxis: Axis,
    grainAxis: Axis,
    banded: Face[],
    axes: Record<Axis, Placing>,
    material?: MaterialSlot,
    extra?: Partial<CustomBoard>,
  ) => string;
}

export interface DrawerType {
  /** Stored on the boards: never change one once released. */
  id: string;
  /** The product's name; null for the board box, which is named in the interface. */
  name: string | null;
  /** Nominal lengths on sale, shortest first. */
  lengths: number[];
  /** Depth needed behind the nominal length. */
  behind: number;
  /** More of it needed when the drawer is behind a door; none unsaid. */
  innerBehind?: number;
  /** The maker, to group the choices by; null for the board box. */
  maker: string | null;
  /** What to say about its internal front when there is nothing to choose. */
  innerNote?: 'fill.note.noChoice' | 'fill.note.ultrabox';
  /** From the floor of its space up to the lowest board of the drawer, mm. */
  below: number;
  /** The width left for the narrowest board in a compartment this wide. */
  narrowest: (opening: number, params: CustomParams) => number;
  /**
   * What the height between `floor` and `ceiling` leaves: for a board box the
   * height of its walls, for a bought system the slack over its needs. All
   * drawers of a filling get the smallest.
   */
  room: (
    floor: number,
    ceiling: number,
    under: number,
    params: CustomParams,
    internal: boolean,
    /** The width of the compartment and the runner length, for types that need them. */
    fit?: { opening: number; length: number },
  ) => number;
  /** The least `room` that will do. */
  minRoom: number;
  /** Whether it can go behind a door. */
  internal: boolean;
  /** The front choices when internal; none means there is nothing to choose. */
  innerFronts: InnerFront[];
  build: (drawer: DrawerBuild) => void;
  /** Adds what an internal drawer needs besides, such as a metal front. */
  finishInternal?: (
    custom: CustomBoard[],
    drawer: string,
    front: InnerFront,
    newId: () => string,
  ) => CustomBoard[];
}
