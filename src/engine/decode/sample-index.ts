import type { Mp4Sample } from "./formats/mp4";

/** PTS order is separate from decode order, including reordered B-frames. */
export function createSampleIndex(samples: readonly Mp4Sample[]) {
  const ordered = samples
    .map((sample, index) => ({ time: sample.timestamp, index }))
    .sort((a, b) => a.time - b.time || a.index - b.index);
  const keys = ordered.filter(({ index }) => samples[index].key);
  if (!keys.length) throw Error("MP4 video track has no decodable keyframe.");
  const prefix = (entries: typeof ordered) => {
    let maximum = -1;
    return entries.map(({ index }) => (maximum = Math.max(maximum, index)));
  };
  const sampleMaximum = prefix(ordered);
  const keyMaximum = prefix(keys);
  const firstKey = keys.reduce(
    (minimum, { index }) => Math.min(minimum, index),
    Infinity,
  );
  const upperBound = (
    entries: typeof ordered,
    time: number,
    timestamp = (seconds: number) => seconds,
  ) => {
    let low = 0;
    let high = entries.length;
    while (low < high) {
      const middle = low + Math.floor((high - low) / 2);
      if (timestamp(entries[middle].time) <= time) low = middle + 1;
      else high = middle;
    }
    return low;
  };
  const lookup = (entries: typeof ordered, maximum: number[], time: number) =>
    maximum[upperBound(entries, time) - 1] ?? -1;
  return {
    range(time: number) {
      const key = lookup(keys, keyMaximum, time);
      const start = key < 0 ? firstKey : key;
      return {
        start,
        end: Math.max(start, lookup(ordered, sampleMaximum, time)),
      };
    },
    /** Match the latest eligible output of a decode of [start, end]. */
    presentationAt(
      target: number,
      start: number,
      end: number,
      timestamp: (seconds: number) => number,
      visible: (timestamp: number) => boolean,
    ) {
      for (let i = upperBound(ordered, target, timestamp) - 1; i >= 0; i--) {
        if (sampleMaximum[i] < start) break;
        const sample = ordered[i];
        if (sample.index < start || sample.index > end) continue;
        const pts = timestamp(sample.time);
        if (visible(pts)) return pts;
      }
      return undefined;
    },
  };
}
