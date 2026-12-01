import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { loadProject } from "../src/config.ts";
import {
  authorityOf,
  discoverDocuments,
  type DocumentMeta,
} from "../src/docs/discover.ts";
import { copyFixture, fixtureDir } from "./helpers.ts";

function discoverFixture(name: string): { documents: DocumentMeta[]; warnings: string[] } {
  return discoverDocuments(loadProject(copyFixture(name)));
}

function byPath(documents: DocumentMeta[], docPath: string): DocumentMeta {
  const found = documents.find((doc) => doc.path === docPath);
  assert.ok(found, `expected a document at ${docPath}`);
  return found;
}

describe("authorityOf", () => {
  it("labels each document type and status", () => {
    assert.equal(authorityOf({ type: "canon" }), "canon");
    assert.equal(authorityOf({ type: "overview" }), "memory (verify against code)");
    assert.equal(authorityOf({ type: "proposal", status: "accepted" }), "accepted proposal");
    assert.equal(authorityOf({ type: "proposal", status: "draft" }), "draft proposal (not authorization)");
    assert.equal(authorityOf({ type: "proposal", status: "rejected" }), "rejected proposal (not authorization)");
    assert.equal(authorityOf({ type: "proposal", status: null }), "proposal (not authorization)");
    assert.equal(authorityOf({ type: "plan", status: "draft" }), "draft plan");
    assert.equal(authorityOf({ type: "plan", status: null }), "plan");
    assert.equal(authorityOf({ type: "note" }), "note (not authorization)");
  });
});

