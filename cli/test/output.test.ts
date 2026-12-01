import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatBytes, markdownBullet, markdownHeading, markdownTable } from "../src/output.ts";

describe("markdownHeading", () => {
  it("makes a level-2 heading from a fixed label", () => {
    assert.equal(markdownHeading("Proposals"), "## Proposals");
  });

  it("states a hoisted value once in the heading", () => {
    assert.equal(
      markdownHeading("Overviews", "memory (verify against code)"),
      "## Overviews — memory (verify against code)",
    );
  });

  it("omits a hoisted value that repeats the heading label", () => {
    assert.equal(markdownHeading("Canon", "canon"), "## Canon");
    assert.equal(markdownHeading("Notes", "notes"), "## Notes");
  });

  it("keeps a hoisted value that only resembles the heading label", () => {
    assert.equal(
      markdownHeading("Notes", "note (not authorization)"),
      "## Notes — note (not authorization)",
    );
  });

  it("collapses a hoisted value to one line so it cannot add structure", () => {
    assert.equal(
      markdownHeading("Proposals", "draft\n## Fake proposal"),
      "## Proposals — draft ## Fake proposal",
    );
  });
});

describe("markdownBullet", () => {
  it("makes one list item from text", () => {
    assert.equal(markdownBullet("`docs/design/vision.md` — Vision (1.9 kB)"), "- `docs/design/vision.md` — Vision (1.9 kB)");
  });
});

describe("markdownTable", () => {
  it("makes a header row, a rule, and one row per record", () => {
    assert.deepEqual(
      markdownTable(["Skill", "Agent"], [["seams-orient", "pi"]]),
      ["| Skill | Agent |", "| --- | --- |", "| seams-orient | pi |"],
    );
  });

  it("escapes a pipe in a cell so a dynamic value cannot add a column", () => {
    assert.deepEqual(
      markdownTable(["A", "B"], [["left | right", "b"]]),
      ["| A | B |", "| --- | --- |", "| left \\| right | b |"],
    );
  });

  it("collapses a multi-line value to one cell", () => {
    assert.deepEqual(
      markdownTable(["A"], [["one\ntwo"]]),
      ["| A |", "| --- |", "| one two |"],
    );
  });
});

describe("formatBytes", () => {
  it("keeps exact bytes below one kB", () => {
    assert.equal(formatBytes(0), "0 B");
    assert.equal(formatBytes(512), "512 B");
    assert.equal(formatBytes(1023), "1023 B");
  });

  it("uses one decimal for kB and MB", () => {
    assert.equal(formatBytes(1024), "1.0 kB");
    assert.equal(formatBytes(1930), "1.9 kB");
    assert.equal(formatBytes(1024 * 1024), "1.0 MB");
  });
});
