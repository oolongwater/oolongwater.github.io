import { PICO, type PicoColor } from './palette';

// One cell is 0.5 m, so the robot (0.8 cells wide) is TurtleBot-sized and the
// 0.75 m pure-pursuit lookahead from the real stack becomes 1.5 cells.
export const CELL_METERS = 0.5;

// '#' wall, digits are connectors (doorways), letters are room floors.
export const MAP = [
  '######################',
  '#SSSSSS#FFFFFF#HHHHHH#',
  '#SSSSSS#FFFFFF#HHHHHH#',
  '#SSSSSS#FFFFFF#HHHHHH#',
  '#SSSSSS#FFFFFF#HHHHHH#',
  '#SSSSSS#FFFFFF#HHHHHH#',
  '#SSSSSS#FFFFFF#HHHHHH#',
  '###11#####22#####33###',
  '#LLLLLLLLLLLLLLLLLLLL#',
  '#LLLLLLLLLLLLLLLLLLLL#',
  '#LLLLLLLLLLLLLLLLLLLL#',
  '#LLLLLLLLLLLLLLLLLLLL#',
  '###44#####55#####66###',
  '#CCCCCC#WWWWWW#AAAAAA#',
  '#CCCCCC#WWWWWW#AAAAAA#',
  '#CCCCCC#WWWWWW#AAAAAA#',
  '#CCCCCC#WWWWWW#AAAAAA#',
  '#CCCCCC#WWWWWW#AAAAAA#',
  '#CCCCCC#WWWWWW#AAAAAA#',
  '######################',
];

export const GRID_W = MAP[0].length;
export const GRID_D = MAP.length;

// Cutaway walls: the two far sides stay tall to frame the diorama, the rest are cut low.
export const WALL_BACK_HEIGHT = 2;
export const WALL_INNER_HEIGHT = 0.75;
export const WALL_FRONT_HEIGHT = 0.5;

export function wallHeightAt(x: number, z: number): number {
  if (z === 0 || x === 0) return WALL_BACK_HEIGHT;
  if (z === GRID_D - 1 || x === GRID_W - 1) return WALL_FRONT_HEIGHT;
  return WALL_INNER_HEIGHT;
}

export type RoomId = 'svl' | 'fusion' | 'dso' | 'lobby' | 'comms' | 'workshop' | 'archive';
export type PlaceId = RoomId | 'trophies' | 'terminal';

export interface RoomDef {
  id: RoomId;
  letter: string;
  name: string;
  floor: PicoColor;
}

export const ROOMS: RoomDef[] = [
  { id: 'svl', letter: 'S', name: 'STANFORD SVL LAB', floor: PICO.darkPurple },
  { id: 'fusion', letter: 'F', name: 'FUSION VAULT', floor: PICO.darkGrey },
  { id: 'dso', letter: 'H', name: 'DSO HANGAR', floor: PICO.darkBlue },
  { id: 'lobby', letter: 'L', name: 'LOBBY', floor: PICO.lightGrey },
  { id: 'comms', letter: 'C', name: 'COMMS ROOM', floor: PICO.indigo },
  { id: 'workshop', letter: 'W', name: 'WORKSHOP', floor: PICO.brown },
  { id: 'archive', letter: 'A', name: 'NUS ARCHIVE', floor: PICO.peach },
];

export interface Connector {
  id: number;
  cells: [number, number][];
  rooms: [RoomId, RoomId];
}

export type PropKind =
  | 'labDesk'
  | 'robotRig'
  | 'hologram'
  | 'serverRack'
  | 'vaultDoor'
  | 'jetsonBench'
  | 'landingPad'
  | 'targetTruck'
  | 'antenna'
  | 'radioDesk'
  | 'chatScreen'
  | 'workbench'
  | 'filmScreen'
  | 'reelProjector'
  | 'mannequin'
  | 'bookshelf'
  | 'readingTable'
  | 'trophyCase'
  | 'terminal'
  | 'plant'
  | 'homePad';

export type Facing = 'n' | 's' | 'e' | 'w';

// Footprints are in cells; `h` is the obstacle height used for LiDAR returns.
export interface PropDef {
  kind: PropKind;
  room: RoomId;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  facing: Facing;
  blocks: boolean;
}

function prop(kind: PropKind, room: RoomId, x: number, z: number, w: number, d: number, h: number, facing: Facing, blocks = true): PropDef {
  return { kind, room, x, z, w, d, h, facing, blocks };
}