describe("discoverDocuments", () => {
  it("walks the default homes in type order, then path order", () => {
    const { documents, warnings } = discoverFixture("list-project");
    assert.deepEqual(warnings, []);
    assert.deepEqual(
      documents.map((doc) => doc.path),
      [
        "docs/design/broken.md",
        "docs/design/invariants.md",
        "docs/design/no-frontmatter.md",
        "docs/design/principles.md",
        "docs/design/vision.md",
        "docs/design/overviews/deep/storage.md",
        "docs/design/overviews/parts.md",
        "docs/design/overviews/system.md",
        ".agents/proposals/0001-first.md",
        ".agents/proposals/0002-second.md",
        ".agents/proposals/0003-broken.md",
        ".agents/proposals/0004-unlabeled.md",
        ".agents/proposals/0005-multiline.md",
        ".agents/proposals/0006-newline-status.md",
        ".agents/plans/no-status.md",
        ".agents/plans/notes.md",
        ".agents/plans/plan-alpha.md",
      ],
    );
  });

  it("reads each document's metadata from its frontmatter", () => {
    const { documents } = discoverFixture("list-project");
    const vision = byPath(documents, "docs/design/vision.md");
    assert.equal(vision.type, "canon");
    assert.equal(vision.title, "Vision");
    assert.equal(vision.description, "What seams is for.");
    assert.equal(vision.authority, "canon");
    assert.deepEqual(vision.problems, []);
    assert.equal(vision.bytes, statSync(path.join(fixtureDir("list-project"), "docs/design/vision.md")).size);
    // Canon documents carry no status or created fields.
    assert.equal("status" in vision, false);
    assert.equal("created" in vision, false);
  });

  it("carries status and created for proposals and plans only", () => {
    const { documents } = discoverFixture("list-project");
    const accepted = byPath(documents, ".agents/proposals/0001-first.md");
    assert.equal(accepted.type, "proposal");
    assert.equal(accepted.status, "accepted");
    assert.equal(accepted.created, "2025-01-02");
    assert.equal(accepted.authority, "accepted proposal");

    const draft = byPath(documents, ".agents/proposals/0002-second.md");
    assert.equal(draft.status, "draft");
    assert.equal(draft.authority, "draft proposal (not authorization)");

    const unlabeled = byPath(documents, ".agents/proposals/0004-unlabeled.md");
    assert.equal(unlabeled.status, null);
    assert.equal(unlabeled.authority, "proposal (not authorization)");

    const plan = byPath(documents, ".agents/plans/plan-alpha.md");
    assert.equal(plan.type, "plan");
    assert.equal(plan.status, "draft");
    assert.equal(plan.created, "2025-03-04");
    assert.equal(plan.authority, "draft plan");

    const noStatus = byPath(documents, ".agents/plans/no-status.md");
    assert.equal(noStatus.status, null);
    assert.equal(noStatus.authority, "plan");

    const overview = byPath(documents, "docs/design/overviews/system.md");
    assert.equal(overview.authority, "memory (verify against code)");
    assert.equal("status" in overview, false);
    assert.equal("created" in overview, false);
  });

  it("falls back from a missing title to the first H1, then the file name", () => {
    const { documents } = discoverFixture("list-project");
    const fromHeading = byPath(documents, "docs/design/overviews/parts.md");
    assert.equal(fromHeading.title, "Parts of the system");
    assert.deepEqual(fromHeading.problems, ["missing title"]);
    assert.equal(fromHeading.description, "The parts of the system.");

    const fromName = byPath(documents, ".agents/plans/notes.md");
    assert.equal(fromName.title, "notes");
    assert.deepEqual(fromName.problems, ["missing frontmatter"]);
    assert.equal(fromName.description, null);
  });

  it("reads the title from an H1 after missing frontmatter, past fenced blocks", () => {
    const { documents } = discoverFixture("list-project");
    const notes = byPath(documents, "docs/design/no-frontmatter.md");
    assert.equal(notes.title, "Loose notes");
    assert.deepEqual(notes.problems, ["missing frontmatter"]);

    const storage = byPath(documents, "docs/design/overviews/deep/storage.md");
    assert.equal(storage.title, "Storage layout");
    assert.deepEqual(storage.problems, ["missing frontmatter"]);
  });

  it("reports malformed frontmatter without dropping the document", () => {
    const { documents } = discoverFixture("list-project");
    const broken = byPath(documents, "docs/design/broken.md");
    // Only the parse problem: no misleading "missing title" on top of it.
    assert.equal(broken.problems.length, 1);
    assert.match(broken.problems[0] ?? "", /^malformed frontmatter:/);
    assert.equal(broken.title, "Broken");
    assert.equal(broken.description, null);
  });

  it("takes descriptions from frontmatter only, never from the body or an index", () => {
    const { documents } = discoverFixture("list-project");
    for (const doc of documents) {
      assert.notEqual(doc.description, "a decoy description in a body paragraph");
      assert.notEqual(doc.description, "a decoy description inside the index body");
      assert.notEqual(doc.description, "Navigation for the overviews.");
    }
  });

  it("skips index files, non-Markdown files, and subfolders of the canon home", () => {
    const { documents } = discoverFixture("list-project");
    const paths = documents.map((doc) => doc.path);
    assert.equal(paths.includes("docs/design/index.md"), false);
    assert.equal(paths.includes("docs/design/overviews/index.md"), false);
    assert.equal(paths.some((p) => p.endsWith("notes.txt")), false);
  });

  it("includes the skipped homes' index files only when asked to", () => {
    const project = loadProject(copyFixture("list-project"));
    const withIndexes = discoverDocuments(project, { includeIndexes: true });
    const designIndex = byPath(withIndexes.documents, "docs/design/index.md");
    // The canon home's index keeps its home's type but is navigation, not
    // canon, so its authority says navigation.
    assert.equal(designIndex.type, "canon");
    assert.equal(designIndex.index, true);
    assert.equal(designIndex.authority, "navigation");
    const overviewsIndex = byPath(withIndexes.documents, "docs/design/overviews/index.md");
    assert.equal(overviewsIndex.type, "overview");
    assert.equal(overviewsIndex.index, true);
    assert.equal(overviewsIndex.authority, "memory (verify against code)");

    const withoutIndexes = discoverDocuments(project);
    assert.equal(withoutIndexes.documents.some((doc) => doc.index === true), false);
  });

  it("warns once for each missing home folder", () => {
    const empty = mkdtempSync(path.join(tmpdir(), "seams-empty-"));
    const { documents, warnings } = discoverDocuments(loadProject(empty));
    assert.deepEqual(documents, []);
    assert.deepEqual(warnings, [
      "canon home not found: docs/design",
      "overviews home not found: docs/design/overviews",
      "proposals home not found: .agents/proposals",
      "plans home not found: .agents/plans",
    ]);
  });

  it("stays silent about a home the manifest disables", () => {
    const project = copyFixture("list-project");
    mkdirSync(path.join(project, ".agents"), { recursive: true });
    writeFileSync(
      path.join(project, ".agents", "seams.json"),
      JSON.stringify({
        schemaVersion: 1,
        seamsVersion: "0.1.0",
        paths: { plans: null },
      }),
    );
    const { documents, warnings } = discoverDocuments(loadProject(project));
    assert.equal(warnings.some((warning) => warning.includes("plans")), false);
    assert.equal(documents.some((doc) => doc.type === "plan"), false);
    // The other homes still contribute their documents and stay warning-free.
    assert.equal(documents.some((doc) => doc.type === "canon"), true);
  });

  it("follows custom homes from the manifest", () => {
    const { documents, warnings } = discoverFixture("list-custom");
    assert.deepEqual(
      documents.map((doc) => doc.path),
      ["handbook/design/vision.md", "ideas/0001-idea.md", "roadmaps/r1.md"],
    );
    assert.deepEqual(warnings, ["overviews home not found: docs/design/overviews"]);
    const proposal = byPath(documents, "ideas/0001-idea.md");
    assert.equal(proposal.authority, "accepted proposal");
  });

  it("keeps a multi-line description as written for JSON consumers", () => {
    const { documents } = discoverFixture("list-project");
    const multiline = byPath(documents, ".agents/proposals/0005-multiline.md");
    assert.equal(
      multiline.description,
      "First line of the description.\nSecond line of the description.",
    );
  });

  it("uses the .agents/design fallback home", () => {
    const { documents, warnings } = discoverFixture("list-agents-design");
    // The fallback project has no proposals or plans homes.
    assert.deepEqual(warnings, [
      "proposals home not found: .agents/proposals",
      "plans home not found: .agents/plans",
    ]);
    assert.deepEqual(
      documents.map((doc) => doc.path),
      [".agents/design/vision.md", ".agents/design/overviews/system.md"],
    );
  });
});

