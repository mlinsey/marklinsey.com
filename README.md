<img src="assets/icon.svg" width="64" height="64" alt="">

# TsukiLand

Mark Linsey’s homepage. You are Tsuki the French bulldog, exploring a hilltop town grouped around Mark’s core projects:

- **Main Street:** Ownthread, Lantern Reader and Lantern Podcasts
- **Brookside:** Espresso Map and Ebb
- **Workshop Row:** Crossboard, TsukiLand, Launchmas and Ownbench

Additional projects in `data/projects.json` can be hidden from public pages and the town with `"hidden": true` while keeping their source and scenery intact. Visit hidden areas directly with the `preview` query parameter on `/` or `index.html` (`?preview=<id>`, `?preview=<id1>,<id2>`, or `?preview=all` — combine with `#<id>` to jump straight to one).

The town is a pop-up book. While it loads you see the cover, with Tsuki asleep on the moon and a shop lighting up for each step. The cover swings open on her at sunrise, in front of an empty meadow.

Tap **Bark!** or press **B** to start the tour. The pigeons take off, the bark ripples out through the grass and the town springs up as it passes, nearest first. Tsuki trots through the gate and runs down to Ownthread. Walk or pick a destination at any time to take over: the town still pops up. Direct links open in a finished town. With reduced motion, the town is already standing and the camera skips the sweeping view.

Nobody gets instructions up front. If a visitor goes quiet at the gate, Mark adds how to set off. If they go quiet in town before walking anywhere themselves, or tap something that does nothing, Tsuki tells them to tap the ground and a gold ring marks a spot that works. Her second tip is to look around for projects. Tap **?** or press **H** to hear it from Mark at any time. In town, a second press sends him away.

Follow the stone path under the arch to Ownthread. From there you can wander to every project by eye. Each lane ends at the front of a shop, and from each doorstep you can see the next. The sign on the way out of each yard names the nearest one you haven’t visited. Tap a wooden arrow or the picture hanging from it to follow the sign.

Three walks leave the fountain. Pinwheels and the gear clock lead east to Workshop Row, where four shops face the ribbon mast. Paper lanterns lead west to Brookside’s landing beside the spring. Bunting leads north past Lantern Podcasts to the windmill. As more projects launch, their shops gather around the windmill and along the north ends of the other two districts. A cross lane then joins all three, so you can walk home a different way.

The compass under the district name points toward a nearby project Tsuki hasn’t reached yet and counts the ones she has. Face the fence and it turns gold and shows you the project’s picture. Tap **Visit** to go straight to its doorstep.

Choose **Neighborhood Map** to explore the town. Click a picture on the map or choose the project’s name below.

Below the gate, a second lane crosses the bridge to Brookside, passing the mill and waterfall. Open `index.html#mill-bridge` to start by the brook.

**CV** opens Mark’s work history and a bulleted project list. **Contact Mark** links to LinkedIn and X and sends messages directly to `hello@marklinsey.com` through Resend. Visitors can also use the email link without JavaScript. The build toggles the **Blog** link’s `hidden` attribute in `index.html` when the first post without `placeholder: true` appears.

Every project and post in town is also in a plain, zero-JavaScript directory at `list.html`.

Static HTML, CSS, and JavaScript. Open `index.html` in a browser; there is no server.

## Analytics

The town and the CV send cookieless events from `js/pageview.js` to the PostHog project
shared with Espresso Map. Keep cookieless tracking enabled in that project's Web Analytics
settings. Filter by `app = tsukiland` or `$host = marklinsey.com`.

| Event | Sent when | Properties |
| --- | --- | --- |
| `$pageview` | The town (`$pathname` is `/`) or the CV (`/cv.html`) opens | `$referrer`, `$referring_domain`, `utm_source`, `utm_medium`, `utm_campaign` |
| `started_moving` | Tsuki first walks or jumps | |
| `place_reached` | Tsuki first enters a project's grounds | `place`; `how` is `walk`, `jump` (map, compass or deep link) or `bark` (the walk she takes after barking at the gate) |
| `link_opened` | A link to another site is clicked in the town or on the CV | `link` |
| `page_left` | The tab is closed, hidden or navigated away | `seconds` on screen and `places` reached since the last `page_left` |

`page_left` repeats each time the tab is hidden, so add up its `seconds` and `places` for a
session. To see where the CV was opened from, break its pageviews down by `$referrer`. Add
`?utm_source=` to a link shared in an app, since many apps hide the referrer.

