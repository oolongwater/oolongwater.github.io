import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DataTexture,
  Matrix3,
  Matrix4,
  MeshBasicMaterial,
  MeshToonMaterial,
  NearestFilter,
  RedFormat,
  Vector3,
  type ColorRepresentation,
} from 'three';

// Three bands of light: shadow side, side face, top face. Nearest filtering keeps the bands hard.
function createGradientMap(): DataTexture {
  const tex = new DataTexture(new Uint8Array([92, 168, 255]), 3, 1, RedFormat);
  tex.minFilter = NearestFilter;
  tex.magFilter = NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export const GRADIENT_MAP = createGradientMap();
export const TOON_VERTEX_MATERIAL = new MeshToonMaterial({ vertexColors: true, gradientMap: GRADIENT_MAP });
export const GLOW_VERTEX_MATERIAL = new MeshBasicMaterial({ vertexColors: true });

export function toon(color: ColorRepresentation): MeshToonMaterial {
  return new MeshToonMaterial({ color, gradientMap: GRADIENT_MAP });
}

const UNIT_BOX = new BoxGeometry(1, 1, 1);
const PRISMS = new Map<number, CylinderGeometry>();

function prism(segments: number): CylinderGeometry {
  let geo = PRISMS.get(segments);
  if (!geo) {
    geo = new CylinderGeometry(1, 1, 1, segments, 1);
    // Rotate so flat faces line up with the grid axes instead of a vertex.
    geo.rotateY(Math.PI / segments);
    PRISMS.set(segments, geo);
  }
  return geo;
}

// Accumulates transformed boxes and prisms into one vertex-coloured geometry (one draw call).
export class BoxBatch {
  private positions: number[] = [];
  private normals: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];
  private readonly color = new Color();
  private readonly m = new Matrix4();
  private readonly nm = new Matrix3();
  private readonly v = new Vector3();

  constructor(private readonly frame = new Matrix4()) {}

  get isEmpty(): boolean {
    return this.indices.length === 0;
  }

  setFrame(frame: Matrix4): void {
    this.frame.copy(frame);
  }

  // Box centred at (x, z) in the current frame, standing on y0.
  box(x: number, y0: number, z: number, sx: number, sy: number, sz: number, color: ColorRepresentation): this {
    this.m.makeScale(sx, sy, sz).setPosition(x, y0 + sy / 2, z);
    return this.add(UNIT_BOX, this.m, color);
  }

  // Upright n-sided prism (pixel-art cylinder) standing on y0.
  prism(x: number, y0: number, z: number, radius: number, height: number, segments: number, color: ColorRepresentation): this {
    this.m.makeScale(radius, height, radius).setPosition(x, y0 + height / 2, z);
    return this.add(prism(segments), this.m, color);
  }

  // Prism lying along the local z axis (a disc facing +z), centred at (x, y, z).
  disc(x: number, y: number, z: number, radius: number, depth: number, segments: number, color: ColorRepresentation): this {
    this.m.makeRotationX(Math.PI / 2).scale(new Vector3(radius, depth, radius)).setPosition(x, y, z);
    return this.add(prism(segments), this.m, color);
  }

  private add(geo: BufferGeometry, local: Matrix4, color: ColorRepresentation): this {
    const world = new Matrix4().multiplyMatrices(this.frame, local);
    this.nm.getNormalMatrix(world);
    this.color.set(color);
    const pos = geo.getAttribute('position');
    const nor = geo.getAttribute('normal');
    const base = this.positions.length / 3;
    for (let i = 0; i < pos.count; i++) {
      this.v.fromBufferAttribute(pos, i).applyMatrix4(world);
      this.positions.push(this.v.x, this.v.y, this.v.z);
      this.v.fromBufferAttribute(nor, i).applyMatrix3(this.nm).normalize();
      this.normals.push(this.v.x, this.v.y, this.v.z);
      this.colors.push(this.color.r, this.color.g, this.color.b);
    }
    const index = geo.getIndex()!;
    for (let i = 0; i < index.count; i++) this.indices.push(base + index.getX(i));
    return this;
  }

  build(): BufferGeometry {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(this.positions), 3));
    geo.setAttribute('normal', new BufferAttribute(new Float32Array(this.normals), 3));
    geo.setAttribute('color', new BufferAttribute(new Float32Array(this.colors), 3));
    geo.setIndex(this.indices);
    geo.computeBoundingSphere();
    return geo;
  }
}
