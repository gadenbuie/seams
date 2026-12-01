import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { copyFixture } from "./helpers.ts";

const CLI = path.resolve(import.meta.dirname, "..", "src", "cli.ts");

function run(args: string[], cwd: string) {
  return spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: "utf8" });
}

function lines(stdout: string): string[] {
  return stdout.split("\n").filter((line) => line.length > 0);
}

/** The group headings in order, without a hoisted authority suffix. */
function headingLabels(stdout: string): string[] {
  return lines(stdout)
    .filter((line) => line.startsWith("## "))
    .map((line) => line.replace(/^## /, "").replace(/ — .*$/, ""));
}

/** The Markdown row for one document path, or undefined. */
function row(stdout: string, docPath: string): string | undefined {
  return lines(stdout).find((line) => line.includes(docPath));
}

describe("seams list", () => {
  it("lists documents as Markdown grouped under a heading per type", () => {
    const cwd = copyFixture("list-project");
    const result = run(["list"], cwd);
    assert.equal(result.status, 0);
    assert.equal(result.stderr, "");

    const out = lines(result.stdout);
    assert.deepEqual(headingLabels(result.stdout), [
      "Canon",
      "Overviews",
      "Proposals",
      "Plans",
    ]);

    const canonStart = out.indexOf("## Canon");
    const overviewsStart = out.findIndex((line) => line.startsWith("## Overviews"));
    assert.ok(canonStart < overviewsStart);

    // The canon group shares one authority, so the heading states it and no
    // row repeats it.
    const vision = row(result.stdout, "docs/design/vision.md");
    assert.match(
      vision ?? "",
      /^- `docs\/design\/vision\.md` — Vision \(\d+(\.\d+)? B\) · What seams is for\.$/,
    );
    assert.equal(vision?.includes("canon"), false);

    const overviews = out.find((line) => line.startsWith("## Overviews"));
    assert.equal(overviews, "## Overviews — memory (verify against code)");
    const system = row(result.stdout, "docs/design/overviews/system.md");
    assert.match(
      system ?? "",
      /^- `docs\/design\/overviews\/system\.md` — System overview \(\d+(\.\d+)? B\) · How the pieces fit together\.$/,
    );
    assert.equal(system?.includes("memory (verify against code)"), false);

    // The proposals group mixes statuses, so each row keeps its label.
    const accepted = row(result.stdout, ".agents/proposals/0001-first.md");
    assert.match(
      accepted ?? "",
      /^- `\.agents\/proposals\/0001-first\.md` — First proposal \(\d+(\.\d+)? B\) · accepted proposal · An accepted proposal\.$/,
    );

    const unlabeled = row(result.stdout, ".agents/proposals/0004-unlabeled.md");
    assert.match(unlabeled ?? "", / · proposal \(not authorization\)/);

    // One bullet per document, plus one heading per non-empty group.
    const json = JSON.parse(run(["list", "--json"], cwd).stdout);
    const groups = new Set(
      (json.documents as { type: string }[]).map((doc) => doc.type),
    ).size;
    assert.equal(out.length, json.documents.length + groups);
  });

  it("keeps one Markdown row per document even for multi-line descriptions", () => {
    const cwd = copyFixture("list-project");
    const result = run(["list"], cwd);
    assert.equal(result.status, 0);
    const multiline = row(result.stdout, ".agents/proposals/0005-multiline.md");
    assert.match(
      multiline ?? "",
      /^- `\.agents\/proposals\/0005-multiline\.md` — Multiline proposal \(\d+(\.\d+)? B\) · draft proposal \(not authorization\) · First line of the description\. Second line of the description\.$/,
    );
  });

  it("cannot inject structure through a dynamic status or description", () => {
    const cwd = copyFixture("list-project");
    const result = run(["list"], cwd);
    assert.equal(result.status, 0);
    // The quoted status of 0006 embeds a line break; squashed to one line it
    // stays inside the document's bullet and adds no heading of its own.
    const newline = row(result.stdout, ".agents/proposals/0006-newline-status.md");
    assert.match(
      newline ?? "",
      /^- `\.agents\/proposals\/0006-newline-status\.md` — Newline status \(\d+(\.\d+)? B\) · draft ## Fake heading proposal \(not authorization\) · A proposal whose quoted status embeds a line break\.$/,
    );
    assert.equal(
      lines(result.stdout).some((line) => line.startsWith("## Fake")),
      false,
    );
  });

  it("shows title fallbacks and problems on the document row", () => {
    const cwd = copyFixture("list-project");
    const result = run(["list"], cwd);
    assert.equal(result.status, 0);

    const loose = row(result.stdout, "docs/design/no-frontmatter.md");
    assert.match(loose ?? "", /^- `docs\/design\/no-frontmatter\.md` — Loose notes /);
    assert.match(loose ?? "", /\[problems: missing frontmatter\]$/);
  });

  it("prints a stable JSON envelope with documents and warnings", () => {
    const cwd = copyFixture("list-project");
    const result = run(["list", "--json"], cwd);
    assert.equal(result.status, 0);

    const output = JSON.parse(result.stdout);
    assert.equal(output.schemaVersion, 1);
    assert.equal(output.command, "list");
    assert.deepEqual(output.warnings, []);
    assert.ok(Array.isArray(output.documents));
    assert.ok(output.documents.length > 0);

    const vision = output.documents.find((doc: { path: string }) => doc.path === "docs/design/vision.md");
    assert.deepEqual(Object.keys(vision).sort(), [
      "authority",
      "bytes",
      "description",
      "path",
      "problems",
      "title",
      "type",
    ]);

    const accepted = output.documents.find(
      (doc: { path: string }) => doc.path === ".agents/proposals/0001-first.md",
    );
    assert.deepEqual(Object.keys(accepted).sort(), [
      "authority",
      "bytes",
      "created",
      "description",
      "path",
      "problems",
      "status",
      "title",
      "type",
    ]);
    assert.equal(accepted.authority, "accepted proposal");
  });

  it("reports missing home folders as JSON warnings and text stderr", () => {
    const cwd = copyFixture("list-custom");
    const json = run(["list", "--json"], cwd);
    assert.equal(json.status, 0);
    assert.deepEqual(JSON.parse(json.stdout).warnings, [
      "overviews home not found: docs/design/overviews",
    ]);

    const text = run(["list"], cwd);
    assert.equal(text.status, 0);
    assert.match(text.stderr, /warning: overviews home not found/);
  });

  it("stays silent about a home the manifest disables", () => {
    const cwd = copyFixture("list-project");
    mkdirSync(path.join(cwd, ".agents"), { recursive: true });
    writeFileSync(
      path.join(cwd, ".agents", "seams.json"),
      JSON.stringify({
        schemaVersion: 1,
        seamsVersion: "0.1.0",
        paths: { plans: null },
      }),
    );

    const text = run(["list"], cwd);
    assert.equal(text.status, 0);
    assert.equal(text.stderr, "");
    assert.ok(!headingLabels(text.stdout).includes("Plans"));

    const plans = run(["list", "--type", "plans", "--json"], cwd);
    assert.equal(plans.status, 0);
    assert.deepEqual(JSON.parse(plans.stdout).warnings, []);
    assert.deepEqual(JSON.parse(plans.stdout).documents, []);
  });

  it("filters by document type", () => {
    const cwd = copyFixture("list-project");

    const proposals = run(["list", "--type", "proposals"], cwd);
    assert.equal(proposals.status, 0);
    const out = lines(proposals.stdout);
    assert.deepEqual(
      out.filter((line) => line.startsWith("## ")),
      ["## Proposals"],
    );
    assert.ok(
      out.every((line) => line.includes(".agents/proposals/") || line.startsWith("## ")),
    );

    const canon = run(["list", "--type", "canon", "--json"], cwd);
    assert.equal(canon.status, 0);
    const documents = JSON.parse(canon.stdout).documents as { type: string }[];
    assert.ok(documents.length > 0);
    assert.ok(documents.every((doc) => doc.type === "canon"));
  });

  it("exits 2 on an unknown type", () => {
    const cwd = copyFixture("list-project");
    const result = run(["list", "--type", "bogus"], cwd);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /Unknown type 'bogus'/);
    assert.match(result.stderr, /Usage: seams list/);
  });

  it("exits 2 on a missing type value or an unexpected positional", () => {
    const cwd = copyFixture("list-project");
    const missing = run(["list", "--type"], cwd);
    assert.equal(missing.status, 2);

    const positional = run(["list", "extra"], cwd);
    assert.equal(positional.status, 2);
  });
});

describe("seams list, notes", () => {
  it("omits notes from a general listing", () => {
    const cwd = copyFixture("notes-project");
    const result = run(["list"], cwd);
    assert.equal(result.status, 0);
    assert.equal(result.stderr, "");
    assert.equal(result.stdout.includes("_dev/notes"), false);
    // Status-bearing labels never hoist, even when a group holds one document
    // with one status: the proposal and plan headings stay plain.
    assert.deepEqual(
      lines(result.stdout).filter((line) => line.startsWith("## ")),
      [
        "## Canon",
        "## Overviews — memory (verify against code)",
        "## Proposals",
        "## Plans",
      ],
    );
    assert.match(result.stdout, /^- `\.agents\/proposals\/0001-notes\.md` — Keep local notes \(\d+(\.\d+)? B\) · accepted proposal · Read before deciding where scratch work belongs\.$/m);

    const json = JSON.parse(run(["list", "--json"], cwd).stdout);
    assert.equal(json.documents.some((doc) => doc.type === "note"), false);
    assert.deepEqual(json.warnings, []);
  });

  it("lists notes with --type notes and the note authority", () => {
    const cwd = copyFixture("notes-project");
    const result = run(["list", "--type", "notes"], cwd);
    assert.equal(result.status, 0);
    assert.equal(result.stderr, "");

    const out = lines(result.stdout);
    assert.deepEqual(
      out.filter((line) => line.startsWith("## ")),
      ["## Notes — note (not authorization)"],
    );
    // The note authority is stated once in the heading, not on every row.
    const scratch = row(result.stdout, "_dev/notes/scratch.md");
    assert.match(
      scratch ?? "",
      /^- `_dev\/notes\/scratch\.md` — Scratch pad \(\d+(\.\d+)? B\)$/,
    );
    // A plain note's title falls back to the first H1 or the file name.
    const idea = row(result.stdout, "_dev/notes/nested/idea.md");
    assert.match(
      idea ?? "",
      /^- `_dev\/notes\/nested\/idea\.md` — idea \(\d+(\.\d+)? B\)$/,
    );
  });

  it("lists no notes and no warning when the notes home is absent", () => {
    const cwd = copyFixture("notes-project");
    rmSync(path.join(cwd, "_dev", "notes"), { recursive: true, force: true });
    const result = run(["list", "--type", "notes"], cwd);
    assert.equal(result.status, 0);
    assert.equal(result.stderr, "");
    assert.deepEqual(lines(result.stdout), []);
    assert.equal(existsSync(path.join(cwd, "_dev", "notes")), false);
  });
});
