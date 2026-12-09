/**
 * Tests for the skill-hash history: the `scripts/skill-hashes.ts` record and
 * check script and the `readSkillHistory` loader.
 *
 * The script tests run the real script with `spawnSync` against a temporary
 * git repository with its own `skills/` tree and release tags, pointed at by
 * the `SEAMS_REPO_ROOT` environment variable the script reads before its
 * default. Each script run is a fresh process, the way the publish workflow
 * and the operator run it.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { parse as parseYaml } from "yaml";
import { compareSkillVersions, readSkillHistory } from "../src/skills/history.ts";
import { skillContentHash } from "../src/skills/hash.ts";

const SCRIPT = path.resolve(import.meta.dirname, "..", "scripts", "skill-hashes.ts");
const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..");

/** One temporary git repository with a `skills/` tree and release tags. */
interface TestRepo {
  root: string;
  /** Run the history script against the repository. */
  runScript: (args: string[]) => SpawnResult;
  /** The repository's recorded history file, `cli/skill-hashes.json`. */
  historyPath: string;
  /** Hash every skill folder in `tag`'s `skills/` tree, from the tag itself. */
  hashTagSkills: (tag: string) => Record<string, string>;
  git: (args: string[]) => void;
  /** The commit v0.2.0 points at, for tagging the pre-release beside it. */
  releaseCommit: string;
  cleanup: () => void;
}

interface SpawnResult {
  status: number | null;
  stdout: string;
  stderr: string;
}

