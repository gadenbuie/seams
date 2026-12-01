import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { parseFrontmatter } from "../src/docs/frontmatter.ts";
import { copyFixture } from "./helpers.ts";

const CLI = path.resolve(import.meta.dirname, "..", "src", "cli.ts");

interface NewJson {
  schemaVersion: number;
  command: string;
  path: string;
  number?: number;
}

function run(args: string[], cwd: string) {
  return spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: "utf8" });
}

/** Today's date in the local time zone, as the command writes it. */
function todayLocal(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

/** Every file under `dir` (skipping `skip` subfolder names), keyed by repo-relative path, with full contents. */
function snapshot(dir: string, skip: string[] = []): Map<string, string> {
  const files = new Map<string, string>();
  const walk = (relative: string): void => {
    const absolute = path.join(dir, relative);
    for (const entry of readdirSync(absolute, { withFileTypes: true })) {
      if (entry.isDirectory() && skip.includes(entry.name)) continue;
      const child = relative === "" ? entry.name : path.join(relative, entry.name);
      if (entry.isDirectory()) walk(child);
      else files.set(child.split(path.sep).join("/"), readFileSync(path.join(dir, child), "utf8"));
    }
  };
  walk("");
  return files;
}

describe("seams new proposal", () => {
  it("numbers past gaps and fills the template fields", () => {
    const cwd = copyFixture("new-project");
    const result = run(["new", "proposal", "try-it", "--json"], cwd);
    assert.equal(result.status, 0);
    const json = JSON.parse(result.stdout) as NewJson;
    assert.equal(json.schemaVersion, 1);
    assert.equal(json.command, "new");
    assert.equal(json.path, ".agents/proposals/0004-try-it.md");
    assert.equal(json.number, 4);

    const file = path.join(cwd, ".agents/proposals/0004-try-it.md");
    const { data } = parseFrontmatter(readFileSync(file, "utf8"));
    assert.equal(data.title, "Try It");
    assert.equal(data.description, "TODO: say when to read this document");
    assert.equal(data.status, "draft");
    assert.equal(data.created, todayLocal());
    assert.match(readFileSync(file, "utf8"), /^# Proposal: Try It$/m);
  });

  it("accepts a custom title and description, quoted so they read back as strings", () => {
    const cwd = copyFixture("new-project");
    const result = run(
      [
        "new", "proposal", "try-it",
        "--title", "A strange title: with a colon",
        "--description", 'Says "when" to read it',
      ],
      cwd,
    );
    assert.equal(result.status, 0);
    const { data } = parseFrontmatter(
      readFileSync(path.join(cwd, ".agents/proposals/0004-try-it.md"), "utf8"),
    );
    assert.equal(data.title, "A strange title: with a colon");
    assert.equal(data.description, 'Says "when" to read it');

    // Plain-looking YAML scalars that would change type are quoted too.
    const typed = run(["new", "overview", "typed", "--title", "2026"], cwd);
    assert.equal(typed.status, 0);
    const overview = parseFrontmatter(
      readFileSync(path.join(cwd, "docs/design/overviews/typed.md"), "utf8"),
    );
    assert.equal(overview.data.title, "2026");
    assert.equal(typeof overview.data.title, "string");
    assert.equal(overview.problems.length, 0);
  });

  it("refuses to create a plan when the manifest disables the plans home", () => {
    const cwd = copyFixture("new-project");
    writeFileSync(
      path.join(cwd, ".agents", "seams.json"),
      JSON.stringify({
        schemaVersion: 1,
        seamsVersion: "0.1.0",
        paths: { plans: null },
      }),
    );
    const result = run(["new", "plan", "no-plans-here"], cwd);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /plans home is disabled in this project/);
    assert.match(result.stderr, /'paths\.plans' to null/);
    assert.equal(
      existsSync(path.join(cwd, ".agents", "plans", "0002-no-plans-here.md")),
      false,
    );
  });

  it("stops when an open proposal shares more than half of the slug's words", () => {
    const cwd = copyFixture("new-project");
    // "framework" is one content word of 0001's title and slug.
    const result = run(["new", "proposal", "framework"], cwd);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Similar open proposals already exist/);
    assert.match(result.stderr, /0001-unified-framework\.md/);
    assert.ok(!existsSync(path.join(cwd, ".agents/proposals/0004-framework.md")));

    // "npm-cli" shares both of its content words with 0003's slug and title.
    const npm = run(["new", "proposal", "npm-cli"], cwd);
    assert.equal(npm.status, 1);
    assert.match(npm.stderr, /0003-npm-cli\.md/);
  });

  it("ignores withdrawn and rejected proposals in the similarity check", () => {
    const cwd = copyFixture("new-project");
    // 0002-old-thing is withdrawn, so its words do not block the new slug.
    const result = run(["new", "proposal", "thing"], cwd);
    assert.equal(result.status, 0);
    assert.equal(existsSync(path.join(cwd, ".agents/proposals/0004-thing.md")), true);
  });

  it("creates the proposal with --force despite a similar open one", () => {
    const cwd = copyFixture("new-project");
    const result = run(["new", "proposal", "framework", "--force"], cwd);
    assert.equal(result.status, 0);
    assert.equal(
      existsSync(path.join(cwd, ".agents/proposals/0004-framework.md")),
      true,
    );
  });

  it("writes the next number instead of overwriting an existing file", () => {
    const cwd = copyFixture("new-project");
    const existing = path.join(cwd, ".agents/proposals/0004-try-it.md");
    const before = "# kept\n";
    writeFileSync(existing, before);
    const result = run(["new", "proposal", "try-it"], cwd);
    assert.equal(result.status, 0);
    assert.equal(readFileSync(existing, "utf8"), before);
    assert.equal(existsSync(path.join(cwd, ".agents/proposals/0005-try-it.md")), true);
  });

  it("refuses to overwrite an existing plan or overview", () => {
    const cwd = copyFixture("new-project");
    for (const name of readdirSync(path.join(cwd, ".agents/plans"))) {
      rmSync(path.join(cwd, ".agents/plans", name));
    }
    const plan = path.join(cwd, ".agents/plans/my-plan.md");
    writeFileSync(plan, "# kept\n");
    const planResult = run(["new", "plan", "my-plan"], cwd);
    assert.equal(planResult.status, 1);
    assert.match(planResult.stderr, /Refusing to overwrite/);
    assert.equal(readFileSync(plan, "utf8"), "# kept\n");

    const overview = path.join(cwd, "docs/design/overviews/system.md");
    writeFileSync(overview, "# kept\n");
    const overviewResult = run(["new", "overview", "system"], cwd);
    assert.equal(overviewResult.status, 1);
    assert.match(overviewResult.stderr, /Refusing to overwrite/);
    assert.equal(readFileSync(overview, "utf8"), "# kept\n");
  });

  it("starts at 0001 when the proposals home has no files", () => {
    const cwd = copyFixture("new-custom");
    const result = run(["new", "proposal", "first-one", "--json"], cwd);
    assert.equal(result.status, 0);
    const json = JSON.parse(result.stdout) as NewJson;
    assert.equal(json.path, "docs/notes/proposals/0001-first-one.md");
    assert.equal(json.number, 1);
    assert.equal(existsSync(path.join(cwd, "docs/notes/proposals")), true);
  });
});

