import gsap from 'gsap';
import {
  Group,
  NoToneMapping,
  OrthographicCamera,
  PCFShadowMap,
  Plane,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Object3D,
  type Texture,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPixelatedPass } from 'three/addons/postprocessing/RenderPixelatedPass.js';

const BASE_HALF_HEIGHT = 10;
const CAMERA_DISTANCE = 120;
// A 30° elevation makes grid-aligned edges step exactly 2:1 on screen, the classic pixel-art isometric line.
const CAMERA_OFFSET = new Vector3(1, Math.SQRT2 * Math.tan(Math.PI / 6), 1).normalize().multiplyScalar(CAMERA_DISTANCE);
const NORMAL_EDGE_STRENGTH = 0.3;
const DEPTH_EDGE_STRENGTH = 0.4;
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 6;

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
}

export interface View {
  target: Vector3;
  zoom: number;
}

export function pixelSizeFor(width: number, height: number): number {
  const short = Math.min(width, height);
  if (short < 560) return 2;
  if (short < 760) return 3;
  return 4;
}

export class Pipeline {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera: OrthographicCamera;
  readonly overlays = new Group();
  readonly right = new Vector3();
  readonly up = new Vector3();
  readonly forward = new Vector3();
  width = 1;
  height = 1;
  pixelSize = 4;
  sky: Texture | null = null;

  private readonly composer: EffectComposer;
  private readonly pixelPass: RenderPixelatedPass;
  private readonly view = { x: 0, y: 0, z: 0, logZoom: 0 };
  private readonly pivotDepth: number;
  private readonly raycaster = new Raycaster();
  private readonly floor = new Plane(new Vector3(0, 1, 0), 0);
  private readonly ndc = new Vector2();
  private readonly tmp = new Vector3();
  private readonly saved: Vector3[] = [];

  constructor(canvas: HTMLCanvasElement, sceneCenter: Vector3) {
    this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.toneMapping = NoToneMapping;
    this.renderer.outputColorSpace = SRGBColorSpace;

    this.camera = new OrthographicCamera(-1, 1, 1, -1, 1, CAMERA_DISTANCE * 2);
    this.camera.position.copy(CAMERA_OFFSET);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();
    this.right.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    this.up.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
    this.forward.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    this.pivotDepth = sceneCenter.dot(this.forward);
    this.setView({ target: sceneCenter.clone(), zoom: 1 });

    this.scene.add(this.overlays);
    // The pixelated pass re-renders the scene with a normal override to find edges. Overlays
    // (plan cells, LiDAR, dust) and the sky must stay out of that pass or they would grow outlines.
    this.scene.onBeforeRender = () => {
      const normalPass = this.scene.overrideMaterial !== null;
      this.overlays.visible = !normalPass;
      this.scene.background = normalPass ? null : this.sky;
    };

    this.composer = new EffectComposer(this.renderer);
    this.pixelPass = new RenderPixelatedPass(this.pixelSize, this.scene, this.camera, {
      normalEdgeStrength: NORMAL_EDGE_STRENGTH,
      depthEdgeStrength: DEPTH_EDGE_STRENGTH,
    });
    this.composer.addPass(this.pixelPass);
    this.composer.addPass(new OutputPass());
  }

  get lowWidth(): number {
    return Math.floor(this.width / this.pixelSize);
  }

  get lowHeight(): number {
    return Math.floor(this.height / this.pixelSize);
  }

  get zoom(): number {
    return Math.exp(this.view.logZoom);
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.pixelSize = pixelSizeFor(width, height);
    this.renderer.setSize(width, height, false);
    this.composer.setSize(width, height);
    this.pixelPass.setPixelSize(this.pixelSize);
  }

  setView(view: View): void {
    gsap.killTweensOf(this.view);
    this.view.x = view.target.x;
    this.view.y = view.target.y;
    this.view.z = view.target.z;
    this.view.logZoom = Math.log(view.zoom);
  }

  glideTo(view: View, duration: number): void {
    if (duration <= 0) {
      this.setView(view);
      return;
    }
    gsap.killTweensOf(this.view);
    gsap.to(this.view, {
      x: view.target.x,
      y: view.target.y,
      z: view.target.z,
      logZoom: Math.log(view.zoom),
      duration,
      ease: 'power2.inOut',
    });
  }

