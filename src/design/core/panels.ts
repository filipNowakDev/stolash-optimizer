// Side panels: boards put on the outside of a box to give it a finished end
// (docs/PRD-designer.md section 8). Pure.
//
// They stand beside the box, outside its width: x below nought on the left, past
// W on the right. By default they run from the rear to the face of the fronts and
// down to the floor, covering the legs where a plinth would have.
import type { Board } from './cabinet';
import type { Surface } from './finish';
import { dress, type Dressed } from './fronts';

export const PANEL_SIDES = ['left', 'right'] as const;
export type PanelSide = (typeof PANEL_SIDES)[number];

export interface SidePanel {
  thickness: number;
  /** Absent: as the fronts. */
  surface?: Surface;
  /** How far it reaches in front of the box, mm; absent, to the face of the fronts. */
  forward?: number;
  /** Down to the floor over the legs, rather than ending under the box. */
  toFloor: boolean;
}

export type SidePanels = Partial<Record<PanelSide, SidePanel>>;

export const newPanel = (thickness: number): SidePanel => ({ thickness, toFloor: true });

export const panelWidths = (panels: SidePanels | undefined) => ({
  left: panels?.left?.thickness ?? 0,
  right: panels?.right?.thickness ?? 0,
});

/** The box's front, or the face of whatever is hung proud of it. */
const faceOf = (boards: Board[], depth: number) =>
  Math.max(
    depth,
    ...boards
      .filter((b) => !b.hardware && !b.inner && ['door', 'drawerFront', 'blind'].includes(b.role))
      .map((b) => b.position.z + b.size.z),
  );

export function sidePanels(
  boards: Board[],
  { W, H, D, legs }: { W: number; H: number; D: number; legs: number },
  panels: SidePanels | undefined,
): Board[] {
  return PANEL_SIDES.flatMap((side) => {
    const panel = panels?.[side];
    if (!panel || !(panel.thickness > 0)) return [];
    const { thickness, surface, forward, toFloor } = panel;
    const low = toFloor ? -legs : 0;
    const board: Board = {
      id: `panel-${side}`,
      role: 'endPanel',
      material: 'front',
      ...(surface && { surface }),
      position: { x: side === 'left' ? -thickness : W, y: low, z: 0 },
      size: {
        x: thickness,
        // The box's height counts its legs.
        y: H - legs - low,
        z: forward === undefined ? faceOf(boards, D) : D + forward,
      },
      thicknessAxis: 'x',
      grainAxis: 'y',
      // All but the edge against the wall.
      banded: ['+z', '-y', '+y'],
    };
    return [board];
  });
}

/** Everything of a box that is cut: its boards as dressed, and its side panels. */
export const outfitted = (
  boards: Board[],
  box: Dressed & { params: { W: number; H: number; D: number; legs: number }; panels?: SidePanels },
): Board[] => {
  const dressed = dress(boards, box);
  const panels = sidePanels(boards, box.params, box.panels);
  return panels.length > 0 ? [...dressed, ...panels] : dressed;
};
