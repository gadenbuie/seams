# Releasing the CLI

Cutting a release of `@grrrck/seams` has five steps: bump the version, check, commit, tag, and approve. `.github/workflows/release.yml` and `.github/workflows/publish.yml` do the rest.

1. Bump the version in `cli/package.json`, run `npm run docs:cli` to refresh the version in `docs/cli.md`, and run `npm install` at the repository root so `package-lock.json` moves with it.

2. Run `make check` (or at least `npm run build && npm test`).

3. Commit the three changed files with the version bump, and push `main`.

4. Write the release notes in a file, create an annotated tag that carries them, and push the tag. Run these from the repository root so the tag message picks up the notes file:

   ```sh
   git tag -a -F notes.md v<version>
   git push origin v<version>
   ```

   Pushing the tag runs both workflows. `.github/workflows/release.yml` creates the GitHub Release with the tag message as the notes and a Full Changelog link to the previous tag. `.github/workflows/publish.yml` builds and tests the tagged commit and stages the package through npm trusted publishing; it listens for the tag push directly because GitHub does not fire release events for releases a workflow created with the default token. Nothing goes live in this step: the version waits in the npm stage queue.

5. Approval is the only step that needs the operator: approve the staged version with 2FA, either on npmjs.com under the package's Staged Packages or with `npm stage approve <stage-id>`. The workflow run summary and `npm stage list` both report the stage id.

A tag with a pre-release suffix, such as `v0.3.0-beta.1`, creates a GitHub pre-release, and `publish.yml` sends it to the `next` dist-tag instead of `latest`.
