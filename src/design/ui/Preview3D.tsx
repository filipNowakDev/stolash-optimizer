// A view of the model, nothing more. Loaded on demand: three.js stays out of the cut-list page.
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Board, MaterialSlot } from '../core/cabinet';
import { VIEW_AXES } from '../core/rotate';
import { middle } from '../core/solid';

const COLORS: Record<MaterialSlot, number> = { carcass: 0xd9b98c, front: 0xf1ead9, back: 0xa98c6a };
const SELECTED = 0x6366f1;
const METAL = 0x9ca3af;

export type View = 'angle' | 'front' | 'side' | 'top';

const DIRECTIONS: Record<View, [number, number, number]> = {
  angle: [0.8, 0.5, 1],
  front: [0, 0, 1],
  side: [1, 0, 0],
  // Not straight down, where the camera has no "up".
  top: [0, 1, 0.001],
};

interface Props {
  boards: Board[];
  /** Swings the doors out on their hinges. */
  open: boolean;
  selected: string[];
  view: { name: View; turn: number };
  fallback: string;
  height: string;
}

/** The outline pulled out to the board's thickness, in box coordinates. */
function shapedGeometry(board: Board) {
  const axis = board.thicknessAxis;
  const outline = new THREE.Shape(board.points!.map((p) => new THREE.Vector2(p.u, p.w)));
  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth: board.size[axis],
    bevelEnabled: false,
  }).translate(0, 0, board.position[axis]);
  // From the outline's own (u, w, thickness) to x, y, z.
  const [x, y, z] = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
  const basis = { x: [y, z, x], y: [x, z, y], z: [x, y, z] }[axis] as [
    THREE.Vector3,
    THREE.Vector3,
    THREE.Vector3,
  ];
  return geometry.applyMatrix4(new THREE.Matrix4().makeBasis(...basis));
}

/** Turns the geometry clockwise as seen in the view, about the board's middle. */
function tilt(geometry: THREE.BufferGeometry, board: Board) {
  const { view, angle } = board.tilt!;
  const [axis, sign] = VIEW_AXES[view].out;
  const towards = new THREE.Vector3();
  towards[axis] = sign;
  const centre = middle(board);
  geometry
    .translate(-centre.x, -centre.y, -centre.z)
    .applyQuaternion(
      new THREE.Quaternion().setFromAxisAngle(towards, -THREE.MathUtils.degToRad(angle)),
    )
    .translate(centre.x, centre.y, centre.z);
}

/** Turns a door about its hinge edge, out towards the viewer. */
function swing(geometry: THREE.BufferGeometry, board: Board) {
  const left = board.hinge === 'left';
  const x = board.position.x + (left ? 0 : board.size.x);
  const { z } = board.position;
  geometry
    .translate(-x, 0, -z)
    .rotateY(THREE.MathUtils.degToRad(left ? -100 : 100))
    .translate(x, 0, z);
}

/** How far each drawer comes out when open: most of its own depth. */
function drawerPull(boards: Board[]) {
  const depths = new Map<string, [number, number]>();
  for (const { drawer, position, size } of boards) {
    if (!drawer) continue;
    const [rear, front] = depths.get(drawer) ?? [Infinity, -Infinity];
    depths.set(drawer, [Math.min(rear, position.z), Math.max(front, position.z + size.z)]);
  }
  return new Map([...depths].map(([drawer, [rear, front]]) => [drawer, (front - rear) * 0.7]));
}

/** The milled lines on the face of a front, as pairs of points. */
function milling({ pattern, position: p, size: s }: Board) {
  const z = p.z + s.z + 0.6;
  const points: THREE.Vector3[] = [];
  const line = (x0: number, y0: number, x1: number, y1: number) =>
    points.push(new THREE.Vector3(x0, y0, z), new THREE.Vector3(x1, y1, z));
  const rectangle = (inset: number) => {
    const [x0, x1] = [p.x + inset, p.x + s.x - inset];
    const [y0, y1] = [p.y + inset, p.y + s.y - inset];
    line(x0, y0, x1, y0);
    line(x1, y0, x1, y1);
    line(x1, y1, x0, y1);
    line(x0, y1, x0, y0);
  };
  if (pattern === 'frame') {
    // Narrower where the front is too small for a full frame.
    const inset = Math.min(70, Math.min(s.x, s.y) / 4);
    rectangle(inset);
    rectangle(inset + 8);
  }
  if (pattern === 'ribbed')
    for (let x = p.x + 30; x < p.x + s.x - 10; x += 30) line(x, p.y, x, p.y + s.y);
  if (pattern === 'lines')
    for (let y = p.y + 100; y < p.y + s.y - 20; y += 100) line(p.x, y, p.x + s.x, y);
  return points;
}

