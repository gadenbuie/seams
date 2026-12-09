# Releasing the CLI

Cutting a release of `@grrrck/seams` has five steps: bump the version, check, commit, tag, and approve. `.github/workflows/release.yml` and `.github/workflows/publish.yml` do the rest.

1. Bump the version in `cli/package.json`, run `npm run docs:cli` to refresh the version in `docs/cli.md`, and run `npm install` at the repository root so `package-lock.json` moves with it.
   In `cli/CHANGELOG.md`, rename the `## Unreleased` heading to `## <version>`, and add a new, empty `## Unreleased` heading above it.
   The section keeps the release's migration notes first, because `seams upgrade` prints the section to projects that move to this release.

2. Run `make check` (or at least `npm run build && npm test`).

3. Commit the four changed files with the version bump, and push `main`.

4. Take the release notes from the changelog section you just renamed, create an annotated tag that carries them, and push the tag. Run these from the repository root. The first command copies the section's lines, without its heading, into `notes.md`:

   ```sh
   awk -v v="<version>" '$0 == "## " v {found=1; next} found && /^## / {exit} found' cli/CHANGELOG.md > notes.md
   git tag -a --cleanup=whitespace -F notes.md v<version>
   git push origin v<version>
   ```

   `--cleanup=whitespace` keeps the `###` headings in the notes. Git's default cleanup for a tag message removes every line that starts with `#`, so the headings would disappear. Read `notes.md` before you tag, and delete it afterward, because it is not committed.

   Pushing the tag runs both workflows. `.github/workflows/release.yml` creates the GitHub Release with the tag message as the notes and a Full Changelog link to the previous tag. `.github/workflows/publish.yml` builds and tests the tagged commit and stages the package through npm trusted publishing; it listens for the tag push directly because GitHub does not fire release events for releases a workflow created with the default token. Nothing goes live in this step: the version waits in the npm stage queue.

5. Approval is the only step that needs the operator: approve the staged version with 2FA, either on npmjs.com under the package's Staged Packages or with `npm stage approve <stage-id>`. The workflow run summary and `npm stage list` both report the stage id.

A tag with a pre-release suffix, such as `v0.3.0-beta.1`, creates a GitHub pre-release, and `publish.yml` sends it to the `next` dist-tag instead of `latest`.

## After the release

After the publish workflow stages a release, its `record-skill-hashes` job opens a pull request that adds the release's skill hashes to `cli/skill-hashes.json`.
`seams skills check` and `seams skills update` use that history to recognize skill copies installed by an earlier release.
The pull request can appear while the version is still staged, so an open pull request does not mean the release shipped.
Merge the pull request only after the release is confirmed on npm, for example with `npm view @grrrck/seams versions`, and before the next release, because the publish workflow refuses a release whose earlier releases are missing from the history.
Anyone can run that check, and an agent can offer to do it, in the release run or a later one.
The job opens the pull request only when the run staged the release, so a dry run, or a re-run for a version that is already on npm, opens none.
GitHub does not start the check workflow on a pull request that a workflow opened with the default token, so push to the branch or re-run the checks if you want them to run.

If the pull request is missing, record the hashes yourself.
Run this from `cli/` after you fetch the tags, and commit the changed `cli/skill-hashes.json`:

```sh
npm run skills:hashes -- record v<version>
```