function createTestRepo(): TestRepo {
  const root = mkdtempSync(path.join(tmpdir(), "seams-skill-hashes-test-"));
  const historyPath = path.join(root, "cli", "skill-hashes.json");

  const git = (args: string[]): void => {
    const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
    assert.equal(result.status, 0, `git ${args.join(" ")} failed: ${result.stderr}`);
  };

  const runScript = (args: string[]): SpawnResult =>
    spawnSync(process.execPath, [SCRIPT, ...args], {
      cwd: root,
      env: { ...process.env, SEAMS_REPO_ROOT: root },
      encoding: "utf8",
    });

  /** `git archive` the tag's `skills/` tree and hash each skill folder. */
  const hashTagSkills = (tag: string): Record<string, string> => {
    const tmp = mkdtempSync(path.join(tmpdir(), "seams-skill-hashes-extract-"));
    try {
      const archive = spawnSync("git", ["archive", "--format=tar", tag, "skills"], {
        cwd: root,
        encoding: "buffer",
        maxBuffer: 10 * 1024 * 1024,
      });
      assert.equal(archive.status, 0, `git archive ${tag} failed: ${archive.stderr}`);
      const tarball = path.join(tmp, "skills.tar");
      writeFileSync(tarball, archive.stdout);
      const extract = spawnSync("tar", ["-x", "-f", tarball, "-C", tmp], { encoding: "utf8" });
      assert.equal(extract.status, 0, `tar -x failed: ${extract.stderr}`);
      const hashes: Record<string, string> = {};
      for (const entry of readdirSync(path.join(tmp, "skills"), { withFileTypes: true })) {
        if (entry.isDirectory() && existsSync(path.join(tmp, "skills", entry.name, "SKILL.md"))) {
          hashes[entry.name] = skillContentHash(path.join(tmp, "skills", entry.name));
        }
      }
      return hashes;
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  };

  git(["init", "-q", "-b", "main"]);
  git(["config", "user.name", "seams test"]);
  git(["config", "user.email", "test@example.com"]);
  writeSkill(root, "seams-alpha", "alpha");
  writeSkill(root, "seams-beta", "beta");
  commitAll(root);
  git(["tag", "v0.1.0"]);
  // v0.2.0 changes one skill's content; the commit it tags is kept for the
  // pre-release tag a later test hangs beside it.
  writeSkill(root, "seams-alpha", "alpha, changed");
  commitAll(root);
  git(["tag", "v0.2.0"]);
  const releaseCommit = spawnSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" })
    .stdout.trim();
  // An untagged commit after the release, so later tags land on real commits.
  writeSkill(root, "seams-beta", "beta, changed");
  commitAll(root);

  return {
    root,
    runScript,
    historyPath,
    hashTagSkills,
    git,
    releaseCommit,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

function writeSkill(root: string, name: string, body: string): void {
  const dir = path.join(root, "skills", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: A test skill.\n---\n\n${body}\n`);
  writeFileSync(path.join(dir, "notes.md"), `# ${name}\n\n${body}\n`);
}

function commitAll(root: string): void {
  const repo = { cwd: root, encoding: "utf8" } as const;
  spawnSync("git", ["add", "-A"], repo);
  const result = spawnSync("git", ["commit", "-q", "-m", "change"], repo);
  assert.equal(result.status, 0, `git commit failed: ${result.stderr}`);
}

const repos: TestRepo[] = [];
after(() => {
  for (const repo of repos) repo.cleanup();
});

describe("skill-hashes.ts record", () => {
  it("records a tag's hashes as they extract from the tag", () => {
    const repo = createTestRepo();
    repos.push(repo);

    const result = repo.runScript(["record", "v0.1.0"]);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Recorded 2 skills for 0\.1\.0\./);

    const history = JSON.parse(readFileSync(repo.historyPath, "utf8"));
    assert.deepEqual(history, {
      schemaVersion: 1,
      releases: { "0.1.0": repo.hashTagSkills("v0.1.0") },
    });
  });

  it("replaces an existing version when recorded again", () => {
    const repo = repos[0];
    writeSkill(repo.root, "seams-gamma", "gamma");
    commitAll(repo.root);
    repo.git(["tag", "-f", "v0.1.0", "HEAD"]);

    const result = repo.runScript(["record", "v0.1.0"]);
    assert.equal(result.status, 0, result.stderr);
    const history = JSON.parse(readFileSync(repo.historyPath, "utf8"));
    assert.deepEqual(history.releases["0.1.0"], repo.hashTagSkills("v0.1.0"));
    assert.deepEqual(Object.keys(history.releases), ["0.1.0"]);
  });
});

describe("skill-hashes.ts check", () => {
  it("exits 1 naming the missing release until it is recorded", () => {
    const repo = repos[0];

    const missing = repo.runScript(["check"]);
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /Missing from cli\/skill-hashes\.json: v0\.2\.0/);

    const recorded = repo.runScript(["record", "v0.2.0"]);
    assert.equal(recorded.status, 0, recorded.stderr);
    const passing = repo.runScript(["check"]);
    assert.equal(passing.status, 0);
    assert.match(passing.stdout, /cli\/skill-hashes\.json covers 2 releases\./);
  });

  it("only requires releases tagged before --before", () => {
    const repo = repos[0];

    const before = repo.runScript(["check", "--before", "v0.2.0"]);
    assert.equal(before.status, 0);
    assert.match(before.stdout, /cli\/skill-hashes\.json covers 1 releases?\./);
  });

  it("sorts a pre-release tag before its release", () => {
    const repo = repos[0];
    // The same commit as v0.2.0: a pre-release tag beside its release.
    repo.git(["tag", "v0.2.0-beta.1", repo.releaseCommit]);

    // v0.2.0-beta.1 is required even though v0.2.0 is already recorded: it
    // sorts before v0.2.0, so --before v0.2.0 asks for it too.
    const missing = repo.runScript(["check", "--before", "v0.2.0"]);
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /Missing from cli\/skill-hashes\.json: v0\.2\.0-beta\.1/);

    const recorded = repo.runScript(["record", "v0.2.0-beta.1"]);
    assert.equal(recorded.status, 0, recorded.stderr);
    const passing = repo.runScript(["check", "--before", "v0.2.0"]);
    assert.equal(passing.status, 0);
    assert.match(passing.stdout, /cli\/skill-hashes\.json covers 2 releases\./);

    const full = repo.runScript(["check"]);
    assert.equal(full.status, 0);
    assert.match(full.stdout, /cli\/skill-hashes\.json covers 3 releases\./);
  });

  it("exits 2 with a usage message for an unknown command or a missing tag", () => {
    const repo = repos[0];

    const unknown = repo.runScript(["bogus"]);
    assert.equal(unknown.status, 2);
    assert.match(unknown.stderr, /Usage:/);

    const noTag = repo.runScript(["record"]);
    assert.equal(noTag.status, 2);
    assert.match(noTag.stderr, /Usage:/);
  });

  it("exits 1 with git's error when the tag does not exist", () => {
    const repo = repos[0];
    const result = repo.runScript(["record", "v9.9.9"]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /git archive/);
  });

  it("passes in this repository once every release is recorded", () => {
    const result = spawnSync(process.execPath, [SCRIPT, "check"], {
      cwd: path.join(REPO_ROOT, "cli"),
      env: { ...process.env, SEAMS_REPO_ROOT: REPO_ROOT },
      encoding: "utf8",
    });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /covers [1-9]\d* releases?\./);
  });
});

