# Scout

Scout is a local search agent for Pip. The existing drawing scanner supplies collision shapes and ledges. Two small logistic regressions rank candidate jumps and bridge placements. Scout searches forward in Matter.js, then submits one action to the same validator used by the other controllers. It replans after each move and each human decision. It makes no language model or network inference requests.

## What Scout learns

`scout-training.mjs` generates pairs of stepped strokes with varied widths, slopes, gaps and relative heights. Each drawing supplies one jump trial and one placement trial. The latter starts with a single pencil or a taped pair. The training label is whether the existing simulator accepts the action within its normal retry limit. The models learn from geometry and pencil length. They see no game names, destination labels, saved routes or file identifiers.

The first 2,400 generated drawings supply 4,800 labeled training actions. On the next 600 generated drawings the classifiers produced these results at a 0.5 threshold.

| Action | Accepted by physics | Predicted correctly | True positives |
| --- | ---: | ---: | ---: |
| Jump | 259/600 | 593/600 | 256 |
| Place | 205/600 | 510/600 | 173 |

These are single-action measurements on synthetic pairs of strokes. Additional obstacles, cameras, ink detection and complete routes fall outside that measurement. Scores are ranking signals and can be overconfident. In one regression case a 35 px stacked stroke fooled the jump classifier with a score above 0.99. Matter rejected the jump and Scout chose the upper stroke.

## Planning and permission

The agent expands legal actions from `vocabulary()`. The queue favors short paths, progress toward the flag, promising physics predictions and conserving materials. Branches that need a file lookup or permission carry an extra cost. Search stops at a verified route, the remaining decision limit, 120 new physics checks, 360 expanded actions or a two-second budget checked between actions. Each physical check uses the engine's existing limit of one to three trials. Similar resting positions may be merged while searching. A stop reports that Scout failed to find a route. It does not prove a drawing impossible.

File branches are conditional. The planner can test the world that would result if an earlier photo existed and the player agreed. It cannot inspect storage or grant consent. Only the real turn executor receives the storage API. A missing original or a refusal invalidates the branch. A successful restore requires the executor to verify the new revision. The fixed pencil, extraction cap and six physical commands are game rules.

Each decision keeps its command, legal options, conditional route, physics results and rationale in the server journal. The public view exposes the current alternatives and a short explanation. The game caches physical outcomes using exact geometry and state fingerprints. Walk and jump ignore bag contents, so those checks can be reused after an inventory change. Committing a physical action always runs the validator again.

## Reproducing the checks

From the repository root, run `node --test ink/scout.test.mjs`. For retraining use `node ink/scout-training.mjs` in a separate checkout. That command overwrites `ink/scout-weights.mjs`. Training runs only when invoked directly.

The practice suite uses local file storage, reloads the game between moves and separately checks explicit consent, denial, missing history and decision exhaustion. Both the 176 px practice canyon and the 168 px control reached the flag via the same photo through revisions 1 to 4. A low obstruction required a single pencil. The flat, jump, hill and chain controls left the photo untouched. The far control stopped without changing it. The suite does not contact Box or upload a PDF.

All 16 seeded development drawings are retained. The first search implementation solved 15. Adjusting branch costs before freezing the runtime brought that to 16. These are development results. In seven additional stacked-stroke controls, replacing the learned scores with a constant 0.5 changed five initial landing decisions. Both versions could finish all seven. On a separate mixed bridge course, the learned scores reduced first-turn physics checks from 116 to 41. The tests keep every fork and the overconfident prediction described above.
