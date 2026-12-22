# GoldenEye verification

## Evidence for a specific candidate

The [Mac build](https://github.com/plomado/goldeneye/actions/workflows/macos.yml) records its source revision, run attempt, tools, results and checksum. Only a successful candidate job qualifies. BUILD.txt and NOTES.md describe checks before upload. The linked job summary includes the subsequent download and comparison. A missing, failed, cancelled or skipped result provides no pass.

## Automated coverage and gaps

| Area | What the workflow checks | What remains unverified |
| --- | --- | --- |
| Navigation | Fixture tree, breadcrumbs, search scope, W18 → W31/T32 → W18, Watch, Recents and stale targets. | Actual Skydive recognition, click accuracy and time to verified focus. |
| Rendering | The packaged app’s WebKit fixture checks the eye, 64-point rail, nested columns, selected border, keyboard focus, scrollbar and paging through 240 cards. Some width checks depend on runner screen size. | Real work, scaling across displays, high contrast, VoiceOver and live scrolling performance. |
| Switching | Simulated window and tab routes, duplicate titles, disconnected profiles and stale selection. The native socket relay uses a synthetic peer. | Accessibility grants, real window focus, Chrome registration, linked profiles, tab switching, Watch capture and ChatGPT access on a live browser. |
| Desktop | C geometry tests and mocked shortcut handling. | Multi-display placement, Spaces, full-screen apps, Stage Manager, shortcut registration, conflicts and persistence. |
| Distribution | Apple Silicon build, ad hoc signatures, read-only image checks and artifact round trip. | Developer ID, notarization, Gatekeeper, Intel and other macOS versions. |

The automated `--check-ui` mode skips live desktop enumeration, global shortcut registration and the Chrome listener. It exits on the fixture result, with a 45-second application timeout. See [RELEASING.md](RELEASING.md) for failure handling. These gaps describe future automation work and require no manual acceptance step.

## Historical results

These entries apply only to the versions and environments listed below. They provide no evidence for a new workflow or candidate.

### 0.2.0 build 3 · First hosted Mac build

[Run 1](https://github.com/plomado/goldeneye/actions/runs/51144696957) built source 26e969e on macOS 15.8.3 arm64 with Xcode 16.4. The 52 Node tests and native relay round trip passed. The app passed ad hoc signature verification, and hdiutil verified the disk image. The optional WebKit check was skipped. Live switching was unverified. The app was not notarized. This run predates the mounted-image checks.

### 0.2.0 · Earlier Linux workspace checks

Linux x86-64, Node 24.24.0 and GCC. Run `bash Scripts/test.sh` from the extracted source. The portable suite uses no real user data or live browser profile.

| Check | Result and boundary |
| --- | --- |
| JavaScript syntax and 52 tests | Passed. The raw test output is in Tests/linux-results.txt. |
| Fixture and routing | Eight apps, two profiles, three Chrome windows, 248 tabs. Identical titles, chat excerpts and profile/window/tab lookup, reorder, renaming, denied focus, private windows, navigation, pending URL, missing record, changed revision, moved or closed targets. No writes in the rejected preflight cases. Browser calls were doubles. |
| Chrome worker | Production worker code ran with simulated Native Messaging ports, duplicated IDs in two profile instances, cancellation, replay rejection and disconnects. Additional adapter tests cover changed URLs during selection, invalidation on detach, pending navigation, no redundant tab write, expired requests, restoring a minimized window and a separate read-only verification. No extension was loaded in a browser. |
| Search and keyboard | Synthetic DOM events tested summon from closed and during startup, side-by-side tree retention, F6, filtering while browsing, arrows with typing focus, exact Return routing, selection disappearance, shortcut presets and registration rejection in a mocked bridge. A source comparison checked preset alignment and Space exclusion. Neither the Carbon handler, macOS conflict checks nor saved preferences ran. |
| Rail events | Production JS handlers ran with a minimal in-memory element double. Checks cover one-click branch expansion and restoration with zero focus commands, three columns, breadcrumbs, list position, End and Home over 240 results, Guide text, Watch, duplicate hotkey presses, Recents, unavailable targets, missing access, empty results and treating markup as text. Added independent Active and Selected tests and a W18 → global pottery → W31/T32 → Clear → W18 test with saved scroll position. Scroll range calculations and drag, page, end and return controls were tested with synthetic geometry. |
| Visual design checks | Eight selected CSS color pairs met 4.5 to 1 for normal text in a calculation. A separate test checks 2 px and 4 px solid borders and at least 3 to 1 contrast for each of three edge colors against eight backgrounds. Generated full-desktop concepts were inspected as illustrations. There was no live pixel, font, VoiceOver, screen-agent recognition or actual scrolling test. Event-handler timings are not frame rates. |
| C helpers | GCC compiled the shared channel and relay. The test checked a wrong extension origin, 14 panel geometry cases plus a left display with a negative origin, a pipe message and oversized length refusal. AF_UNIX socket creation returned EPERM in this sandbox. The end-to-end socket relay test was skipped. It remains in the test script and is required on a Mac. |
| Packaging | Source ZIP only. The plist, manifest and workflow were checked as data. The packaging scripts, native binaries, WebKit checks and GitHub workflow were not run in that Linux workspace. |
| Unavailable here | No Swift compiler, Xcode, AppKit, macOS SDK or hdiutil. The local Chromium launcher had no executable, the isolated cloud browser could not reach the preview server and there was no usable local display. No Mac build, DMG, WebKit rendering, registration, permission, live switching, monitor, Space, full-screen, Stage Manager or global-shortcut test has passed here. |

## Regenerate the offline demo

Run `node Scripts/preview.js GoldenEye-Demo.html`. This embeds the local stylesheet and scripts with content hashes in a restrictive page policy. It does not embed the native host or extension and cannot control any real tab.
