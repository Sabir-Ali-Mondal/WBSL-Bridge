const SAMPLE_SIZE = 64;
const TILE_GRID = 8;
const HISTOGRAM_SIZE = 256;
const LAB_EPSILON = 216 / 24389;
const LAB_KAPPA = 24389 / 27;

function srgbToLinear(value: number): number {
  const normalized = value / 255;
  return normalized <= 0.04045
    ? normalized / 12.92
    : ((normalized + 0.055) / 1.055) ** 2.4;
}

function linearToSrgb(value: number): number {
  const clamped = Math.max(0, Math.min(1, value));
  return clamped <= 0.0031308
    ? clamped * 12.92
    : 1.055 * clamped ** (1 / 2.4) - 0.055;
}

function labTransfer(value: number): number {
  return value > LAB_EPSILON
    ? Math.cbrt(value)
    : (LAB_KAPPA * value + 16) / 116;
}

function labInverse(value: number): number {
  const cube = value ** 3;
  return cube > LAB_EPSILON
    ? cube
    : (116 * value - 16) / LAB_KAPPA;
}

function rgbToLabInto(
  redByte: number,
  greenByte: number,
  blueByte: number,
  result: number[],
) {
  const red = srgbToLinear(redByte);
  const green = srgbToLinear(greenByte);
  const blue = srgbToLinear(blueByte);
  const x = (0.4124564 * red + 0.3575761 * green + 0.1804375 * blue) / 0.95047;
  const y = 0.2126729 * red + 0.7151522 * green + 0.072175 * blue;
  const z = (0.0193339 * red + 0.119192 * green + 0.9503041 * blue) / 1.08883;
  const fx = labTransfer(x);
  const fy = labTransfer(y);
  const fz = labTransfer(z);
  result[0] = 116 * fy - 16;
  result[1] = 500 * (fx - fy);
  result[2] = 200 * (fy - fz);
}

function labToRgbInto(
  lightness: number,
  a: number,
  b: number,
  result: number[],
) {
  const fy = (lightness + 16) / 116;
  const x = 0.95047 * labInverse(fy + a / 500);
  const y = labInverse(fy);
  const z = 1.08883 * labInverse(fy - b / 200);
  const red = 3.2404542 * x - 1.5371385 * y - 0.4985314 * z;
  const green = -0.969266 * x + 1.8760108 * y + 0.041556 * z;
  const blue = 0.0556434 * x - 0.2040259 * y + 1.0572252 * z;
  result[0] = Math.round(linearToSrgb(red) * 255);
  result[1] = Math.round(linearToSrgb(green) * 255);
  result[2] = Math.round(linearToSrgb(blue) * 255);
}

