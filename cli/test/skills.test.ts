/**
 * Tests for the bundled skills: the bundle script, the bundled skills module,
 * and the `seams skills list` and `seams skills get` commands.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import {
  contentHash,
  listBundledSkills,
  readBundledSkill,
  skillInvocation,
} from "../src/skills/bundled.ts";
import { formatBundledSkill } from "../src/commands/skills.ts";
import { bundledSkillsDir } from "../src/skills/bundled.ts";
import { packageRoot } from "../src/config.ts";

const CLI = path.resolve(import.meta.dirname, "..", "src", "cli.ts");
const SCRIPT = path.resolve(import.meta.dirname, "..", "scripts", "bundle-skills.mjs");

/** Every seams skill, in name order. */
const SKILL_NAMES = [
  "seams-adopt",
  "seams-document",
  "seams-orient",
  "seams-overview",
  "seams-plan",
  "seams-propose",
  "seams-quickstart",
  "seams-reconcile",
  "seams-route",
  "seams-shape",
  "seams-track",
  "seams-work",
];

function run(args: string[], options: { cwd?: string } = {}) {
  return spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", ...options });
}

describe("bundled skills directory", () => {
  it("resolves to an existing skills directory holding every skill", () => {
    const dir = bundledSkillsDir();
    assert.ok(existsSync(dir), `expected ${dir} to exist`);
    for (const name of SKILL_NAMES) {
      assert.ok(existsSync(path.join(dir, name, "SKILL.md")), `${name}/SKILL.md`);
    }
  });

  it("reads the repository skills when running from source, even after a build", () => {
    // A source checkout runs from src/ (src/config.ts, src/cli.ts). There the
    // repository's skills directory is the source of truth; the gitignored
    // cli/skills copy left by an earlier build would be stale.
    assert.equal(
      bundledSkillsDir(),
      path.resolve(packageRoot(), "..", "skills"),
    );
  });
});

describe("listBundledSkills", () => {
  it("lists every seams skill with descriptions", () => {
    const skills = listBundledSkills();
    assert.deepEqual(
      skills.map((skill) => skill.name),
      SKILL_NAMES,
    );
    for (const skill of skills) {
      assert.ok(skill.description.length > 0, `${skill.name} has a description`);
      assert.ok(skill.files.some((file) => file.path === "SKILL.md"));
    }
  });

  it("carries a known group and a valid invocation for every skill", () => {
    // The accepted proposal's group table
    // (.agents/proposals/0011-separable-documentation-and-workflow.md,
    // "The groups"), keyed by skill name.
    const expected: Record<string, { group: string; invocation: string }> = {
      "seams-adopt": { group: "foundation", invocation: "operator" },
      "seams-document": { group: "foundation", invocation: "agent" },
      "seams-orient": { group: "foundation", invocation: "agent" },
      "seams-overview": { group: "docs", invocation: "operator" },
      "seams-plan": { group: "docs", invocation: "operator" },
      "seams-propose": { group: "docs", invocation: "operator" },
      "seams-quickstart": { group: "foundation", invocation: "any" },
      "seams-reconcile": { group: "docs", invocation: "operator" },
      "seams-route": { group: "workflow", invocation: "operator" },
      "seams-shape": { group: "handoff", invocation: "agent" },
      "seams-track": { group: "handoff", invocation: "agent" },
      "seams-work": { group: "workflow", invocation: "agent" },
    };
    const byName = new Map(listBundledSkills().map((skill) => [skill.name, skill]));
    assert.deepEqual(new Set(byName.keys()), new Set(Object.keys(expected)));
    for (const [name, wanted] of Object.entries(expected)) {
      const skill = byName.get(name);
      assert.ok(skill);
      assert.equal(skill.group, wanted.group, `${name} group`);
      assert.equal(skill.invocation, wanted.invocation, `${name} invocation`);
    }
  });

  it("validates the invocation value and rejects a missing or unknown one", () => {
    for (const invocation of ["operator", "agent", "any"]) {
      assert.equal(skillInvocation("seams-x", { invocation }), invocation);
    }
    assert.throws(
      () => skillInvocation("seams-x", {}),
      /seams-x carries no metadata\.invocation/,
    );
    assert.throws(
      () => skillInvocation("seams-x", { invocation: "robot" }),
      /seams-x carries the unknown metadata\.invocation "robot"/,
    );
  });

  it("returns a stable hash across calls", () => {
    const first = listBundledSkills();
    const second = listBundledSkills();
    assert.deepEqual(first, second);
  });

  it("describes files with sizes relative to the skill folder", () => {
    const route = listBundledSkills().find((s) => s.name === "seams-route");
    assert.ok(route);
    const implement = route.files.find((f) => f.path === "assets/roles/implement.md");
    assert.ok(implement);
    const absolute = path.join(bundledSkillsDir(), "seams-route", "assets/roles/implement.md");
    assert.equal(implement.bytes, readFileSync(absolute).length);
  });
});

