import assert from "node:assert/strict";
import test from "node:test";
import { paintProfileCrop, PROFILE_IMAGE_BACKGROUND, profileCropGeometry } from "../lib/profileCrop.ts";

test("unzoomed portrait and landscape previews cannot shift their fitted axis outside the frame", () => {
  for (const [width, height] of [[850, 1066], [1066, 850]]) {
    for (const position of [{ x: -1, y: -1 }, { x: 0, y: 0 }, { x: 1, y: 1 }]) {
      const crop = profileCropGeometry(width, height, 1, position);
      if (width < height) { assert.equal(crop.display.width, 100); assert.equal(Math.abs(crop.display.left), 0); }
      else { assert.equal(crop.display.height, 100); assert.equal(Math.abs(crop.display.top), 0); }
    }
  }
});

test("fitted and enlarged images cover the frame throughout their pan limits", () => {
  for (const [width, height] of [[850, 1066], [1066, 850], [512, 512]]) {
    for (const zoom of [1, 1.05, 2]) for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) {
      const crop = profileCropGeometry(width, height, zoom, { x, y });
      assert.ok(crop.display.left <= 0 && crop.display.top <= 0);
      assert.ok(crop.display.left + crop.display.width >= 100 - 1e-9);
      assert.ok(crop.display.top + crop.display.height >= 100 - 1e-9);
    }
  }
});

test("preview offsets and dimensions describe exactly the destination painted on the JPEG canvas", () => {
  for (const [width, height] of [[850, 1066], [1066, 850], [512, 512]]) for (const zoom of [.05, .5, 1, 1.5, 2]) {
    const crop = profileCropGeometry(width, height, zoom, { x: .3, y: -.7 });
    const fills: number[][] = [], draws: unknown[][] = [];
    const context = { fillStyle: "", fillRect(...args: number[]) { fills.push(args); }, drawImage(...args: unknown[]) { draws.push(args); } };
    const image = {} as CanvasImageSource;
    paintProfileCrop(context, image, crop);
    assert.equal(context.fillStyle, PROFILE_IMAGE_BACKGROUND);
    assert.deepEqual(fills, [[0, 0, 512, 512]]);
    assert.deepEqual(draws, [[image, crop.display.left * 5.12, crop.display.top * 5.12, crop.display.width * 5.12, crop.display.height * 5.12]]);
    assert.ok(Math.abs(crop.display.width / crop.display.height - width / height) < 1e-9);
  }
});

test("zoom-out is real magnification below fitted size and keeps a smaller image inside the frame", () => {
  for (const [width, height] of [[850, 1066], [1066, 850], [512, 512]]) {
    for (const zoom of [.05, .25, .5, .95]) for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) {
      const { display } = profileCropGeometry(width, height, zoom, { x, y });
      assert.ok(Math.abs(Math.min(display.width, display.height) - zoom * 100) < 1e-9);
      for (const [size, start] of [[display.width, display.left], [display.height, display.top]]) {
        if (size <= 100) { assert.ok(start >= -1e-9); assert.ok(start + size <= 100 + 1e-9); }
        else { assert.ok(start <= 1e-9); assert.ok(start + size >= 100 - 1e-9); }
      }
    }
  }
});

test("zero zoom has finite centered geometry and never draws a zero-size source", () => {
  const crop = profileCropGeometry(850, 1066, 0, { x: 1, y: -1 });
  assert.deepEqual(crop.display, { width: 0, height: 0, left: 50, top: 50 });
  const context = { fillStyle: "", fillRect() {}, drawImage() { assert.fail("No image should be drawn at 0%"); } };
  paintProfileCrop(context, {} as CanvasImageSource, crop);
  assert.equal(context.fillStyle, PROFILE_IMAGE_BACKGROUND);
});

test("invalid dimensions, zoom and positions are rejected before preview/export arithmetic", () => {
  for (const args of [[0, 512, 1, 0, 0], [512, NaN, 1, 0, 0], [512, 512, -.05, 0, 0], [512, 512, 2.05, 0, 0], [512, 512, 1, 2, 0], [512, 512, 1, 0, Infinity]]) {
    assert.throws(() => profileCropGeometry(args[0], args[1], args[2], { x: args[3], y: args[4] }), /valid image crop/);
  }
});
