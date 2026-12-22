import { describe, expect, it } from "vitest";
import { planBatches, MAX_TRIES, BATCH_CHARS } from "../../workers/i18n-worker.js";

const long = "x".repeat(700);

describe("i18n worker batch planning", () => {
  it("keeps short phrases together, up to 18 per batch", () => {
    const en = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`txt.k${String(i).padStart(2, "0")}`, "Hello"]));
    const batches = planBatches(Object.keys(en), en, {});
    expect(batches[0]).toHaveLength(18);
    expect(batches.flat()).toHaveLength(Math.min(40, 18 * 6));
  });

  it("splits long legal texts so the model's answer is not cut off", () => {
    const en = Object.fromEntries(Array.from({ length: 18 }, (_, i) => [`terms.t${i}`, long]));
    const batches = planBatches(Object.keys(en), en, {});
    for (const b of batches) {
      const chars = b.reduce((s, k) => s + JSON.stringify(en[k]).length, 0);
      expect(b.length === 1 || chars <= BATCH_CHARS).toBe(true);
    }
    expect(batches.length).toBeGreaterThan(1);
  });

  it("retries phrases that failed before one at a time, and gives up after MAX_TRIES", () => {
    const en = { "a.one": "One", "a.two": "Two", "a.three": "Three", "a.four": "Four" };
    const batches = planBatches(Object.keys(en), en, { "a.one": 1, "a.two": MAX_TRIES });
    expect(batches.flat()).not.toContain("a.two");
    expect(batches).toContainEqual(["a.one"]);
    expect(batches[0]).toEqual(["a.four", "a.three"]);
  });
});