  // Zoom and target that fit `box` inside the screen area left free by `insets` (CSS px).
  frame(box: Box, insets: Insets, maxZoom = MAX_ZOOM): View {
    let r0 = Infinity;
    let r1 = -Infinity;
    let u0 = Infinity;
    let u1 = -Infinity;
    for (const x of [box.x0, box.x1]) {
      for (const y of [box.y0, box.y1]) {
        for (const z of [box.z0, box.z1]) {
          this.tmp.set(x, y, z);
          const r = this.tmp.dot(this.right);
          const u = this.tmp.dot(this.up);
          r0 = Math.min(r0, r);
          r1 = Math.max(r1, r);
          u0 = Math.min(u0, u);
          u1 = Math.max(u1, u);
        }
      }
    }
    const availW = Math.max(80, this.width - insets.left - insets.right);
    const availH = Math.max(80, this.height - insets.top - insets.bottom);
    const worldPerPxAtZoom1 = (2 * BASE_HALF_HEIGHT) / this.height;
    const zoomW = (availW * worldPerPxAtZoom1) / (r1 - r0);
    const zoomH = (availH * worldPerPxAtZoom1) / (u1 - u0);
    const zoom = Math.min(maxZoom, Math.max(MIN_ZOOM, Math.min(zoomW, zoomH)));
    const worldPerPx = worldPerPxAtZoom1 / zoom;
    const sx = insets.left + availW / 2 - this.width / 2;
    const sy = insets.top + availH / 2 - this.height / 2;
    const r = (r0 + r1) / 2 - sx * worldPerPx;
    const u = (u0 + u1) / 2 + sy * worldPerPx;
    const target = new Vector3()
      .addScaledVector(this.right, r)
      .addScaledVector(this.up, u)
      .addScaledVector(this.forward, this.pivotDepth);
    return { target, zoom };
  }

  private applyView(): void {
    const cam = this.camera;
    cam.position.set(this.view.x, this.view.y, this.view.z).add(CAMERA_OFFSET);
    cam.zoom = this.zoom;
    cam.updateMatrixWorld();

    // Shift the frustum by the sub-pixel remainder of the camera position so the world stays
    // locked to the low-res pixel grid while panning (pixelAlignedPanning from the three.js example).
    const halfW = BASE_HALF_HEIGHT * (this.width / this.height);
    const pxW = (2 * halfW) / cam.zoom / this.lowWidth;
    const pxH = (2 * BASE_HALF_HEIGHT) / cam.zoom / this.lowHeight;
    const pr = cam.position.dot(this.right) / pxW;
    const pu = cam.position.dot(this.up) / pxH;
    const fx = pr - Math.round(pr);
    const fy = pu - Math.round(pu);
    cam.left = -halfW - fx * pxW;
    cam.right = halfW - fx * pxW;
    cam.top = BASE_HALF_HEIGHT - fy * pxH;
    cam.bottom = -BASE_HALF_HEIGHT - fy * pxH;
    cam.updateProjectionMatrix();
  }

  private snapToPixels(object: Object3D): void {
    const halfW = BASE_HALF_HEIGHT * (this.width / this.height);
    const pxW = (2 * halfW) / this.camera.zoom / this.lowWidth;
    const pxH = (2 * BASE_HALF_HEIGHT) / this.camera.zoom / this.lowHeight;
    const p = object.position;
    const r = Math.round(p.dot(this.right) / pxW) * pxW;
    const u = Math.round(p.dot(this.up) / pxH) * pxH;
    const f = p.dot(this.forward);
    p.set(0, 0, 0).addScaledVector(this.right, r).addScaledVector(this.up, u).addScaledVector(this.forward, f);
  }

  // Moving objects are snapped to the pixel grid for the frame, then restored so motion stays continuous.
  render(moving: Object3D[]): void {
    this.applyView();
    while (this.saved.length < moving.length) this.saved.push(new Vector3());
    moving.forEach((o, i) => {
      this.saved[i].copy(o.position);
      this.snapToPixels(o);
    });
    this.composer.render();
    moving.forEach((o, i) => o.position.copy(this.saved[i]));
  }

  toScreen(point: Vector3, out: Vector2): boolean {
    this.tmp.copy(point).project(this.camera);
    out.set(((this.tmp.x + 1) / 2) * this.width, ((1 - this.tmp.y) / 2) * this.height);
    return this.tmp.z > -1 && this.tmp.z < 1;
  }

  floorPoint(clientX: number, clientY: number, out: Vector3): boolean {
    this.aim(clientX, clientY);
    return this.raycaster.ray.intersectPlane(this.floor, out) !== null;
  }

  // First object (or ancestor) under the pointer among `targets`, searched recursively.
  pick(clientX: number, clientY: number, targets: Object3D[]): Object3D | null {
    this.aim(clientX, clientY);
    const hit = this.raycaster.intersectObjects(targets, true).find((h) => h.object.visible);
    return hit?.object ?? null;
  }

  private aim(clientX: number, clientY: number): void {
    this.ndc.set((clientX / this.width) * 2 - 1, -(clientY / this.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
  }
}
