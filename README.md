# Out of the Box

I draw a platform game. Pip playtests it. On one drawing, he asked me to restore a photo in Box so he could use the same pencil twice. I added a single line. This time he jumped across and left the photo alone.

[Play now](https://samicodesit.github.io/pip-out-of-the-box/) · [Watch 45 seconds](https://samicodesit.github.io/pip-out-of-the-box/#film) · [Box files](https://samicodesit.github.io/pip-out-of-the-box/Box.html) · [16 first attempts](https://samicodesit.github.io/pip-out-of-the-box/drawings.html)

## Restore a pencil in Box

Choose **[Try live Box](https://pip--ootb-spike-26dec--default--sami-299.sprites.app/)**, then **Let Pip try**. Pip uses a ruler for the first gap. When the pencil falls short of the next one, choose **Restore photo** or **Skip**. The guest service on Fly creates a fresh sample in a dedicated Box account. You never need to sign in or upload anything.

Live runs are limited to 20 starts in total, subject to the Sprite's free credit. If the service is unavailable, choose **Watch replay** on the [game page](https://samicodesit.github.io/pip-out-of-the-box/). You can inspect the [four versions and both downloads](ink/proof/guest/public.json) from a public browser run or read [how guest sessions work](ink/LIVE.md).

## Try a different route in practice

Open [the game](https://samicodesit.github.io/pip-out-of-the-box/) in your browser. You can also download [the original HTML from Box](index.html) and play offline. No sign-in required.

1. Choose **Let Pip try**. The first gap uses up the ruler. At the second gap, approve **Restore photo**. A pencil stays in the world while the original returns to the photo. Pip can now tape two pencils together. You can also decline.
2. Choose **Edit drawing**. Draw a short horizontal ledge in the middle of the second gap, level with the banks. Try again. Pip searches the changed drawing from scratch.
3. Compare the dashed red route with the solid green route. The game remembers the previous solved draft in this tab, including the run in the saved file. It compares only the same base drawing, tools, start and goal. The move count includes file decisions and excludes your click. Open **Notebook** to see Pip's tests.
4. Choose **Examples** and then **The chasm**. If Pip gets stuck, he tests one new ledge at a time in a copy. Accept the red line to watch a new attempt. **Edit original** returns to your ink.

**Watch replay** replays recorded decisions and trajectories. **Let Pip try** runs the planner again. Practice uses temporary file history and never contacts Box. Start with the pen or a built-in drawing. Uncropped camera photos are unreliable.

## What changed when I drew one line

| Run on the private Sprite | Pip's decisions | Same pencil photo | Saved game and postcard |
| --- | ---: | --- | --- |
| [First drawing](ink/proof/one-line/first.json) | 10 | Original, cutout, original restored, cutout again | [Game](index.html) · [PDF](ink/proof/one-line/first.pdf) |
| [One added ledge](ink/proof/one-line/changed.json) | 6 | Original untouched | [Game](ink/proof/one-line/changed.html) · [PDF](ink/proof/one-line/changed.pdf) |

Each run started in a fresh folder with the same pencil image. In each folder, all versions belonged to one file. A clean Chromium session used the private Sprite proxy with external browser requests blocked. No player signed into Box. The auditor downloaded the file revisions and both saved outputs from Box. During the final take the recorder stalled after showing the second result. We retrieved that game's HTML and PDF through a separate read-only Box check. The [regression test](ink/one-line.test.mjs) verifies hashes, the single 494-pixel change, the actions and every frame.

The captioned film combines two takes of the same Sprite experiment. The enlarged photo and version strip are simultaneous crops of the in-game Box history. The last shot downloads the first drawing's game from the [offline inspection page](demo/Box.html) and opens it. The page checks the saved HTML, PDFs and every photo revision against the embedded Sprite audit using SHA-256. It is our own viewer. It does not contact Box or independently certify the origin of the records. The film cuts waits, changes speed and briefly rewinds before the edit. The blind drawings and suggested ledge shots are local practice. A separate agent drew [High step](ink/proof/first-look/drawing.png) with a requested range for the rise and gap to stress the eraser. Pip solved the first render in [six moves](ink/proof/one-line/first-look.json). [The chasm](ink/proof/one-line/ledge.json) required a player-approved edit. Neither example counts toward the 16-drawing test.

## Three drawings from a new player

An independent AI agent saw only the opening screen. It chose three additions to the starter course and committed all three sets of [pointer coordinates](ink/proof/cold/strokes.json) before playing. We recorded one first attempt each. No retries, extra coaching or approvals. These are digital edits to the starter level. The player kept the platforms in place.

| Uncut recording | First result | Checked again from the same strokes |
| --- | --- | --- |
| [Two arches](ink/proof/cold/1-arches.webm) | Pip followed both curves in one walk. | [Route](ink/proof/cold/arches-reproduced.json) |
| [Five stones](ink/proof/cold/2-steps.webm) | Four jumps and a walk. He only used two of the five stones. | [Route](ink/proof/cold/steps-reproduced.json) |
| [Cat](ink/proof/cold/3-cat.webm) | Pip stayed at the start. He found no route in 120 new physics tests. | [Search log](ink/proof/cold/cat-reproduced.json) |

The film includes all three first attempts, shortened. A filename error after the first capture was corrected before the second. The first run was preserved. The hosted version now reports the test count and opens the failed previews inside Notebook. The planner, search budget and inputs are unchanged. The downloadable Box original retains the earlier message. The search limit means a failure cannot establish that the course is impossible.

Run `python ink/qa-cold.py` to replay the pointer inputs on the built site. The three JSON logs above come from a subsequent reproduction. The raw recordings and input event logs preserve the first attempts.

## Results on unfamiliar drawings

A separate coding agent authored 16 original digital marker drawings. We specified categories and rough dimensions to exercise different materials. They are a targeted test set. They do not measure performance on random phone photos. The generator was committed before rendering. We received only the manifest fingerprint, then froze both engines and the scoring program before opening any drawings. Each game got one attempt, with a simulated yes if it asked for a restore.

| Drawing | Pencil only | With the kit | With one approved edit |
| --- | --- | --- | --- |
| 01 to 04, 15, 16 | Crossed | Jumped without tools | |
| 05, 06 | Restored the pencil | Taped pencil to ruler | |
| 07 | Restored the pencil | Used ruler | |
| 08 | Stopped | Used ruler | |
| 09 | Used a pencil | Climbed eraser | |
| 10 | Stopped | Climbed eraser | |
| 11, 12 | Stopped | Taped pencil to ruler | |
| 13 | Stopped | Stopped | Added 44 px of ink and jumped |
| 14 | Stopped | Stopped | Added 32 px of ink, built a bridge and jumped |

The original cleared 10 of 16. Studio cleared 14 of 16 without editing. The two approved edits count separately. None of the 16 kit runs needed a restore. Twin Canyons is a separate demonstration of what happens when the ruler is already in use.

Open the [comparison](demo/field-test.html) and select any thumbnail. The check mark means the kit crossed the original. A plus means Pip needed an extra ledge. Switch between the recorded attempts, or choose **Try this drawing** to run Scout yourself on the original pixels. Browser image resizing can change a few pixels. The recorded test used the Node scanner.

[First results](ink/proof/studio/results.json) · [Frozen source hashes](ink/proof/studio/freeze.json) · [Input manifest](ink/proof/studio/inputs/manifest.json)

## Earlier Studio verification

The [earlier film](demo/Studio.mp4) and [original Studio download](demo/Twin%20Canyons.html) predate the comparison feature. Fresh Chromium and mobile WebKit sessions used a private loopback proxy. All external browser requests were blocked. No player signed into Box. A first desktop launch failed before a game was saved while the connector was refreshing. After two successful read checks, the next desktop run finished in 29.39 seconds and mobile finished in 29.56 seconds. A read-only readiness check with limited retries was added before the mobile run. Writes are never retried by this check.

Both completed runs produced four versions of one photo, a [postcard](demo/thanks_for_the_pencils.pdf) and a playable HTML file with identical bytes across the two devices. The audit downloaded each revision, checked the original and cutout bytes, confirmed the folder and compared the two saved outputs. See [desktop](demo/twin-desktop.json) and [mobile](demo/twin-mobile.json). That private server is stopped. The limited guest service runs separately.

## What lives on the Sprite

The Sprite runs the drawing scanner, Scout, Matter.js, the session database and the file tools. A Fly Box connector handles authorization. The player uses a session cookie and never signs into Box. No connector URL, account token, folder ID or session key goes into the portable file.

A new run creates a dedicated folder and uploads a bundled pencil photo. Extracting a pencil writes the cutout as a new version of that same Box file. When the planner requests history, the server checks the available versions. A player can approve or decline. After approval, the server retrieves the original bytes from Box history and conditionally uploads them to the same file with If-Match. The original becomes v3. A second extraction creates v4. The connector does not need a native promotion endpoint.

Pip saves `thanks_for_the_pencils.pdf` and `Play Pip.html` in the same folder and downloads both to verify the bytes before offering them. The HTML embeds the normalized ink drawing, recorded route, planner, browser scanner, artwork and physics engine. Replaying a recording never writes to Box. Editing the course starts a new local simulation.

## How Pip decides

Two small logistic models trained on 4,800 simulated moves rank jumps and bridge placements. Scout searches over geometry, inventory, file state and possible consent. A hypothetical restore cannot edit a file. Each committed physical move must pass Matter.js. Pip replans after each move or human decision. Each game is capped at 18 decisions. [Training, evaluation and limitations](ink/scout-notes.md).

The agent knows what the tools do. Its six physical actions are walk, jump, extract, place, tape and push. The history tools list revisions and ask for approval. Artwork, available tools and pencil dimensions are supplied. The agent chooses the route. It does not learn new tools or identify arbitrary objects.

The optional kit contains one rigid 164 px ruler and one 40 by 32 px eraser, separate from the photo. The materials are supplied by the game. The pencil comes from a measured outline of the bundled photo. Pip can also walk or jump without touching any supplies.

A proposed edit is a single 8 px red stroke up to 128 px long. The search tries at most six candidates with a two-second budget checked between decisions. One decision can run over the budget. It scans the exact candidate pixels again. The old terrain, start and flag must survive, and Scout must land on the new ledge and reach the flag. Accepting it starts a fresh game with independent restore permission. Live Box runs keep the original ink.

## Run locally

Use Node.js 24.15 or newer and npm. From the repository root run

```sh
npm ci
npm run build
node ink/site.mjs
npm test
npm start
```

Open the loopback address printed on startup. Practice uses local files in `.state`. Opening `ink/dist/Play Pip.html` runs the browser version with no server. Browser resizing can differ slightly from the server on photos. To regenerate the model weights, use `node ink/scout-training.mjs` and rebuild.

For a strict reproduction, use Node 24.15.0 and run `node ink/verify-field.mjs`. It checks the hashes, runs a separate copy of the experiment, compares commands and every physics frame, and removes its temporary files. Browser checks use Python Playwright, Chromium and WebKit. Run `python ink/qa-release.py`, `python ink/qa-studio.py`, `python ink/qa-compare.py` and `python ink/qa-receipt.py`.

The published site is the static docs folder. Rebuild it with `node ink/site.mjs` after the main build. This adds the film and links to the two offline evidence viewers. Use `python ink/qa-site.py` to check the film and restored crossing locally. The original index.html is an audited input to the build.

An optional pencil-only alternative uses the multimodal Qwen3.5 9B model running in local Ollama. Set `INK_PLANNER=sight` before starting the server. It takes an annotated image and numeric geometry, proposes tests, and chooses a move after seeing results. The recorded Sprite run uses Scout and has no inference service dependency.

## Reproduce the private Box demo

Use a dedicated test Box account. The [Fly connector](https://fly.io/sprites/ecosystem/#box) has account-wide read and write access. Authorize only your test Sprite and keep its URL private. Do not commit the connector address or put it in a browser.

1. Copy the project onto the authorized Sprite. Install and build with the commands above.
2. On the Sprite set `INK_KIT=1` for the extra materials. Set `BOX_GATEWAY` to the connector gateway base URL without a trailing slash. Set `BOX_SPIKE_ACCOUNT=dedicated-test`, `INK_LIMIT=2` and `PORT=7836`. Run `npm start`.
3. From an authenticated development machine use a private Fly Sprite port proxy for 7836. Open the forwarded loopback URL. Verify **Box** appears in the header before starting.
4. Select Twin Canyons and approve the restore. Set the same absolute `INK_STATE` path on both the server and audit. With the same server environment, `node ink/audit.mjs` reads back all four versions and the postcard. It expects a completed two-pencil crossing. After adding a small central ledge and finishing with the pencil untouched, run `node ink/audit.mjs --unchanged` to check the second crossing.
5. The local database retains the latest game per session and enforces the start budget across restarts. A page reload offers to resume a pending crossing. Use a fresh private browser for each player. Every Box run creates real files. Stop the proxy and server when finished.

Keep this editor private. Only the separate guest server accepts public requests, and it always uses the bundled course and sample photo. Only use test drawings you are happy to store in the connected account. Successful courses are embedded in both saved files. A player can approve the in-game restore without Box credentials. There is no external webhook listener in this build.

## Earlier testing and limitations

[Original canyon demo](demo/Pip.mp4) · [Original game](demo/index.html) · [Earlier comparison](demo/attempts.html)

Both Scout and Qwen crossed 9 of 10 digital drawings authored by an independent coding agent on the first attempt. All three intended bridge courses used local version history with simulated approval. Drawing 04 defeated both. The paired test used the same scanner and game physics. It measures those ten drawings only. The replay preserves the first attempts.

After recording the benchmark, we found the controller was running off the middle slope before the second jump. The release slows down when the ink descends sharply. It crossed the [same downhill drawing](ink/proof/downhill.png) in a regression test. Across 70 previously seen courses Scout went from 62 to 63 completions, with no lost solves. This is a development check after tuning.

![All ten routes with the failed fourth course retained](ink/proof/scout-routes.png)

Five unedited phone photos of annotated game-design pages all failed before the planner. Three had too many ledges and two placed a start or flag too close to the top. All five triggered a crop warning. The camera tool is experimental. Use a single horizontal course on light paper, check the crop and confirm the start and finish. Digital ink is the recommended input. See [the input hashes and origins](ink/proof/phone-five/inputs.json).

For the earlier release, desktop Chromium and mobile WebKit emulation completed separate real Box runs in private browser contexts. The release checks took 26.28 seconds and 28.41 seconds from start to the result screen. The short video uses the earlier footage of the same canyon before the downhill improvement. The demo video removes waiting time and shows the second run in the offline file. [Desktop audit](demo/desktop.json) and [mobile audit](demo/mobile.json) contain checksums and action traces. The [mobile drawing](demo/ledges.html) is also playable offline. The mobile run used a previously tested digital drawing with a bridge and a second gap. Browser checks in `ink/qa-release.py` require Python Playwright, Chromium and WebKit.

## Credits

Pip and the paper landscape were made for this game. The pencil photograph is [Unsharpened Pencil by CookieAreTheBest](https://commons.wikimedia.org/wiki/File:Unsharpened_Pencil.jpg), CC0. The portable game includes the Matter.js MIT license and the SIL Open Font Licenses for Fraunces, Kalam and Nunito Sans.
