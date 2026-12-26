# Guest restore

The guest service runs the fixed Twin canyons drawing on a Sprite. The first gap uses the ruler. One pencil falls short of the second gap by 62 pixels. Pip asks the visitor to restore the photo. **Restore photo** writes the original bytes back to the same Box file as version 3. **Skip** leaves version 2 in place. The saved first pencil remains on the board, so Pip can extract another and tape them together.

## What was verified

The [public check](proof/guest/public.json) ran in a fresh mobile WebKit context over the guest service's public HTTPS URL with no Fly or Box login. The test reloaded at the restore prompt, approved once, downloaded the game and PDF, and reloaded the solved crossing. A different browser context could access neither download. A separate readback on the Sprite verified all four photo versions and both downloads. This check consumed one public start.

On December 26, 2026 two clean browser sessions completed the crossing through an authenticated tunnel to the private Sprite. Neither browser had a Box login. The [desktop check](proof/guest/desktop.json) used Chromium. The [mobile check](proof/guest/mobile.json) opened the new link from the staged page in mobile WebKit. Each session reloaded while waiting for consent and again after the finish. A second browser could not retrieve its files.

The private audit downloaded all four versions of the same file, checked that versions 1 and 3 matched the original and versions 2 and 4 matched the cutout, then read the PDF and HTML back from the same Box folder. Each receipt contains the guest browser hashes alongside the independent Box readback. The two runs have separate receipts.

The first desktop rehearsal collided with the local mock port. The Sprite had zero reservations. That result was discarded. Local rehearsal now uses port 17875, separate from the private tunnel. Only the two crossings with matching independent readbacks count here.

## Limits

* The connector has broad access inside a dedicated test account. Keep personal files out of that account. The guest server accepts an empty start or a decision on the current move. All file IDs, folder choices, images, uploads and credentials stay under server control.
* A session lasts one hour. Reloading reads the saved frame. A private, host-only cookie identifies a session. The server stores its digest and checks the origin, run identifier and turn number on writes. A repeated request cannot restore twice.
* A new start reserves a place before the first file write. A timeout after reservation still uses that place. The public configuration allows 20 starts total and three per minute. Anyone able to open the service could use these places. There is no identity check that reserves them for judges.
* A STOP file in the service state directory disables subsequent write requests. The cutoff is January 8, 2027 at 08:00 UTC. Availability also depends on the Sprite budget and connector. The practice game and replay work without this service.

## Reproduce

Run `npm run build`, `npm test` and `python ink/qa-judge.py`. The last command requires Playwright with Chromium and WebKit. It only creates temporary local files. The browser uses the same guest interface for rehearsal.

For private integration, run the bundled `ink/live.bundle.mjs` on a Sprite with the dedicated Box connector, `BOX_SPIKE_ACCOUNT=dedicated-test` and `PIP_ORIGIN=http://127.0.0.1:17873`. Forward local 17873 to Sprite loopback 17874. The bundle needs sharp, the built client and portable template, the sample drawing, the two pencil images and their geometry. Keep the bundle one level above its dist folder. Run `node ink/site.mjs --preview-live` to stage the link outside the Pages folder. `python ink/qa-judge.py --tunnel` and `python ink/qa-judge.py --preview` each spend one private Box crossing. Use `ink/audit.mjs` with the internal gateway and the judge-check state after each run.

The public configuration accepts a dedicated HTTPS service origin and listens on 17872. Only the isolated guest process should serve that endpoint. Leave the editor, default Sprite URL, credentials and database private. The [Fly service URL documentation](https://docs.fly.io/sprites/concepts/services) describes service-specific access. The restore uses [download by version](https://developer.box.com/reference/get-files-id-content) and [upload a new version](https://developer.box.com/reference/post-files-id-content) with an ETag check.