describe("contentHash", () => {
  const files = [
    { path: "a.txt", content: "alpha" },
    { path: "b.txt", content: "beta" },
  ];

  it("is stable for unchanged input", () => {
    assert.equal(contentHash(files), contentHash([...files]));
  });

  it("changes when content changes", () => {
    const changed = [{ path: "a.txt", content: "ALPHA" }, files[1]];
    assert.notEqual(contentHash(files), contentHash(changed));
  });

  it("changes when the file list changes", () => {
    assert.notEqual(contentHash(files), contentHash(files.slice(0, 1)));
  });
});

describe("readBundledSkill", () => {
  it("returns SKILL.md first, then the references and assets", () => {
    const skill = readBundledSkill("seams-route");
    assert.ok(skill);
    assert.equal(skill.files[0].path, "SKILL.md");
    const relative = skill.files.map((file) => file.path);
    assert.ok(relative.includes("assets/prompt-subagent.md"));
    assert.ok(relative.includes("assets/roles/implement.md"));
    for (const file of skill.files) {
      assert.ok(path.isAbsolute(file.absolutePath), file.absolutePath);
      assert.equal(file.content, readFileSync(file.absolutePath, "utf8"));
    }
  });

  it("returns undefined for an unknown or unsafe name", () => {
    assert.equal(readBundledSkill("no-such-skill"), undefined);
    assert.equal(readBundledSkill("../package.json"), undefined);
  });
});

describe("seams skills list", () => {
  // List reports installation state relative to the process's working
  // directory, so these tests run in a fresh temporary directory to stay
  // independent of where the suite is run (a checkout's own .agents/skills
  // would make every skill read as unmanaged).
  const dir = mkdtempSync(path.join(tmpdir(), "seams-list-"));
  after(() => rmSync(dir, { recursive: true, force: true }));

  it("returns every skill with descriptions and installation state in JSON", () => {
    const result = run(["--json", "skills", "list"], { cwd: dir });
    assert.equal(result.status, 0);
    const envelope = JSON.parse(result.stdout);
    assert.equal(envelope.schemaVersion, 1);
    assert.equal(envelope.command, "skills list");
    assert.equal(envelope.scope, "project");
    assert.deepEqual(
      envelope.skills.map((skill: { name: string }) => skill.name),
      SKILL_NAMES,
    );
    for (const skill of envelope.skills) {
      assert.ok(skill.description.length > 0);
      assert.equal(typeof skill.installation.state, "string");
      // Group and invocation are additive fields; the installation state and
      // description above are unchanged.
      assert.ok(typeof skill.group === "string", `${skill.name} group`);
      assert.ok(
        ["operator", "agent", "any"].includes(skill.invocation),
        `${skill.name} invocation`,
      );
    }
    const document = envelope.skills.find((s: { name: string }) => s.name === "seams-document");
    assert.equal(document.group, "foundation");
    assert.equal(document.invocation, "agent");
    const plan = envelope.skills.find((s: { name: string }) => s.name === "seams-plan");
    assert.equal(plan.group, "docs");
    assert.equal(plan.invocation, "operator");
  });

  it("prints each skill as a name bullet with its description nested under it", () => {
    const result = run(["skills", "list"], { cwd: dir });
    assert.equal(result.status, 0);
    // The tracking state stays out of the text list entirely; `skills check`
    // and the JSON envelope report it.
    assert.equal(result.stdout.includes("State: "), false);
    assert.equal(result.stdout.includes("not installed"), false);
    for (const name of SKILL_NAMES) {
      assert.match(result.stdout, new RegExp("^- `" + name + "`$", "m"));
    }
    // Each description sits on its own sub-bullet line.
    assert.match(
      result.stdout,
      /^  - Set up seams in a new project, or move an existing project's documentation and work tracking to seams:/m,
    );
  });

  it("prints each skill's human group label and invocation under its name", () => {
    const result = run(["skills", "list"], { cwd: dir });
    assert.equal(result.status, 0);
    // The four verification skills from the task body, with the human labels
    // the accepted proposal's group table uses.
    assert.match(
      result.stdout,
      /^- `seams-document`$\n^  - Group: Shared foundation$\n^  - Invocation: agent$/m,
    );
    assert.match(
      result.stdout,
      /^- `seams-plan`$\n^  - Group: Documentation and planning$\n^  - Invocation: operator$/m,
    );
    assert.match(
      result.stdout,
      /^- `seams-track`$\n^  - Group: Shared shaping and hand-off$\n^  - Invocation: agent$/m,
    );
    assert.match(
      result.stdout,
      /^- `seams-route`$\n^  - Group: Implementation workflow$\n^  - Invocation: operator$/m,
    );
    // Every skill carries both facts, in bundle order, matching the proposal
    // table for all twelve skills.
    const groups = [...result.stdout.matchAll(/^  - Group: (.+)$/gm)].map((m) => m[1]);
    assert.deepEqual(groups, [
      "Shared foundation",
      "Shared foundation",
      "Shared foundation",
      "Documentation and planning",
      "Documentation and planning",
      "Documentation and planning",
      "Shared foundation",
      "Documentation and planning",
      "Implementation workflow",
      "Shared shaping and hand-off",
      "Shared shaping and hand-off",
      "Implementation workflow",
    ]);
    const invocations = [...result.stdout.matchAll(/^  - Invocation: (.+)$/gm)].map((m) => m[1]);
    assert.deepEqual(invocations, [
      "operator",
      "agent",
      "agent",
      "operator",
      "operator",
      "operator",
      "any",
      "operator",
      "operator",
      "agent",
      "agent",
      "agent",
    ]);
  });
});

