<img src="assets/icon.svg" width="64" height="64" alt="">

# TsukiLand

Mark Linsey’s homepage. You are Tsuki the French bulldog, exploring a hilltop town grouped around Mark’s core projects:

- **Main Street:** Ownthread, Lantern Reader and Lantern Podcasts
- **Brookside:** Espresso Map and Ebb
- **Workshop Row:** Crossboard, TsukiLand and Launchmas

Additional projects in `data/projects.json` can be hidden from public pages and the town with `"hidden": true` while keeping their source and scenery intact.

The opening shows Mark and Tsuki with a still of the town while the game loads. **Projects** and **Browse projects** open the plain directory during loading. **CV** and **Contact Mark** work immediately.

At sunrise, tap **Bark!** or press **B** to wake the neighbors. Watch the pigeons take off and follow Tsuki down the hill to Ownthread. Walk or pick a destination at any time to take over. Direct links open in an awake town. With reduced motion, the shops open instantly and the camera skips the sweeping view.

Follow the stone path under the arch to Ownthread. Tap a wooden arrow or the picture hanging from it to follow the sign. The gear clock marks the turn into Workshop Row. The three hanging lanterns mark the turn into Brookside.

The compass under the district name points toward a nearby project. Face the fence and it turns gold and shows you the project’s picture. Tap **Visit** to go straight to its doorstep.

Once the town is ready, choose **Projects** or **Browse projects** to open the illustrated guide. Follow a project link directly or choose its painting or **Visit** to take Tsuki there.

Take the bridge west to Brookside, passing the mill and waterfall. The northern road loops back through Main Street and Workshop Row. Open `index.html#mill-bridge` to start by the brook.

**CV** opens Mark’s work history and a bulleted project list. **Contact Mark** links to LinkedIn and X and sends messages directly to `hello@marklinsey.com` through Resend. Visitors can also use the email link without JavaScript. The build toggles the **Blog** link’s `hidden` attribute in `index.html` when the first post without `placeholder: true` appears.

Every project and post in town is also in a plain, zero-JavaScript directory at `list.html`.

Static HTML, CSS, and JavaScript. Open `index.html` in a browser; there is no server.

## Homepage analytics

The town sends one cookieless pageview to the PostHog project shared with Espresso Map.
Keep cookieless tracking enabled in that project's Web Analytics settings.
Filter by `app = tsukiland` or `$host = marklinsey.com`. Visits to `/`, `/index` and
`/index.html` all count as `/`. Project fragments, queries and contact drafts stay
out of analytics. The plain list, CV, contact page and blog do not load the counter.

## Contact form backend

GitHub Pages serves the form. The `marklinsey-contact` Node service on Render accepts
`POST https://marklinsey-contact.onrender.com/contact` from the apex and www site origins.
Resend sends plain text from `TsukiLand <contact@marklinsey.com>` to `hello@marklinsey.com`
with the visitor’s address as Reply-To. Keep the sending key in Render’s secret file
`resend_key` and the sending domain verified in Resend.

Render deploys `server/` changes from `main` (build `node --version`, start
`node server/start.mjs`, health check `/health`). The free instance can sleep.
The form wakes it on focus and waits for readiness before posting once.
Local copies and previews show a direct email link instead of the form.
If delivery fails, the text stays in the form for copying into an email.
A honeypot and in-memory limits (5 attempts per IP and 20 sends total per minute,
50 per day) discourage spam. The counters reset on restart.

## Change things

