declare module 'utif' {
  type ImageDirectory = { t256?: number[]; t257?: number[]; width?: number; height?: number };
  const UTIF: {
    encodeImage(rgba: ArrayLike<number>, w: number, h: number, metadata?: Record<string, unknown>): ArrayBuffer;
    decode(buf: ArrayBuffer): ImageDirectory[];
    decodeImage(buf: ArrayBuffer, directory: ImageDirectory, allDirectories?: ImageDirectory[]): void;
    toRGBA8(directory: ImageDirectory): Uint8Array;
  };
  export default UTIF;
}
