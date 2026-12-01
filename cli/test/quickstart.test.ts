/**
 * Tests for `seams quickstart`: the printed text with and without a manifest,
 * the marker pair never appearing in the output, the `--json` envelope, and
 * the clean error for a missing bundled skill.
 *
 * The manifest cases run against fixture projects: `list-custom` overrides
 * three homes and leaves two to the per-key conventional fallback, and
 * `custom` overrides two homes including the overviews. The no-manifest
 * cases run against `default`, whose conventional homes are the skill's own
 * defaults, and `agents-design`, whose design home falls back to
 * `.agents/design`. The `default` case compares against the bundled skill's
 * own text, so a change to the skill file moves the expectation with it.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { parseFrontmatter } from "../src/docs/frontmatter.ts";
import { readBundledSkill } from "../src/skills/bundled.ts";
import { runQuickstart } from "../src/commands/quickstart.ts";
import { copyFixture } from "./helpers.ts";

const CLI = path.resolve(import.meta.dirname, "..", "src", "cli.ts");

/** A fresh copy of one fixture project, so no test writes into the repository. */
function fixtureProject(name: string): string {
  return copyFixture(name);
}

function run(cwd: string, args: string[]) {
  return spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: "utf8" });
}

/** The bundled skill's body: the text after the frontmatter block. */
function skillBody(): string {
  const skill = readBundledSkill("seams-quickstart");
  assert.ok(skill !== undefined, "the seams-quickstart skill is bundled");
  const content = skill.files.find((file) => file.path === "SKILL.md")?.content;
  assert.ok(content !== undefined, "the skill holds a SKILL.md");
  const { bodyStartLine } = parseFrontmatter(content);
  return content.split(/\r?\n/).slice(bodyStartLine - 1).join("\n");
}