describe("seams new plan", () => {
  it("follows the numbering a plans home already uses", () => {
    const cwd = copyFixture("new-project");
    const result = run(["new", "plan", "my-plan", "--json"], cwd);
    assert.equal(result.status, 0);
    const json = JSON.parse(result.stdout) as NewJson;
    assert.equal(json.path, ".agents/plans/0002-my-plan.md");
    assert.equal(json.number, 2);
    const { data } = parseFrontmatter(
      readFileSync(path.join(cwd, ".agents/plans/0002-my-plan.md"), "utf8"),
    );
    assert.equal(data.title, "My Plan");
    assert.equal(data.status, "draft");
    assert.equal(data.created, todayLocal());
    assert.match(readFileSync(path.join(cwd, ".agents/plans/0002-my-plan.md"), "utf8"), /^# Plan: My Plan$/m);
  });

  it("uses a plain slug name when the plans home has no files", () => {
    const cwd = copyFixture("new-project");
    for (const name of readdirSync(path.join(cwd, ".agents/plans"))) {
      rmSync(path.join(cwd, ".agents/plans", name));
    }
    const result = run(["new", "plan", "my-plan"], cwd);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /\.agents\/plans\/my-plan\.md/);
  });

  it("does not mistake date-prefixed names for the NNNN- convention", () => {
    const cwd = copyFixture("new-project");
    for (const name of readdirSync(path.join(cwd, ".agents/plans"))) {
      rmSync(path.join(cwd, ".agents/plans", name));
    }
    const plans = path.join(cwd, ".agents/plans");
    writeFileSync(path.join(plans, "2026-11-24-auth.md"), "# A date-named plan\n");
    const result = run(["new", "plan", "my-plan"], cwd);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /\.agents\/plans\/my-plan\.md/);

    // A date-prefixed file in the proposals home does not move the numbering
    // either: with no NNNN- files, the next number is 1. (A bare `2026-notes.md`
    // is indistinguishable from the NNNN- convention and does count.)
    const custom = copyFixture("new-custom");
    const proposals = path.join(custom, "docs/notes/proposals");
    rmSync(proposals, { recursive: true, force: true });
    mkdirSync(proposals, { recursive: true });
    writeFileSync(path.join(proposals, "2026-11-24-notes.md"), "# notes\n");
    const proposalResult = run(["new", "proposal", "first-one", "--json"], custom);
    assert.equal(proposalResult.status, 0);
    const json = JSON.parse(proposalResult.stdout) as NewJson;
    assert.equal(json.number, 1);
  });
});