describe("discoverDocuments, notes", () => {
  it("discovers nested Markdown notes after the shared homes", () => {
    const { documents, warnings } = discoverFixture("notes-project");
    assert.deepEqual(warnings, []);
    assert.deepEqual(
      documents.filter((doc) => doc.type === "note").map((doc) => doc.path),
      ["_dev/notes/nested/idea.md", "_dev/notes/scratch.md", "_dev/notes/summary.md"],
    );
    assert.equal(
      documents.some((doc) => doc.path.endsWith("data.txt")),
      false,
      "non-Markdown files in the notes home are not discovered",
    );
  });

  it("requires no metadata and reports no problems for a plain note", () => {
    const { documents } = discoverFixture("notes-project");
    const scratch = byPath(documents, "_dev/notes/scratch.md");
    assert.equal(scratch.type, "note");
    assert.equal(scratch.title, "Scratch pad");
    assert.equal(scratch.description, null);
    assert.deepEqual(scratch.problems, []);
    assert.equal(scratch.authority, "note (not authorization)");
    assert.equal("status" in scratch, false);
    assert.equal("created" in scratch, false);

    // A note with no H1 falls back to the file name without a problem.
    const idea = byPath(documents, "_dev/notes/nested/idea.md");
    assert.equal(idea.title, "idea");
    assert.deepEqual(idea.problems, []);

    // Frontmatter stays optional, not forbidden: a note may carry it.
    const summary = byPath(documents, "_dev/notes/summary.md");
    assert.equal(summary.title, "Session summary");
    assert.equal(summary.description, "Optional frontmatter on a note.");
    assert.deepEqual(summary.problems, []);
  });

  it("stays silent when the notes home is missing", () => {
    const project = copyFixture("notes-project");
    rmSync(path.join(project, "_dev", "notes"), { recursive: true, force: true });
    const { documents, warnings } = discoverDocuments(loadProject(project));
    assert.deepEqual(warnings, []);
    assert.equal(documents.some((doc) => doc.type === "note"), false);
  });

  it("stays silent when the notes path is not a directory", () => {
    const project = copyFixture("notes-project");
    rmSync(path.join(project, "_dev", "notes"), { recursive: true, force: true });
    writeFileSync(path.join(project, "_dev", "notes"), "a file, not a home");
    const { documents, warnings } = discoverDocuments(loadProject(project));
    assert.deepEqual(warnings, []);
    assert.equal(documents.some((doc) => doc.type === "note"), false);
  });

  it("uses an existing _dev/notes with no manifest entry", () => {
    const project = copyFixture("notes-project");
    rmSync(path.join(project, ".agents", "seams.json"), { force: true });
    const { documents, warnings } = discoverDocuments(loadProject(project));
    assert.equal(loadProject(project).source, "conventional");
    assert.deepEqual(warnings, []);
    const scratch = byPath(documents, "_dev/notes/scratch.md");
    assert.equal(scratch.type, "note");
  });

  it("follows a custom notes home from the manifest", () => {
    const project = copyFixture("notes-project");
    const manifestPath = path.join(project, ".agents", "seams.json");
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    manifest.paths.notes = "scratch/pad";
    writeFileSync(manifestPath, JSON.stringify(manifest));
    mkdirSync(path.join(project, "scratch", "pad"), { recursive: true });
    writeFileSync(path.join(project, "scratch", "pad", "moved.md"), "# Moved\n");
    const { documents, warnings } = discoverDocuments(loadProject(project));
    assert.deepEqual(warnings, []);
    const moved = byPath(documents, "scratch/pad/moved.md");
    assert.equal(moved.type, "note");
    assert.equal(documents.some((doc) => doc.path.startsWith("_dev/notes")), false);
  });
});

