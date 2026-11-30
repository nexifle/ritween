import assert from "node:assert/strict";
import test from "node:test";
import { createSampleIndex } from "../src/engine/decode/sample-index";
import type { Mp4Sample } from "../src/engine/decode/formats/mp4";

test("indexed seek matches decode-order scanning with reordered and duplicate PTS", () => {
  for (const timestamps of [
    [0, 3, 1, 2, 6, 4, 5],
    [2, 1, 1, 0, 5, 4, 3],
  ]) {
    const samples: Mp4Sample[] = timestamps.map((timestamp, index) => ({
      timestamp,
      decodeTimestamp: index,
      duration: 1,
      offset: index,
      size: 1,
      key: index === 1 || index === 4,
    }));
    const index = createSampleIndex(samples);
    for (let time = -1; time <= 8; time += 0.25) {
      let start = -1;
      for (let i = 0; i < samples.length; i++)
        if (samples[i].key && samples[i].timestamp <= time) start = i;
      if (start < 0) start = samples.findIndex((sample) => sample.key);
      let end = start;
      for (let i = start; i < samples.length; i++)
        if (samples[i].timestamp <= time) end = i;
      assert.deepEqual(index.range(time), { start, end });
    }
  }
});

test("presentation lookup uses the seek window, rounded timestamps, and edit visibility", () => {
  const timestamps = [0, 3, 1, 2, 6, 4, 5];
  const index = createSampleIndex(
    timestamps.map((timestamp, i) => ({
      timestamp,
      decodeTimestamp: i,
      duration: 1,
      offset: i,
      size: 1,
      key: i === 0 || i === 4,
    })),
  );
  const pts = (time: number) => Math.round(time * 1_000_000);
  const seek = (time: number, visible = (_pts: number) => true) => {
    const { start, end } = index.range(time);
    return index.presentationAt(pts(time), start, end, pts, visible);
  };
  assert.equal(seek(3), pts(3)); // decode window ends on PTS 2
  assert.equal(seek(5), pts(5)); // later key is needed to decode leading pictures
  assert.equal(
    seek(6, (time) => time < pts(6)),
    pts(5),
  );
  assert.equal(
    seek(6, (time) => time < pts(4)),
    undefined,
  );
  assert.equal(seek(3 - 0.0000001), pts(3)); // already inside the window
  assert.equal(seek(6 - 0.0000001), pts(6));
  assert.equal(seek(1 - 0.0000001), pts(0)); // rounded to 1, but outside the window
});

test("sample index rejects tracks without keyframes and supports large tracks", () => {
  assert.throws(() => createSampleIndex([]), /keyframe/);
  const samples = Array.from({ length: 150_000 }, (_, index) => ({
    timestamp: index,
    decodeTimestamp: index,
    duration: 1,
    offset: index,
    size: 1,
    key: true,
  }));
  assert.deepEqual(createSampleIndex(samples).range(149_999), {
    start: 149_999,
    end: 149_999,
  });
});
