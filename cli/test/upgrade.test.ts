/**
 * Tests for `seams upgrade` and `seams upgrade record`.
 *
 * The changelog and version-comparison units are tested directly against a
 * fixture changelog. The CLI runs use a temporary project and a temporary
 * HOME, with the agent config variables pointed into the temporary home
 * before the child process starts, so no test touches the operator's real
 * agent settings or home directory. `seams upgrade` must change no file:
 * the project is hashed before and after the run and compared byte for
 * byte.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { compareVersions } from "../src/upgrade/version.ts";
import { readChangelogSections } from "../src/upgrade/changelog.ts";
import { upgradeInstructions, type UpgradeState } from "../src/upgrade/handoff.ts";
import type { ScanEntry } from "../src/skills/scan.ts";
import { packageVersion } from "../src/skills/meta.ts";

const CLI = path.resolve(import.meta.dirname, "..", "src", "cli.ts");

// --- Changelog sections ---------------------------------------------------

const CHANGELOG = [
  "# Changelog",
  "",
  "## Unreleased",
  "",
  "Nothing yet.",
  "",
  "## 0.4.0",
  "",
  "### Migration notes",
  "",
  "Retired skills are reported, not deleted.",
  "",
  "## 0.3.1",
  "",
  "A patch release with no migration notes.",
  "",
  "## 0.3.0",
  "",
  "The release the project is on.",
  "",
].join("\n");

describe("readChangelogSections", () => {
  const file = path.join(tmpdir(), `seams-upgrade-changelog-${process.pid}.md`);
  writeFileSync(file, CHANGELOG);

  it("returns the sections after the recorded and up to the running release, in file order", () => {
    const sections = readChangelogSections("0.3.0", "0.4.0", file);
    assert.deepEqual(
      sections.map((section) => section.version),
      ["0.4.0", "0.3.1"],
    );
    assert.equal(sections[0].body, "### Migration notes\n\nRetired skills are reported, not deleted.");
    assert.equal(sections[1].body, "A patch release with no migration notes.");
  });

  it("skips Unreleased and headings outside the range", () => {
    assert.deepEqual(readChangelogSections("0.3.1", "0.4.0", file).map((s) => s.version), ["0.4.0"]);
    assert.deepEqual(readChangelogSections("0.4.0", "0.4.0", file), []);
    assert.deepEqual(readChangelogSections("0.0.1", "0.0.2", file), []);
  });

  it("accepts a v-prefixed heading and reads the running release itself", () => {
    const vFile = path.join(tmpdir(), `seams-upgrade-vchangelog-${process.pid}.md`);
    writeFileSync(vFile, "## v0.4.0\n\nNotes.\n");
    const sections = readChangelogSections("0.3.0", "0.4.0", vFile);
    assert.deepEqual(sections.map((s) => s.version), ["0.4.0"]);
    assert.equal(sections[0].body, "Notes.");
  });

  it("gives no sections for a missing file", () => {
    assert.deepEqual(readChangelogSections("0.0.1", "99.0.0", path.join(tmpdir(), "seams-upgrade-missing.md")), []);
  });
});

// --- Version comparison ---------------------------------------------------

describe("compareVersions", () => {
  it("orders pre-release, patch, and minor versions", () => {
    const order = ["0.3.0-beta.1", "0.3.0", "0.3.1", "0.10.0"];
    for (let i = 0; i < order.length - 1; i++) {
      assert.ok(compareVersions(order[i], order[i + 1]) < 0, `${order[i]} < ${order[i + 1]}`);
      assert.ok(compareVersions(order[i + 1], order[i]) > 0, `${order[i + 1]} > ${order[i]}`);
    }
    assert.equal(compareVersions("0.4.0", "0.4.0"), 0);
  });
});

// --- Hand-off instructions ------------------------------------------------

function entry(state: ScanEntry["state"], skill = "seams-plan"): ScanEntry {
  return {
    skill,
    state,
    path: `/tmp/${skill}`,
    dir: "/tmp",
    agents: ["pi"],
    link: false,
    contentHash: "abc",
    unchanged: false,
  };
}

function stateWith(overrides: Partial<UpgradeState>): UpgradeState {
  return {
    recordedVersion: "0.3.0",
    runningVersion: "0.4.0",
    upToDate: false,
    skills: { project: [], global: [] },
    trackingFiles: [],
    changelog: [],
    ...overrides,
  };
}

describe("upgradeInstructions", () => {
  it("returns the one-line summary when the project is up to date", () => {
    assert.equal(
      upgradeInstructions(stateWith({ upToDate: true })),
      "seams 0.4.0 is recorded and every seams skill is current.",
    );
  });

  it("lists only the steps the state calls for, with the changelog sections", () => {
    const text = upgradeInstructions(
      stateWith({
        changelog: [{ version: "0.4.0", body: "Migration notes." }],
        skills: { project: [entry("outdated"), entry("modified", "seams-review")], global: [entry("retired", "seams-shape")] },
      }),
    );
    assert.equal(
      text,
      [
        "## Upgrade from seams 0.3.0 to 0.4.0",
        "",
        "1. Read the changelog sections below and explain their migration notes to the operator.",
        "2. Run `seams skills update` to refresh the outdated copies.",
        "3. Show the operator each modified copy next to `seams skills get <skill>`, and ask whether to keep or replace it.",
        "4. Ask the operator before removing a retired copy.",
        "5. Run `seams doctor` and `seams check`.",
        "6. When the operator confirms the upgrade is complete, run `seams upgrade record`.",
        "",
        "### 0.4.0",
        "",
        "Migration notes.",
      ].join("\n"),
    );
  });

  it("drops the steps no state calls for and renumbers the rest", () => {
    const text = upgradeInstructions(stateWith({}));
    assert.equal(
      text,
      [
        "## Upgrade from seams 0.3.0 to 0.4.0",
        "",
        "1. Run `seams doctor` and `seams check`.",
        "2. When the operator confirms the upgrade is complete, run `seams upgrade record`.",
      ].join("\n"),
    );
  });
});

// --- The CLI commands -----------------------------------------------------

const homes: string[] = [];

function makeHome(): string {
  const home = mkdtempSync(path.join(tmpdir(), "seams-upgrade-home-"));
  homes.push(home);
  return home;
}

function childEnv(home: string): NodeJS.ProcessEnv {
  return {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    CLAUDE_CONFIG_DIR: path.join(home, ".claude"),
    CODEX_HOME: path.join(home, ".codex"),
    XDG_STATE_HOME: path.join(home, ".local", "state"),
    DISABLE_TELEMETRY: "1",
  };
}

function run(cwd: string, args: string[], env: NodeJS.ProcessEnv) {
  return spawnSync(process.execPath, [CLI, ...args], { cwd, env, encoding: "utf8" });
}

/** A file-tree digest: relative path and content hash of every file. */
function treeDigest(root: string): Map<string, string> {
  const digest = new Map<string, string>();
  const walk = (relative: string): void => {
    const absolute = path.join(root, relative);
    for (const entry of readdirSync(absolute, { withFileTypes: true })) {
      const child = relative === "" ? entry.name : `${relative}/${entry.name}`;
      if (entry.isDirectory()) walk(child);
      else {
        digest.set(child, createHash("sha256").update(readFileSync(path.join(root, child))).digest("hex"));
      }
    }
  };
  walk("");
  return digest;
}