describe("seams quickstart", () => {
  it("prints the skill's own block text in a conventional project without a manifest", () => {
    const project = fixtureProject("default");
    const result = run(project, ["quickstart"]);
    assert.equal(result.status, 0);
    // The generated block interpolates the conventional homes, so for the
    // usual layout it must match the skill's own block word for word: this is
    // the drift guard between the generated block and the skill's text.
    const expected = skillBody()
      .replaceAll("<!-- seams:locations -->\n\n", "")
      .replaceAll("<!-- /seams:locations -->\n\n", "");
    assert.equal(result.stdout, expected);
    assert.ok(result.stdout.includes("- **Canon** lives in `docs/design/`"));
    assert.ok(result.stdout.includes("- **The tracker** is named in `AGENTS.md`."));
    assert.ok(!result.stdout.includes("seams:locations"));
    assert.ok(!result.stdout.startsWith("---"), "the frontmatter is not printed");
  });

  it("prints the .agents/design fallback in a project without a manifest", () => {
    // docs/design is absent and .agents/design exists, so loadProject resolves
    // the design home to .agents/design; the quickstart must print that home,
    // not the skill's docs/design default, even without a manifest.
    const project = fixtureProject("agents-design");
    const result = run(project, ["quickstart"]);
    assert.equal(result.status, 0);
    assert.ok(result.stdout.includes("- **Canon** lives in `.agents/design/`"));
    assert.ok(result.stdout.includes("- **Design overviews** live in `.agents/design/overviews/`"));
    assert.ok(!result.stdout.includes("`docs/design/`"), "the conventional default is gone");
    assert.ok(!result.stdout.includes("seams:locations"));
  });

  it("interpolates the manifest's homes and falls back per key (list-custom)", () => {
    const project = fixtureProject("list-custom");
    const result = run(project, ["quickstart"]);
    assert.equal(result.status, 0);
    assert.ok(result.stdout.includes("lives in `handbook/design/`"));
    assert.ok(result.stdout.includes("live in `ideas/`"));
    assert.ok(result.stdout.includes("live in `roadmaps/`"));
    // The manifest omits overviews and notes, so each falls back to its own
    // conventional default, exactly as loadProject resolves it.
    assert.ok(result.stdout.includes("live in `docs/design/overviews/`"));
    assert.ok(result.stdout.includes("live in `_dev/notes/`"));
    assert.ok(!result.stdout.includes("seams:locations"));
  });

  it("interpolates an overridden overviews home (custom)", () => {
    const project = fixtureProject("custom");
    const result = run(project, ["quickstart"]);
    assert.equal(result.status, 0);
    assert.ok(result.stdout.includes("lives in `handbook/design/`"));
    assert.ok(result.stdout.includes("live in `handbook/design/overviews/`"));
    assert.ok(!result.stdout.includes("docs/design/"), "the overridden home is gone");
    assert.ok(!result.stdout.includes("seams:locations"));
  });

  it("describes a home the manifest disables instead of naming its folder", () => {
    const project = fixtureProject("list-custom");
    mkdirSync(path.join(project, ".agents"), { recursive: true });
    writeFileSync(
      path.join(project, ".agents", "seams.json"),
      JSON.stringify({
        schemaVersion: 1,
        seamsVersion: "0.1.0",
        paths: { plans: null, notes: "roadmaps" },
      }),
    );
    const result = run(project, ["quickstart"]);
    assert.equal(result.status, 0);
    assert.ok(result.stdout.includes("- **Plans** are disabled in this project:"));
    assert.ok(result.stdout.includes("sets `paths.plans` to null"));
    assert.ok(!result.stdout.includes(".agents/plans/"), "the disabled home is gone");
    // An enabled home keeps its ordinary bullet and follow-up line.
    assert.ok(result.stdout.includes("- **Proposals** live in `.agents/proposals/`"));
    assert.ok(!result.stdout.includes("seams:locations"));
  });

  it("prints the same text as the no-manifest case when the manifest records the default homes", () => {
    // A manifest whose paths equal the conventional defaults must print
    // exactly what the no-manifest case prints: the same homes, the same
    // block, so the manifest itself never changes the printed text.
    const manifestProject = fixtureProject("default");
    mkdirSync(path.join(manifestProject, ".agents"), { recursive: true });
    writeFileSync(
      path.join(manifestProject, ".agents", "seams.json"),
      JSON.stringify({
        schemaVersion: 1,
        seamsVersion: "0.1.0",
        paths: {
          design: "docs/design",
          overviews: "docs/design/overviews",
          proposals: ".agents/proposals",
          plans: ".agents/plans",
          notes: "_dev/notes",
        },
      }),
    );
    const withManifest = run(manifestProject, ["quickstart"]);
    assert.equal(withManifest.status, 0);
    const withoutManifest = run(fixtureProject("default"), ["quickstart"]);
    assert.equal(withManifest.stdout, withoutManifest.stdout);
  });

  it("wraps the text in the standard JSON envelope with --json", () => {
    const project = fixtureProject("list-custom");
    const result = run(project, ["quickstart", "--json"]);
    assert.equal(result.status, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.schemaVersion, 1);
    assert.equal(payload.command, "quickstart");
    assert.equal(payload.text, run(project, ["quickstart"]).stdout);
  });

  it("reports a usage error for arguments and unknown options", () => {
    const project = fixtureProject("default");
    for (const args of [["extra"], ["--bogus"]]) {
      const result = run(project, ["quickstart", ...args]);
      assert.equal(result.status, 2, `expected exit 2 for ${args.join(" ")}`);
      assert.match(result.stderr, /Usage: seams quickstart/);
    }
  });

  it("reports a missing bundled skill as a clean error, not a crash", () => {
    const errors: string[] = [];
    const original = process.stderr.write.bind(process.stderr);
    process.stderr.write = ((chunk: unknown) => {
      errors.push(String(chunk));
      return true;
    }) as typeof process.stderr.write;
    try {
      const code = runQuickstart({ json: false, args: [] }, () => undefined);
      assert.equal(code, 1);
    } finally {
      process.stderr.write = original;
    }
    assert.match(errors.join(""), /is not bundled with this package/);
  });
});