interface Stage {
  group: THREE.Group;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  render: () => void;
}

const clear = (group: THREE.Group) => {
  group.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.LineSegments) {
      object.geometry.dispose();
      (object.material as THREE.Material).dispose();
    }
  });
  group.clear();
};

function createStage(host: HTMLDivElement): Stage & { dispose: () => void } {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  host.append(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 10, 100_000);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x777777, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.position.set(1, 2, 3);
  scene.add(sun);
  const group = new THREE.Group();
  scene.add(group);

  const controls = new OrbitControls(camera, renderer.domElement);
  const render = () => renderer.render(scene, camera);
  controls.addEventListener('change', render);

  const resize = new ResizeObserver(() => {
    const { clientWidth, clientHeight } = host;
    renderer.setSize(clientWidth, clientHeight);
    camera.aspect = clientWidth / clientHeight || 1;
    camera.updateProjectionMatrix();
    render();
  });
  resize.observe(host);

  return {
    group,
    camera,
    controls,
    render,
    dispose: () => {
      resize.disconnect();
      controls.dispose();
      clear(group);
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}

export default function Preview3D({ boards, open, selected, view, fallback, height }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    try {
      const created = createStage(host.current!);
      stage.current = created;
      return () => {
        stage.current = null;
        created.dispose();
      };
    } catch (error) {
      console.warn(error);
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    const current = stage.current;
    if (!current) return;
    clear(current.group);
    const pull = drawerPull(boards);
    for (const board of boards) {
      const { position: p, size: s } = board;
      const geometry = board.points
        ? shapedGeometry(board)
        : new THREE.BoxGeometry(s.x, s.y, s.z).translate(
            p.x + s.x / 2,
            p.y + s.y / 2,
            p.z + s.z / 2,
          );
      /** Puts something drawn on the board where the board goes. */
      const move = (shape: THREE.BufferGeometry) => {
        if (board.tilt) tilt(shape, board);
        if (open && board.role === 'door' && board.hinge) swing(shape, board);
        if (open && board.drawer) shape.translate(0, 0, pull.get(board.drawer)!);
        // Last, so that doors and drawers open the way the box faces.
        if (board.frame) {
          const { angle, offset } = board.frame;
          shape.rotateY(THREE.MathUtils.degToRad(angle)).translate(offset.x, offset.y, offset.z);
        }
      };
      move(geometry);
      const color = selected.includes(board.id)
        ? SELECTED
        : board.hardware
          ? METAL
          : (board.colour ?? COLORS[board.material]);
      const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }));
      const outline = new THREE.LineSegments(
        new THREE.EdgesGeometry(geometry),
        new THREE.LineBasicMaterial({ color: 0x4a3b28 }),
      );
      mesh.add(outline);
      if (board.pattern) {
        const lines = new THREE.BufferGeometry().setFromPoints(milling(board));
        move(lines);
        mesh.add(new THREE.LineSegments(lines, new THREE.LineBasicMaterial({ color: 0x6b6258 })));
      }
      current.group.add(mesh);
    }
    current.render();
  }, [boards, open, selected]);

  // Frames the box when a view is chosen or its first board appears, and otherwise
  // leaves the camera alone.
  const empty = boards.length === 0;
  useEffect(() => {
    const current = stage.current;
    if (!current) return;
    const box = new THREE.Box3().setFromObject(current.group);
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const distance = box.getSize(new THREE.Vector3()).length() * 2.1;
    const direction = new THREE.Vector3(...DIRECTIONS[view.name]).normalize();
    current.camera.position.copy(center).addScaledVector(direction, distance);
    current.controls.target.copy(center);
    current.controls.update();
    current.render();
  }, [view, empty]);

  return (
    <div ref={host} className={`${height} w-full overflow-hidden rounded-lg bg-slate-100`}>
      {failed && <p className="muted p-4">{fallback}</p>}
    </div>
  );
}
