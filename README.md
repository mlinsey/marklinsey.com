<img src="assets/icon.svg" width="64" height="64" alt="">

# TsukiLand

Mark Linsey’s homepage. You are Tsuki the French bulldog, exploring a hilltop town grouped around Mark’s core projects:

- **Main Street:** Espresso Map, TsukiLand and Ebb
- **Lantern Quarter:** Lantern Reader and Lantern Podcasts
- **Workshop Row:** Crossboard and Launchmas

Additional projects in `data/projects.json` can be hidden from public pages and the town with `"hidden": true` while keeping their source and toys intact.

Follow the stone path under the arch to Espresso Map. Tap a wooden arrow or the picture hanging from it to follow the sign. The clock marks the turn into Workshop Row. The three hanging lanterns mark the turn into Lantern Quarter.

The compass under the district name points toward a nearby project. Face the fence and it turns gold and shows you the project’s picture. Tap **Visit** to go straight to its doorstep.

Choose **Projects** for a map of the town. Click a picture on the map or choose the project’s name below. **Play here** takes Tsuki to the game marker. Each discovery changes the project’s caption for the rest of the visit.

Choose **Air mail** to ride with the fox pilot. Match a letter to one of two projects, then land in its courtyard or fly to the next address. The outbound and return routes visit every open project in town. The guide shows a postmark for each delivery until you reload. **Back to town** or Escape resumes the paused walk.

Take the bridge west to Lantern Quarter, passing the mill and waterfall. The northern road loops back through Main Street and Workshop Row. Open `index.html#mill-bridge` to start by the brook.

**CV** opens Mark’s work history and a bulleted project list. **Contact Mark** links to LinkedIn and X and prepares a draft in the visitor’s email app. Visitors send it there, or copy the full message when it’s too long for an email link. The build toggles the **Blog** link’s `hidden` attribute in `index.html` when the first post without `placeholder: true` appears.

Every project and post in town is also in a plain, zero-JavaScript directory at `list.html`.

Static HTML, CSS, and JavaScript. Open `index.html` in a browser; there is no server.

## Change things

| To change | Edit | Then |
| --- | --- | --- |
| CV work history | `data/cv.html` | `uv run build.py` |
| Contact page | `contact.html`, `js/contact.js` | nothing |
| Projects, CV summaries, links, districts | `data/projects.json` | `uv run build.py` |
| Blog posts | `posts/<slug>.md` (front matter: `title`, `date`, `summary`) | `uv run build.py` |
| Tsuki’s model | `art/make_tsuki.py` | `blender -b -P art/make_tsuki.py`, then `uv run build.py` |
| Town project names, areas, and dialogue | `js/tsuki-plots.js` | nothing |
| Camera, lighting, streets, compass and guide | `js/tsuki.js` | nothing |
| Courtyard signs, paving and orchard fence | `js/tsuki-plots.js`, `js/tsuki-stonework.js` | nothing |
| Walking routes | `js/tsuki-path.js` | nothing |
| Coat, gaze and harness fittings | `js/tsuki-actor.js` | nothing |
| Entrance, clock and lantern tower | `js/tsuki-gate.js` | nothing |
| Flowers and festival decorations | `js/tsuki-garden.js` | nothing |
| Butterflies and swallows | `js/tsuki-wildlife.js` | nothing |
| Air mail and pilot | `js/tsuki-mail.js`, `js/tsuki-balloon.js` | nothing |
| Mill, brook, bridge and mountains | `js/tsuki-mill.js`, `js/tsuki-river.js`, `js/tsuki-highlands.js` | nothing |
| Town buildings | `js/tsuki-town.js` | nothing |
| Crossboard’s bear, fox and panda | `js/tsuki-captains.js` | nothing |
| Courtyard exhibits and toys | `js/tsuki-studio-*.js` | nothing |
| Directory and blog styling | `css/site.css` | nothing |

`build.py` writes `js/data.js`, `cv.html`, `list.html`, `blog/*.html`, `assets/tsuki-file.js`, and `assets/town-file.js`. Those are committed, so the site can be served as plain files. Do not edit them by hand.

## Toys

Fourteen plots across the full catalog have playable discoveries (seven are currently open in town, and the rest stay preserved behind `"hidden": true`). The first time Mark introduces each project in a tab, its game waits for him to finish and leaves time to read. Choose **Play here** during the introduction and Tsuki will walk to the marker and wait there. Walk away and the game stays closed. On a return visit in the same tab, the game can start as soon as Tsuki reaches the marker.

- **Main Street:** Ownthread, Espresso Map, TsukiLand, The Gazette, Ebb
- **Lantern Quarter:** Lantern Reader, Lantern Podcasts, LanternOS, Lens
- **Workshop Row:** Crossboard, Commander, Crash School, Ownbench, Launchmas

