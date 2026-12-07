declare module 'utif' {
  const UTIF: {
    encodeImage(rgba: ArrayLike<number>, w: number, h: number, metadata?: Record<string, unknown>): ArrayBuffer;
    decode(buf: ArrayBuffer): unknown[];
  };
  export default UTIF;
}