describe("seams skills get", () => {
  it("prints SKILL.md and the assets and roles files in text", () => {
    const result = run(["skills", "get", "seams-route"]);
    assert.equal(result.status, 0);
    const skill = readBundledSkill("seams-route");
    assert.ok(skill);
    assert.match(result.stdout, /# Role: implementer/);
    assert.ok(result.stdout.includes("=== assets/prompt-subagent.md ==="));
    for (const file of skill.files) {
      if (file.path === "SKILL.md") continue;
      assert.ok(result.stdout.includes(`=== ${file.path} ===`), file.path);
      assert.ok(result.stdout.includes(file.content.trimEnd()), file.path);
    }
  });

  it("retrieves the adoption skill and its references from the bundle", () => {
    const result = run(["skills", "get", "seams-adopt"]);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /^# Adopt seams$/m);
    assert.match(result.stdout, /^=== references\/eliciting-canon\.md ===$/m);
    assert.match(result.stdout, /^=== references\/manifest\.md ===$/m);
  });

  it("separates bundled files and supplies missing trailing newlines", () => {
    const text = formatBundledSkill({
      name: "demo",
      files: [
        { path: "SKILL.md", absolutePath: "/skills/demo/SKILL.md", content: "# Demo skill\n" },
        { path: "reference.md", absolutePath: "/skills/demo/reference.md", content: "no trailing newline" },
        { path: "assets/x.md", absolutePath: "/skills/demo/assets/x.md", content: "trailing newline\n" },
      ],
    });
    assert.equal(text, "# Demo skill\n\n=== reference.md ===\nno trailing newline\n\n=== assets/x.md ===\ntrailing newline\n");
  });

  it("returns the skill's files with paths and contents in JSON", () => {
    const result = run(["--json", "skills", "get", "seams-route"]);
    assert.equal(result.status, 0);
    const envelope = JSON.parse(result.stdout);
    assert.equal(envelope.schemaVersion, 1);
    assert.equal(envelope.command, "skills get");
    assert.equal(envelope.name, "seams-route");
    assert.equal(envelope.files[0].path, "SKILL.md");
    for (const file of envelope.files) {
      assert.ok(path.isAbsolute(file.absolutePath));
      assert.ok(typeof file.content === "string");
    }
  });

  it("exits 1 with the valid names for an unknown skill", () => {
    const result = run(["skills", "get", "no-such-skill"]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Unknown skill: no-such-skill/);
    for (const name of SKILL_NAMES) {
      assert.match(result.stderr, new RegExp(`\\b${name}\\b`));
    }
  });

  it("exits 2 when the skill name is missing", () => {
    const result = run(["skills", "get"]);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /Missing skill name/);
  });
});

describe("seams skills dispatcher", () => {
  it("exits 2 with the subcommand list when no subcommand is given", () => {
    const result = run(["skills"]);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /Missing subcommand/);
    assert.match(result.stderr, /list/);
    assert.match(result.stderr, /get/);
    assert.match(result.stderr, /install/);
  });

  it("exits 2 for an unknown subcommand", () => {
    const result = run(["skills", "explode"]);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /Unknown subcommand: explode/);
  });
});

describe("bundle-skills script", () => {
  const target = mkdtempSync(path.join(tmpdir(), "seams-bundle-"));

  after(() => {
    rmSync(target, { recursive: true, force: true });
  });

  it("copies the repository skills into the target", () => {
    const result = spawnSync(process.execPath, [SCRIPT, target], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    for (const name of SKILL_NAMES) {
      assert.ok(existsSync(path.join(target, name, "SKILL.md")), name);
    }
  });

  it("replaces the target so stale files do not survive", () => {
    const stale = path.join(target, "stale-skill", "SKILL.md");
    mkdirSync(path.dirname(stale), { recursive: true });
    writeFileSync(stale, "stale");
    const result = spawnSync(process.execPath, [SCRIPT, target], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    assert.ok(!existsSync(stale));
    assert.ok(existsSync(path.join(target, "seams-orient", "SKILL.md")));
  });

  it("fails when the repository skills directory is missing", () => {
    const empty = mkdtempSync(path.join(tmpdir(), "seams-nosource-"));
    try {
      // Run a copy of the script from a directory with no ../skills sibling.
      const fakePackage = path.join(empty, "cli", "scripts");
      mkdirSync(fakePackage, { recursive: true });
      copyFileSync(SCRIPT, path.join(fakePackage, "bundle-skills.mjs"));
      const result = spawnSync(
        process.execPath,
        [path.join(fakePackage, "bundle-skills.mjs")],
        { encoding: "utf8" },
      );
      assert.equal(result.status, 1);
      assert.match(result.stderr, /no skills directory/);
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });
});