interface UpgradeJson {
  schemaVersion: number;
  command: string;
  recordedVersion: string;
  runningVersion: string;
  upToDate: boolean;
  skills: { project: ScanEntry[]; global: ScanEntry[] };
  trackingFiles: string[];
  changelog: { version: string; body: string }[];
  instructions: string;
}

interface RecordJson {
  schemaVersion: number;
  command: string;
  previous: string;
  recorded: string;
  changed: boolean;
}

after(() => {
  for (const home of homes) rmSync(home, { recursive: true, force: true });
});

function makeProject(home: string, seamsVersion: string): string {
  mkdirSync(path.join(home, "project", ".agents"), { recursive: true });
  const project = realpathSync(path.join(home, "project"));
  writeFileSync(
    path.join(project, ".agents", "seams.json"),
    JSON.stringify({ schemaVersion: 1, seamsVersion }) + "\n",
  );
  return project;
}

describe("seams upgrade", () => {
  it("reports the state as JSON and changes no file", () => {
    const home = makeHome();
    const project = makeProject(home, "0.0.1");
    writeFileSync(
      path.join(project, ".agents", "seams-skills.json"),
      JSON.stringify({ schemaVersion: 1, package: "@grrrck/seams", packageVersion: "0.0.1", scope: "project", skills: {} }) + "\n",
    );
    const before = treeDigest(project);

    const result = run(project, ["upgrade", "--json"], childEnv(home));
    assert.equal(result.status, 0, `upgrade failed: ${result.stderr}`);
    const json = JSON.parse(result.stdout) as UpgradeJson;
    assert.equal(json.schemaVersion, 1);
    assert.equal(json.command, "upgrade");
    assert.equal(json.recordedVersion, "0.0.1");
    assert.equal(json.runningVersion, packageVersion());
    assert.equal(json.upToDate, false);
    assert.deepEqual(json.skills.project, []);
    assert.deepEqual(json.skills.global, []);
    assert.deepEqual(json.changelog, []);
    assert.ok(json.trackingFiles.includes(path.join(project, ".agents", "seams-skills.json")));
    assert.ok(json.instructions.startsWith(`## Upgrade from seams 0.0.1 to ${packageVersion()}`));
    assert.ok(json.instructions.includes("Run `seams doctor` and `seams check`."));
    assert.ok(json.instructions.includes("run `seams upgrade record`."));
    // No copies are outdated or modified in an empty project, so those steps
    // never appear, whatever changelog the package ships.
    assert.ok(!json.instructions.includes("`seams skills update`"));
    assert.ok(!json.instructions.includes("modified copy"));
    assert.ok(!json.instructions.includes("retired copy"));

    assert.deepEqual(treeDigest(project), before, "seams upgrade changed a file");
  });

  it("prints the hand-off as text", () => {
    const home = makeHome();
    const project = makeProject(home, "0.0.1");
    const result = run(project, ["upgrade"], childEnv(home));
    assert.equal(result.status, 0, `upgrade failed: ${result.stderr}`);
    assert.ok(result.stdout.startsWith(`## Upgrade from seams 0.0.1 to ${packageVersion()}`));
    assert.ok(result.stdout.includes("run `seams upgrade record`."));
  });

  it("reports an up-to-date project in one line", () => {
    const home = makeHome();
    const project = makeProject(home, packageVersion());
    const result = run(project, ["upgrade"], childEnv(home));
    assert.equal(result.status, 0, `upgrade failed: ${result.stderr}`);
    assert.equal(
      result.stdout,
      `seams ${packageVersion()} is recorded and every seams skill is current.\n`,
    );
  });

  it("exits 1 with no manifest", () => {
    const home = makeHome();
    const project = path.join(home, "bare");
    mkdirSync(project, { recursive: true });
    for (const args of [["upgrade"], ["upgrade", "record"]]) {
      const result = run(project, args, childEnv(home));
      assert.equal(result.status, 1, `seams ${args.join(" ")} exited ${result.status}`);
      assert.ok(result.stderr.includes("No manifest at .agents/seams.json; run seams init first."));
    }
  });
});

