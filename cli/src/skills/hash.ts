/**
 * The skill-folder content hash.
 *
 * This matches the `skills` library's internal `computedHash` byte for byte
 * (verified against skills@1.9.0; seams#sn2t), so the hashes seams records can
 * cross-check the library's lock file and vice versa. The algorithm: sha256
 * over the folder's files sorted by path bytes, feeding for each file the
 * path's bytes, a null byte, the decimal length of the normalized content, a
 * null byte, and the content.
 *
 * The copy on disk keeps its original line endings; CRLF is normalized to LF
 * only while hashing. Files named `metadata.json` and the directories `.git`,
 * `__pycache__`, and `__pypackages__` are excluded: the library strips
 * `metadata.json` when it copies a skill, so the bundled source folder and its
 * installed copy hash the same. In-skill symlinks are resolved when they stay
 * inside the skill root; entries that resolve outside it are excluded.
 *
 * A skill's copy can also carry its own stamp, a `metadata.seams-hash` line in
 * its frontmatter holding the skill's `skillContentHash` (the folder hash with
 * the stamp line left out). The bundle script writes the stamp into the copies
 * that ship with the package, and runs from source read a stamped copy of the
 * repository skills, so later units can tell a copy that seams wrote and
 * nobody changed from one that was edited.
 */
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseFrontmatter } from "../docs/frontmatter.ts";

/** Directories the hash skips anywhere in the tree. */
const EXCLUDED_DIRS = new Set([".git", "__pycache__", "__pypackages__"]);

/** Files the hash skips anywhere in the tree (the library drops these on copy). */
const EXCLUDED_FILES = new Set(["metadata.json"]);

/** One file contribution to the hash, with `/`-separated relative path. */
interface HashedFile {
  path: string;
  /** Content with CRLF already normalized to LF. */
  content: Buffer;
}

