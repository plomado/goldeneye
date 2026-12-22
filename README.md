# GoldenEye

A local right-edge switcher for Skydive, a screenshot-driven computer-control assistant. Skydive operates the visible controls and standard keyboard shortcuts. It needs no GoldenEye API. The Swift host reads macOS information, and an optional Chrome link supplies individual tabs.

**Source preview 0.2.0.** The native build has not been compiled or run on a Mac. No DMG or signed release is included. See [verification](VERIFY.md) for executed checks, untested behavior and a Mac acceptance plan.

## Try the synthetic desktop

Open [Rail/index.html](Rail/index.html) in a desktop browser. No server, browser extension or permission is needed. Keep the Rail directory together. For a single-file copy see the last section of VERIFY.md.

1. Select the gold eye at the right edge, then **Chrome**. The full **Studio · W12 → chatgpt.com** branch opens leftward in one click. Look for the two Launch checklist cards.
2. Select **T22** for the beta email. Check the simulated confirmation and Active label. The matching title on **T21** refers to iOS QA. Choose **+ Watch** for either card.
3. Use **Recents** to return, or **Search** for `pottery` in the Personal profile. W18 has 240 tabs to scroll. **Guide** contains the operating instructions and an optional fixture layout check.
4. A web page cannot register global shortcuts. In a focused demo page the three chords are simulated if the browser forwards them. The native app registers them with macOS. In either demo the targets, timestamps, status signals and switches are simulated. Reset demo or reload to start over.

The six images in the separate design archive are generated design explorations with fictional desktops. The images predate the stronger borders, explicit selection labels and scroll indicators. The warm watch layout and numbered command palette are alternative concepts. Their decorative labels, widths, status claims and keys do not define app behavior. The demo is the interaction reference.

## Summon search beside the tree