/**
 * The script imports `src/skills/hash.ts`, which imports the `yaml` package,
 * so it fails at load time in a checkout with no `node_modules`. A job that
 * runs it must install dependencies in an earlier step.
 */
describe("the publish workflow's use of skill-hashes.ts", () => {
  interface Step {
    name?: string;
    run?: string;
  }
  const workflow = parseYaml(
    readFileSync(path.join(REPO_ROOT, ".github", "workflows", "publish.yml"), "utf8"),
  ) as { jobs: Record<string, { steps: Step[] }> };

  for (const [jobName, job] of Object.entries(workflow.jobs)) {
    const uses = job.steps.flatMap((step, index) =>
      step.run?.includes("scripts/skill-hashes.ts") ? [index] : []);
    for (const index of uses) {
      it(`${jobName}: "${job.steps[index].name}" runs after the dependency install`, () => {
        const install = job.steps.findIndex((step) => /\bnpm ci\b/.test(step.run ?? ""));
        assert.ok(install >= 0, `${jobName} has no npm ci step`);
        assert.ok(install < index, `${jobName} runs the script before npm ci`);
      });
    }
  }

  it("runs the script in both the publish job and the record job", () => {
    const jobsUsingScript = Object.entries(workflow.jobs)
      .filter(([, job]) => job.steps.some((step) => step.run?.includes("scripts/skill-hashes.ts")))
      .map(([name]) => name);
    assert.deepEqual(jobsUsingScript, ["publish", "record-skill-hashes"]);
  });
});

describe("compareSkillVersions", () => {
  it("compares core parts numerically and pre-releases before their release", () => {
    assert.ok(compareSkillVersions("0.2.0", "0.10.0") < 0, "0.2.0 < 0.10.0 numerically");
    assert.ok(compareSkillVersions("0.2.0-beta.1", "0.2.0") < 0, "pre-release before its release");
    assert.ok(compareSkillVersions("0.2.0-beta.1", "0.2.0-beta.2") < 0, "pre-releases lexically");
    assert.equal(compareSkillVersions("0.3.1", "0.3.1"), 0);
    assert.ok(compareSkillVersions("1.0.0", "0.9.9") > 0);
  });
});

describe("readSkillHistory", () => {
  it("returns the releases for a hash in version order", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "seams-skill-history-"));
    const file = path.join(dir, "history.json");
    writeFileSync(file, JSON.stringify({
      schemaVersion: 1,
      releases: {
        "0.10.0": { "seams-alpha": "hash-a" },
        "0.2.0": { "seams-alpha": "hash-a", "seams-beta": "hash-b" },
        "0.3.0": { "seams-beta": "hash-b" },
      },
    }));

    const history = readSkillHistory(file);
    assert.deepEqual(history.get("hash-a"), [
      { skill: "seams-alpha", version: "0.2.0" },
      { skill: "seams-alpha", version: "0.10.0" },
    ]);
    assert.deepEqual(history.get("hash-b"), [
      { skill: "seams-beta", version: "0.2.0" },
      { skill: "seams-beta", version: "0.3.0" },
    ]);
    assert.equal(history.get("unknown-hash"), undefined);

    rmSync(dir, { recursive: true, force: true });
  });

  it("returns an empty map for a missing file", () => {
    const history = readSkillHistory(path.join(tmpdir(), "seams-no-such-history.json"));
    assert.equal(history.size, 0);
  });

  it("reads the package's own history by default", () => {
    const history = readSkillHistory();
    assert.ok(history.size > 0, "the shipped skill-hashes.json holds at least one release");
  });
});
