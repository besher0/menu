import { expect, it } from "vitest";
import { snapshotWindow } from "./snapshot-performance";
it("counts settled refreshes once, handles missing size, and separates fetch from comparison", () => {
  let time = 0;
  const rows: any[] = [];
  const begin = snapshotWindow(1, () => time, row => rows.push(row));
  const first = begin()!;
  time = 30; first.received("400"); first.finish("changed", 2); first.finish("failed");
  begin()!.finish("failed"); begin()!.finish("cancelled");
  const last = begin()!; time += 60_000; last.received(null); last.finish("unchanged", 1);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ attempts: 4, changed: 1, unchanged: 1, failed: 1, cancelled: 1,
    unchangedFraction: .5, knownBodySizes: 1, encodedBodyBytes: 400, fetchSamples: 2, fetchMs: 60030, compareMs: 3 });
  expect(snapshotWindow(0)()).toBeUndefined();
  let t = 0;
  const failing = snapshotWindow(1, () => t, () => { throw Error("sink"); });
  t = 61_000; expect(() => failing()!.finish("failed")).not.toThrow();
});
