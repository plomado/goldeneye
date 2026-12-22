# GoldenEye release checklist

**One main branch. One build per candidate. One person owns the decision to publish.** The release owner can be the developer on a small team. Skydive can prepare evidence. The owner decides whether the evidence is sufficient and authorizes publication.

## 1. Review the change

Use a short branch and the [pull request template](.github/PULL_REQUEST_TEMPLATE.md) to propose changes to `main`. Describe the problem, expected result in the next screenshot, test evidence, permission changes and rollback. A small fix needs no separate issue. Get a second review when a change touches signing, permissions or the release workflow.

For a release, update the marketing version and increment the build number in Info.plist. Use a patch version for a fix, a minor version for a feature and a major version for a breaking change. Keep the extension version separate. Record compatibility if the native messaging protocol changes. Merge the reviewed change.

## 2. Build once

After approval, the owner selects [GoldenEye Mac build](https://github.com/plomado/goldeneye/actions/workflows/macos.yml) → **Run workflow** → **main**. The trigger stays manual. If a tool cannot dispatch it, hand off to an authorized owner on GitHub. Never edit the trigger to start a build. Check for a pending run for the same revision first. Record the run URL in the pull request. A queue delay is a reason to check runner status, never a reason to start a duplicate.

A requested WebKit check must pass before upload. Leave it off when a GUI is unavailable and record it as skipped. The workflow requests 14 days of artifact retention. Download the candidate and extract it into an empty folder. Match the source SHA in BUILD.txt to the approved commit. In the extracted directory, verify the image with `shasum -a 256 -c GoldenEye-*.dmg.sha256`. Keep this exact DMG. If it changes, restart acceptance.

## 3. Check the downloaded app

Use an isolated test Mac, disposable work and approved permissions. Check the exact app copied from the verified DMG. Use demo mode for the fixture rows, then quit and reopen the same copy in live mode. Record the macOS and Chrome versions. Give each row a result of Pass, Fail or Skipped with a reason.

| Check | Required observation |
| --- | --- |
| Launch | The packaged app opens. The eye, 64-point rail, Guide and shortcut work. |
| Navigation | From W18, search pottery. The result says W31/T32. Clear returns to W18. |
| Switching | With duplicate titles in separate profiles, verify the real foreground window and tab. No duplicate tab appears. |
| Recovery | Close or move a watched target. No unrelated target activates. Watch and Recents still work. |
| Desktop | Switch both ways across Spaces and full-screen apps. Check two displays before claiming multi-display support. |

Record the run link, source SHA, DMG checksum, five results and owner decision in the merged PR. Keep private screenshots and real work titles out of GitHub. A failed launch, wrong destination, false confirmation or unexpected data disclosure blocks publication. A skipped check remains unverified. Use [VERIFY.md](VERIFY.md) for expanded coverage when the affected behavior changes.

## 4. Publish or hold

- **Development candidate.** Keep an untested build in Actions. The current workflow creates ad hoc builds for development. It cannot publish a release. Public repository artifacts may be accessible to others.
- **Preview.** After Launch, Navigation, Switching and Recovery pass, an authorized owner may publish a clearly marked GitHub prerelease such as `v0.2.1-rc.1`. Identify signing limitations and any skipped coverage. Keep it off Latest.
- **Stable.** Require a Developer ID signed, notarized package, a clean launch and passing checks for every supported configuration. Complete signing before final acceptance. Any re-signing or repackaging creates a new candidate.

For publication, replace the placeholders in `NOTES.md` and use the completed notes as the release body. In [GitHub Releases](https://github.com/plomado/goldeneye/releases), save a draft with the tag pointing at the **tested SHA**. Check the target even if main has moved. Attach the verified DMG, checksum and BUILD.txt. Review the draft, publish once, then re-download and verify the checksum. Never move a published tag or swap the image under an existing version.

## 5. Recover

If a regression escapes, mark the affected release as withdrawn in the release channel, direct users to the last compatible known-good version and record the incident. If none exists, advise quitting GoldenEye and disabling its optional Chrome link. Revert or fix through a pull request, add a regression test and ship a new version through the same process.
