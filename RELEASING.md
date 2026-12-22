# GoldenEye releases

The [Mac build](https://github.com/plomado/goldeneye/actions/workflows/macos.yml) performs verification automatically. No reviewer, sign-off, hands-on Mac test or results form is required. Starting a build and publishing a release are separate decisions. This workflow can only produce development candidates.

## Prepare a version

Use a short branch and [pull request](.github/PULL_REQUEST_TEMPLATE.md) into `main`. For a release, update the marketing version and increment the build number in Info.plist. Use a patch for a fix, a minor version for a feature and a major version for a breaking change. Version the extension separately and document any native messaging compatibility changes.

## Build once

Start **Actions → GoldenEye Mac build → Run workflow** on **main**. The single on-demand job checks out that dispatch's commit and runs all stages without prompts. No push, PR or tag starts a build. A run on another branch cannot produce a candidate.

| Automated stage | Required result |
| --- | --- |
| Source | Exact commit, valid version and build number, Apple Silicon runner. |
| Offline tests | Syntax checks, nonempty Node suite with zero failures, cancellations, skips or TODOs, C checks and an explicit native relay round trip pass. |
| Package | Build once, sign ad hoc, verify the image and mount it read-only. Check both executables, architectures, signatures, metadata, rail, extension and support files. |
| Fixture UI | Run the mounted executable with `--check-ui`. Require a successful exit and an explicit WebKit layout pass. Missing GUI, timeout or missing evidence fails the job. |
| Transfer | Record SHA-256, upload, download the same run's artifact, enforce the archive digest, compare all files byte for byte and recheck the DMG checksum. |

The Actions summary lists stage outcomes and coverage gaps. The artifact contains the versioned DMG, its checksum, BUILD.txt and NOTES.md. The workflow requests 14 days of retention. Public repository artifacts may be accessible to others. Keep real work, private profiles and signing credentials out of fixtures.

## Interpret the result

- **Success** qualifies that exact package as a development candidate only. The artifact records pre-upload results. The linked Actions run records the final transfer checks.
- **Failure, cancellation or a skipped job** yields no qualified candidate. GitHub may retain an upload that failed a later check. Never promote it. Fix the failure and start a new attempt. Each attempt gets a distinct name.
- **Outside coverage** stays unverified. [VERIFY.md](VERIFY.md) explains the limits of simulations and lists missing live coverage. There is no manual fallback or waiver.

## Distribution and recovery

The workflow has read-only repository access. It creates no tags or GitHub Releases.

- **Preview** is a separate publication decision. Only a successful candidate job qualifies. If explicitly authorized, use a [GitHub prerelease](https://github.com/plomado/goldeneye/releases) such as `v0.2.1-rc.1` at the run’s exact source SHA. Attach that run’s unchanged DMG, checksum and BUILD.txt. Use NOTES.md as the body, including the ad hoc signing warning and coverage limits. Keep previews off Latest. The workflow does not check assets after publication.
- **Stable** is unavailable until the pipeline automates Developer ID signing, notarization, Gatekeeper validation and integration checks for supported live behavior on the final signed package. A different image, including a re-signed one, needs its own run.

For a regression, stop distributing the affected package and point users to the last compatible known-good version. If none exists, quit GoldenEye and disable its optional Chrome link. Revert or fix through a pull request, add a regression test and build a new version. Never replace an existing published image or move its tag.
