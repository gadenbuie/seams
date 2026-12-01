/**
 * A consistency test between what the commands parse and what they document.
 *
 * Every option a command's `parseArgs` call accepts must appear in the
 * command's `options` metadata, and every documented option must be parsed,
 * so a new option cannot ship undocumented and a renamed option cannot leave
 * stale docs behind. The generator (`scripts/generate-docs.ts`) publishes the
 * metadata to `docs/cli.md`, so this test guards the whole chain from the
 * parser to the site.
 *
 * The test reads the command sources with the TypeScript compiler API and
 * needs no changes to the commands themselves. `skills.ts` is exempt from the
 * option comparison: its subcommands parse their own options and the docs
 * page describes the subcommands by name only.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";

const commandsDir = path.resolve(import.meta.dirname, "..", "src", "commands");

/** Skip the registry itself and the subcommand-only file's option comparison. */
const FILES = readdirSync(commandsDir)
  .filter((file) => file.endsWith(".ts") && file !== "index.ts")
  .sort();
const OPTION_COMPARISON_EXEMPT = new Set(["skills.ts"]);

const GLOBAL_FLAGS = new Set(["json", "help", "version"]);

function isParseArgsCall(node: ts.Node): boolean {
  if (!ts.isCallExpression(node)) return false;
  const expression = node.expression;
  return ts.isIdentifier(expression) && expression.text === "parseArgs";
}

/** The string keys of an options object, resolving a named constant in the same file. */
function optionsObjectKeys(
  node: ts.Node,
  constants: Map<string, ts.ObjectLiteralExpression>,
): string[] | undefined {
  if (ts.isIdentifier(node)) {
    const resolved = constants.get(node.text);
    return resolved ? objectKeys(resolved) : undefined;
  }
  if (ts.isObjectLiteralExpression(node)) return objectKeys(node);
  return undefined;
}

function propertyName(node: ts.PropertyName): string {
  if (ts.isIdentifier(node) || ts.isStringLiteral(node)) return node.text;
  return node.getText().replace(/['"]/g, "");
}

function objectKeys(literal: ts.ObjectLiteralExpression): string[] {
  return literal.properties
    .filter((property): property is ts.PropertyAssignment => ts.isPropertyAssignment(property))
    .map((property) => propertyName(property.name))
    .filter((name) => name !== undefined);
}

/** The option names of an `options: OptionDoc[]` literal, as written in a command object. */
function documentedOptionNames(commandLiteral: ts.ObjectLiteralExpression): string[] {
  const optionsProperty = commandLiteral.properties.find(
    (property): property is ts.PropertyAssignment =>
      ts.isPropertyAssignment(property) && propertyName(property.name) === "options",
  );
  if (optionsProperty === undefined || !ts.isArrayLiteralExpression(optionsProperty.initializer)) {
    return [];
  }
  return optionsProperty.initializer.elements.flatMap((element) => {
    if (!ts.isObjectLiteralExpression(element)) return [];
    const nameProperty = element.properties.find(
      (property): property is ts.PropertyAssignment =>
        ts.isPropertyAssignment(property) && propertyName(property.name) === "name",
    );
    if (nameProperty === undefined || !ts.isStringLiteral(nameProperty.initializer)) return [];
    return [nameProperty.initializer.text];
  });
}

/** Unwrap `as` and parenthesized expressions to the literal underneath. */
function unwrap(node: ts.Node): ts.Node {
  if (ts.isAsExpression(node) || ts.isParenthesizedExpression(node)) return unwrap(node.expression);
  return node;
}

function collect(node: ts.Node, constants: Map<string, ts.ObjectLiteralExpression>, into: Collected): void {
  // A `const OPTIONS = { ... }` declaration, to resolve when a parseArgs call names it.
  if (
    ts.isVariableDeclaration(node) &&
    node.initializer !== undefined &&
    ts.isIdentifier(node.name) &&
    ts.isObjectLiteralExpression(unwrap(node.initializer))
  ) {
    constants.set(node.name.text, unwrap(node.initializer) as ts.ObjectLiteralExpression);
  }

  // The options object of a parseArgs call.
  if (isParseArgsCall(node)) {
    const firstArgument = node.arguments[0];
    if (firstArgument !== undefined && ts.isObjectLiteralExpression(firstArgument)) {
      const optionsProperty = firstArgument.properties.find(
        (property): property is ts.PropertyAssignment =>
          ts.isPropertyAssignment(property) && propertyName(property.name) === "options",
      );
      if (optionsProperty !== undefined) {
        const keys = optionsObjectKeys(optionsProperty.initializer, constants);
        if (keys !== undefined) into.parsed.push(...keys);
      }
    }
  }

  // An exported `...Command: Command` object's documented options.
  if (
    ts.isVariableDeclaration(node) &&
    node.initializer !== undefined &&
    ts.isIdentifier(node.name) &&
    node.name.text.endsWith("Command") &&
    ts.isObjectLiteralExpression(node.initializer)
  ) {
    into.documented.push(...documentedOptionNames(node.initializer));
  }

  ts.forEachChild(node, (child) => collect(child, constants, into));
}

interface Collected {
  parsed: string[];
  documented: string[];
}

for (const file of FILES) {
  test(`command docs match the parser: ${file}`, () => {
    const source = ts.createSourceFile(
      file,
      readFileSync(path.join(commandsDir, file), "utf8"),
      ts.ScriptTarget.ESNext,
      true,
    );
    const collected: Collected = { parsed: [], documented: [] };
    collect(source, new Map(), collected);

    if (OPTION_COMPARISON_EXEMPT.has(file)) {
      assert.deepEqual(collected.documented, [], "skills documents its options through its subcommands");
      return;
    }

    assert.deepEqual(
      [...new Set(collected.parsed)].sort(),
      [...new Set(collected.documented)].sort(),
      `${file} parses and documents different options; update the command's options metadata`,
    );

    for (const name of collected.documented) {
      assert.ok(
        !GLOBAL_FLAGS.has(name),
        `${file} documents the global flag --${name} as one of its own options`,
      );
    }
  });
}

test("the generated page documents the group flags for the install entry points", () => {
  const page = readFileSync(path.resolve(commandsDir, "..", "..", "..", "docs", "cli.md"), "utf8");
  // The three installation entry points share the selection; `skills` is
  // exempt from the option comparison and its subcommands are documented by
  // name only, so the generated page carries the flags for init and install.
  for (const command of ["init", "install"]) {
    const section = page.split(`## \`seams ${command}\``)[1] ?? "";
    assert.match(section, /`--docs`: Select the shared foundation, documentation and planning, and shared shaping and hand-off skills\./);
    assert.match(section, /`--workflow`: Select the shared foundation, shared shaping and hand-off, and implementation workflow skills\./);
    assert.match(section, /Giving both flags, or neither, selects the complete collection\./);
  }
});
