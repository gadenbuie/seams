# @grrrck/seams

The seams CLI: optional commands for navigating and checking seams documentation.

seams is a set of conventions and agent skills for building software with coding agents.
The CLI installs the skills into a project and runs the project's mechanical checks.
You do not need the CLI to use seams, but it makes both easier.

## Start a project

Run this in your project:

```sh
npx @grrrck/seams init
```

The command hands adoption to your agent, which reads the bundled `seams-adopt` skill and walks you through the rest.
It installs the bundled skills only if you choose a scope at the prompt or pass `--install-skills` in agent mode.

## Commands

| Command     | What it does                                                                    |
| ----------- | ------------------------------------------------------------------------------- |
| `check`     | Run the project's mechanical checks                                             |
| `doctor`    | Report the seams setup state of the project                                     |
| `find`      | Search the project's documents for text                                         |
| `impact`    | Report documents that name or link to paths                                     |
| `init`      | Hand adoption to the agent, optionally installing the seams skills              |
| `install`   | Install the bundled skills (today: exactly `seams skills install`)              |
| `list`      | List the documents in the project's documentation homes                         |
| `new`       | Create a new proposal, plan, or overview                                        |
| `read`      | Read a whole document, one section, or a line range                             |
| `reconcile` | Collect bounded reconciliation evidence since a revision, or record how far a review of the records reached |
| `schema`    | Print the bundled manifest JSON Schema                                          |
| `skills`    | Inspect, install, check, and update the bundled skills                         |
| `upgrade`   | Hand a move to a new seams release to the agent, or record that it is done     |

Global flags: `--json`, `--help`, `--version`.

The skills install for any agent the `skills` library supports, and seams keeps no file to track them: it judges each installed copy from the disk.
When you upgrade the package, run `seams upgrade` in each project and give its output to your agent.

The CLI needs Node.js 22.20 or later.

## Documentation

The guide and design documents live at [pkg.garrickadenbuie.com/seams](https://pkg.garrickadenbuie.com/seams/).

## License

[MIT](https://github.com/gadenbuie/seams/blob/main/LICENSE)
