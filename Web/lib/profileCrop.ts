export type CropPosition = { x: number; y: number };

// Existing brand neutral; persisted JPEG padding must not depend on viewer theme.
export const PROFILE_IMAGE_BACKGROUND = "#ebebeb";

/** Fitted scale is 1. The same destination rectangle drives preview and JPEG. */
export function profileCropGeometry(width: number, height: number, zoom: number, position: CropPosition) {
  if (![width, height].every(value => Number.isSafeInteger(value) && value > 0) ||
      !Number.isFinite(zoom) || zoom < 0 || zoom > 2 ||
      ![position.x, position.y].every(value => Number.isFinite(value) && Math.abs(value) <= 1)) {
    throw new Error("Choose a valid image crop.");
  }
  const scale = 100 * zoom / Math.min(width, height);
  const displayWidth = width * scale;
  const displayHeight = height * scale;
  return {
    display: {
      width: displayWidth,
      height: displayHeight,
      left: zoom === 0 ? 50 : (100 - displayWidth + position.x * Math.abs(100 - displayWidth)) / 2,
      top: zoom === 0 ? 50 : (100 - displayHeight + position.y * Math.abs(100 - displayHeight)) / 2,
    },
  };
}

export function paintProfileCrop(
  context: Pick<CanvasRenderingContext2D, "fillStyle" | "fillRect" | "drawImage">,
  image: CanvasImageSource,
  geometry: ReturnType<typeof profileCropGeometry>,
) {
  const pixelsPerPercent = 512 / 100;
  context.fillStyle = PROFILE_IMAGE_BACKGROUND;
  context.fillRect(0, 0, 512, 512);
  const { left, top, width, height } = geometry.display;
  if (width === 0 || height === 0) return;
  context.drawImage(image, left * pixelsPerPercent, top * pixelsPerPercent, width * pixelsPerPercent, height * pixelsPerPercent);
}