| To change | Edit | Then |
| --- | --- | --- |
| CV work history | `data/cv.html` | `uv run build.py` |
| Contact page | `contact.html`, `js/contact.js` | nothing |
| Contact email | `server/contact.mjs` | Render deploys on push to main |
| Projects, CV summaries, links, districts | `data/projects.json` | `uv run build.py` |
| Blog posts | `posts/<slug>.md` (front matter: `title`, `date`, `summary`) | `uv run build.py` |
| Tsuki’s model | `art/make_tsuki.py` | `blender -b -P art/make_tsuki.py`, then `uv run build.py` |
| Town project names, areas, and dialogue | `js/tsuki-plots.js` | nothing |
| Camera, lighting, streets and compass | `js/tsuki.js` | nothing |
| Illustrated map and guide | `js/tsuki-atlas.js`, `js/tsuki.js` | nothing |
| Opening stills | Gate, scenery, lighting, camera or Tsuki | `uv run art/render_gate.py` with Chrome installed, after rebuilding models |
| Courtyard signs, paving and orchard fence | `js/tsuki-plots.js`, `js/tsuki-stonework.js` | nothing |
| Walking routes | `js/tsuki-path.js` | nothing |
| Coat, gaze and harness fittings | `js/tsuki-actor.js` | nothing |
| Hillside homes, clock tower, cascade and bread cart | `js/tsuki-village.js`, `js/tsuki-bakery.js` | nothing |
| Entrance, clock and lantern tower | `js/tsuki-gate.js` | nothing |
| Flowers and festival decorations | `js/tsuki-garden.js` | nothing |
| Butterflies, swallows, gate pigeons and cat | `js/tsuki-wildlife.js` | nothing |
| Mill, brook, bridge and mountains | `js/tsuki-mill.js`, `js/tsuki-river.js`, `js/tsuki-highlands.js` | nothing |
| Town buildings | `js/tsuki-town.js` | nothing |
| Crossboard’s bear, fox and panda | `js/tsuki-captains.js` | nothing |
| Courtyard exhibits | `js/tsuki-studio-*.js` | nothing |
| Directory and blog styling | `css/site.css` | nothing |

`build.py` writes `js/data.js`, `cv.html`, `list.html`, `blog/*.html`, `assets/tsuki-file.js`, and `assets/town-file.js`. Those are committed, so the site can be served as plain files. Do not edit them by hand.

## Exploring the town

Each courtyard shows a project description and its available links. Launchmas links directly to three other courtyards. Each exhibit responds to a bark. Use the action button or press **B** to try it. At Ebb, switch between a week of sample readings and their trend. At TsukiLand, light up the miniature districts.

Sniff out eight bone-shaped biscuits to uncover notes about the projects. The browser saves progress locally when storage is available. Press **B** or tap **Bark** to make Tsuki bark.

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

For a lighter export, run the optional mesh reduction before `uv run build.py`. It uses the GLBs as input, keeps the original textures and rig, and writes the smaller meshes back to `assets/`. Pass just `town` or `tsuki` if you exported one model.

```sh
npm install --prefix art --no-save --no-package-lock --ignore-scripts @gltf-transform/core@4.5.1 @gltf-transform/extensions@4.5.1 @gltf-transform/functions@4.5.1 meshoptimizer@1.3.0
node art/optimize.mjs town tsuki
uv run build.py
```

The browser adds short guard hairs to the rig’s body, skull and ears. Each tapered tuft shares the underlying vertex’s pigment, UV and joint weights. These details, the enamel moon pin and the brass leash ring appear in the game only. The drawing buffer adapts to the frame rate. It scales up to 2× and 4.2 megapixels on desktop or 1.5× and 2.6 megapixels on mobile.

Add `-- --render DIR` to the Blender command to write a turnaround and key frames of every clip. `tests/test_tsuki_model.py` checks the exported poses: paws on the ground, a shared contact height, planted paws keeping pace with the stride, and a real sit.

## Check

```sh
./checkup.sh
```

Validates the data, confirms the generated files are current, checks the vendored scripts against their recorded hashes, runs the tests, syntax-checks the JavaScript, and verifies commit authorship (`kurage@superfastjellyfish.org`). Only the existing GitHub Pages CNAME commits `6c9c306` and `e1df5f9` are exempt by full commit ID.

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