describe("seams new overview", () => {
  it("creates the minimal document and reminds about the index", () => {
    const cwd = copyFixture("new-project");
    const indexBefore = readFileSync(path.join(cwd, "docs/design/overviews/index.md"), "utf8");
    const result = run(["new", "overview", "alpha", "--json"], cwd);
    assert.equal(result.status, 0);
    const json = JSON.parse(result.stdout) as NewJson;
    assert.equal(json.path, "docs/design/overviews/alpha.md");
    assert.equal(json.number, undefined);
    const file = readFileSync(path.join(cwd, "docs/design/overviews/alpha.md"), "utf8");
    const { data } = parseFrontmatter(file);
    assert.equal(data.title, "Alpha");
    assert.equal(data.description, "TODO: say when to read this document");
    assert.match(file, /^# Alpha$/m);
    assert.match(result.stderr, /index needs an entry/);
    assert.equal(readFileSync(path.join(cwd, "docs/design/overviews/index.md"), "utf8"), indexBefore);
  });

  it("appends exactly one index line with --update-index", () => {
    const cwd = copyFixture("new-project");
    const result = run(["new", "overview", "beta", "--update-index"], cwd);
    assert.equal(result.status, 0);
    assert.equal(result.stderr, "");
    const index = readFileSync(path.join(cwd, "docs/design/overviews/index.md"), "utf8");
    assert.ok(index.endsWith("- [beta.md](beta.md)\n"));
    const lineCount = index.split("\n").length;
    const fixtureIndex = readFileSync(
      path.resolve(import.meta.dirname, "fixtures", "new-project", "docs/design/overviews/index.md"),
      "utf8",
    );
    assert.equal(index.slice(0, index.length - "- [beta.md](beta.md)\n".length), fixtureIndex);
    assert.equal(lineCount, fixtureIndex.split("\n").length + 1);
  });
});

describe("seams new safety", () => {
  it("exits 2 on an invalid slug, a missing slug, or an unknown type", () => {
    const cwd = copyFixture("new-project");
    for (const args of [
      ["new", "proposal", "Bad Slug"],
      ["new", "proposal", "x_y"],
      ["new", "proposal", "-x"],
      ["new", "proposal", "x-"],
      ["new", "proposal"],
      ["new", "widget", "x"],
      ["new", "overview", "index"],
    ]) {
      const result = run(args, cwd);
      assert.equal(result.status, 2, `expected exit 2 for ${args.join(" ")}`);
      assert.match(result.stderr, /Usage: seams new/);
    }
  });

  it("leaves every canon file byte-identical", () => {
    const cwd = copyFixture("new-project");
    const canon = path.join(cwd, "docs/design");
    const before = snapshot(canon, ["overviews"]);

    // The snapshot compares contents, not just names: a real rewrite must be
    // caught, so prove the comparison notices one.
    const vision = path.join(canon, "vision.md");
    const original = readFileSync(vision, "utf8");
    writeFileSync(vision, "# rewritten\n");
    assert.notDeepEqual(snapshot(canon, ["overviews"]), before);
    writeFileSync(vision, original);

    for (const args of [
      ["new", "proposal", "try-it"],
      ["new", "plan", "try-it"],
      ["new", "overview", "try-it", "--update-index"],
    ]) {
      assert.equal(run(args, cwd).status, 0);
    }
    assert.deepEqual(snapshot(canon, ["overviews"]), before);
  });

  it("creates documents in the homes a custom manifest names", () => {
    const cwd = copyFixture("new-custom");
    assert.equal(run(["new", "plan", "first-plan"], cwd).status, 0);
    assert.equal(existsSync(path.join(cwd, "docs/notes/plans/first-plan.md")), true);
    assert.equal(run(["new", "overview", "first-overview", "--update-index"], cwd).status, 0);
    assert.equal(existsSync(path.join(cwd, "docs/notes/overviews/first-overview.md")), true);
    assert.equal(
      existsSync(path.join(cwd, "docs/notes/overviews/index.md")),
      true,
    );
    const index = readFileSync(path.join(cwd, "docs/notes/overviews/index.md"), "utf8");
    assert.equal(index, "- [first-overview.md](first-overview.md)\n");
  });
});

describe("seams new --folder", () => {
  it("creates a proposal folder holding index.md, with the next number", () => {
    const cwd = copyFixture("new-project");
    const result = run(["new", "proposal", "try-it", "--folder", "--json"], cwd);
    assert.equal(result.status, 0);
    const json = JSON.parse(result.stdout) as NewJson;
    assert.equal(json.path, ".agents/proposals/0004-try-it/index.md");
    assert.equal(json.number, 4);

    const file = path.join(cwd, ".agents/proposals/0004-try-it/index.md");
    const { data } = parseFrontmatter(readFileSync(file, "utf8"));
    assert.equal(data.title, "Try It");
    assert.equal(data.status, "draft");
    assert.equal(data.created, todayLocal());
    assert.match(readFileSync(file, "utf8"), /^# Proposal: Try It$/m);
  });

  it("counts folder proposals when numbering the next document", () => {
    const cwd = copyFixture("new-project");
    mkdirSync(path.join(cwd, ".agents/proposals/0004-reserved"), { recursive: true });
    writeFileSync(
      path.join(cwd, ".agents/proposals/0004-reserved/index.md"),
      "---\ntitle: Reserved\nstatus: draft\n---\n\n# Proposal: Reserved\n",
    );
    const result = run(["new", "proposal", "after-folder", "--json"], cwd);
    assert.equal(result.status, 0);
    assert.equal(
      (JSON.parse(result.stdout) as NewJson).path,
      ".agents/proposals/0005-after-folder.md",
    );
  });

  it("stops at a similar open proposal in folder form unless --force", () => {
    const cwd = copyFixture("new-project");
    mkdirSync(path.join(cwd, ".agents/proposals/0004-unified-framework"), { recursive: true });
    writeFileSync(
      path.join(cwd, ".agents/proposals/0004-unified-framework/index.md"),
      "---\ntitle: Unified Framework\nstatus: draft\n---\n\n# Proposal: Unified Framework\n",
    );
    const result = run(["new", "proposal", "framework", "--json"], cwd);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Similar open proposals already exist/);
    assert.match(result.stderr, /0004-unified-framework\/index\.md/);
    assert.equal(existsSync(path.join(cwd, ".agents/proposals/0005-framework")), false);

    const forced = run(["new", "proposal", "framework", "--folder", "--force", "--json"], cwd);
    assert.equal(forced.status, 0);
    assert.equal(
      (JSON.parse(forced.stdout) as NewJson).path,
      ".agents/proposals/0005-framework/index.md",
    );
  });

  it("refuses when the folder already exists, and writes nothing inside it", () => {
    const cwd = copyFixture("new-project");
    mkdirSync(path.join(cwd, ".agents/proposals/0004-try-it"));
    const result = run(["new", "proposal", "try-it", "--folder"], cwd);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Refusing to overwrite an existing folder/);
    assert.equal(existsSync(path.join(cwd, ".agents/proposals/0004-try-it/index.md")), false);
  });

  it("refuses when a file of the same name already exists", () => {
    const cwd = copyFixture("new-project");
    // An empty numbered plans home stays unnumbered, so the slug names the
    // folder directly and the same-named file blocks it.
    for (const name of readdirSync(path.join(cwd, ".agents/plans"))) {
      rmSync(path.join(cwd, ".agents/plans", name));
    }
    writeFileSync(path.join(cwd, ".agents/plans/my-plan.md"), "# kept\n");
    const result = run(["new", "plan", "my-plan", "--folder"], cwd);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Refusing to overwrite an existing file/);
    assert.equal(readFileSync(path.join(cwd, ".agents/plans/my-plan.md"), "utf8"), "# kept\n");
    assert.equal(existsSync(path.join(cwd, ".agents/plans/my-plan")), false);
  });

  it("creates a numbered plan folder when the plans home numbers its files", () => {
    const cwd = copyFixture("new-project");
    const result = run(["new", "plan", "my-plan", "--folder", "--json"], cwd);
    assert.equal(result.status, 0);
    const json = JSON.parse(result.stdout) as NewJson;
    assert.equal(json.path, ".agents/plans/0002-my-plan/index.md");
    assert.equal(json.number, 2);
    const { data } = parseFrontmatter(
      readFileSync(path.join(cwd, ".agents/plans/0002-my-plan/index.md"), "utf8"),
    );
    assert.equal(data.status, "draft");
    assert.equal(data.created, todayLocal());
  });

  it("creates an unnumbered plan folder when the plans home has no files", () => {
    const cwd = copyFixture("new-project");
    for (const name of readdirSync(path.join(cwd, ".agents/plans"))) {
      rmSync(path.join(cwd, ".agents/plans", name));
    }
    const result = run(["new", "plan", "my-plan", "--folder", "--json"], cwd);
    assert.equal(result.status, 0);
    const json = JSON.parse(result.stdout) as NewJson;
    assert.equal(json.path, ".agents/plans/my-plan/index.md");
    assert.equal(json.number, undefined);
  });

  it("refuses --folder for an overview with a usage error", () => {
    const cwd = copyFixture("new-project");
    const result = run(["new", "overview", "alpha", "--folder"], cwd);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /--folder applies to proposals and plans only/);
    assert.match(result.stderr, /Usage: seams new/);
    assert.equal(existsSync(path.join(cwd, "docs/design/overviews/alpha.md")), false);
  });
});