Ebb’s tide chart uses an illustrative week of readings. Launchmas wraps a sample of three public projects and opens shortcuts to their courtyards.

An exhibit in `js/tsuki-studio-*.js` may return a `toy` beside its `egg`. When Tsuki reaches the brass marker, `js/tsuki.js` starts the toy and shows its card instead of revealing at once. Finishing it, or pressing Skip (`X`), runs the ordinary reveal. Leaving the plot puts the toy back. `B` or the Bark button makes Tsuki bark anywhere; toys listen for it.

Outside the courtyards, stop beside the pond to watch the ducklings. Barking sends them toward the far bank. When Tsuki spots the tennis ball beside the fountain bench, she perks up. If you’re walking with the arrow keys, pause and she runs over to nose it. If you tapped a destination, she looks at the ball and keeps following your route. Bark beside the ball or tap it to throw it. Walking or choosing another destination interrupts the chase.

## TsukiLand town models

Open `index.html` to explore the 3D town. On desktop, a cream ring shows where Tsuki can walk. Left-click or release a left drag to send her there. Right-drag to turn the camera, or use Control-drag or Q/E on a trackpad. On touchscreens, tap to walk and drag to look around. The editable model library is `art/town.blend`. Each named mesh has its game pivot at its origin. The layout in Blender lets you inspect the models side by side. Select a connected island in Edit Mode to adjust an individual rose, roof tile, or feather.

After editing the Blender file, run the following from the project root:

```sh
blender -b art/town.blend -P art/export_town.py
uv run build.py
```

This updates the shared scenery GLB and the copy for opening the game directly from disk. To regenerate the original library itself, run `blender -b -P art/make_town.py`.

Tsuki herself, with her rig, clips, and facial shape keys, is generated by `art/make_tsuki.py`:

```sh
blender -b -P art/make_tsuki.py
uv run build.py
```

The browser adds short guard hairs to the rig’s body, skull and ears. Each tapered tuft shares the underlying vertex’s pigment, UV and joint weights. These details, the enamel moon pin and the brass leash ring appear in the game only. The drawing buffer scales to 2× with a 4.2 megapixel cap.

Add `-- --render DIR` to the Blender command to write a turnaround and key frames of every clip. `tests/test_tsuki_model.py` checks the exported poses: paws on the ground, a shared contact height, planted paws keeping pace with the stride, and a real sit.

## Check

```sh
./checkup.sh
```

Validates the data, confirms the generated files are current, checks the vendored scripts against their recorded hashes, runs the tests, syntax-checks the JavaScript, and verifies commit authorship (`kurage@superfastjellyfish.org`).

On a fresh clone, enable the repo’s commit identity and hooks:

```sh
git config user.name "kurage"
git config user.email "kurage@superfastjellyfish.org"
git config core.hooksPath .githooks
```

After checks and reviews, fast-forward main directly as kurage (`git push origin HEAD:main`). See [AGENTS.md](AGENTS.md) for the project shipping rule. Don't use GitHub's merge or Update branch buttons, `gh pr merge`, or the Pages custom-domain Save button: each writes a commit as the clicking account, which `./checkup.sh` rejects for good because it checks all history.

Run the browser smoke tests in installed Google Chrome with `uv run tests/tsuki_smoke.py`.

## Vendored scripts

`index.html` loads two third-party scripts from `js/vendor/`. Git shows them as
binary, so `js/vendor/SHA256SUMS` records their hashes and `./checkup.sh` fails
when either file changes without that file changing too.

- `three.min.js` is `build/three.min.js` from npm `three@0.149.0`, and
  `three.LICENSE.txt` is that package's `LICENSE`.
- `tsuki-gltf.min.js` is three.js r149's GLTFLoader bundled against the global
  `THREE`. To rebuild it, run `npm install esbuild@0.28.2 three@0.149.0` in an
  empty directory and create two files there. `entry.js` holds
  `import { GLTFLoader } from './node_modules/three/examples/jsm/loaders/GLTFLoader.js'; window.TsukiGLTFLoader = GLTFLoader;`.
  `shim.js` holds one `export const X = window.THREE.X;` line for each name
  `GLTFLoader.js` imports from `three`, in source order, then the same for
  `Float32BufferAttribute`, `InstancedBufferAttribute` and `TrianglesDrawMode`.
  Then run:

  ```sh
  npx esbuild entry.js --bundle --minify --format=iife --alias:three=./shim.js \
    --banner:js='/*! GLTFLoader and BufferGeometryUtils from three.js r149. MIT license, see three.LICENSE.txt. */' \
    --outfile=tsuki-gltf.min.js
  ```

After replacing either script, run `shasum -a 256 js/vendor/*.min.js > js/vendor/SHA256SUMS`
from the project root.
