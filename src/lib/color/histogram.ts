export const HISTOGRAM_BINS = 64;
export type Channel = 'luma' | 'red' | 'green' | 'blue';

export function photoHistogram(data: Uint8ClampedArray | Uint8Array) {
  const channels: Record<Channel, number[]> = {
    luma: Array<number>(HISTOGRAM_BINS).fill(0), red: Array<number>(HISTOGRAM_BINS).fill(0),
    green: Array<number>(HISTOGRAM_BINS).fill(0), blue: Array<number>(HISTOGRAM_BINS).fill(0),
  };
  let pixels = 0;
  let shadows = 0;
  let highlights = 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const red = data[i], green = data[i + 1], blue = data[i + 2];
    const luma = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    channels.luma[Math.floor(luma / 4)]++;
    channels.red[red >> 2]++;
    channels.green[green >> 2]++;
    channels.blue[blue >> 2]++;
    if (Math.max(red, green, blue) <= 2) shadows++;
    if (Math.min(red, green, blue) >= 253) highlights++;
    pixels++;
  }
  return { channels, pixels, shadows: pixels ? shadows / pixels : 0, highlights: pixels ? highlights / pixels : 0 };
}