describe("seams upgrade record", () => {
  it("moves seamsVersion to the running release and reports no change the second time", () => {
    const home = makeHome();
    const project = makeProject(home, "0.0.1");
    const manifest = path.join(project, ".agents", "seams.json");

    const first = run(project, ["upgrade", "record"], childEnv(home));
    assert.equal(first.status, 0, `record failed: ${first.stderr}`);
    assert.equal(first.stdout, `Recorded seams ${packageVersion()} in .agents/seams.json.\n`);
    assert.equal(
      JSON.parse(readFileSync(manifest, "utf8")).seamsVersion,
      packageVersion(),
    );
    // The rest of the manifest is preserved.
    assert.equal(JSON.parse(readFileSync(manifest, "utf8")).schemaVersion, 1);

    const second = run(project, ["upgrade", "record"], childEnv(home));
    assert.equal(second.status, 0);
    assert.equal(
      second.stdout,
      `seams ${packageVersion()} is already recorded; .agents/seams.json was not changed.\n`,
    );
  });

  it("preserves the rest of the manifest and reports the record as JSON", () => {
    const home = makeHome();
    const project = makeProject(home, "0.0.1");
    writeFileSync(
      path.join(project, ".agents", "seams.json"),
      JSON.stringify({ schemaVersion: 1, seamsVersion: "0.0.1", paths: { notes: "_dev/notes" } }) + "\n",
    );
    const result = run(project, ["upgrade", "record", "--json"], childEnv(home));
    assert.equal(result.status, 0, `record failed: ${result.stderr}`);
    const json = JSON.parse(result.stdout) as RecordJson;
    assert.equal(json.command, "upgrade record");
    assert.equal(json.previous, "0.0.1");
    assert.equal(json.recorded, packageVersion());
    assert.equal(json.changed, true);
    const manifest = JSON.parse(readFileSync(path.join(project, ".agents", "seams.json"), "utf8"));
    assert.equal(manifest.seamsVersion, packageVersion());
    assert.deepEqual(manifest.paths, { notes: "_dev/notes" });
  });

  it("refuses a manifest recording a newer release", () => {
    const home = makeHome();
    const project = makeProject(home, "99.0.0");
    const result = run(project, ["upgrade", "record"], childEnv(home));
    assert.equal(result.status, 1);
    assert.ok(
      result.stderr.includes(
        `The manifest records seams 99.0.0, newer than the running ${packageVersion()}; nothing was recorded.`,
      ),
    );
    assert.equal(JSON.parse(readFileSync(path.join(project, ".agents", "seams.json"), "utf8")).seamsVersion, "99.0.0");
  });

  it("exits 1 with no manifest", () => {
    const home = makeHome();
    const project = path.join(home, "bare");
    mkdirSync(project, { recursive: true });
    const result = run(project, ["upgrade", "record"], childEnv(home));
    assert.equal(result.status, 1);
    assert.ok(result.stderr.includes("No manifest at .agents/seams.json; run seams init first."));
  });
});
