import { it } from "@effect/vitest";
import { Array as Arr, Schema } from "effect";
import { describe, expect } from "vitest";

import type { BlockId } from "../model.ts";

import { diffBlocks, type BlockIdentity } from "./block-diff.ts";

const identity = (...hashes: readonly string[]): BlockIdentity[] =>
  Arr.map(hashes, (hash, index) => ({ id: `id${index + 1}` as BlockId, hash }));

/** Ids are derived from the position so the generator never repeats an id. */
const identities = (hashes: readonly string[]): BlockIdentity[] =>
  Arr.map(hashes, (hash, index) => ({ id: `p${index}` as BlockId, hash }));

const Hashes = Schema.Array(Schema.String);

describe("diffBlocks", () => {
  it("carries every id when the hash list is unchanged", () => {
    const diff = diffBlocks(identity("a", "b", "c"), ["a", "b", "c"]);

    expect(diff.assignments).toEqual(["id1", "id2", "id3"]);
    expect(diff.removed).toEqual([]);
  });

  it("keeps the id of a block whose content changed in place", () => {
    const diff = diffBlocks(identity("a", "b", "c"), ["a", "b2", "c"]);

    expect(diff.assignments).toEqual(["id1", "id2", "id3"]);
    expect(diff.removed).toEqual([]);
  });

  it("mints one id for an inserted block and keeps the others", () => {
    const diff = diffBlocks(identity("a", "b"), ["x", "a", "b"]);

    expect(diff.assignments).toEqual([null, "id1", "id2"]);
  });

  it("reports a deleted block's id as removed", () => {
    const diff = diffBlocks(identity("a", "b", "c"), ["a", "c"]);

    expect(diff.assignments).toEqual(["id1", "id3"]);
    expect(diff.removed).toEqual(["id2"]);
  });

  it("keeps both ids when two blocks swap", () => {
    const diff = diffBlocks(identity("a", "b"), ["b", "a"]);

    expect(diff.assignments).toEqual(["id2", "id1"]);
    expect(diff.removed).toEqual([]);
  });

  it("assigns distinct ids to two blocks with identical hashes", () => {
    expect(diffBlocks([], ["a", "a"]).assignments).toEqual([null, null]);
    expect(diffBlocks(identity("a"), ["a", "a"]).assignments).toEqual(["id1", null]);
  });

  it("returns no assignments for an empty previous state and a non-empty next", () => {
    expect(diffBlocks([], ["a", "b"]).assignments).toEqual([null, null]);
  });

  it("treats two leftover positions as two edits", () => {
    const diff = diffBlocks(identity("a", "b"), ["x", "b2"]);

    expect(diff.assignments).toEqual(["id1", "id2"]);
    expect(diff.removed).toEqual([]);
  });

  it("retires extra previous ids when the next list is shorter", () => {
    const diff = diffBlocks(identity("a", "b", "c"), ["a"]);

    expect(diff.assignments).toEqual(["id1"]);
    expect(diff.removed).toEqual(["id2", "id3"]);
  });

  it("mints for extra next ids when the next list is longer", () => {
    const diff = diffBlocks(identity("a", "b"), ["a", "b", "x"]);

    expect(diff.assignments).toEqual(["id1", "id2", null]);
  });

  // The conservation invariant: every previous id is either reassigned or
  // retired, never both, and never dropped.
  it.prop(
    "keeps every previous id whole across any hash pair",
    [Hashes, Hashes],
    ([previousHashes, nextHashes]) => {
      const previous = identities(previousHashes);
      const diff = diffBlocks(previous, nextHashes);
      const assigned = Arr.filter(diff.assignments, (id): id is BlockId => id !== null);

      expect(diff.assignments).toHaveLength(nextHashes.length);
      expect(assigned.length + diff.removed.length).toBe(previous.length);
    },
  );

  it.prop(
    "assigns each previous id once and removes only unassigned ids",
    [Hashes, Hashes],
    ([previousHashes, nextHashes]) => {
      const previous = identities(previousHashes);
      const diff = diffBlocks(previous, nextHashes);
      const assigned = Arr.filter(diff.assignments, (id): id is BlockId => id !== null);
      const assignedSet = new Set(assigned);
      const previousIds = new Set(Arr.map(previous, (block) => block.id));

      expect(new Set(assigned).size).toBe(assigned.length);
      expect(new Set(diff.removed).size).toBe(diff.removed.length);
      for (const id of assigned)
        expect(previousIds.has(id), `unknown assigned id ${id}`).toBe(true);
      for (const id of diff.removed)
        expect(previousIds.has(id), `unknown removed id ${id}`).toBe(true);
      for (const id of diff.removed)
        expect(assignedSet.has(id), `id ${id} is both kept and removed`).toBe(false);
    },
  );

  it.prop("keeps each id in order when the hash list did not change", [Hashes], ([hashes]) => {
    const previous = identities(hashes);
    const diff = diffBlocks(previous, hashes);

    expect(diff.assignments).toEqual(Arr.map(previous, (block) => block.id));
    expect(diff.removed).toEqual([]);
  });
});
