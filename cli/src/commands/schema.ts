import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { schemaFilePath } from "../config.ts";
import { jsonEnvelope, printJson, printText } from "../output.ts";
import type { Command } from "./index.ts";

const USAGE = "Usage: seams schema [--path]";

export const schemaCommand: Command = {
  summary: "print the bundled manifest JSON Schema",
  usage: USAGE,
  options: [
    {
      name: "path",
      description: "Print the path of the bundled schema file instead of the schema.",
    },
  ],
  run(ctx) {
    let values: { path?: boolean };
    try {
      ({ values } = parseArgs({
        args: ctx.args,
        options: { path: { type: "boolean" } },
        allowPositionals: true,
      }));
    } catch {
      process.stderr.write(`${USAGE}\n`);
      return 2;
    }
    if (ctx.json) {
      printJson(jsonEnvelope("schema", { path: schemaFilePath() }));
      return 0;
    }
    if (values.path) {
      printText(schemaFilePath());
      return 0;
    }
    printJson(JSON.parse(readFileSync(schemaFilePath(), "utf8")));
    return 0;
  },
};