Other queries, fragments and contact drafts stay out of analytics. The plain list, contact page
and blog send nothing.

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
| Tsuki’s model | `art/make_tsuki.py`, `art/tsuki_head.py` | `blender -b -P art/make_tsuki.py`, then `uv run build.py` |
| Town project names, areas, and dialogue | `js/tsuki-plots.js` | nothing |
| Camera, lighting, streets, compass, guide and help for stuck visitors | `js/tsuki.js` | nothing |
| Courtyard signs, paving and orchard fence | `js/tsuki-plots.js`, `js/tsuki-stonework.js` | nothing |
| Walking routes | `js/tsuki-path.js` | nothing |
| Coat, gaze, moods and harness fittings | `js/tsuki-actor.js` | nothing |
| Bread cart | `js/tsuki-bakery.js` | nothing |
| Loading cover | the `#loading` block in `index.html` | nothing |
| Pop-up town | `js/tsuki-popup.js` | nothing |
| Link preview picture | `assets/share.jpg`, a 1200 × 630 shot of the gate | nothing |
| Entrance, clock and lantern tower | `js/tsuki-gate.js` | nothing |
| Flowers and festival decorations | `js/tsuki-garden.js` | nothing |
| Butterflies, swallows, gate pigeons and cat | `js/tsuki-wildlife.js` | nothing |
| Mill, brook, bridge and mountains | `js/tsuki-mill.js`, `js/tsuki-river.js`, `js/tsuki-highlands.js` | nothing |
| Town buildings | `js/tsuki-town.js` | nothing |
| Crossboard’s bear, fox, panda and rabbit | `js/tsuki-captains.js` | nothing |
| Cameos (sushi cart, Llama Zorco, Helper, laundry) | `js/tsuki-cameos.js` | nothing |
| Ownbench’s pelican on a bicycle | `js/tsuki-pelican.js` | nothing |
| Courtyard exhibits | `js/tsuki-studio-*.js` | nothing |
| Directory and blog styling | `css/site.css` | nothing |

The CV uses a project’s `cv_url` when set. Otherwise it links to the first project link or, if there are no links, to the courtyard.

To save draw calls, `Kit.batchScenery` bakes the solid parts of each group into one mesh. Give a
part that moves its own group or a name, and wrap a group that never moves in `Kit.still`. Once the
town is built, `Kit.batchScene` draws repeated meshes and their shadows together. Pose, hide or
repaint a mesh at any time, but settle its geometry, shadow and layers before then.

`build.py` writes `js/data.js`, `js/preview-data.js`, `cv.html`, `list.html`, `blog/*.html`, `assets/tsuki-file.js`, and `assets/town-file.js`. Those are committed, so the site can be served as plain files. Do not edit them by hand.

## Exploring the town

Each courtyard shows a project description and its available links. Launchmas links directly to three other courtyards. The exhibits animate when Tsuki arrives. Ebb’s tide chart shows a week of sample readings.

Sniff out eight bone-shaped biscuits to uncover notes about the projects. The browser saves progress locally when storage is available. Press **B** or tap **Bark** to make Tsuki bark.

Stop on the warm laundry in Ownthread and Tsuki curls up for a nap. Elsewhere she nods off after 30 quiet seconds. Move or bark to wake her.

Click or tap Tsuki, or press **P**, to pet her. Keep going and her leg starts to kick. Stop and she tilts her head for more.

Outside the courtyards, stop beside the pond to watch the ducklings. Barking sends them toward the far bank. When Tsuki spots the tennis ball beside the fountain bench, she perks up. If you’re walking with the arrow keys, pause and she runs over to nose it. If you tapped a destination, she looks at the ball and keeps following your route. Bark beside the ball or tap it to throw it. Walking or choosing another destination interrupts the chase.

## TsukiLand town models

Open `index.html` to explore the 3D town. On desktop, a cream ring shows where Tsuki can walk. Left-click or release a left drag to send her there. Right-drag to turn the camera, or use Control-drag or Q/E on a trackpad. On touchscreens, tap to walk and drag to look around. The editable model library is `art/town.blend`. Each named mesh has its game pivot at its origin. The layout in Blender lets you inspect the models side by side. Select a connected island in Edit Mode to adjust an individual rose, roof tile, or feather.

After editing the Blender file, run the following from the project root:

```sh
blender -b art/town.blend -P art/export_town.py
uv run build.py
```

This updates the shared scenery GLB and the copy for opening the game directly from disk. To regenerate the original library itself, run `blender -b -P art/make_town.py`.

Both model exports finish with `art/pack_glb.py`, which rounds away precision too fine to see and rearranges the numbers so that the files download at about half the size. `js/tsuki-models.js` puts them back in order. Other glTF viewers cannot open the packed GLBs, so inspect the `.blend` files instead.

Tsuki herself, with her rig, clips, and facial shape keys, is generated by `art/make_tsuki.py`. The sculpt of her head and eyelids is in `art/tsuki_head.py`:

```sh
blender -b -P art/make_tsuki.py
uv run build.py
```

The browser scatters 58,000 short guard hairs evenly over her body and the back of her head. Each takes the pigment of the skin beneath it and the joint weights of the nearest vertex. Her ears and the front of her face have painted hair only. The guard hairs, the enamel moon pin and the brass leash ring appear in the game only. The generator records where the pin and ring sit on the harness.

The `MOODS` table in `js/tsuki-actor.js` moves her lids, brows, mouth, pupils, ears and head together. She beams at the gate, smirks with the ball in her mouth, makes big eyes when a pat wears off and turns sleepy before a nap. The drawing buffer scales to 2× with a 4.2 megapixel cap.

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
