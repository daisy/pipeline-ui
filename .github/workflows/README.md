# CI Workflows

## test-build.yml — Test Build

**Triggers:** push or PR to `develop`

Runs on Ubuntu only (no installer, fast). Type-checks with `tsc --noEmit` and compiles with `yarn build`. Used to catch TypeScript errors and broken builds before merging.

No artifacts produced.

---

## package.yml — Package

**Triggers:**
- Manual dispatch (GitHub Actions UI)
- Push to `develop-engine-snapshot` branch (see engine-snapshot below)

Builds unsigned debug installers on macOS and Windows without signing or notarizing. Debug installers use debug logging and enable experimental feature flags. Uploads `.pkg` and `.exe` as downloadable workflow artifacts. Useful for internal testing or sharing a build without going through a full release.

When triggered by a push to `develop-engine-snapshot`, this workflow also creates or updates the draft prerelease `latest-dev-snapshot` GitHub Release. The release title is `latest development snapshot`. The release description includes `<version>-snapshot-<date>`, `ui <branch>@<hash>, engine <branch>@<hash>`, links to open issues in the current open milestone with the `ready-for-testing` label, and additional issue items in the Pipeline2 project with Status set to `Testing`. Release assets are named `daisy-pipeline-<version>-snapshot-<date>-experimental-<platform>.<ext>`, where `<date>` is UTC `YYYYMMDD`.

Snapshot release notes require `GH_PIPELINE_TOKEN` to read the Pipeline2 organization project. The token must have classic PAT `read:project` scope or fine-grained Organization Projects read access.

The project is set by the repository variable `SNAPSHOT_NOTES_PROJECT_NUMBER` (Settings › Secrets and variables › Actions › Variables), the number in the project's URL `https://github.com/orgs/daisy/projects/<number>`. If the variable is not set, the workflow uses project 18. Change the variable when the project moves; no commit is needed. The project must have a single-select `Status` field with a `Testing` option.

If the snapshot trigger requested a test snapshot, this workflow also creates a duplicate draft prerelease with the same `<version>-snapshot-<date>` title. The tag uses the form `test-snapshot-<date>`, with `-2`, `-3`, and so on appended if that date already has a test snapshot. Release assets use the same `daisy-pipeline-<version>-snapshot-<date>-experimental-<platform>.<ext>` names.

---

## release.yml — Release

**Triggers:** version tag pushes — `1.2.3` or `v1.2.3` (final), and `1.2.3-beta.1` or matching `v...` tags (beta/preview). Can also be run manually with `release_tag` set to an existing tag.

Builds signed, notarized installers on macOS and unsigned installers on Windows and publishes only the installer assets to a **draft** GitHub Release. The release stays as a draft until manually published. The workflow also builds experimental release installers with debug logging and experimental feature flags enabled and uploads them as `daisy-pipeline-<version>-experimental-<platform>.<ext>` assets; macOS experimental release installers go through the same installer signing step. These release experimental builds use version `<version>-experimental` and do not include snapshot build details in the About box.

Mac signing flow:
1. The workflow imports the Developer ID Application cert from `CSC_LINK`
2. `yarn dist-signed:mac` builds and signs the `.app`, then notarizes it
3. `sign-installer-mac.sh` signs the `.pkg` with the Developer ID Installer cert, notarizes it, and uploads the final installer assets to the draft release

Windows builds are currently unsigned (no cert available).

Required secrets: `GH_PIPELINE_TOKEN`, `APPLE_ID`, `APPLE_ID_PASS`, `APPLE_ID_TEAM`, `CSC_LINK`, `CSC_KEY_PASSWORD`, `INSTALLER_CERT_P12`, `INSTALLER_CERT_PASSWORD`, `DEV_ID_INSTALLER`

---

## snapshot.yml — Engine Snapshot

**Triggers:** Manual dispatch with an optional `engine_sha` input field and an optional test snapshot checkbox

Creates or force-updates the `develop-engine-snapshot` branch in this repo. That branch is always: **current `develop` UI code + `develop` engine code or a specific engine commit**. The push to `develop-engine-snapshot` then triggers `package.yml` to produce a downloadable artifact.

Engine SHA resolution:
1. `engine_sha` input if provided
2. HEAD of engine `develop` branch if no SHA is given

The `develop-engine-snapshot` branch is a disposable build branch — it is never merged back into `develop` or `main`.