function measureLighting(bitmap: ImageBitmap): { mean: number; std: number } {
  const sample = new OffscreenCanvas(SAMPLE_SIZE, SAMPLE_SIZE);
  const context = sample.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Could not create the lighting-sample canvas.");
  context.drawImage(bitmap, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
  const pixels = context.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data;
  let sum = 0;
  let sumSquares = 0;
  let count = 0;
  for (let offset = 0; offset < pixels.length; offset += 4) {
    const gray =
      0.299 * pixels[offset] +
      0.587 * pixels[offset + 1] +
      0.114 * pixels[offset + 2];
    sum += gray;
    sumSquares += gray * gray;
    count += 1;
  }
  const mean = sum / count;
  return { mean, std: Math.sqrt(Math.max(0, sumSquares / count - mean * mean)) };
}

function buildTileLut(
  lightness: Uint8Array,
  width: number,
  xStart: number,
  yStart: number,
  xEnd: number,
  yEnd: number,
  clipFactor: number,
): Uint8Array {
  const histogram = new Uint32Array(HISTOGRAM_SIZE);
  const tileWidth = xEnd - xStart;
  const tileHeight = yEnd - yStart;
  const tileArea = tileWidth * tileHeight;
  for (let y = yStart; y < yEnd; y++) {
    const row = y * width;
    for (let x = xStart; x < xEnd; x++) {
      histogram[lightness[row + x]] += 1;
    }
  }

  const clipLimit = Math.max(
    1,
    Math.floor((clipFactor * tileArea) / HISTOGRAM_SIZE),
  );
  let clipped = 0;
  for (let i = 0; i < HISTOGRAM_SIZE; i++) {
    if (histogram[i] > clipLimit) {
      clipped += histogram[i] - clipLimit;
      histogram[i] = clipLimit;
    }
  }
  const batch = Math.floor(clipped / HISTOGRAM_SIZE);
  const residual = clipped - batch * HISTOGRAM_SIZE;
  if (batch > 0) {
    for (let i = 0; i < HISTOGRAM_SIZE; i++) histogram[i] += batch;
  }
  if (residual > 0) {
    const step = Math.max(Math.floor(HISTOGRAM_SIZE / residual), 1);
    for (let i = 0, remaining = residual; remaining > 0; i += step) {
      histogram[i] += 1;
      remaining -= 1;
    }
  }

  const lut = new Uint8Array(HISTOGRAM_SIZE);
  let cumulative = 0;
  const scale = 255 / tileArea;
  for (let i = 0; i < HISTOGRAM_SIZE; i++) {
    cumulative += histogram[i];
    lut[i] = Math.min(255, Math.round(cumulative * scale));
  }
  return lut;
}

function tileBlend(position: number): [number, number, number] {
  const lower = Math.floor(position);
  const weight = position - lower;
  if (lower < 0) return [0, 0, 0];
  if (lower >= TILE_GRID - 1) {
    return [TILE_GRID - 1, TILE_GRID - 1, 0];
  }
  return [lower, lower + 1, weight];
}

function applyClahe(
  image: ImageData,
  width: number,
  height: number,
  clipFactor: number,
  gammaLut: Uint8Array | null,
) {
  const lightness = new Uint8Array(width * height);
  const labA = new Float32Array(width * height);
  const labB = new Float32Array(width * height);
  const lab = [0, 0, 0];
  const data = image.data;

  for (let pixel = 0, offset = 0; pixel < lightness.length; pixel++, offset += 4) {
    if (gammaLut) {
      data[offset] = gammaLut[data[offset]];
      data[offset + 1] = gammaLut[data[offset + 1]];
      data[offset + 2] = gammaLut[data[offset + 2]];
    }
    rgbToLabInto(data[offset], data[offset + 1], data[offset + 2], lab);
    lightness[pixel] = Math.max(0, Math.min(255, Math.round(lab[0] * 2.55)));
    labA[pixel] = lab[1];
    labB[pixel] = lab[2];
  }

  const tileLuts = new Array<Uint8Array>(TILE_GRID * TILE_GRID);
  for (let tileY = 0; tileY < TILE_GRID; tileY++) {
    const yStart = Math.floor((tileY * height) / TILE_GRID);
    const yEnd = Math.floor(((tileY + 1) * height) / TILE_GRID);
    for (let tileX = 0; tileX < TILE_GRID; tileX++) {
      const xStart = Math.floor((tileX * width) / TILE_GRID);
      const xEnd = Math.floor(((tileX + 1) * width) / TILE_GRID);
      tileLuts[tileY * TILE_GRID + tileX] = buildTileLut(
        lightness,
        width,
        xStart,
        yStart,
        xEnd,
        yEnd,
        clipFactor,
      );
    }
  }

  const rgb = [0, 0, 0];
  for (let y = 0; y < height; y++) {
    const [topTile, bottomTile, yWeight] = tileBlend(
      ((y + 0.5) * TILE_GRID) / height - 0.5,
    );
    for (let x = 0; x < width; x++) {
      const [leftTile, rightTile, xWeight] = tileBlend(
        ((x + 0.5) * TILE_GRID) / width - 0.5,
      );
      const pixel = y * width + x;
      const originalLightness = lightness[pixel];
      const top =
        tileLuts[topTile * TILE_GRID + leftTile][originalLightness] *
          (1 - xWeight) +
        tileLuts[topTile * TILE_GRID + rightTile][originalLightness] * xWeight;
      const bottom =
        tileLuts[bottomTile * TILE_GRID + leftTile][originalLightness] *
          (1 - xWeight) +
        tileLuts[bottomTile * TILE_GRID + rightTile][originalLightness] *
          xWeight;
      const adjustedLightness =
        ((top * (1 - yWeight) + bottom * yWeight) * 100) / 255;
      labToRgbInto(adjustedLightness, labA[pixel], labB[pixel], rgb);
      const offset = pixel * 4;
      data[offset] = rgb[0];
      data[offset + 1] = rgb[1];
      data[offset + 2] = rgb[2];
    }
  }
}

export async function enhanceForDetection(
  bitmap: ImageBitmap,
): Promise<ImageBitmap | null> {
  if (typeof OffscreenCanvas === "undefined") {
    throw new Error("OffscreenCanvas is not available in this browser worker.");
  }
  const { mean, std } = measureLighting(bitmap);
  if (mean > 90 && mean < 170 && std > 50) return null;

  const width = bitmap.width;
  const height = bitmap.height;
  if (width < TILE_GRID || height < TILE_GRID) {
    throw new Error("Camera frame is too small for adaptive enhancement.");
  }
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Could not create the enhancement canvas.");
  context.drawImage(bitmap, 0, 0);
  const image = context.getImageData(0, 0, width, height);

  let gammaLut: Uint8Array | null = null;
  if (mean < 90 || mean > 170) {
    const gamma = Math.max(
      0.55,
      Math.min(1.8, Math.log(115 / 255) / Math.log(Math.max(mean, 1) / 255)),
    );
    gammaLut = new Uint8Array(256);
    for (let i = 0; i < gammaLut.length; i++) {
      gammaLut[i] = Math.floor(255 * (i / 255) ** gamma);
    }
  }
  applyClahe(image, width, height, std < 35 ? 3 : 2, gammaLut);
  context.putImageData(image, 0, 0);
  return createImageBitmap(canvas);
}