describe("seams new folder-form review fixes", () => {
  it("strips the number from a file proposal's slug words and fallback title", () => {
    const cwd = copyFixture("new-project");
    writeFileSync(
      path.join(cwd, ".agents/proposals/0004-quiet-sync.md"),
      "---\nstatus: draft\n---\n\n# Untitled\n",
    );
    const result = run(["new", "proposal", "quiet-sync"], cwd);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /0004-quiet-sync\.md — quiet-sync/);
    assert.ok(!/— 0004-quiet-sync/.test(result.stderr));
  });

  it("refuses a file-form proposal when a same-named folder exists", () => {
    const cwd = copyFixture("new-project");
    // A folder without an index.md reserves nothing in the numbering, so the
    // next number would land on its name; the refusal keeps one slug to one form.
    mkdirSync(path.join(cwd, ".agents/proposals/0004-try-it"));
    const result = run(["new", "proposal", "try-it"], cwd);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Refusing to overwrite an existing folder/);
    assert.equal(existsSync(path.join(cwd, ".agents/proposals/0004-try-it.md")), false);
  });

  it("refuses a file-form plan when a folder of the same slug exists", () => {
    const cwd = copyFixture("new-project");
    for (const name of readdirSync(path.join(cwd, ".agents/plans"))) {
      rmSync(path.join(cwd, ".agents/plans", name));
    }
    mkdirSync(path.join(cwd, ".agents/plans/my-plan"));
    writeFileSync(path.join(cwd, ".agents/plans/my-plan/index.md"), "# kept\n");
    const result = run(["new", "plan", "my-plan"], cwd);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Refusing to overwrite an existing folder/);
    assert.equal(existsSync(path.join(cwd, ".agents/plans/my-plan.md")), false);
    assert.equal(readFileSync(path.join(cwd, ".agents/plans/my-plan/index.md"), "utf8"), "# kept\n");
  });
});
