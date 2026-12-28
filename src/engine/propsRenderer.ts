import {
  type CameraSettings,
  DEFAULT_CAMERA,
  STAGE_HEIGHT,
  STAGE_WIDTH,
} from "../types/studio";

/** Deterministic pseudo-random offset in [-1, 1] seeded by frame index and axis. */
function seededNoise(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

export function resolveFrameCamera(
  camera: CameraSettings | undefined,
  frameIndex: number
): { panX: number; panY: number; zoom: number; shakeX: number; shakeY: number } {
  const panX = camera?.panX ?? DEFAULT_CAMERA.panX;
  const panY = camera?.panY ?? DEFAULT_CAMERA.panY;
  const zoom = Math.max(0.5, Math.min(3, camera?.zoom ?? DEFAULT_CAMERA.zoom));
  const shake = Math.max(0, Math.min(30, camera?.shake ?? DEFAULT_CAMERA.shake));
  const shakeX = shake > 0 ? seededNoise(frameIndex * 3.17 + 1) * shake : 0;
  const shakeY = shake > 0 ? seededNoise(frameIndex * 7.53 + 19) * shake : 0;
  return { panX, panY, zoom, shakeX, shakeY };
}

export function applyCameraTransform(
  ctx: CanvasRenderingContext2D,
  camera: CameraSettings | undefined,
  frameIndex: number
): void {
  const { panX, panY, zoom, shakeX, shakeY } = resolveFrameCamera(camera, frameIndex);
  if (panX === 0 && panY === 0 && zoom === 1 && shakeX === 0 && shakeY === 0) return;
  ctx.translate(STAGE_WIDTH / 2 + panX + shakeX, STAGE_HEIGHT / 2 + panY + shakeY);
  ctx.scale(zoom, zoom);
  ctx.translate(-STAGE_WIDTH / 2, -STAGE_HEIGHT / 2);
}
