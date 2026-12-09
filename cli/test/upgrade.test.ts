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
import { packageVersion } from "../src/skills/package.ts";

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

  /** The numbered step lines of a hand-off, each with its indented lines joined. */
  function stepsOf(text: string): string[] {
    const steps: string[] = [];
    for (const line of text.split("\n")) {
      if (/^\d+\. /.test(line)) steps.push(line);
      else if (line.startsWith("   ") && steps.length > 0) steps[steps.length - 1] += `\n${line}`;
    }
    return steps;
  }

  const FULL_STATE = (): UpgradeState =>
    stateWith({
      changelog: [
        { version: "0.3.1", body: "A patch." },
        { version: "0.4.0", body: "### Migration notes\n\nRetired skills are reported." },
      ],
      skills: {
        project: [
          { ...entry("outdated", "seams-plan"), agents: ["pi", "codex"] },
          { ...entry("modified", "seams-review"), path: "/tmp/seams-review" },
          { ...entry("retired", "seams-shape"), replacement: "seams-plan and seams-route", agents: ["pi", "codex"], unchanged: true },
          entry("unmanaged", "seams-custom"),
        ],
        global: [{ ...entry("outdated", "seams-work"), agents: ["pi"] }],
      },
      trackingFiles: ["/tmp/project/.agents/seams-skills.json"],
    });

  it("gives one step for each part of the state, in order", () => {
    const text = upgradeInstructions(FULL_STATE());
    const steps = stepsOf(text);
    assert.equal(steps.length, 8);
    const expected = [
      // 1. The changelog: migration notes first, in the operator's terms.
      ["Read the changelog sections below (0.3.1, 0.4.0)", "Migration notes", "operator's terms"],
      // 2. `skills update`: what it refreshes, retired copies only at a terminal, absent skills.
      [
        "`seams skills update`, and again with `--scope global`",
        "Outdated now: `seams-plan`, `seams-work`",
        "only at a terminal",
        "only reports them",
        "the command that installs it",
        "seams-skills.json",
      ],
      // 3. Modified copies: side by side with `skills get`, then keep, replace, or merge.
      [
        "Modified copies (1): `seams-review`",
        "`seams skills get <skill>`",
        "keep it, replace it, or merge the two",
        "Never replace a copy before the operator answers",
      ],
      // 4. Retired copies: ask first, name the agents and the replacement.
      [
        "Retired copies (1): `seams-shape`",
        "then ask whether to remove it",
        "read by 2 agents: pi, codex",
        "Replaced by seams-plan and seams-route",
        "delete only the folders the operator agreed to, and the links to them",
        "`seams skills check` to confirm",
      ],
      // 5. Unmanaged copies are only reported.
      ["Unmanaged copies (1): `seams-custom`", "leave them alone"],
      // 6. Drift between the new skill text and the project's documents.
      ["`/seams-review` with no argument"],
      // 7. The checks, then the report of what changed.
      ["`seams doctor` and `seams check`", "tell the operator what changed"],
      // 8. Recording, only once the operator confirms.
      ["`seams upgrade record`", "operator confirms"],
    ];
    expected.forEach((fragments, index) => {
      for (const fragment of fragments) {
        assert.ok(steps[index].includes(fragment), `step ${index + 1} lacks "${fragment}":\n${steps[index]}`);
      }
    });
    // The changelog sections follow the steps, in file order.
    assert.ok(text.endsWith("### 0.3.1\n\nA patch.\n\n### 0.4.0\n\n### Migration notes\n\nRetired skills are reported."));
  });

  /** A state that calls for every step at once. */
  const EVERY_STATE = (): UpgradeState =>
    stateWith({
      changelog: [
        { version: "0.3.1", body: "A patch." },
        { version: "0.4.0", body: "### Migration notes\n\nRetired skills are reported." },
      ],
      skills: {
        project: [
          { ...entry("outdated", "seams-plan"), agents: ["pi", "codex"] },
          { ...entry("modified", "seams-review"), path: "/tmp/seams-review" },
          { ...entry("retired", "seams-shape"), replacement: "seams-plan and seams-route", agents: ["pi", "codex"], unchanged: true },
          { ...entry("retired", "seams-outline"), replacement: "seams-plan", unchanged: false },
          entry("unmanaged", "seams-custom"),
        ],
        global: [
          { ...entry("outdated", "seams-work"), agents: ["pi"] },
          { ...entry("retired", "seams-route"), replacement: "seams-plan and seams-route", agents: ["pi"], unchanged: true },
        ],
      },
      trackingFiles: ["/tmp/project/.agents/seams-skills.json"],
    });

  it("renders the whole hand-off for a state that trips every step", () => {
    // Pinned line by line, as reviewable Markdown: a wording change shows in
    // the diff as the sentence that changed.
    assert.equal(upgradeInstructions(EVERY_STATE()), [
      "## Upgrade from seams 0.3.0 to 0.4.0",
      "",
      "Move this project from seams 0.3.0 to 0.4.0 with the operator.",
      "`seams upgrade` has changed no file, and nothing here changes one until you act.",
      "The operator can read only so much at once and cannot cheaply check a long list of changes, so work in short turns: say what you found, say what you propose, and ask before you delete or replace anything.",
      "Do the steps in order.",
      "",
      "1. Read the changelog sections below (0.3.1, 0.4.0), starting with each \"Migration notes\" heading.",
      "   Explain the conceptual changes to the operator first, in the operator's terms and in a few short paragraphs, not as a list of commands.",
      "   Say what each change means for how they and their agents work in this project, and follow `seams-orient` if it is installed.",
      "   Answer their questions before you go on.",
      "2. Run `seams skills update`, and again with `--scope global` for the global copies.",
      "   Outdated now: `seams-plan`, `seams-work`.",
      "   Update changes only copies seams wrote and can show are unchanged, so it needs no approval.",
      "   It refreshes outdated copies, adds the foundation skills a location lacks (never `seams-adopt`), and deletes the old `seams-skills.json` tracking file where one exists, naming each deletion in its report.",
      "   It never touches modified or unmanaged copies.",
      "   Add `--dry-run` to show the operator what it would do first.",
      "   It asks about retired copies only at a terminal. In your session it only reports them, so read the report and handle them in the retired step below.",
      "   It also names each skill that is missing from a folder where the rest of that skill's group is installed, with the command that installs it.",
      "   Tell the operator which skills are missing, and run an install command only if they ask for it.",
      "   Tracking files found: `/tmp/project/.agents/seams-skills.json`.",
      "3. Modified copies (1): `seams-review`.",
      "   They carry local edits, and update leaves them alone.",
      "   For each one, show the operator the local copy next to the current text from `seams skills get <skill>`, say in plain words what differs, and ask whether to keep it, replace it, or merge the two.",
      "   Never replace a copy before the operator answers.",
      "   - `seams-review` at `/tmp/seams-review` (read by 1 agent: pi)",
      "   To replace a copy after a yes, delete its folder and run `seams skills install --skill <skill>`.",
      "   To merge, edit the local copy by hand. A merged copy still shows as modified, because it no longer matches what seams ships.",
      "4. Retired copies (3): `seams-shape`, `seams-outline`, `seams-route`.",
      "   seams no longer ships these skills, and a stale copy can mislead an agent.",
      "   For each one, tell the operator where it is, which agents read it, and which skill replaced it, then ask whether to remove it.",
      "   Removing a folder removes it for every agent that reads it, so name all of them in your question.",
      "   Remove only the folders the operator agrees to, and leave the rest.",
      "   - `seams-shape` at `/tmp/seams-shape` (read by 2 agents: pi, codex). Replaced by seams-plan and seams-route.",
      "   - `seams-outline` at `/tmp/seams-outline` (read by 1 agent: pi). Replaced by seams-plan. It holds local edits, so show its text before you ask.",
      "   - `seams-route` at `/tmp/seams-route` (read by 1 agent: pi). Replaced by seams-plan and seams-route.",
      "   To remove one, delete only the folders the operator agreed to, and the links to them.",
      "   Do not run `npx skills remove`: it clears the skill for every agent, including folders the operator wants to keep.",
      "   Then run `seams skills check`, and `seams skills check --scope global` for the global copies to confirm the removed folders are gone and every folder the operator kept is still there.",
      "5. Unmanaged copies (1): `seams-custom`.",
      "   seams cannot account for them: they have no seams hash line and match no release, for example a copy installed from GitHub between releases, or a folder seams does not ship.",
      "   Tell the operator what you found, and leave them alone: do not update, replace, or remove them.",
      "   - `seams-custom` at `/tmp/seams-custom` (read by 1 agent: pi)",
      "6. The new skill text may say things the project's documents do not yet, for example the wider meaning of drift.",
      "   Suggest that the operator run `/seams-review` with no argument to look for those gaps, and run it only when they agree.",
      "7. Run `seams doctor` and `seams check`.",
      "   Then tell the operator what changed: which skills were refreshed, which copies were kept, replaced, or removed, and anything either command still reports.",
      "8. When the operator confirms the upgrade is complete, run `seams upgrade record`.",
      "   It changes only `seamsVersion` in `.agents/seams.json`.",
      "   Do not run it earlier: if the upgrade stops partway, running `seams upgrade` again starts from the release still recorded.",
      "",
      "### 0.3.1",
      "",
      "A patch.",
      "",
      "### 0.4.0",
      "",
      "### Migration notes",
      "",
      "Retired skills are reported.",
    ].join("\n"));
  });

  it("never advises the library's removal command for a retired copy", () => {
    const text = upgradeInstructions(
      stateWith({ skills: { project: [entry("retired", "seams-shape")], global: [] } }),
    );
    assert.ok(text.includes("Do not run `npx skills remove`"));
    assert.ok(!text.includes("skills-lock.json"));
    assert.ok(!text.includes("leave out `--agent`"));
  });

  it("shows the local edits of a retired copy before the question", () => {
    const text = upgradeInstructions(
      stateWith({ skills: { project: [{ ...entry("retired", "seams-shape"), unchanged: false }], global: [] } }),
    );
    assert.ok(text.includes("It holds local edits, so show its text before you ask."));
  });

  it("sends the check for a retired global copy to the global scope too", () => {
    const text = upgradeInstructions(
      stateWith({ skills: { project: [entry("retired", "seams-shape")], global: [entry("retired", "seams-work")] } }),
    );
    assert.ok(text.includes("`seams skills check`, and `seams skills check --scope global` for the global copies"));
  });

  it("does not send the check to the global scope when no retired copy is global", () => {
    const text = upgradeInstructions(
      stateWith({ skills: { project: [entry("retired", "seams-shape")], global: [] } }),
    );
    assert.ok(text.includes("Then run `seams skills check` to confirm"));
    assert.ok(!text.includes("skills check --scope global"));
  });

  it("drops the steps no state calls for and renumbers the rest", () => {
    const steps = stepsOf(upgradeInstructions(stateWith({})));
    assert.equal(steps.length, 2);
    assert.ok(steps[0].startsWith("1. Run `seams doctor` and `seams check`."));
    assert.ok(steps[1].startsWith("2. When the operator confirms the upgrade is complete, run `seams upgrade record`."));
  });

  it("asks for the update step on a tracking file alone, and for the drift step on a changelog alone", () => {
    const tracking = stepsOf(upgradeInstructions(stateWith({ trackingFiles: ["/tmp/p/.agents/seams-skills.json"] })));
    assert.ok(tracking[0].startsWith("1. Run `seams skills update`."));
    const changelog = stepsOf(upgradeInstructions(stateWith({ changelog: [{ version: "0.4.0", body: "Notes." }] })));
    assert.equal(changelog.length, 4);
    assert.ok(changelog[1].includes("`/seams-review` with no argument"));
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
    // The package's own changelog: every release after 0.0.1 up to the
    // running one, and never the Unreleased section.
    assert.ok(json.changelog.length > 0);
    assert.ok(json.changelog.every((section) => /^\d+\.\d+\.\d+/.test(section.version)));
    assert.ok(json.trackingFiles.includes(path.join(project, ".agents", "seams-skills.json")));
    assert.ok(json.instructions.startsWith(`## Upgrade from seams 0.0.1 to ${packageVersion()}`));
    assert.ok(json.instructions.includes("Run `seams doctor` and `seams check`."));
    assert.ok(json.instructions.includes("run `seams upgrade record`."));
    // The project has a tracking file, which update deletes, so the update
    // step appears. It has no copies to modify, retire, or leave alone, so
    // those steps never appear, whatever changelog the package ships.
    assert.ok(json.instructions.includes("Run `seams skills update`"));
    assert.ok(json.instructions.includes(path.join(project, ".agents", "seams-skills.json")));
    assert.ok(!json.instructions.includes("Modified copies"));
    assert.ok(!json.instructions.includes("Retired copies"));
    assert.ok(!json.instructions.includes("Unmanaged copies"));

    assert.deepEqual(treeDigest(project), before, "seams upgrade changed a file");
  });

  it("quotes the package changelog's sections after the recorded release, never Unreleased", () => {
    const home = makeHome();
    const project = makeProject(home, "0.3.0");
    const result = run(project, ["upgrade", "--json"], childEnv(home));
    assert.equal(result.status, 0, `upgrade failed: ${result.stderr}`);
    const json = JSON.parse(result.stdout) as UpgradeJson;
    const versions = json.changelog.map((section) => section.version);
    assert.ok(versions.includes("0.3.1"), `no 0.3.1 section in ${versions.join(", ")}`);
    assert.ok(!versions.includes("0.3.0"), "the recorded release's own section is not quoted");
    assert.ok(versions.every((version) => compareVersions(version, "0.3.0") > 0 && compareVersions(version, packageVersion()) <= 0));
    assert.ok(!json.instructions.includes("Unreleased"));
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
