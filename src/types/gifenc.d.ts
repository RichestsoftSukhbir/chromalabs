declare module 'gifenc' {
  type Pixels = Uint8Array | Uint8ClampedArray;
  export function quantize(pixels: Pixels, colors: number, options: { format: 'rgba4444'; oneBitAlpha: boolean }): number[][];
  export function applyPalette(pixels: Pixels, palette: number[][], format: 'rgba4444'): Uint8Array;
  export function GIFEncoder(): {
    writeFrame(pixels: Uint8Array, width: number, height: number, options: {
      palette: number[][]; transparent?: boolean; transparentIndex?: number;
    }): void;
    finish(): void;
    bytes(): Uint8Array;
  };
}