export const PROPS: PropDef[] = [
  prop('labDesk', 'svl', 1, 1, 3, 1, 0.95, 's'),
  prop('robotRig', 'svl', 5, 1, 2, 2, 0.8, 's'),
  prop('hologram', 'svl', 1, 4, 2, 2, 1.6, 'e'),

  prop('serverRack', 'fusion', 8, 1, 3, 1, 1.6, 's'),
  prop('serverRack', 'fusion', 8, 2, 1, 2, 1.6, 'e'),
  prop('vaultDoor', 'fusion', 12, 1, 2, 1, 1.8, 's'),

  prop('jetsonBench', 'dso', 15, 1, 2, 1, 0.9, 's'),
  prop('landingPad', 'dso', 17, 3, 2, 2, 1.6, 's'),
  prop('targetTruck', 'dso', 19, 1, 2, 1, 0.6, 's'),

  prop('antenna', 'comms', 1, 13, 1, 1, 2.6, 's'),
  prop('radioDesk', 'comms', 5, 13, 2, 1, 0.9, 's'),
  prop('chatScreen', 'comms', 1, 15, 1, 2, 1.5, 'e'),

  prop('workbench', 'workshop', 8, 13, 2, 1, 0.9, 's'),
  prop('filmScreen', 'workshop', 12, 13, 2, 1, 1.3, 's'),
  prop('reelProjector', 'workshop', 12, 16, 1, 1, 0.8, 'n'),
  prop('mannequin', 'workshop', 8, 16, 1, 1, 1.1, 'e'),

  prop('bookshelf', 'archive', 15, 13, 2, 1, 1.2, 's'),
  prop('bookshelf', 'archive', 19, 13, 2, 1, 1.2, 's'),
  prop('bookshelf', 'archive', 15, 14, 1, 3, 1.6, 'e'),
  prop('readingTable', 'archive', 18, 16, 2, 1, 0.8, 'n'),

  prop('trophyCase', 'lobby', 5, 8, 4, 1, 1.1, 's'),
  prop('terminal', 'lobby', 14, 8, 1, 1, 1.2, 's'),
  prop('plant', 'lobby', 1, 8, 1, 1, 0.9, 's'),
  prop('plant', 'lobby', 20, 8, 1, 1, 0.9, 's'),
  prop('homePad', 'lobby', 10, 10, 1, 1, 0.05, 's', false),
];

export interface Bounds {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export interface PlaceDef {
  id: PlaceId;
  room: RoomId;
  label: string;
  // Symbolic goal in the scene-graph vocabulary (room/region or object/target).
  symbol: string;
  goal: [number, number];
  look: [number, number];
  frame: Bounds;
  labelAnchor: [number, number, number];
}

function roomBounds(letter: string): Bounds {
  let x0 = GRID_W;
  let z0 = GRID_D;
  let x1 = 0;
  let z1 = 0;
  MAP.forEach((row, z) => {
    [...row].forEach((c, x) => {
      if (c !== letter) return;
      x0 = Math.min(x0, x);
      z0 = Math.min(z0, z);
      x1 = Math.max(x1, x + 1);
      z1 = Math.max(z1, z + 1);
    });
  });
  return { x0, z0, x1, z1 };
}

export const ROOM_BOUNDS = Object.fromEntries(ROOMS.map((r) => [r.id, roomBounds(r.letter)])) as Record<RoomId, Bounds>;

function roomPlace(id: RoomId, symbol: string, goal: [number, number], look: [number, number]): PlaceDef {
  const b = ROOM_BOUNDS[id];
  const room = ROOMS.find((r) => r.id === id)!;
  return {
    id,
    room: id,
    label: room.name,
    symbol,
    goal,
    look,
    frame: { x0: b.x0 - 1, z0: b.z0 - 1, x1: b.x1 + 1, z1: b.z1 + 1 },
    labelAnchor: [(b.x0 + b.x1) / 2, 2.1, (b.z0 + b.z1) / 2],
  };
}

export const PLACES: PlaceDef[] = [
  roomPlace('svl', 'room/svl_lab', [4, 4], [2, 5]),
  roomPlace('fusion', 'room/fusion_vault', [10, 4], [13, 1.5]),
  roomPlace('dso', 'room/dso_hangar', [16, 4], [18, 4]),
  roomPlace('comms', 'room/comms_room', [3, 15], [1, 16]),
  roomPlace('workshop', 'room/workshop', [10, 15], [8.5, 16.5]),
  roomPlace('archive', 'room/nus_archive', [17, 15], [19, 16.5]),
  {
    id: 'lobby',
    room: 'lobby',
    label: 'LOBBY',
    symbol: 'room/lobby',
    goal: [10, 10],
    look: [30, 30],
    frame: { x0: 0, z0: 7, x1: 22, z1: 13 },
    labelAnchor: [10.5, 1.4, 10.5],
  },
  {
    id: 'trophies',
    room: 'lobby',
    label: 'TROPHY CASE',
    symbol: 'object/trophy_case',
    goal: [9, 9],
    look: [7, 8.5],
    frame: { x0: 3.5, z0: 6.5, x1: 11.5, z1: 11.5 },
    labelAnchor: [7, 1.9, 8.5],
  },
  {
    id: 'terminal',
    room: 'lobby',
    label: 'CONTACT',
    symbol: 'object/contact_terminal',
    goal: [15, 9],
    look: [14.5, 8.5],
    frame: { x0: 11.5, z0: 6.5, x1: 18.5, z1: 11.5 },
    labelAnchor: [14.5, 1.9, 8.5],
  },
];

export const PLACE_BY_ID = Object.fromEntries(PLACES.map((p) => [p.id, p])) as Record<PlaceId, PlaceDef>;

export const SPAWN_PLACE: PlaceId = 'lobby';

export function roomLetterToId(letter: string): RoomId | null {
  return ROOMS.find((r) => r.letter === letter)?.id ?? null;
}

function findConnectors(): Connector[] {
  const byId = new Map<number, [number, number][]>();
  MAP.forEach((row, z) => {
    [...row].forEach((c, x) => {
      if (c < '1' || c > '9') return;
      const id = Number(c);
      byId.set(id, [...(byId.get(id) ?? []), [x, z]]);
    });
  });
  return [...byId.entries()].map(([id, cells]) => {
    const [x, z] = cells[0];
    const above = roomLetterToId(MAP[z - 1][x])!;
    const below = roomLetterToId(MAP[z + 1][x])!;
    return { id, cells, rooms: [above, below] };
  });
}

export const CONNECTORS = findConnectors();

export const BUILDING_BOUNDS: Bounds = { x0: 0, z0: 0, x1: GRID_W, z1: GRID_D };
