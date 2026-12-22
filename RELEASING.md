# GoldenEye releases

The [Mac build](https://github.com/plomado/goldeneye/actions/workflows/macos.yml) performs verification automatically. No reviewer, sign-off, hands-on Mac test or results form is required. A push to `main` starts checks. The final commit message controls whether the workflow also publishes a preview.

## Prepare a version

Push directly to `main`. Pull requests are optional. For a release, update the marketing version and increment the build number in Info.plist. Use a patch for a fix, a minor version for a feature and a major version for a breaking change. Version the extension separately and document any native messaging compatibility changes.

## Build once

The Mac job checks out the exact push SHA. For a public preview, start the tip commit subject with `release: ` followed by a short, public description. The subject goes into the notes. Ordinary pushes and **Run workflow** on main check the package without publishing. Tags and pull requests do not start this workflow. Avoid CI skip markers on release commits.

| Automated stage | Required result |
| --- | --- |
| Source | Exact commit, valid version and build number, Apple Silicon runner. |
| Offline tests | Syntax checks, nonempty Node suite with zero failures, cancellations, skips or TODOs, C checks and an explicit native relay round trip pass. |
| Package | Build once, sign ad hoc, verify the image and mount it read-only. Check both executables, architectures, signatures, metadata, rail, extension and support files. |
| Fixture UI | Run the mounted executable with `--check-ui`. Require a successful exit and an explicit WebKit layout pass. Missing GUI, timeout or missing evidence fails the job. |
| Hosted Mac integration | Run [the separate probe](MAC-INTEGRATION.md). All nine required cases must pass and any observed failure blocks delivery. The summary distinguishes unsupported or unverified capabilities from demonstrated behavior. |
| Transfer | Record SHA-256, upload, download the same run's artifact, enforce the archive digest, compare all files byte for byte and recheck the DMG checksum. |

The Actions summary lists stage outcomes and coverage gaps. The artifact contains the versioned DMG, its checksum, BUILD.txt and NOTES.md. The workflow requests 14 days of retention. Public repository artifacts may be accessible to others. Keep real work, private profiles and signing credentials out of fixtures.

## Interpret the result

- **Success** qualifies that exact package as a development candidate only. The artifact records pre-upload results. The linked Actions run records the final transfer checks.
- **Failure, cancellation or a skipped job** yields no qualified candidate. GitHub may retain an upload that failed a later check. Never promote it. Fix the failure and start a new attempt. Each attempt gets a distinct name.
- **Outside coverage** stays unverified. [VERIFY.md](VERIFY.md) describes the baseline suite. The [integration report](MAC-INTEGRATION.md) extends that evidence only for the tested processes, revision and runner. There is no manual fallback or waiver.

## Distribution and recovery

The Mac job has read-only repository access. A separate GitHub-hosted Linux job gets contents write access only for preview pushes after a successful candidate. It never checks out source or runs the downloaded app.

- **Preview** uses a unique `vVERSION-rc.RUN.ATTEMPT` tag at the tested SHA. The job validates the package hash and build record, stages the DMG, checksum and both reports on a draft, downloads and compares all four files, then publishes a prerelease off Latest. It checks the main SHA before staging and publication, verifies the published tag and compares downloads again. An older run is blocked if main has moved. A failed comparison before publication can leave a draft. A failure after publication can leave a public prerelease. Never reuse these tags or claim a successful delivery for a failed run.
- **Stable** is unavailable until the pipeline automates Developer ID signing, notarization, Gatekeeper validation and integration checks for supported live behavior on the final signed package. A different image, including a re-signed one, needs its own run.

For a regression, stop distributing the affected package and point users to the last compatible known-good version. If none exists, quit GoldenEye and disable its optional Chrome link. Revert or fix on `main`, add a regression test and build a new version. Never replace an existing published image or move its tag.
