import test from "node:test";
import assert from "node:assert/strict";
import { createLatestSaver } from "./latestSaver.mjs";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** Čeká na dokončení, ne na pevný čas: na vytíženém stroji by krátká pauza nestačila. */
async function untilSettled(settled) {
  while (settled.length === 0) await wait(1);
}

test("rychlá klepnutí skončí poslední hodnotou, bez souběžných zápisů", async () => {
  const written = [];
  const settled = [];
  let parallel = 0;
  const saver = createLatestSaver(
    async (value) => {
      parallel += 1;
      assert.equal(parallel, 1);
      await wait(5);
      written.push(value);
      parallel -= 1;
    },
    { onSettled: (result) => settled.push(result) }
  );
  for (const page of [10, 20, 30, 40]) saver.push(page);
  assert.equal(saver.isBusy(), true);
  await untilSettled(settled);
  assert.deepEqual(written, [10, 40]);
  assert.deepEqual(settled, [{ saved: 40 }]);
  assert.equal(saver.isBusy(), false);
});

test("po chybě vrátí poslední opravdu uloženou hodnotu", async () => {
  const settled = [];
  const boom = new Error("síť");
  const saver = createLatestSaver(
    async (value) => {
      await wait(2);
      if (value > 10) throw boom;
    },
    { onSettled: (result) => settled.push(result) }
  );
  saver.push(10);
  saver.push(20);
  await untilSettled(settled);
  assert.deepEqual(settled, [{ saved: 10, error: boom }]);
});

test("úspěch po chybě chybu zahodí", async () => {
  const settled = [];
  let calls = 0;
  const saver = createLatestSaver(
    async () => {
      calls += 1;
      await wait(2);
      if (calls === 1) throw new Error("síť");
    },
    { onSettled: (result) => settled.push(result) }
  );
  saver.push(10);
  saver.push(20);
  await untilSettled(settled);
  assert.deepEqual(settled, [{ saved: 20 }]);
});