Press **Control–Option–Command–G** from a work app. On the rail, use **Search** or **/**. The field takes keyboard focus and a separate results column opens to the left of the current branch. Summon again to select the query for replacement. The rail stays 64 points wide. Empty search shows app shortcuts. Type a title, domain, window number, profile or tab ID to search the whole inventory. Exact IDs and titles come first, followed by title prefixes, other title matches and context matches. Skydive should check the target kind and full route above the title before pressing Return.

- **↑ ↓** move the gold selection while keeping the query editable. **Return** switches to that exact result. If it disappeared, choose again. Typing alone never dispatches a switch.
- **F6** and **Shift–F6** move between the field and visible tree columns. Some keyboards need Fn. Arrow through siblings. Return on a parent previews its children. If a branch changes, the search stays in place. **Esc** or **Clear** closes results and restores the browsing position. On a narrow display the closest columns take precedence. Below 630 usable points (744 expanded), the app rail remains and Clear returns to the full reading column.
- **Guide → Summon search** and **menu bar eye → Summon shortcut** offer G, J, K or F with Control, Option and Command. Space is excluded, including Command–Space and Option–Command–Space. The Mac code checks enabled system shortcuts with CopySymbolicHotKeys before registration and again on summon. If unavailable, use the Search button and pick another key. A rejected change leaves the prior registration in place. Only a successful change saves the letter to GoldenEye's own preferences. macOS settings are never edited. The offline page changes its own session only and cannot test OS conflicts or persistence.

## Build on a Mac

Target macOS 14 Sonoma or later, on Apple silicon or Intel. Use Xcode 16 or later with the macOS SDK, Apple Clang, Swift in Swift 5 mode and command-line tools selected. The script builds the local machine architecture. There are no downloaded packages. Node 20+ is needed only for offline tests and regenerating the single-file demo.

From the extracted GoldenEye directory, run the following in Terminal.

```bash
bash Scripts/build.sh
open build/GoldenEye.app --args --demo
```

Quit GoldenEye from its menu bar eye before changing modes. To start live mode, run `open build/GoldenEye.app`. The app launches as a menu bar utility with a **52 × 56 point eye** halfway down the right edge. It does not install itself. The menu can show, collapse, hide, move to a chosen display, reopen or quit the utility. A shortcut can reopen a hidden rail.

To build the DMG, run `bash Scripts/dmg.sh`. This rebuilds the app, ad hoc signs the helper and app, verifies their signatures and stages the Chrome folder, registration script and documentation. It then runs `hdiutil create` and `hdiutil verify` for `build/GoldenEye.dmg`. A successful image check tests the container only. The app is intended for local development. There is no Developer ID signing or notarization. Distribution requires a separate signing and notarization workflow. Rebuilding or moving an ad hoc signed app may require regranting access.

## Optional cloud build

The manual workflow in `.github/workflows/macos.yml` builds a development DMG. See the [Actions history](https://github.com/plomado/goldeneye/actions/workflows/macos.yml) for build status. For a hosted build with your authorization, put the **contents** of the extracted GoldenEye folder, including the hidden .github folder, at the root of a GitHub repository on its default branch. Open **Actions → GoldenEye Mac build → Run workflow**. The macos-15 job uses preinstalled tools, checks the portable suite including the socket round trip, builds and ad hoc signs the app, and verifies the DMG container. The artifact contains the development image and its SHA-256 file. Download and extract it, then run `shasum -a 256 -c GoldenEye.dmg.sha256` in that folder. Check the log for the actual runner CPU. There is no cross-compilation or notarization.

The optional UI checkbox launches only the synthetic fixture check after artifact upload. It can fail on runners without a usable GUI. A successful artifact upload alone says nothing about the UI or live switching. The job never registers a Chrome host, installs the app or requests window access. Running the workflow sends the repository and build artifacts to GitHub. The initial verification record covers offline source preparation only.

## Permissions and coverage

Individual tabs require the bundled Chrome extension **1.1.0** and matching local native helper. Reload the unpacked extension in each linked profile when upgrading. This host expects protocol 2. macOS Automation and Apple Events are not used. The standalone demo runs with synthetic data and has no connection to Chrome.

| Chrome manifest permission | Use |
| --- | --- |
| `tabs` | Read titles and tab URLs for identity, metadata and selection checks. |
| `nativeMessaging` | Exchange messages with the registered local helper. |
| `storage` | Keep the profile alias and random profile identifier in Chrome local storage. |
| `alarms` | Retry the local connection if the worker disconnects. |
| `scripting` | Run the optional ChatGPT reader. This alone does not grant site access. |
| Optional `https://chatgpt.com/*` | Enable the bounded latest-user excerpt and visible Stop signal. Off by default. |


| Capability | Setup | Limit |
| --- | --- | --- |
| List and switch apps | NSWorkspace and NSRunningApplication. No AX permission for basic enumeration. | Regular GUI applications only. No background services. Activation can be refused. |
| Window titles, focus, edited or minimized hints and raising | **Access & data → Request Accessibility**, then allow the specific local build in **System Settings → Privacy & Security → Accessibility**. Refresh after granting. | Accessibility is powerful. Grant only to a build you trust. Apps can omit windows, reject AX actions or return no title. No document-body or terminal-output scraping. |
| Browser tabs and tab switching | Google Chrome stable 120+ on Mac, Manifest V3 extension and per-user Native Messaging registration below. | Target version, not a tested compatibility claim. Normal and popup windows of linked profiles. Incognito tabs excluded. No Safari, Firefox, Arc, Edge, Brave or Chromium tab adapter in this version. Their regular app and AX windows can appear. |
| Optional ChatGPT hints | Click the GoldenEye extension in each desired Chrome profile and select **Allow ChatGPT excerpts**. Grant site access only if acceptable. | Off by default. Limited to loaded HTTPS chatgpt.com tabs, up to the first 32 eligible per scan. DOM changes, restricted tabs and timeouts can prevent extraction. |
| Global shortcuts | Carbon registers physical US key positions W, R and the chosen summon letter. | No general keyboard listener. Conflicts, different layouts, Secure Input and system UI can affect delivery. The guide reports failed registrations. |

No Screen Recording, Automation/Apple Events, DevTools, remote debugging flag, API key or model service is needed. Skydive's own screen control is separate from GoldenEye.

### Connect Chrome deliberately

1. Build the app and keep its path stable. From the source directory run `bash Scripts/register-chrome.sh "$PWD/build/GoldenEye.app"`. For a copied app, supply the actual permanent app path. Avoid registering a mounted DMG path. This creates only the per-user Chrome manifest at `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/local.goldeneye.link.json`. It refuses to overwrite an existing registration.
2. In a test Chrome profile, open `chrome://extensions`, enable Developer mode and select **Load unpacked**. Choose the extracted **Chrome** folder. Check its ID against `Scripts/extension-id`. Repeat in each profile to expose. Organization-managed browsers can prohibit this.
3. Open the extension popup and save a short distinct alias, e.g. Studio. GoldenEye also shows a short randomly generated profile code. Open the rail, select Chrome and refresh. If the link is missing, check the app path, extension ID, host permissions, and Chrome's extension error list. Reload the extension after changing the registration.
4. Use the popup to disable excerpts. Remove the extension from each profile to disconnect it. To undo registration, run `bash Scripts/register-chrome.sh --remove`. To revoke window access, remove the corresponding build from Accessibility.

When a profile is connected, the Chrome subtree is built from connected profiles only. This avoids unreliable title-based joins with AX windows. A disconnected profile may have no cards while another is linked. Without any profile link, Chrome falls back to ordinary AX windows. AX can then reveal titles including a private window's title. It cannot supply the private tab list. Multiple independent Chrome application processes disable the integrated Chrome tree to avoid guessing their relationship.

## Skydive controls

| Action | Input and expected result |
| --- | --- |
| Capture the work in front | **Control–Option–Command–W**. Add the current linked tab, otherwise a verified AX window or the app. Check the explicit type and identifier in Watch. Repeat is add-only. This shows Watch without requesting keyboard focus. If a new target is unavailable or changes during capture, refresh and retry. |
| Return | **Recents** or **Control–Option–Command–R**. All distinct successful GoldenEye switches and current-work captures in this session, newest first. A repeated target moves to the top. Used time is separate from the last metadata check. Clear Recents forgets the list. It is not a log of all desktop activity. |
| Find | **Search** or the configured summon chord (default **Control–Option–Command–G**). Search across all apps by words, profile, W number, T number, title, excerpt or hostname. Search results, Watch and Recents show the destination path. Clear restores the prior branch and position. The slash key opens search in the rail. |
| Explore | Click an app once for a full branch preview. The last valid branch is preferred, then a focused or selected branch, then the first available. Changing a sibling updates the deeper columns immediately. Preview never switches work. Multi-site windows group automatically by hostname. Single-site windows skip that extra click. Choose an ancestor column or a breadcrumb to change branches. A 4 px gold frame and Selected label mark the path or selection. Active is separate and reflects observed focus. Other cards have a continuous 2 px border. |
| Switch | Use **Switch** on a parent, or click a leaf, search result, Watch or Recents card. A parent inside Search or Watch can also be explored separately. Verify the identifier in the next frame before typing. |
| Navigate | Up and Down select cards without switching. A persistent scrollbar and range appear on overflow. More below advances one page with overlap. The range includes partially visible cards. At the bottom, Back to top returns to the first card. Return clicks the focused control. Right explores, Left returns to a parent, Home and End move to list extremes. Escape clears, backs out or collapses. Tab walks individual controls. |
| Manage space | Diagonal arrows widen the reading column. Minus returns to the 64-point rail. Click its eye for the edge handle. Use the menu bar eye to hide completely. No slide animations. |

A work label and focus are different. **Active** indicates observed foreground focus. **Unknown** means there is no usable work signal. **Working** uses a visible enabled ChatGPT Stop control when opted in. The control is an indication, not proof of progress, and may disappear between refreshes. **Needs you** and **Done** are fixture states only. No completed state is inferred from an absent Stop button, a title, a loaded page or a selected tab. If no excerpt is available, use profile, hostname, path hint, conversation suffix and target IDs. A missing excerpt can mean permission was withheld or the page supplied too little data.

## Implementation and data boundaries

- **Sources/main.swift, Keys.c, Frame.h** own the edge-anchored nonactivating NSPanel, menu, registered hotkeys and display geometry. **Rail/** is an offline HTML/CSS/JS control view inside a nonpersistent WKWebView. Navigation is restricted to the bundled index. It displays text and local icons, never the destination webpage. Treat titles and page excerpts as untrusted data.
- **Desktop.swift** keeps short-lived NSRunningApplication and AXUIElement references. An action queue separate from inventory scanning checks ownership and window membership, restores the chosen minimized window, requests activation and AX focus, then checks foreground app and repeated focused-window equality. PID and title alone are insufficient. An app-level switch verifies the process, not a specific window. Native focus and browser focus can change at any time.
- **Chrome/link.js, worker.js, Sources/Links.swift, Channel.c** implement per-connection profile routing. The extension checks the tab ID, current window, URL revision and pending navigation before selecting the existing tab. It restores a minimized window if necessary and requests focus. Swift waits for the known Chrome process in front, then asks the same connected profile for a read-only recheck of the selected tab, window and revision. The final reply must match the request and Chrome must still be in front. A timeout, disconnect or identity change prevents a verified receipt. There is no create, navigate, close, move or reload command. Activating a discarded tab can cause Chrome itself to reload it. Race conditions between checks and actions can leave a partial switch. Failure is reported, never retried by title.
- Chrome sees raw URLs under its tabs permission. The extension keeps them in volatile memory for identity checks. It sends a title, hostname, a short path hint or conversation suffix, IDs and state. Query strings, fragments, credentials and local file paths are omitted from the URL hint. Titles and path segments can still be sensitive. Opting into ChatGPT also reads at most 220 characters of the latest user message per eligible page into the extension, forwards up to 140 normalized characters and reports the Stop signal. No response bodies, cookies or remote requests are needed.
- The native host uses Chrome Native Messaging framing and a same-user Unix socket in a private `~/Library/Caches/GoldenEyeIPC` directory. It has no HTTP or TCP listener. The per-user registration allows the packaged extension ID. Other programs already running as the same user are inside this trust boundary. The directory and lock/socket names may remain after quitting. Very long home directories may exceed the Unix socket path length. Snapshots over 4 MiB per profile are rejected.
- GoldenEye stores the chosen shortcut letter in its own preferences. Only the profile alias and generated code are saved in extension storage. The rail holds snapshots, Watch and Recents in process memory. They reset on quit or web-content process restart. Closed entries retain identifying text until removed, cleared or quit. Navigation, moving between windows and reconnecting a profile invalidate prior tab identities. A same-URL title change retains identity. The extension helper may wait for the app while Chrome is running. No remote summarization, analytics or background activity recorder. Screen-sharing and screenshot agents can see the displayed text.
- Browser events are coalesced at about 250 ms. App activation and Space changes also request a scan, with a six-second periodic refresh in live mode, even when hidden. Unchanged snapshots preserve the buttons and scroll position. Refresh requests new data asynchronously. Check the row timestamp. Nonresponsive apps, changes to displays or system policies can delay or prevent confirmation.

## Displays, Spaces and full screen

One rail follows one selected display. It uses the visible frame, so a menu bar or a right-hand Dock can inset the usable edge. At 1440 points the 64-point rail takes 4.4% of the width. The first reading column adds 316 points, or 430 expanded. Each retained ancestor adds 250 points. When space runs out older columns drop away, keeping the nearest ancestors and breadcrumbs. The overlay covers other content and does not reserve desktop space.

The floating panel requests all Spaces, full-screen auxiliary behavior and eligibility to join other applications. It repositions on screen and Space changes, with a fallback if the chosen display disappears. Apple only promises eligibility for some full-screen spaces. Stage Manager, Mission Control, separate display Spaces, system overlays, secure UI, exclusive full screen and activation policy can affect visibility and switching. There is no private Space manipulation. Verify on hardware using [VERIFY.md](VERIFY.md).

Reference documentation for the implementation includes [Apple window collection behavior](https://developer.apple.com/documentation/appkit/nswindow/collectionbehavior-swift.struct/canjoinallapplications), [all Spaces](https://developer.apple.com/documentation/appkit/nswindow/collectionbehavior-swift.struct/canjoinallspaces), [AX focus](https://developer.apple.com/documentation/applicationservices/kaxfocusedwindowattribute), [AX raise](https://developer.apple.com/documentation/applicationservices/kaxraiseaction), [Chrome tabs](https://developer.chrome.com/docs/extensions/reference/api/tabs), [Chrome windows](https://developer.chrome.com/docs/extensions/reference/api/windows) and [Native Messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging).

## Later direction

Consider an opt-in background companion for a declared Skydive session. It could show the change in open tab count, repeated domains and a recent burst of new tabs, with a review action. Browser events alone cannot establish who opened a tab. Keep attribution uncertain unless there is an explicit signal. Start with local counts, short retention, clear pause and delete controls and no automatic tab closure. This feature is intentionally deferred.
