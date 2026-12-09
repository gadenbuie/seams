/**
 * The command registry. Each command lives in its own file in this directory
 * and adds one entry here.
 */
import { schemaCommand } from "./schema.ts";
import { listCommand } from "./list.ts";
import { readCommand } from "./read.ts";
import { findCommand } from "./find.ts";
import { newCommand } from "./new.ts";
import { impactCommand } from "./impact.ts";
import { checkCommand } from "./check.ts";
import { reconcileCommand } from "./reconcile.ts";
import { doctorCommand } from "./doctor.ts";
import { initCommand } from "./init.ts";
import { installCommand } from "./install.ts";
import { skillsCommand } from "./skills.ts";
import { upgradeCommand } from "./upgrade.ts";
import { quickstartCommand } from "./quickstart.ts";

export interface CommandContext {
  /** The caller passed the global `--json` flag. */
  json: boolean;
  /** The caller passed the global `--agent` flag: the caller is a coding agent, so output stays plain and unprompted. */
  agent: boolean;
  /** The arguments after the command name, for command-specific parsing. */
  args: string[];
}

/** One command-line option, for the generated documentation. */
export interface OptionDoc {
  /** The option's long name, without the leading dashes. */
  name: string;
  /** What the option does, as one sentence. */
  description: string;
  /** The value placeholder, such as `<heading>`, when the option takes a value. */
  value?: string;
  /** The value choices, such as `project | global`, when the option takes one of a set. */
  choices?: string[];
  /** The default, when the option has one. */
  default?: string;
}

export interface Command {
  summary: string;
  /** The usage line the command prints on a usage error, as `Usage: ...`. */
  usage: string;
  /** The command's own options, in the order the generated docs list them. Global flags (`--json`, `--help`, `--version`) are documented once, not here. */
  options: OptionDoc[];
  /** Return the exit code, or undefined for 0. */
  run(ctx: CommandContext): number | void | Promise<number | void>;
}

export const commands: Record<string, Command> = {
  schema: schemaCommand,
  list: listCommand,
  read: readCommand,
  find: findCommand,
  new: newCommand,
  impact: impactCommand,
  check: checkCommand,
  reconcile: reconcileCommand,
  doctor: doctorCommand,
  init: initCommand,
  install: installCommand,
  skills: skillsCommand,
  upgrade: upgradeCommand,
  quickstart: quickstartCommand,
};
