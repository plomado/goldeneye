# GoldenEye hosted Mac integration

Initially prepared against [4caace9](https://github.com/plomado/goldeneye/commit/4caace9cf1242e6f2b7bae0011b7aba0b71ba125). Use the job summary and integration artifact from the exact commit under test. Historical results in VERIFY.md do not qualify this harness.

## What a passing result establishes

| Evidence | Code under test | Independent observation |
| --- | --- | --- |
| Candidate bundle | Existing mounted `--check-ui` and separate copied `--demo` processes | Existing WebKit tests use synthetic data. The external observer inspects the copy’s window by PID and bundle path. |
| Live apps | A test executable links the actual Desktop.swift, Links.swift and Channel.c from this checkout. It calls Desktop.scan and Desktop.select. | Two regular AppKit applications each own three windows. They report activation, key and main window indices, minimized state and Space state over private pipes. The probe also checks the OS foreground PID. |
| Chrome for Testing (CfT) | Actual packaged Chrome folder and ChromeLink helper, production Links.select and protocol 2. The test passes a launch-owned CfT process after comparing its bundle path. | A separate DevTools pipe checks page identities, document markers, focus, visibility, browser window IDs and target creation/destruction. A raw tab-strip query via the worker cross-checks tab order and other windows’ selections. It shares the extension API but does not use GoldenEye’s receipts. |
| Full screen and Spaces | Native AppKit window transitions and app switches. Chrome full screen is tested separately. | Fixture enter/exit notifications, OS active-Space change counter, per-window on-Space and occlusion state, process focus. The browser test checks its own window state before and after a tab switch. |
| Screen interaction | Unmodified copied app running its bundled simulated desktop. | Conditional topmost hit checks, synthetic pointer events, window geometry, window-only Vision recognition and the default summon shortcut. |

The executable in the DMG is never patched or re-signed. The test probe is assembled separately under /tmp and is never staged in the DMG. It does not run GoldenEye’s live menu, its live WebKit-to-Swift request path, or its strict single-`com.google.Chrome` resolver. The real browser test accepts its own CfT PID only. It cannot establish that Chrome Stable or the normal user registration path works. The test’s DevTools control channel is private to this disposable browser. GoldenEye and Skydive receive no new API.

## Original adoption procedure (already applied)

The one-time instructions below document the original baseline. Do not reapply the archive over a newer revision. Do not execute the harness on a workstation. Its guards require the GitHub-hosted macOS job, repository plomado/goldeneye and refs/heads/main. Never emulate those variables locally.

1. Start from a clean clone of `plomado/goldeneye` on `main`. The commands below assume the source ZIP is in the parent directory. They fail on a different revision or local edits. If the repository has advanced, reconcile changes to the workflow and release policy before proceeding.
2. Apply only the integration files. The ordinary commit subject is deliberate. A push with a subject starting with `release: ` requests publication in this repository.
3. The single push starts one build. Do not dispatch a second run. No PR, reviewer, manual acceptance or release command is involved.

```bash
set -euo pipefail
test "$(git branch --show-current)" = main
test -z "$(git status --porcelain)"
git fetch origin main
test "$(git rev-parse HEAD)" = 4caace9cf1242e6f2b7bae0011b7aba0b71ba125
test "$(git rev-parse origin/main)" = "$(git rev-parse HEAD)"
stage="$(mktemp -d)"
unzip -q ../GoldenEye-MacIntegration.zip -d "$stage"
src="$stage/GoldenEye-MacIntegration"
cp "$src/.github/workflows/macos.yml" .github/workflows/macos.yml
cp "$src/RELEASING.md" "$src/MAC-INTEGRATION.md" .
cp "$src/Scripts/integration-mac.sh" Scripts/
cp -R "$src/Tests/MacIntegration" Tests/
git add .github/workflows/macos.yml RELEASING.md MAC-INTEGRATION.md \
  Scripts/integration-mac.sh Tests/MacIntegration
git diff --cached --check
git commit -m "Exercise hosted Mac integration using disposable fixtures"
revision="$(git rev-parse HEAD)"
git push origin HEAD:main
```

No code execution on a personal Mac is needed. For an already-adopted revision, `gh workflow run macos.yml --ref main --repo plomado/goldeneye` requests one check-only run instead of a push. Workflow dispatch cannot publish. No new repository settings or secrets are needed.

### Commands on the disposable runner

The checked-in macos.yml controls the job. In order it runs the existing offline suite and DMG build, mounts the image read-only for signature and file checks, runs the mounted WebKit test, detaches it, and runs the new integration step. The step receives GE_RUNNER_ENVIRONMENT directly from GitHub’s runner.environment context.

```bash
bash Scripts/test.sh
bash Scripts/dmg.sh
# Existing workflow runs this while its read-only mount is present
"$mount/GoldenEye.app/Contents/MacOS/GoldenEye" --check-ui
# New step after the previous mount has been detached
bash Scripts/integration-mac.sh all
```

The last command reads build/GoldenEye.dmg. It mounts it read-only, copies the app and extension, compares the helper and executable, verifies the copy's signature and detaches before testing. It compiles the native probe and two synthetic app bundles with Xcode, signs only those fixtures ad hoc, and runs `node Tests/MacIntegration/run.mjs all`. See Scripts/integration-mac.sh for every compiler and mount argument.

For focused future diagnosis on an isolated hosted job, use exactly one mode in a fresh job after the package stage. The acceptance workflow always uses `all`. A focused run cannot satisfy its evidence gate.

```bash
bash Scripts/integration-mac.sh preflight
bash Scripts/integration-mac.sh applications
bash Scripts/integration-mac.sh windows
bash Scripts/integration-mac.sh chrome
bash Scripts/integration-mac.sh fullscreen
bash Scripts/integration-mac.sh spaces
bash Scripts/integration-mac.sh visual
```

These are alternatives. Each creates the same job-local report directory and refuses to reuse it. Preflight also stages the bundle and compiles the probe. It does not start Chrome. The `chrome` mode includes the CfT full-screen case. The `spaces` mode uses a native full-screen Space and never creates a second ordinary desktop.

### Inspect a future run automatically

Use GitHub CLI with Actions read access. After a push, set revision to the exact pushed SHA if using another shell. Run registration can take several seconds.

```bash
repo=plomado/goldeneye
run=""
for attempt in {1..30}; do
  run="$(gh run list --repo "$repo" --workflow macos.yml --commit "$revision" \
    --event push --limit 1 --json databaseId --jq '.[0].databaseId // empty')"
  if test -n "$run"; then break; fi
  sleep 3
done
test -n "$run"
status=0
gh run watch "$run" --repo "$repo" --exit-status || status=$?
gh run view "$run" --repo "$repo" --json conclusion,url,headSha
gh run download "$run" --repo "$repo" --pattern 'GoldenEye-integration-*' \
  --dir "evidence-$run"
test "$status" -eq 0
```

If the job stops before the integration step, there may be no integration artifact. That is missing evidence. Inspect the failing step with `gh run view "$run" --repo "$repo" --log-failed`. Do not convert it into a pass.

## Capabilities and limits

| Requirement | Effects and boundaries |
| --- | --- |
| GitHub-hosted macos-15 on arm64 | Needs a GUI login, Xcode 16 or later and a macOS 14+ SDK. Uses AppKit, ApplicationServices, ScreenCaptureKit, Vision, Apple Clang, Swift 5 language mode, Bash, Node 20+ and jq. Existing workflow needs GitHub CLI and macOS packaging utilities. No dependency installation. |
| Probe Accessibility | Checked without requesting access. If already trusted, exercise duplicate titles, preserved window identities after rename, minimized restoration and closed-window rejection. Otherwise check app-only behavior and mark window focus unsupported. The probe’s trust says nothing about the distributed app’s trust. |
| Input and screen capture | Uses CGPreflightPostEventAccess and CGPreflightScreenCaptureAccess. No grants, TCC edits, approval clicks or simulated typing into unrelated apps. With prior access, the harness can click its own demo, move focus and send Control-Option-Command-G. It captures only the demo window in memory. Only matched allowlisted labels or counts are reported. No image or arbitrary OCR text is uploaded. |
| Browser | Requires the image’s /Applications/Google Chrome for Testing.app. A Node child uses private pipe descriptors 3 and 4, a fresh user data directory, the copied unpacked extension and an ephemeral 127.0.0.1 HTTP server. The profile and NativeMessagingHosts manifest exist only under the test root. No ChromeDriver, npm, browser sign-in, ChatGPT grant, Automation permission, security bypass or normal registration script. Chrome may perform its own background network activity. |
| Desktop | Windows open, minimize, reorder, change focus, enter and exit full screen and may move the VM between Spaces. No changes to Mission Control preferences, display configuration or security settings. No claim for two ordinary desktop Spaces, physical displays, Stage Manager, exclusive presentations, VoiceOver or actual Skydive recognition. |
| Cleanup | Child processes use a short synthetic HOME. Node tracks its own children and stops them on normal exit, errors and handled signals. Shell cleanup removes only the mktemp directory after safe detach. An interrupted job, failed unmount or hard kill can leave files on the disposable VM until GitHub discards it. No personal Mac or profile is used. |

The browser process is started with the following arguments by chrome.mjs. They are shown for inspection, not as a standalone launch command. The Node harness must supply the private pipe endpoints.

```text
/Applications/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing
--user-data-dir=<private-root>/browser
--no-first-run
--no-default-browser-check
--enable-automation
--use-mock-keychain
--load-extension=<private-root>/Chrome
--remote-debugging-pipe
about:blank
```

The test launch requests an isolated mock keychain for CfT only, with no changes to system permissions or saved credentials. The first native snapshot must arrive before the observer attaches to the extension. Fixture setup creates three windows with nine synthetic pages named Dashboard. A startup blank page may also exist. Twenty switches verify both the native result and independent page focus twice, compare tab identities and unrelated selections and check for newly created or destroyed page targets. Other cases exercise reordering, minimization, changes to the URL and parent window, closure and relay disconnect. The observer is attached to the service worker, which can affect its lifetime. No suspended-worker recovery or real profile compatibility claim follows.

## Reporting and release policy

The read-only candidate job emits `summary.md` and `results.json` as a separate `GoldenEye-integration-<run>-<attempt>` Actions artifact with 14-day retention requested. Only synthetic summaries, capability flags, run metadata, versions and timings are retained. Artifact data is potentially public. A successful candidate includes the human-readable results in its build record and notes. The four release asset names and the publish job stay unchanged.

- **PASS** requires the observations stated for that row. Timing samples include the observer and settling interval, so they are not pure switch latency.
- **FAIL** blocks the candidate, including failures in optional cases.
- **UNSUPPORTED** identifies a missing capability. **UNVERIFIED** means there is insufficient evidence. Both block a required case. Optional gaps remain visible.
- Nine named core cases must pass. They cover hosted preflight, app inventory and activation, the AX boundary, extension handshake, browser focus, minimized reorder, stale routes and disconnect. jq checks case names, revision, mode and completion. Compilation failure, missing evidence, timeout or a failed job prevents publication.
- **PARTIAL** means the demonstrated required coverage passed while gaps remain. Out-of-scope rows deliberately keep it partial. The first hosted run may expose platform or harness failures. No earlier build validates this workflow.

For a failing run, fix the cause on main using a non-release subject. Do not grant test permissions automatically or weaken the evidence requirements. The existing release process remains direct-to-main. Only a later, explicitly authorized release commit can request publication.