/** True when `target` is strictly inside `root` (both real, absolute paths). */
function isInside(root: string, target: string): boolean {
  const rel = path.relative(root, target);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

/** Normalize CRLF (0D 0A) to LF. */
function normalizeContent(raw: Buffer): Buffer {
  return Buffer.from(raw.toString("utf8").replace(/\r\n/g, "\n"), "utf8");
}

/** The frontmatter `metadata` key that carries a skill's content stamp. */
export const STAMP_KEY = "seams-hash";

/** One stamp line inside the frontmatter, without its line ending. */
const STAMP_LINE = new RegExp(`^  ${STAMP_KEY}: `);

/** A line's content without its `\r\n` or `\n` ending. */
function lineContent(line: string): string {
  return line.replace(/\r?\n$/, "");
}

/**
 * The leading frontmatter block of `text`, split into lines that keep their
 * original line endings. Returns the full split and the index of the closing
 * `---` line, or undefined when the text does not open with `---` or the
 * block never closes.
 */
function frontmatterLines(text: string): { all: string[]; close: number } | undefined {
  const lines = text.split(/(?<=\n)/);
  if (lines.length === 0 || lineContent(lines[0]) !== "---") return undefined;
  for (let index = 1; index < lines.length; index++) {
    if (lineContent(lines[index]) === "---") return { all: lines, close: index };
  }
  return undefined;
}

/**
 * `content` with the first stamp line inside its leading frontmatter block
 * removed. Only the root `SKILL.md` reaches this; other content is returned
 * unchanged, as is a file without a stamp line to remove.
 */
function stripStampLine(content: Buffer): Buffer {
  const text = content.toString("utf8");
  const block = frontmatterLines(text);
  if (block === undefined) return content;
  for (let index = 1; index < block.close; index++) {
    if (STAMP_LINE.test(lineContent(block.all[index]))) {
      const without = [...block.all.slice(0, index), ...block.all.slice(index + 1)];
      return Buffer.from(without.join(""), "utf8");
    }
  }
  return content;
}

/**
 * `text` with its stamp line refreshed: any existing stamp line in the leading
 * frontmatter block is removed and `  seams-hash: <hash>` is inserted
 * immediately before the closing `---`, keeping the file's line endings.
 *
 * Throws the stamping error named in the work item when the last top-level
 * frontmatter key is not `metadata`, since the stamp must be the last line of
 * that block, and when there is no frontmatter block at all.
 */
function stampedFrontmatter(text: string, hash: string, name: string): string {
  const block = frontmatterLines(text);
  if (block === undefined) {
    throw new Error(`${name}: SKILL.md has no frontmatter block to stamp ${STAMP_KEY}`);
  }
  const kept = block.all
    .slice(1, block.close)
    .filter((line) => !STAMP_LINE.test(lineContent(line)));
  let lastKey: string | undefined;
  for (const line of kept) {
    const match = /^([^:\s]+):/.exec(lineContent(line));
    if (match !== null) lastKey = match[1];
  }
  if (lastKey !== "metadata") {
    throw new Error(`${name}: the metadata block must be the last part of the frontmatter to stamp ${STAMP_KEY}`);
  }
  // The inserted line takes the endings the frontmatter already uses.
  const ending = /\r?\n$/.exec(kept.at(-1) ?? block.all[0])?.[0] ?? "\n";
  return [
    block.all.slice(0, 1).join(""),
    kept.join(""),
    `  ${STAMP_KEY}: ${hash}${ending}`,
    block.all.slice(block.close).join(""),
  ].join("");
}

/**
 * Every file of a skill folder that contributes to the hash, in sorted path
 * byte order. `dir` may itself be reached through a symlink; symlinks inside
 * the folder count only when they resolve inside the skill root. `transform`,
 * when given, rewrites the root `SKILL.md`'s content before hashing.
 */
function hashedFiles(dir: string, transform?: (content: Buffer) => Buffer): HashedFile[] {
  const root = realpathSync(dir);
  const files: HashedFile[] = [];
  // Symlinked subdirectories could loop back into an already-visited folder;
  // each visited real path is hashed once.
  const visited = new Set<string>([root]);

  const walk = (absolute: string, relative: string): void => {
    for (const entry of readdirSync(absolute, { withFileTypes: true })) {
      const childRel = relative === "" ? entry.name : `${relative}/${entry.name}`;
      if (entry.isDirectory()) {
        if (EXCLUDED_DIRS.has(entry.name)) continue;
        walk(path.join(absolute, entry.name), childRel);
      } else if (entry.isFile()) {
        if (EXCLUDED_FILES.has(entry.name)) continue;
        files.push({ path: childRel, content: normalizeContent(readFileSync(path.join(absolute, entry.name))) });
      } else if (entry.isSymbolicLink()) {
        if (EXCLUDED_DIRS.has(entry.name)) continue;
        let resolved: string;
        try {
          resolved = realpathSync(path.join(absolute, entry.name));
        } catch {
          continue; // a broken symlink contributes nothing
        }
        if (!isInside(root, resolved) || visited.has(resolved)) continue;
        visited.add(resolved);
        const stats = statSync(resolved);
        if (stats.isFile()) {
          if (EXCLUDED_FILES.has(entry.name)) continue;
          files.push({ path: childRel, content: normalizeContent(readFileSync(resolved)) });
        } else if (stats.isDirectory()) {
          walk(resolved, childRel);
        }
      }
    }
  };

  walk(root, "");
  const transformed = transform === undefined
    ? files
    : files.map((file) =>
      file.path === "SKILL.md" ? { ...file, content: transform(file.content) } : file,
    );
  return transformed.sort((a, b) =>
    Buffer.compare(Buffer.from(a.path, "utf8"), Buffer.from(b.path, "utf8"))
  );
}

/**
 * sha256 over the folder's hashed files, each contributing
 * `pathBytes \0 length \0 content`. Throws when `dir` does not exist or
 * cannot be read.
 */
function folderHash(dir: string, transform?: (content: Buffer) => Buffer): string {
  const hash = createHash("sha256");
  for (const file of hashedFiles(dir, transform)) {
    hash.update(Buffer.from(file.path, "utf8"));
    hash.update("\0");
    hash.update(String(file.content.length));
    hash.update("\0");
    hash.update(file.content);
  }
  return hash.digest("hex");
}

/**
 * The skill-folder content hash: `folderHash` with no transform.
 */
export function skillFolderHash(dir: string): string {
  return folderHash(dir);
}

/**
 * The skill's content hash, the value a skill's stamp carries: the same
 * algorithm as `skillFolderHash`, except that the root `SKILL.md`'s stamp line
 * is removed after CRLF normalization, so a stamped copy and its unstamped
 * source hash the same. Throws when `dir` does not exist or cannot be read.
 */
export function skillContentHash(dir: string): string {
  return folderHash(dir, stripStampLine);
}

/**
 * A skill folder's stamp, the `metadata.seams-hash` value of its `SKILL.md`,
 * or undefined when the file is missing, has no usable frontmatter, or the
 * stamp is absent or empty.
 */
export function readSkillStamp(dir: string): string | undefined {
  const { data } = parseFrontmatter(readFileSync(path.join(dir, "SKILL.md"), "utf8"));
  const metadata = data.metadata;
  const value = typeof metadata === "object" && metadata !== null
    ? (metadata as Record<string, unknown>)[STAMP_KEY]
    : undefined;
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/**
 * Stamp the skill folder at `dir`: compute its `skillContentHash` and rewrite
 * its `SKILL.md` so the frontmatter's `metadata` block ends with
 * `  seams-hash: <hash>`. The stamp line goes inside `metadata` because the
 * Agent Skills validator rejects other top-level keys, so the last top-level
 * frontmatter key must be `metadata` or stamping throws. The file keeps its
 * line endings, and stamping twice gives the same file. Returns the hash.
 */
export function stampSkill(dir: string): string {
  const hash = skillContentHash(dir);
  const file = path.join(dir, "SKILL.md");
  const name = path.basename(dir);
  const stamped = stampedFrontmatter(readFileSync(file, "utf8"), hash, name);
  writeFileSync(file, stamped);
  return hash;
}
