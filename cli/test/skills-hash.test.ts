/**
 * Tests for the skill-folder content hash and the skill stamps.
 */
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { skillContentHash, skillFolderHash, readSkillStamp, stampSkill } from "../src/skills/hash.ts";

/** Make a one-skill source dir and return its skill folder path. */
function skillDir(files: Record<string, string>): string {
  const dir = mkdtempSync(path.join(tmpdir(), "seams-hash-"));
  for (const [rel, content] of Object.entries(files)) {
    const file = path.join(dir, rel);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  return dir;
}

describe("skillFolderHash", () => {
  const dirs: string[] = [];
  after(() => {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  });
  const track = (dir: string): string => {
    dirs.push(dir);
    return dir;
  };

  it("hashes the path, length, and content of each file", () => {
    const a = track(skillDir({ "SKILL.md": "one\n", "refs/x.md": "two\n" }));
    const b = track(skillDir({ "SKILL.md": "one\n", "refs/x.md": "two\n" }));
    assert.equal(skillFolderHash(a), skillFolderHash(b));
  });

  it("changes when content changes", () => {
    const a = track(skillDir({ "SKILL.md": "one\n" }));
    const b = track(skillDir({ "SKILL.md": "ONE\n" }));
    assert.notEqual(skillFolderHash(a), skillFolderHash(b));
  });

  it("changes when the file list changes", () => {
    const a = track(skillDir({ "SKILL.md": "one\n", "refs/x.md": "two\n" }));
    const b = track(skillDir({ "SKILL.md": "one\n", "refs/y.md": "two\n" }));
    assert.notEqual(skillFolderHash(a), skillFolderHash(b));
  });

  it("treats CRLF and LF copies as identical (normalization is hash-only)", () => {
    const a = track(skillDir({ "SKILL.md": "---\nname: x\n---\n\n# X\r\nbody\r\n" }));
    const b = track(skillDir({ "SKILL.md": "---\nname: x\n---\n\n# X\nbody\n" }));
    assert.equal(skillFolderHash(a), skillFolderHash(b));
    // The bytes on disk really do differ; only the hash normalizes them.
    assert.notEqual(readFileSync(path.join(a, "SKILL.md"), "utf8"), readFileSync(path.join(b, "SKILL.md"), "utf8"));
  });

  it("excludes metadata.json files (the library drops them on copy)", () => {
    const a = track(skillDir({ "SKILL.md": "one\n", "metadata.json": '{"x":1}' }));
    const b = track(skillDir({ "SKILL.md": "one\n" }));
    assert.equal(skillFolderHash(a), skillFolderHash(b));
  });

  it("excludes .git, __pycache__, and __pypackages__ directories", () => {
    const a = track(skillDir({
      "SKILL.md": "one\n",
      ".git/config": "git",
      "__pycache__/x.pyc": "pyc",
      "__pypackages__/x.py": "py",
    }));
    const b = track(skillDir({ "SKILL.md": "one\n" }));
    assert.equal(skillFolderHash(a), skillFolderHash(b));
  });

  it("includes files in subdirectories by their `/`-separated path", () => {
    const a = track(skillDir({ "SKILL.md": "one\n", "references/notes.md": "n\n", "references/deep/d.md": "d\n" }));
    const b = track(skillDir({ "SKILL.md": "one\n", "references/notes.md": "n\n" }));
    assert.notEqual(skillFolderHash(a), skillFolderHash(b));
  });

  it("resolves symlinks that stay inside the skill root", () => {
    const dir = track(skillDir({ "SKILL.md": "one\n", "real.md": "real\n" }));
    symlinkSync("real.md", path.join(dir, "alias.md"));
    const same = track(skillDir({ "SKILL.md": "one\n", "real.md": "real\n", "alias.md": "real\n" }));
    assert.equal(skillFolderHash(dir), skillFolderHash(same));
  });

  it("excludes symlinks that resolve outside the skill root", () => {
    const dir = track(skillDir({ "SKILL.md": "one\n" }));
    const outside = track(skillDir({ "secret.md": "outside\n" }));
    symlinkSync(path.join(outside, "secret.md"), path.join(dir, "leak.md"));
    const plain = track(skillDir({ "SKILL.md": "one\n" }));
    assert.equal(skillFolderHash(dir), skillFolderHash(plain));
  });
});

describe("skillContentHash and stamps", () => {
  const dirs: string[] = [];
  after(() => {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  });
  const track = (dir: string): string => {
    dirs.push(dir);
    return dir;
  };
  const skillDir = (files: Record<string, string>): string => {
    const dir = mkdtempSync(path.join(tmpdir(), "seams-stamp-"));
    for (const [rel, content] of Object.entries(files)) {
      const file = path.join(dir, rel);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, content);
    }
    return dir;
  };
  /** A SKILL.md whose metadata block can carry a stamp. */
  const frontmatter = "---\nname: x\nmetadata:\n  invocation: agent\n";

  it("hashes a folder the same with and without its stamp line", () => {
    const without = track(skillDir({
      "SKILL.md": `${frontmatter}---\n\n# X\n`,
      "references/r.md": "r\n",
    }));
    const stamped = track(skillDir({
      "SKILL.md": `${frontmatter}  seams-hash: 0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef\n---\n\n# X\n`,
      "references/r.md": "r\n",
    }));
    assert.equal(skillContentHash(stamped), skillContentHash(without));
    // The folder hash itself does not strip the stamp line.
    assert.notEqual(skillFolderHash(stamped), skillFolderHash(without));
  });

  it("changes when any other byte changes, in SKILL.md or references/", () => {
    const base = track(skillDir({
      "SKILL.md": `${frontmatter}---\n\n# X\n`,
      "references/r.md": "r\n",
    }));
    const hash = skillContentHash(base);
    const body = track(skillDir({
      "SKILL.md": `${frontmatter}---\n\n# X!\n`,
      "references/r.md": "r\n",
    }));
    const named = track(skillDir({
      "SKILL.md": `---\nname: y\nmetadata:\n  invocation: agent\n---\n\n# X\n`,
      "references/r.md": "r\n",
    }));
    const reference = track(skillDir({
      "SKILL.md": `${frontmatter}---\n\n# X\n`,
      "references/r.md": "r!\n",
    }));
    const added = track(skillDir({
      "SKILL.md": `${frontmatter}---\n\n# X\n`,
      "references/r.md": "r\n",
      "references/s.md": "s\n",
    }));
    for (const [name, dir] of Object.entries({ body, named, reference, added })) {
      assert.notEqual(skillContentHash(dir), hash, `${name} hash changed`);
    }
  });

  it("stampSkill inserts the stamp as the last frontmatter line and readSkillStamp reads it", () => {
    const dir = track(skillDir({ "SKILL.md": `${frontmatter}---\n\n# X\n` }));
    const hash = stampSkill(dir);
    assert.match(hash, /^[0-9a-f]{64}$/);
    const text = readFileSync(path.join(dir, "SKILL.md"), "utf8");
    assert.equal(
      text,
      `${frontmatter}  seams-hash: ${hash}\n---\n\n# X\n`,
      "the stamp is the last line of the frontmatter",
    );
    assert.equal(readSkillStamp(dir), hash);
    assert.equal(skillContentHash(dir), hash);
  });

  it("stamping twice leaves the file byte-identical", () => {
    const dir = track(skillDir({ "SKILL.md": `${frontmatter}---\n\n# X\n` }));
    const first = stampSkill(dir);
    const once = readFileSync(path.join(dir, "SKILL.md"), "utf8");
    const second = stampSkill(dir);
    assert.equal(second, first);
    assert.equal(readFileSync(path.join(dir, "SKILL.md"), "utf8"), once);
  });

  it("throws when the last top-level frontmatter key is not metadata", () => {
    const dir = track(skillDir({ "SKILL.md": "---\nname: x\n---\n\n# X\n" }));
    assert.throws(
      () => stampSkill(dir),
      /: the metadata block must be the last part of the frontmatter to stamp seams-hash/,
    );
    // The file is left unchanged.
    assert.equal(readFileSync(path.join(dir, "SKILL.md"), "utf8"), "---\nname: x\n---\n\n# X\n");
  });

  it("keeps CRLF line endings and hashes the same as its LF twin", () => {
    const crlf = track(skillDir({
      "SKILL.md": "---\r\nname: x\r\nmetadata:\r\n  invocation: agent\r\n---\r\n\r\n# X\r\nbody\r\n",
    }));
    const lf = track(skillDir({
      "SKILL.md": "---\nname: x\nmetadata:\n  invocation: agent\n---\n\n# X\nbody\n",
    }));
    const hash = stampSkill(crlf);
    assert.equal(readSkillStamp(crlf), hash);
    const text = readFileSync(path.join(crlf, "SKILL.md"), "utf8");
    assert.ok(text.includes("\r\n"), "the stamped file keeps CRLF");
    // Every LF is part of a CRLF: the counts of \n and \r\n are equal.
    assert.equal(
      text.split("\n").length - 1,
      text.split("\r\n").length - 1,
      "no bare LF line endings",
    );
    assert.equal(skillContentHash(crlf), skillContentHash(lf));
  });

  it("readSkillStamp returns undefined without a stamp or with an empty one", () => {
    const unstamped = track(skillDir({ "SKILL.md": `${frontmatter}---\n\n# X\n` }));
    assert.equal(readSkillStamp(unstamped), undefined);
    const empty = track(skillDir({
      "SKILL.md": `${frontmatter}  seams-hash: \n---\n\n# X\n`,
    }));
    assert.equal(readSkillStamp(empty), undefined);
  });
});
