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

/** The group headings in order. */
function headingLabels(stdout: string): string[] {
  return lines(stdout)
    .filter((line) => line.startsWith("## "))
    .map((line) => line.replace(/^## /, ""));
}

/**
 * The rows of one document: its top bullet, which shows the path relative to
 * its home's base path, and the sub-bullets under it.
 */
function docRows(stdout: string, relativePath: string): string[] {
  const out = lines(stdout);
  const at = out.findIndex((line) => line.includes(`\`${relativePath}\``));
  if (at === -1) return [];
  const rows = [out[at]];
  for (let i = at + 1; i < out.length && out[i].startsWith("  - "); i++) {
    rows.push(out[i]);
  }
  return rows;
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
    assert.deepEqual(out.filter((line) => line.startsWith("## ")), [
      "## Canon",
      "## Overviews",
      "## Proposals",
      "## Plans",
    ]);

    // Blank lines set the base path line and the rows off from the heading
    // block above them, and each group off from the one before it.
    assert.ok(result.stdout.includes("## Canon\n\nBase path: `docs/design/`\n\n- "));
    assert.ok(result.stdout.includes("## Overviews\nNote: verify"));
    assert.ok(result.stdout.includes("against code.\n\nBase path: `docs/design/overviews/`\n\n- "));
    assert.ok(
      result.stdout.includes(
        "Base path: `.agents/proposals/`\nNote: a proposal authorizes nothing until its status is accepted.\n\n- ",
      ),
    );

    // Every group shares one row shape: the title, then the path relative to
    // the base path, then the size on the top bullet, with the description
    // nested under it.
    const vision = docRows(result.stdout, "vision.md");
    assert.match(vision[0] ?? "", /^- `vision\.md` \(\d+(\.\d+)? B\) — Vision$/);
    assert.equal(vision[1], "  - What seams is for.");

    const system = docRows(result.stdout, "system.md");
    assert.match(system[0] ?? "", /^- `system\.md` \(\d+(\.\d+)? B\) — System overview$/);
    assert.equal(system[1], "  - How the pieces fit together.");
    assert.equal(
      out.some((line) => line.includes("memory (verify against code)")),
      false,
    );

    // A proposal's status is a `status:` sub-bullet; a document without a
    // status shows none.
    const accepted = docRows(result.stdout, "0001-first.md");
    assert.match(accepted[0] ?? "", /^- `0001-first\.md` \(\d+(\.\d+)? B\) — First proposal$/);
    assert.equal(accepted[1], "  - status: accepted");
    assert.equal(accepted[2], "  - An accepted proposal.");

    const unlabeled = docRows(result.stdout, "0004-unlabeled.md");
    assert.deepEqual(unlabeled.slice(1), ["  - A proposal without a status."]);

    // One top bullet per document, and the sub-bullets match the fields.
    const json = JSON.parse(run(["list", "--json"], cwd).stdout);
    const documents = json.documents as {
      path: string;
      description: string | null;
      status?: string | null;
    }[];
    const topBullets = out.filter((line) => /^- /.test(line));
    assert.equal(topBullets.length, documents.length);
    const expectedSub = documents.reduce(
      (n, doc) => n + (doc.status ? 1 : 0) + (doc.description === null ? 0 : 1),
      0,
    );
    const subBullets = out.filter((line) => /^ {2}- /.test(line)).length;
    assert.equal(subBullets, expectedSub);
  });

  it("keeps one row set per document even for multi-line descriptions", () => {
    const cwd = copyFixture("list-project");
    const result = run(["list"], cwd);
    assert.equal(result.status, 0);
    // A multi-line description squashes onto its one sub-bullet line.
    const multiline = docRows(result.stdout, "0005-multiline.md");
    assert.equal(multiline[1], "  - status: draft");
    assert.equal(
      multiline[2],
      "  - First line of the description. Second line of the description.",
    );
  });

  it("cannot inject structure through a dynamic status or description", () => {
    const cwd = copyFixture("list-project");
    const result = run(["list"], cwd);
    assert.equal(result.status, 0);
    // The quoted status of 0006 embeds a line break; squashed to one line it
    // stays inside the document's sub-bullet and adds no heading of its own.
    const newline = docRows(result.stdout, "0006-newline-status.md");
    assert.equal(newline[1], "  - status: draft ## Fake heading");
    assert.equal(
      lines(result.stdout).some((line) => line.startsWith("## Fake")),
      false,
    );
  });

  it("shows title fallbacks and problems on the document row", () => {
    const cwd = copyFixture("list-project");
    const result = run(["list"], cwd);
    assert.equal(result.status, 0);

    const loose = docRows(result.stdout, "no-frontmatter.md");
    assert.match(
      loose[0] ?? "",
      /^- `no-frontmatter\.md` \(\d+(\.\d+)? B\) — Loose notes \[problems: missing frontmatter\]$/,
    );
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
    assert.ok(out.includes("Base path: `.agents/proposals/`"));
    assert.ok(
      out.every(
        (line) =>
          line.startsWith("## ") || line.startsWith("- ") || line.startsWith("  - ") ||
          line.startsWith("Base path: ") || line.startsWith("Note: "),
      ),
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
    const accepted = docRows(result.stdout, "0001-notes.md");
    assert.match(accepted[0] ?? "", /^- `0001-notes\.md` \(\d+(\.\d+)? B\) — Keep local notes$/);
    assert.equal(accepted[1], "  - status: accepted");
    assert.equal(accepted[2], "  - Read before deciding where scratch work belongs.");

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
      ["## Notes"],
    );
    // The note authority and the scratch-pad caveat are stated once in the
    // note line under the heading, not on every row.
    assert.equal(
      out[out.indexOf("## Notes") + 1],
      "Note: notes are local working notes kept for a limited time; they authorize nothing.",
    );
    assert.ok(out.includes("Base path: `_dev/notes/`"));
    const scratch = docRows(result.stdout, "scratch.md");
    assert.match(scratch[0] ?? "", /^- `scratch\.md` \(\d+(\.\d+)? B\) — Scratch pad$/);
    // A plain note's title falls back to the first H1 or the file name.
    const idea = docRows(result.stdout, path.join("nested", "idea.md"));
    assert.match(idea[0] ?? "", /^- `nested\/idea\.md` \(\d+(\.\d+)? B\) — idea$/);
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