describe("discoverDocuments folder documents", () => {
  it("lists a proposal folder's index.md with its frontmatter metadata", () => {
    const { documents, warnings } = discoverFixture("folder-project");
    assert.deepEqual(warnings, []);
    const folder = byPath(documents, ".agents/proposals/0009-folder-form/index.md");
    assert.equal(folder.type, "proposal");
    assert.equal(folder.title, "Folder Form");
    assert.equal(folder.status, "draft");
    assert.equal(folder.authority, "draft proposal (not authorization)");
    assert.deepEqual(folder.problems, []);
  });

  it("lists a plan folder's index.md", () => {
    const { documents } = discoverFixture("folder-project");
    const plan = byPath(documents, ".agents/plans/shaped/index.md");
    assert.equal(plan.type, "plan");
    assert.equal(plan.title, "Shaped Plan");
    assert.equal(plan.status, "draft");
  });

  it("never lists a folder's supporting files or walks its subfolders", () => {
    const { documents } = discoverFixture("folder-project");
    assert.equal(
      documents.some((doc) => doc.path.endsWith("0009-folder-form/notes.md")),
      false,
    );
    assert.equal(
      documents.some((doc) => doc.path.includes("0009-folder-form/deep")),
      false,
    );
  });

  it("treats a child folder without an index.md as no document and no warning", () => {
    const { documents, warnings } = discoverFixture("folder-project");
    assert.equal(
      documents.some((doc) => doc.path.startsWith(".agents/proposals/plain-folder")),
      false,
    );
    assert.deepEqual(warnings, []);
  });

  it("does not treat canon or overview folders as folder documents", () => {
    const { documents } = discoverFixture("folder-project");
    // A child folder with an index.md in the canon home is not a canon
    // document, and a nested overviews index stays a skipped navigation page:
    // neither appears in the catalog as any type.
    assert.equal(
      documents.some((doc) => doc.path === "docs/design/parts/index.md"),
      false,
    );
    assert.equal(
      documents.some((doc) => doc.path === "docs/design/overviews/nested/index.md"),
      false,
    );
  });
});
