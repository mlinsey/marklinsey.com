# /// script
# requires-python = ">=3.10"
# dependencies = ["playwright", "pillow"]
# ///
"""Render the standalone town in Chrome: uv run tests/tsuki_smoke.py."""
from io import BytesIO
import json
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from PIL import Image, ImageChops

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
PUBLIC_TOYS = (
    "beanmap", "tsukiland", "ebb",
    "lantern-reader", "lantern-podcasts",
    "crossboard", "launchmas",
)
TOYS = (
    "ownthread", "beanmap", "tsukiland", "blog", "ebb", "launchmas",
    "lantern-reader", "lantern-podcasts", "lanternos", "lens",
    "crossboard", "commander", "crash", "bench",
)


def full_catalog_data_js():
    """Test-only js/data.js with hidden landmarks unhidden so preserved toys stay covered."""
    site = json.loads((ROOT / "data" / "projects.json").read_text())
    for mark in site["landmarks"]:
        mark.pop("hidden", None)
    site["posts"] = [
        {
            "title": "Hello from TsukiLand",
            "date": "2026-11-10",
            "summary": "A placeholder first entry: how TsukiLand works and how to get around it.",
            "url": "blog/hello-from-the-shallows.html",
        }
    ]
    return f"window.SITE = {json.dumps(site, ensure_ascii=False)};\n"


def check_fonts(page, fonts):
    # The fonts are self-hosted; every https request is aborted, so this proves they load from disk.
    assert page.evaluate("""fonts => Promise.all(fonts.map(font => document.fonts.load(font)))
        .then(lists => lists.every(faces => faces.length > 0 && faces.every(face => face.status === 'loaded')))""", fonts), fonts


def track_frames(page):
    page.add_init_script("""const raf = requestAnimationFrame.bind(window);
        window.frameTimes = [];
        window.requestAnimationFrame = callback => raf(time => {
            if (callback.name === 'frame') frameTimes.push(time);
            callback(time);
        });""")


def check_resume(page):
    page.evaluate("""() => {
        Object.defineProperty(document, 'hidden', {value: true, configurable: true});
        document.dispatchEvent(new Event('visibilitychange'));
        delete document.hidden;
        document.dispatchEvent(new Event('visibilitychange'));
        frameTimes.length = 0;
    }""")
    page.wait_for_function("frameTimes.length >= 6")
    assert page.evaluate("new Set(frameTimes).size === frameTimes.length")


def check_list(browser):
    page = browser.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("https://**/*", lambda route: route.abort())
    page.goto((ROOT / "list.html").as_uri())
    check_fonts(page, ["400 16px Figtree", "700 16px Figtree", "500 16px Spectral", "600 16px Spectral", "italic 500 16px Spectral"])
    names = page.evaluate("[...document.querySelectorAll('h3:has(.tag)')].map(h => h.firstChild.textContent.trim())")
    assert names == [
        "Espresso Map", "TsukiLand", "Ebb",
        "Lantern Reader", "Lantern Podcasts",
        "Crossboard", "Launchmas",
    ], names
    for hidden in ("Ownthread", "The Gazette", "The Source Well", "LanternOS", "Lens", "Commander", "Crash School", "Ownbench", "Superfast Jellyfish"):
        assert hidden not in names, (hidden, names)
    # Legacy #list links redirect cleanly to list.html.
    page.goto((ROOT / "index.html").as_uri() + "#list")
    page.wait_for_url("**/list.html")
    assert not errors, errors


def check_profile(browser):
    page = browser.new_page(viewport={"width": 390, "height": 844})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto((ROOT / "index.html").as_uri() + "#lantern-reader")
    page.locator("#guide-open").wait_for()
    page.evaluate("document.fonts.ready")
    assert page.locator("#blog-link").is_visible() == page.evaluate("!document.querySelector('#blog-link').hidden")
    for width in (320, 360, 390, 480, 611, 768, 1280):
        page.set_viewport_size({"width": width, "height": 800})
        assert page.evaluate("""() => {
            const blog = document.querySelector('#blog-link');
            const original = blog.hidden;
            const fits = [true, false].every(hidden => {
                blog.hidden = hidden;
                return [...document.querySelectorAll('.hud > :not([hidden])')].every(el => {
                    const rect = el.getBoundingClientRect();
                    return rect.left >= 0 && rect.right <= innerWidth && el.scrollWidth <= el.clientWidth;
                });
            });
            blog.hidden = original;
            return fits;
        }"""), width
    page.get_by_role("link", name="CV", exact=True).click()
    page.get_by_role("heading", name="Mark Linsey").wait_for()
    page.evaluate("document.fonts.ready")
    headings = page.locator(".cv-section article h3")
    assert headings.count() > 0
    for width in (320, 650, 651, 1280):
        page.set_viewport_size({"width": width, "height": 800})
        assert page.evaluate("document.documentElement.scrollWidth === innerWidth"), width
        # Date ranges sit above the employer on phones and in a separate column on desktop.
        assert headings.evaluate_all("""(headings, stacked) => headings.every(h => {
            const dates = h.querySelector('small');
            const range = document.createRange();
            range.selectNodeContents(dates.nextSibling);
            const employer = range.getBoundingClientRect();
            const years = dates.getBoundingClientRect();
            return stacked ? years.bottom <= employer.y + 2
                           : years.right <= employer.x && years.y < employer.bottom;
        })""", width <= 650), width
    page.get_by_role("link", name="Projects", exact=True).click()
    assert page.url.endswith("cv.html#projects")
    assert page.locator(".cv-projects li").count() == len(PUBLIC_TOYS)
    for area in ("ebb", "launchmas"):
        assert page.locator(f'.cv-projects a[href="index.html#{area}"]').count() == 1
    page.get_by_role("navigation").get_by_text("Contact Mark").click()
    page.set_viewport_size({"width": 320, "height": 680})
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
    assert page.get_by_role("link", name="LinkedIn").get_attribute("href") == "https://www.linkedin.com/in/mark-linsey-a38b773/"
    assert page.get_by_role("link", name="X", exact=True).get_attribute("href") == "https://x.com/mlinsey"
    assert page.locator("#email").get_attribute("href") == "mailto:kurage@superfastjellyfish.org"
    # Keep the draft in a local fragment so the test cannot invoke a real mail app.
    page.locator("#email").evaluate("el => el.href = '#draft'")
    page.get_by_label("Your name").fill("T & M")
    page.get_by_label("Your email").fill("t+dog@example.org")
    message = page.get_by_label("Message", exact=True)
    message.fill("   ")
    submit = page.get_by_role("button", name="Open email app")
    submit.click()
    assert not message.evaluate("el => el.validity.valid")
    message.fill("Hi! &bcc=example\nCafé #1?")
    submit.click()
    page.wait_for_url("**/contact.html#draft?*")
    query = parse_qs(urlsplit(page.url).fragment.split("?", 1)[1])
    assert query == {
        "subject": ["Hello from T & M via TsukiLand"],
        "body": ["Hi! &bcc=example\r\nCafé #1?\r\n\r\nT & M\r\nt+dog@example.org"],
    }
    assert page.locator("#draft-status").is_visible()
    long_note = "月" * 250
    before = page.url
    message.fill(long_note)
    submit.click()
    assert page.url == before
    full = page.get_by_label("Full message")
    assert full.is_visible() and full.input_value() == f"{long_note}\n\nT & M\nt+dog@example.org"
    assert full.evaluate("el => el.selectionStart === 0 && el.selectionEnd === el.value.length")
    message.fill("Shorter note")
    assert full.is_hidden()
    assert not errors, errors


def check_first_game(page, motion):
    """At the marker, keep the entire first introduction visible through its reading pause."""
    page.wait_for_function("""() => __play.toy || (
        document.querySelector('.spoken').textContent === __play.active.blurb &&
        !document.querySelector('.glyph-pop'))""")
    assert page.evaluate("""() => !__play.toy && getComputedStyle(document.querySelector('#talk')).opacity === '1'
        && document.querySelector('#town-announcement').textContent.includes(__play.active.blurb)""")
    assert page.locator("#marker-cue").is_hidden()
    finished = page.evaluate("performance.now()")
    page.wait_for_function("__play.toy?.state === 'playing'")
    elapsed = page.evaluate("performance.now()") - finished
    assert elapsed > (6000 if motion == "reduce" else 1700), elapsed
    assert page.evaluate("__play.toy.id === __play.active.id")


def check_welcome(browser, motion):
    portrait = motion == "reduce"
    viewport = {"width": 390, "height": 844} if portrait else {"width": 1280, "height": 800}
    page = browser.new_page(viewport=viewport, reduced_motion=motion, has_touch=portrait, is_mobile=portrait)
    page.goto((ROOT / "index.html").as_uri())
    card = page.locator("#talk.welcome")
    card.wait_for()
    line = card.locator(".spoken")
    speaker = card.locator(".speaker")
    mouth = speaker.locator(".mark-mouth")
    full_text = card.locator(".speech-copy > .visually-hidden").text_content()
    assert page.title() == "Mark Linsey · TsukiLand"
    intro = "Hi, I’m Mark!"
    town = "I built this little town to show you what I’ve been working on."
    tour = "Tsuki’s in charge of the tour."
    assert full_text == f"{intro} {town} {tour}"
    assert card.bounding_box()["width"] >= (viewport["width"] * .9 if portrait else 850)
    assert line.evaluate("node => parseFloat(getComputedStyle(node).fontSize)") >= (20 if portrait else 24)
    assert speaker.get_attribute("aria-hidden") == "true"
    assert card.get_by_role("button").count() == 0
    page.evaluate("""() => {
        const {actor, player, cam, camera} = __play;
        if (Math.cos(player.heading - cam.yaw) > -.8) throw Error('Tsuki should greet the visitor');
        for (const name of ['Tsuki', 'Cranium,_stop_and_cheek_folds', 'Pinna_L_1', 'Pinna_R_1']) {
            const skin = actor.hero.getObjectByName(name), fur = skin.getObjectByName(name + ' fur');
            if (!fur.isSkinnedMesh || fur.skeleton !== skin.skeleton ||
                fur.geometry.instanceCount !== skin.geometry.attributes.position.count ||
                fur.geometry.attributes.skinWeight.array !== skin.geometry.attributes.skinWeight.array)
                throw Error('Detached coat at ' + name);
        }
        const gate = new THREE.Vector3(0, 5.42, 21).project(camera);
        const paw = new THREE.Vector3(player.x, 0, player.z).project(camera);
        if (gate.y > 1 || (.5 - paw.y * .5) * innerHeight >= document.querySelector('#talk').offsetTop)
            throw Error('Greeting out of frame');
    }""")
    if portrait:
        assert line.text_content() == full_text
        assert card.locator(".glyph-pop").count() == 0
        assert mouth.evaluate("node => !node.getAnimations().length && getComputedStyle(node).opacity === '0'")
        # A held first touch should go to the path visible under the finger. Closing
        # the card early shifts the camera and can move a roof under the same pixel.
        x, y = page.evaluate("""() => {
            const path = new THREE.Vector3(0, __play.height(0, 21), 21).project(__play.camera);
            return [Math.round((1 + path.x) * innerWidth / 2), Math.round((1 - path.y) * innerHeight / 2)];
        }""")
        assert page.evaluate("([x, y]) => document.elementFromPoint(x, y)?.id === 'scene'", [x, y])
        touch = page.context.new_cdp_session(page)
        yaw = page.evaluate("__play.cam.yaw")
        touch.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]})
        touch.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x + 48, "y": y}]})
        touch.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
        assert abs(page.evaluate("__play.cam.yaw") - yaw) > .2
        assert page.evaluate("__play.target === null")
        page.evaluate("yaw => __play.cam.yaw = yaw", yaw)
        page.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
        touch.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]})
        page.evaluate("async () => { for (let frame = 0; frame < 5; frame++) await new Promise(requestAnimationFrame); }")
        touch.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
        page.wait_for_function("__play.target !== null")
        assert page.evaluate("Math.hypot(__play.target.x, __play.target.z - 21) < .15")
        assert card.is_visible()
        page.wait_for_function("!__play.target")
        page.evaluate("""() => {
            const plot = __play.marks.find(mark => mark.id === 'beanmap');
            const marker = plot.exhibit.egg;
            const x = plot.x + plot.nz * marker.x + plot.nx * marker.z;
            const z = plot.z - plot.nx * marker.x + plot.nz * marker.z;
            Object.assign(__play.player, {x, z, vx: 0, vz: 0});
        }""")
        page.wait_for_function("__play.active?.id === 'beanmap'")
        assert card.evaluate("node => getComputedStyle(node).opacity === '1' && !__play.toy")
        page.wait_for_function("!document.querySelector('#talk').classList.contains('welcome')")
        assert page.locator("#talk h2").inner_text() == "Espresso Map"
        check_first_game(page, motion)
        assert page.locator("#town-announcement").text_content().startswith("Espresso Map.")
    else:
        # Letters within the same word arrive separately, in reading order.
        letters = page.wait_for_function("""() => {
            const nodes = Array.from(document.querySelectorAll('.glyph-pop'));
            return nodes.length >= 3 && nodes.map(node => {
                const style = getComputedStyle(node);
                return [style.animationName, parseFloat(style.animationDelay)];
            });
        }""").json_value()
        assert all(name == "glyph-pop" for name, _ in letters)
        assert len(letters) >= 2 and .05 <= letters[1][1] - letters[0][1] <= .09
        page.wait_for_function("Number(getComputedStyle(document.querySelector('.mark-mouth')).opacity) > .3")
        page.keyboard.down("ArrowUp")
        page.wait_for_function("__play.player.speed > .5")
        page.keyboard.up("ArrowUp")
        assert card.is_visible() and card.locator(".speech-current").count() == 1
        page.wait_for_function("""() => /[.!?]$/.test(document.querySelector('.speech-word')?.textContent ?? '')
            && getComputedStyle(document.querySelector('.mark-mouth')).opacity === '0'""")
        page.wait_for_function("text => document.querySelector('.speech-previous')?.textContent === text", arg=intro)
        # Compare what the visitor actually sees at rest and at peak articulation.
        rest_style = ".mark-mouth {opacity: 0 !important;} .welcome .speech {background: #172b24;}"
        resting = Image.open(BytesIO(speaker.screenshot(style=rest_style))).convert("RGB")
        talking = Image.open(BytesIO(speaker.screenshot(style=rest_style.replace("opacity: 0", "opacity: 1")))).convert("RGB")
        change = ImageChops.difference(resting, talking).convert("L").point(lambda value: 255 if value > 12 else 0)
        changed = change.getbbox()
        assert changed and changed[1] > resting.height * .48 and changed[3] < resting.height * .9, changed
        assert change.histogram()[255] > resting.width * resting.height * .003
        page.wait_for_function("""text => document.querySelector('.speech-current')?.textContent === text
            && !document.querySelector('.glyph-pop')""", arg=tour)
        assert card.locator(".speech-previous").inner_text() == town
        assert mouth.evaluate("node => !node.getAnimations().length && getComputedStyle(node).opacity === '0'")
        finished = page.evaluate("performance.now()")
        page.locator("#talk").wait_for(state="hidden")
        assert 1700 < page.evaluate("performance.now()") - finished < 4000
    # Hidden hashes fall back cleanly to the town entrance without exposing hidden projects.
    page.goto((ROOT / "index.html").as_uri() + "?hidden#ownthread")
    card.wait_for()
    assert page.evaluate("!__play.active")
    page.goto((ROOT / "index.html").as_uri() + "?landmark#beanmap")
    page.wait_for_function("window.__play?.active?.id === 'beanmap'")
    assert page.locator("#talk h2").inner_text() == "Espresso Map"
    assert card.count() == 0
    page.evaluate("Object.assign(__play.player, {x: 0, z: 21, vx: 0, vz: 0})")
    page.wait_for_function("!__play.active")
    assert page.locator("#talk h2").inner_text() == "Espresso Map"
    page.evaluate("location.hash = 'crossboard'")
    page.wait_for_function("__play.active?.id === 'crossboard'")
    assert page.locator("#talk h2").inner_text() == "Crossboard"


def check_trails(browser, motion):
    mobile = motion == "reduce"
    page = browser.new_page(viewport={"width": 390 if mobile else 980, "height": 720},
                            reduced_motion=motion, is_mobile=mobile, has_touch=mobile)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto((ROOT / "index.html").as_uri())
    page.wait_for_function("window.__play?.actor && __play.fps > 0")
    compass = page.locator("#compass")
    assert compass.is_hidden()
    page.evaluate("""() => {
        const {actor, player, cam} = __play;
        const scene = actor.hero.parent;
        const insect = scene.getObjectByName('Gate swallowtail');
        const head = actor.hero.getObjectByName('head');
        const neck = actor.hero.getObjectByName('neck');
        const jaw = actor.hero.getObjectByName('jaw');
        window.greetingPose = () => {
            const direction = jaw.getWorldPosition(new THREE.Vector3()).sub(neck.getWorldPosition(new THREE.Vector3()));
            return [insect.position.x, ...head.quaternion.toArray(), ...direction.toArray()];
        };
        for (const name of ['Moon pin', 'Leash ring', 'Barn swallow', 'Orchard fence', 'Duck pond',
                            'Paper lanterns', 'Lantern belfry', 'Workshop clock']) {
            if (!scene.getObjectByName(name)) throw Error('Missing ' + name);
        }
        window.posts = new Map();
        scene.traverse(node => {
            if (node.userData.project) posts.set(node.userData.project, node);
        });
        for (const m of __play.marks) {
            const post = posts.get(m.id);
            const position = post.getWorldPosition(new THREE.Vector3());
            const arrow = new THREE.Vector3(1,0,0).transformDirection(post.matrixWorld);
            if ((m.x - position.x) * arrow.x <= 0) throw Error('Wrong direction at ' + m.id);
        }
        window.standAt = (x,z,yaw) => {
            Object.assign(player,{x,z,heading:yaw,idle:0,vx:0,vz:0});
            Object.assign(cam,{yaw,face:null,hold:20});
        };
    }""")
    if mobile:
        pose = page.evaluate("greetingPose()")
        page.wait_for_function("__play.player.idle > 1.8")
        assert page.evaluate("greetingPose()") == pose
    else:
        # The insect crosses above her nose. Track the yaw of the actual
        # skeleton, not just the insect's position or a running action.
        page.wait_for_function("__play.player.idle > 1.65")
        left = page.evaluate("greetingPose()")
        page.wait_for_function("__play.player.idle > 4.2")
        right = page.evaluate("greetingPose()")
        assert left[0] < -.4 and right[0] > .4
        assert right[-1] - left[-1] > .09, (left, right)

    # A single turn reveals a project. On a phone, swipe around to face
    # the fence mid-greeting. A low portrait lens used to land in a poppy.
    if mobile:
        touch = page.context.new_cdp_session(page)
        for kind, x in [("touchStart", 352), ("touchMove", 25), ("touchEnd", None)]:
            points = [] if x is None else [{"x": x, "y": 358}]
            touch.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": points})
    else:
        page.keyboard.press("e")
    compass.wait_for(timeout=3000)
    if mobile:
        assert page.locator("#talk.welcome").is_visible()
        assert page.evaluate("!__play.target && __play.camera.position.y - __play.player.y > 2")
        # The meadow just inside the southern fence is visible and tappable.
        page.touchscreen.tap(195, 327)
        page.wait_for_function("__play.target?.z > 40", timeout=3000)
        page.wait_for_function("!__play.target && __play.player.z > 40")
        assert page.locator("#compass.homeward").is_visible()
    page.keyboard.press("Escape")
    page.wait_for_function("document.querySelector('#talk').hidden")
    if mobile:
        # Put a gate pillar between the camera and Tsuki. In the still
        # scene, hiding her should change the pixels through the pillar.
        page.evaluate("standAt(1.414,22.43,0)")
        page.wait_for_function("__play.player.idle > .15 && __play.cam.dist < 3.3")

        def behind_pillar(visible):
            page.evaluate("""async visible => {
                __play.actor.hero.visible = visible;
                await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
            }""", visible)
            return Image.open(BytesIO(page.screenshot(clip={"x": 179, "y": 350, "width": 32, "height": 95})))

        change = ImageChops.difference(behind_pillar(False), behind_pillar(True)).convert("L")
        assert sum(change.histogram()[16:]) > 1200
        # The same effect must leave the foreground bridge deck intact.
        # On the lower planks we should see warm wood, not the blue river.
        page.evaluate("standAt(-38,25.5,-Math.PI/2)")
        page.wait_for_function("__play.player.idle > .15")
        deck = page.screenshot(clip={"x": 160, "y": 625, "width": 70, "height": 20})
        with Image.open(BytesIO(deck)) as image:
            r, _, b = image.convert("RGB").resize((1, 1)).getpixel((0, 0))
            assert r > b + 40, (r, b)
    # At the windmill, the slope formerly buried the forefeet and left
    # both hind paws in the air. Compare the toe joints to their own ground.
    page.evaluate("standAt(-2,-56,0)")
    page.wait_for_function("__play.actor.hero.position.z === -56 && __play.actor.current === 'idle'")
    assert page.evaluate("""() => {
        const {actor, height} = __play;
        return ['foretoesL','foretoesR','hindtoesL','hindtoesR'].every(name => {
            const p = actor.hero.getObjectByName(name).getWorldPosition(new THREE.Vector3());
            const above = p.y - height(p.x,p.z);
            return above > 0 && above < .12;
        });
    }""")
    for x, z, yaw in [(55, 45.7, 3.14159), (-111.75, -12, -1.571),
                      (111.75, -12, 1.571), (0, -69.75, 0)]:
        page.evaluate("args => standAt(...args)", [x,z,yaw])
        page.keyboard.down("ArrowUp")
        page.wait_for_function("__play.player.idle > .15", timeout=3000)
        page.keyboard.up("ArrowUp")
        # Pushing squarely against the rail mustn't send her sliding along it.
        assert abs(page.evaluate("__play.player.x") - x) < .4
        assert page.evaluate("""() => {
            const {player:p, cam, marks} = __play;
            const link = document.querySelector('#compass');
            const m = marks.find(m => link.hash === '#' + m.id);
            const a = Math.atan2(m.x-p.x,p.z-m.z) - cam.yaw;
            const needle = new DOMMatrix(getComputedStyle(link.querySelector('g')).transform);
            return !link.hidden && link.classList.contains('homeward') && link.textContent.includes(m.name) &&
                Math.abs(p.x) <= 112.001 && p.z >= -70.001 && p.z <= 46.001 &&
                Math.abs(needle.a-Math.cos(a)) < .001 && Math.abs(needle.b-Math.sin(a)) < .001;
        }""")
    # At the north fence she can turn to show the way. The camera stays
    # put and a reduced-motion visitor gets just the illustrated compass.
    page.wait_for_function("__play.player.idle > 1.25")
    assert page.evaluate("""mobile => {
        const {player, cam, marks} = __play;
        const m = marks.find(m => '#' + m.id === document.querySelector('#compass').hash);
        const bearing = Math.atan2(m.x-player.x,player.z-m.z);
        return Math.abs(cam.yaw) < .001 && Math.abs(player.z + 70) < .01 &&
            (mobile ? Math.abs(player.heading) < .001 : Math.cos(bearing - player.heading) > .95);
    }""", mobile)
    page.locator("#guide-open").click()
    assert page.locator("#pin").evaluate("""pin => {
        const bounds = pin.parentElement.getBoundingClientRect(), p = pin.getBoundingClientRect();
        return !pin.hidden && p.left >= bounds.left && p.right <= bounds.right &&
            p.top >= bounds.top && p.bottom <= bounds.bottom;
    }""")
    page.keyboard.press("Escape")
    dest = compass.get_attribute("href")[1:]
    if mobile:
        compass.tap()
    else:
        compass.click()
    page.wait_for_function("id => __play.active?.id === id", arg=dest)
    assert compass.is_hidden()
    # Follow a district sign from the cross-town lane. Both choices should
    # fit the view when she reaches the fork, even on a narrow phone.
    page.evaluate("standAt(64,25.5,1.46)")
    page.wait_for_function("!__play.active")
    page.keyboard.press("Escape")
    page.wait_for_function("__play.cam.lift < .1 && document.querySelector('#talk').hidden")
    page.wait_for_function("Math.abs(__play.camera.fov - (innerWidth < innerHeight ? 62 : 50)) < .1")
    x, y = page.evaluate("""() => {
        const clock = __play.actor.hero.parent.getObjectByName('Workshop clock');
        const v = clock.getWorldPosition(new THREE.Vector3()).project(__play.camera);
        return [(1+v.x)*innerWidth/2,(1-v.y)*innerHeight/2];
    }""")
    if mobile:
        page.touchscreen.tap(x, y)
    else:
        page.mouse.click(x, y)
    page.wait_for_function("__play.target?.x === 74", timeout=3000)
    page.wait_for_function("!__play.target && __play.cam.face === null")
    assert page.evaluate("""() => ['crossboard','launchmas'].every(id => {
        const v = posts.get(id).localToWorld(new THREE.Vector3(0,2.23,0)).project(__play.camera);
        return Math.abs(v.x) < .85 && Math.abs(v.y) < .85 && v.z < 1;
    })""")
    # Leave the mouse over the sign during the walk. Several buildings
    # pass under the pointer as the camera swings into the side street.
    x, y = page.evaluate("""mobile => {
        const spot = mobile ? new THREE.Vector3(-.83,1.30,0) : new THREE.Vector3(0,2.23,0);
        const v = posts.get('crossboard').localToWorld(spot).project(__play.camera);
        return [(1+v.x)*innerWidth/2,(1-v.y)*innerHeight/2];
    }""", mobile)
    if mobile:
        page.touchscreen.tap(x, y)
    else:
        page.mouse.move(x, y)
        page.wait_for_function("document.querySelector('#stage').classList.contains('over-sign')")
        page.mouse.click(x, y)
    page.wait_for_function("__play.target?.landmarkId === 'crossboard'", timeout=3000)
    assert compass.get_attribute("href") == "#crossboard"
    page.wait_for_function("__play.active?.id === 'crossboard' && !__play.target")
    if mobile:
        page.evaluate("standAt(-74,-5,Math.PI)")
        page.wait_for_function("!__play.active && !document.querySelector('#find').hidden")
        page.keyboard.press("Escape")
        for width, height in [(320,568), (568,240)]:
            page.set_viewport_size({"width": width, "height": height})
            page.wait_for_function("""() => {
                const note = document.querySelector('#find').getBoundingClientRect();
                const bark = document.querySelector('.bark-fab').getBoundingClientRect();
                return note.height && note.bottom < innerHeight && (note.bottom < bark.top || note.right < bark.left);
            }""", timeout=2000)
    else:
        # This shortcut crosses Main Street from Workshop Row and passes other plots.
        # A keyboard visitor should reach the selected project uninterrupted.
        page.locator('.mark[data-id="ebb"]').focus()
        page.wait_for_function("__play.target?.landmarkId === 'ebb'")
        trip = page.evaluate("""async () => {
            const gaits = new Set(), stops = new Set();
            const deadline = performance.now() + 25000;
            while (__play.target && performance.now() < deadline) {
                if (__play.active) stops.add(__play.active.id);
                if (__play.toy) throw Error('An unrelated game started during the trip');
                gaits.add(__play.actor.current);
                await new Promise(requestAnimationFrame);
            }
            return [[...gaits], [...stops], !__play.target && __play.active?.id];
        }""")
        assert {"run", "trot", "walk"} <= set(trip[0]), trip
        assert set(trip[1]) <= {"crossboard", "ebb"} and trip[2] == "ebb", trip
    assert not errors, errors
    page.close()


def check_post(browser, motion):
    mobile = motion == "reduce"
    viewport = {"width": 360, "height": 780} if mobile else {"width": 1280, "height": 800}
    page = browser.new_page(viewport=viewport, has_touch=mobile, is_mobile=mobile, reduced_motion=motion)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto((ROOT / "index.html").as_uri())
    launch = page.locator("#mail-open")
    flight = page.locator("#flight")
    launch.wait_for()
    before = page.evaluate("[__play.player.x,__play.player.z]")
    launch.click()
    flight.wait_for()
    page.wait_for_function("""() => {
        const {actor} = __play, balloon = actor.hero.parent.getObjectByName('Moon balloon');
        return balloon.getObjectByName('Fox pilot') && actor.hero.position.distanceTo(balloon.position) < .01;
    }""")
    page.keyboard.press("ArrowUp")
    flight.get_by_text("Ebb", exact=True).click()
    assert flight.locator("#delivery").inner_text() == "Return to sender"
    page.keyboard.press("Enter")
    assert flight.locator("#delivery").inner_text() == "Delivered to Espresso Map"
    assert page.evaluate("[__play.player.x,__play.player.z]") == before
    if not mobile:
        page.wait_for_function("__play.actor.hero.parent.getObjectByName('Air mail').visible")
        page.keyboard.press("Escape")
        assert not flight.is_visible()
        page.wait_for_function("__play.camera.position.y < 4")
        launch.click()
        flight.get_by_text("Land at Espresso Map").click()
        page.wait_for_function("__play.active?.id === 'beanmap'")
        page.locator(".visit").click()
        check_first_game(page, motion)
        assert not launch.is_visible()
        page.keyboard.press("x")
        launch.click()
        flight.get_by_text("Next letter").click()
        page.wait_for_function("__play.camera.position.y > 21")
        page.evaluate("""() => {
            const buttons = document.querySelector('#addresses');
            buttons.lastChild.click(); // Lantern Reader
            buttons.lastChild.click(); // Advance before arriving
        }""")
        assert flight.get_by_text("Delivering…").is_visible()
        page.wait_for_function("__play.actor.hero.parent.getObjectByName('Air mail').visible")
        assert flight.get_by_text("Land at Lantern Reader").is_visible()
        flight.get_by_text("Crossboard", exact=True).wait_for()
    else:
        assert page.evaluate("!__play.actor.hero.parent.getObjectByName('Air mail').visible")
        for circuit, names in enumerate((
            ["Lantern Reader", "Crossboard", "TsukiLand"],
            ["Ebb", "Lantern Podcasts", "Launchmas"],
        )):
            for i, name in enumerate(names):
                flight.get_by_text("Fly the return route" if circuit and not i else "Next letter").tap()
                assert flight.evaluate("d => d.scrollWidth === d.clientWidth && d.scrollHeight === d.clientHeight")
                flight.get_by_text(name, exact=True).tap()
                assert flight.get_by_text("Land at " + name).is_visible()
            assert flight.locator("#delivery").inner_text() == "All letters delivered!"
        flight.get_by_text("Land at Launchmas").tap()
        page.wait_for_function("__play.active?.id === 'launchmas'")
        page.locator("#guide-open").tap()
        assert page.locator(".postmark").count() == len(PUBLIC_TOYS)
        # The southeast courtyard on Main Street is Espresso Map.
        rect = page.locator("#atlas").bounding_box()
        page.touchscreen.tap(rect["x"] + rect["width"] * .606, rect["y"] + rect["height"] * .614)
        page.wait_for_function("__play.active?.id === 'beanmap'")
        page.locator("#guide-open").tap()
        page.locator("#mill").tap()
        page.wait_for_function("document.querySelector('#hud-where').textContent === 'Mill Bridge'")
        page.evaluate("""() => {
            const {player, height, solids, actor} = __play;
            const scene = actor.hero.parent;
            for (const name of ['Lantern Mill', 'Mill Brook', 'Mill Bridge', 'Snowline', 'Spruce groves'])
                if (!scene.getObjectByName(name)) throw Error(name);
            if (height(-38,25.5) <= 0 || height(-38,32) > -1.65) throw Error('Bridge or bed');
            const route = TsukiPaths({x:4,z:-13,rx:145,rz:104},(x,z)=>Math.hypot((x-4)/145,(z+13)/104),solids);
            const steps = route(player, {x:-52,z:25.5});
            if (steps.length !== 1 || steps[0].x !== -52) throw Error('Blocked span');
            if (route.hasSightline({x:-32,z:31},{x:-44,z:31})) throw Error('Unprotected river');
            Object.assign(__play.cam, {yaw:-Math.PI/2,hold:20});
        }""")
        page.keyboard.down("Shift")
        page.keyboard.down("ArrowUp")
        page.wait_for_function("__play.player.x < -46")
        page.keyboard.up("ArrowUp")
        page.keyboard.up("Shift")
        assert abs(page.evaluate("__play.player.y") + 1.3) < .01
        # From the middle of the bridge the camera looks through a cutaway
        # post. Tap the plank behind it and check where Tsuki actually stops.
        pixel = page.evaluate("""async () => {
            const {cam, player, height, camera} = __play;
            Object.assign(player, {x:-38,z:25.5,vx:0,vz:0});
            Object.assign(cam, {yaw:0,hold:20});
            await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
            const p = new THREE.Vector3(-38,height(-38,24.5),24.5).project(camera);
            return [innerWidth*(1+p.x)/2,innerHeight*(1-p.y)/2];
        }""")
        page.touchscreen.tap(*pixel)
        page.wait_for_function("!__play.target && Math.abs(__play.player.z - 24.5) < .32")
    assert not errors, errors
    page.close()


def check_guide(browser):
    page = browser.new_page(viewport={"width": 360, "height": 780}, has_touch=True, is_mobile=True,
                            reduced_motion="reduce")
    page.goto((ROOT / "index.html").as_uri())
    guide = page.locator("#guide")
    book = page.get_by_role("button", name="Projects", exact=True)
    book.tap()
    assert guide.is_visible()
    assert guide.locator("a canvas").count() == len(PUBLIC_TOYS) == page.locator(".mark").count()
    assert guide.evaluate("""dialog => {
        const map = dialog.querySelector('.map'), stops = map.querySelectorAll('.map-stop');
        return stops.length === __play.marks.length && [...stops].every((stop,i) => {
            const {x,y,width,height} = stop.getBoundingClientRect();
            map.dispatchEvent(new PointerEvent('pointermove', {clientX:x + width/2, clientY:y + height/2}));
            return dialog.querySelector('.on-map')?.dataset.stop === __play.marks[i].id;
        });
    }""")
    assert guide.evaluate("d => d.scrollWidth === d.clientWidth")
    # Simulate a long read in the guide. The welcome should retain its reading time.
    page.evaluate("""() => {
        const now = performance.now.bind(performance);
        performance.now = () => now() + 20000;
    }""")
    page.keyboard.press("Escape")
    assert not guide.is_visible()
    page.evaluate("() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))")
    assert page.locator("#talk.welcome").is_visible()
    for project in ("lantern-podcasts", "lantern-podcasts", "beanmap"):
        book.tap()
        guide.locator(f'a[href="#{project}"]').tap()
        page.wait_for_function("id => __play.active?.id === id && !__play.target", arg=project)
        assert page.evaluate("Math.hypot(__play.player.x - __play.active.sx, __play.player.z - __play.active.sz) < .1")
        assert not guide.is_visible()
        assert page.locator("#talk h2").inner_text() == page.evaluate("__play.active.name")
        assert page.locator("#hud-where").evaluate("n => n.scrollWidth <= n.clientWidth")
        page.evaluate("__play.player.z += .5")
    page.go_back()
    page.wait_for_function("__play.active?.id === 'lantern-podcasts'")
    page.go_back()
    page.wait_for_function("!__play.active && __play.cam.portrait === 1")
    assert page.locator("#talk.welcome").is_visible()
    page.set_viewport_size({"width": 568, "height": 240})
    page.wait_for_function("__play.camera.aspect > 2")
    assert page.evaluate("""() => {
        const {player, camera} = __play;
        const crescent = new THREE.Vector3(0, 5.7, 21).project(camera);
        const paws = new THREE.Vector3(player.x, 0, player.z).project(camera);
        return crescent.y < 1 && (.5 - paws.y*.5)*innerHeight < document.querySelector('#talk').offsetTop;
    }""")


BUTTON_TEXT_CENTERED = """link => {
    const textBox = el => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const rects = [...range.getClientRects()].filter(cr => cr.width > 0 && cr.height > 0);
        return {
            top: Math.min(...rects.map(cr => cr.top)),
            bottom: Math.max(...rects.map(cr => cr.bottom)),
        };
    };
    const r = link.getBoundingClientRect();
    const box = textBox(link);
    if (Math.abs((box.top - r.top) - (r.bottom - box.bottom)) > 3) return false;
    const visit = link.parentElement?.querySelector('.visit');
    if (visit) {
        const vr = visit.getBoundingClientRect();
        if (Math.abs(vr.top - r.top) <= 1) {
            const vbox = textBox(visit);
            const mid = b => (b.top + b.bottom) / 2;
            if (Math.abs((mid(box) - r.top) - (mid(vbox) - vr.top)) > 1) return false;
        }
    }
    return true;
}"""


def check_landscape_cards(browser):
    portrait = {"width": 390, "height": 844}
    page = browser.new_page(viewport=portrait, is_mobile=True, has_touch=True, reduced_motion="reduce")
    page.route("https://**/*", lambda route: route.abort())
    for landmark in ("crossboard", "beanmap"):
        page.set_viewport_size(portrait)
        page.goto((ROOT / "index.html").as_uri() + "#" + landmark)
        link = page.locator("#talk .talk-links a").first
        link.wait_for()
        page.evaluate("document.fonts.ready")
        assert link.evaluate(BUTTON_TEXT_CENTERED), (landmark, "portrait")
        for width, height in ((667, 320), (750, 348)):
            page.set_viewport_size({"width": width, "height": height})
            assert page.locator("#stage").bounding_box() == {
                "x": 0, "y": 0, "width": width, "height": height,
            }, (landmark, width, height)
            # Allow a long card to scroll internally, then check the link can receive a tap.
            page.locator("#talk").evaluate("card => card.scrollTop = card.scrollHeight")
            assert link.evaluate(BUTTON_TEXT_CENTERED), (landmark, width, height)
            assert link.evaluate("""link => {
                const r = link.getBoundingClientRect();
                return link.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
            }"""), (landmark, width, height)


def check_wayfinding(page):
    page.evaluate("""async () => {
        const scene = __play.actor.hero.parent;
        // Inspect the text painted onto each gate's visible faces and its world-space orientation.
        for (const mark of __play.marks) {
            const front = new THREE.Vector3(mark.nx, 0, mark.nz);
            const faces = new Map();
            mark.group.traverse(mesh => {
                if (mesh.geometry?.type !== 'PlaneGeometry') return;
                const label = gateLabels.get(mesh.material.map?.image);
                if (label === mark.name || label === mark.area) {
                    faces.set(label, mesh.getWorldDirection(new THREE.Vector3()).dot(front));
                }
            });
            if (!(faces.get(mark.name) > .99 && faces.get(mark.area) < -.99))
                throw Error('Gate labels face the wrong way at ' + mark.name);
        }
        const reader = document.querySelector(".mark[data-id='lantern-reader']");
        if (reader.nextElementSibling?.dataset.id !== 'lantern-podcasts')
            throw Error('Lantern keyboard tour starts out of order');
        // Tsuki can walk the middle of the cross-street and turn onto Workshop Row.
        for (const solid of __play.solids) {
            const x = Math.max(64, Math.min(74, solid.x));
            const z = Math.max(12, Math.min(25.5, solid.z));
            if (Math.min(Math.hypot(solid.x-x, solid.z-25.5), Math.hypot(solid.x-74, solid.z-z)) < solid.r + .4)
                throw Error('Workshop junction is blocked');
        }
        const {camera, cam, player, height} = __play;
        Object.assign(player, {x: 0, z: 25.5, y: height(0, 25.5), vx: 0, vz: 0, speed: 0});
        // From the follow camera on the cross-street, the crown of each landmark must
        // lie down the lane and have a clear view up to its own roof or bunting.
        for (const [name, east] of [['ReaderBeacon', -1], ['RibbonSpool', 1]]) {
            Object.assign(cam, {yaw: east * Math.PI/2, hold: 60, face: null});
            player.heading = cam.yaw;
            for (let f = 0; f < 24; f++) await new Promise(requestAnimationFrame);
            const eye = camera.position;
            const bounds = new THREE.Box3().setFromObject(scene.getObjectByName(name));
            const crown = bounds.getCenter(new THREE.Vector3());
            crown.y = bounds.max.y - .75;
            const aim = crown.sub(eye);
            if (east * aim.x <= 0 || Math.abs(aim.z / aim.x) > .20)
                throw Error(name + ' is outside the crossroads view');
            const ray = new THREE.Raycaster(eye, aim.clone().normalize(), .1, aim.length() - 4);
            const scenery = [];
            scene.traverseVisible(mesh => {
                if (mesh.isMesh && !mesh.isInstancedMesh && mesh.material.depthWrite) scenery.push(mesh);
            });
            if (ray.intersectObjects(scenery, false).length) throw Error(name + ' is obscured at the crossroads');
        }
    }""")


def check_town(browser, width, height, density, motion):
    page = browser.new_page(
        viewport={"width": width, "height": height}, device_scale_factor=density, reduced_motion=motion
    )
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    def record_console(message):
        if message.type == "error" and ("THREE" in message.text or "WebGL" in message.text):
            errors.append(message.text)

    page.on("console", record_console)
    page.route("https://**/*", lambda route: route.abort())
    page.add_init_script("""window.gateLabels = new WeakMap();
            const fillText = CanvasRenderingContext2D.prototype.fillText;
            CanvasRenderingContext2D.prototype.fillText = function(label, ...args) {
                gateLabels.set(this.canvas, label);
                return fillText.call(this, label, ...args);
            };""")
    track_frames(page)
    page.goto((ROOT / "index.html").as_uri())
    page.wait_for_function("window.__play && __play.fps > 0")
    check_fonts(page, ["400 16px Figtree", "700 16px Figtree", "600 16px Spectral"])
    check_resume(page)
    page.keyboard.press("Escape")
    page.wait_for_function("document.querySelector('#talk').hidden && __play.cam.lift < .1")
    if (width, height) == (1280, 800):

        # Stand west of Main Street's east shop looking down the row so near and far roofs overlap.
        page.evaluate("""async () => {
          const {player, cam} = __play;
          const saved = {x: player.x, z: player.z, yaw: cam.yaw, hold: cam.hold, face: cam.face};
          Object.assign(player, {x: 4, z: 10, vx: 0, vz: 0});
          Object.assign(cam, {yaw: Math.PI / 2, hold: 10, face: null});
          for (let f = 0; f < 3; f++) await new Promise(requestAnimationFrame);
          try {
            const marks = __play.marks.filter(m => m.button.style.left !== '-9999px');
            for (let i = 0; i < marks.length; i++) for (let j = i+1; j < marks.length; j++) {
              const a = marks[i].button.getBoundingClientRect(), b = marks[j].button.getBoundingClientRect();
              const left = Math.max(0,a.left,b.left), top = Math.max(0,a.top,b.top);
              const right = Math.min(innerWidth,a.right,b.right), bottom = Math.min(innerHeight,a.bottom,b.bottom);
              if (right-left < 2 || bottom-top < 2) continue;
              const hits = document.elementsFromPoint((left+right)/2,(top+bottom)/2)
                  .filter(el => el.matches('.mark'));
              if (hits.length < 2) continue;
              const depth = el => {
                const m = __play.marks.find(m => m.button === el), c = __play.cam;
                return (m.x-__play.player.x)*Math.sin(c.yaw) - (m.z-__play.player.z)*Math.cos(c.yaw);
              };
              // Compare roofs with clearly separated depths. Pitch accounts for minor
              // differences between ground centres and higher roof centres.
              if (hits.some(el => depth(el) < depth(hits[0])-2)) throw Error('Far roof intercepts the near roof');
              return;
            }
            throw Error('Expected two overlapping projected buildings');
          } finally {
            Object.assign(player, {x: saved.x, z: saved.z, vx: 0, vz: 0});
            Object.assign(cam, {yaw: saved.yaw, hold: saved.hold, face: saved.face});
            for (let f = 0; f < 2; f++) await new Promise(requestAnimationFrame);
          }
        }""")
        cdp = page.context.new_cdp_session(page)
        for scale in (2, 1):
            cdp.send("Emulation.setDeviceMetricsOverride", {
                "width": width, "height": height, "deviceScaleFactor": scale, "mobile": False,
            })
            page.wait_for_function("scale => scale === 2 ? scene.width > innerWidth : scene.width === innerWidth", arg=scale)
        # Start on a pickable roof, even if part of its button sits offscreen.
        x, y = page.evaluate("""() => {
            for (let y = 80; y < innerHeight - 80; y += 10)
                for (let x = 16; x < innerWidth - 120; x += 10)
                    if (document.elementFromPoint(x, y)?.closest('.mark')) return [x, y];
            throw Error('No pickable building');
        }""")
        yaw = page.evaluate("__play.cam.yaw")
        page.mouse.move(x, y)
        page.mouse.down(button="right")
        assert page.locator("#scene").evaluate("node => getComputedStyle(node).cursor === 'grabbing'")
        page.mouse.move(x + 90, y, steps=4)
        page.mouse.up(button="right")
        page.evaluate("() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))")
        assert abs(page.evaluate("__play.cam.yaw") - yaw) > .3
        assert page.evaluate("__play.target === null")
        page.evaluate("yaw => __play.cam.yaw = yaw", yaw)
    assert page.evaluate("!!__play.actor")
    # Inspect actual scene nodes in the direct-file walk.
    page.evaluate("""() => {
        const scene = __play.actor.hero.parent;
        for (const name of ['TownGateway', 'LanternHeron', 'WindmillSails', 'RibbonSpool',
            'LaneElm', 'PondMallard', 'ReaderBeacon']) {
            if (!scene.getObjectByName(name)?.geometry?.attributes.color) throw Error('Missing ' + name);
        }
        if (!__play.marks.every(m => m.group.getObjectByName('YardPennon'))) throw Error('Yard standards');
        // Tsuki can cross the empty paving where the old left-hand props stood.
        for (const id of ['ebb', 'launchmas']) {
            const {group} = __play.marks.find(m => m.id === id);
            const p = group.localToWorld(new THREE.Vector3(-2.5, 0, 1.1));
            if (__play.solids.some(s => Math.hypot(s.x-p.x, s.z-p.z) < s.r + .4))
                throw Error(id + ' left an invisible obstacle beside the door');
        }
    }""")
    assert set(page.evaluate("[...__play.actor.actions.keys()]")) >= {
        "idle", "walk", "trot", "run", "sit", "rise", "jump", "land", "brake", "turn", "sniff", "discover"
    }
    # A malformed sculpt can disappear even when the rest of the town renders.
    page.evaluate("""() => {
        const {hero} = __play.actor;
        let skins = 0, shapes = 0, brindled = false;
        hero.traverse(node => {
            if (!node.isMesh) return;
            const {geometry} = node;
            if (node.isSkinnedMesh) skins++;
            if (node.morphTargetInfluences?.length) shapes++;
            const {position, normal, color} = geometry.attributes;
            if (node.material.name === 'Tsuki short coat' && node.material.map && color) {
                let darkest = 1, lightest = 0;
                for (let i = 0; i < color.count; i++) {
                    const red = color.getX(i);
                    darkest = Math.min(darkest, red);
                    lightest = Math.max(lightest, red);
                }
                brindled = darkest < .70 && lightest - darkest > .10;
            }
            for (const attr of [position, normal, color].filter(Boolean)) {
                const count = attr.isInstancedBufferAttribute ? geometry.instanceCount : position.count;
                if (attr.count !== count || !attr.array.every(Number.isFinite)) {
                    throw Error("Invalid Tsuki mesh attributes");
                }
            }
            if (geometry.index && geometry.index.array.some(i => i >= position.count)) {
                throw Error("Tsuki triangle references a missing vertex");
            }
        });
        if (!skins || !shapes) throw Error("Missing exported skin or facial shapes");
        if (!brindled) throw Error("The grain texture must multiply the torso's brindle pigment");
    }""")
    if motion == "no-preference":
        # Exercise actual scene changes as well as the messages in the DOM.
        # Use fresh groups so the player's discoveries still happen on entry.
        page.evaluate("""() => {
            function visibleScene(group) {
                group.updateMatrixWorld(true);
                const rows = [];
                group.traverseVisible(node => {
                    if (!node.isMesh) return;
                    if (!node.matrixWorld.elements.every(Number.isFinite)) throw Error('Invalid prop transform');
                    rows.push([node.id, node.matrixWorld.elements, node.material.color?.getHex(), node.material.opacity]);
                });
                return JSON.stringify(rows);
            }
            for (const {id} of __play.marks) {
                const group = new THREE.Group();
                const exhibit = TsukiExhibits[id](group, () => {});
                exhibit.tick(0, 0);
                const rider = id === 'github' && group.getObjectByName('FerryOctopus');
                if (id === 'github' && (!rider || rider.visible)) throw Error('Expected octopus hidden in shaft');
                const still = visibleScene(group);
                exhibit.tick(1.4, 1/60);
                const animated = visibleScene(group);
                if (still === animated) throw Error(id + ' has no visible animation');
                exhibit.egg.reveal();
                exhibit.tick(1.4, 0);
                const found = visibleScene(group);
                if (found === animated) throw Error(id + ' discovery did not change the scene');
                exhibit.egg.reveal();
                exhibit.tick(1.4, 0);
                if (visibleScene(group) !== found) throw Error(id + ' repeat discovery changed the scene');
                if (rider) {
                    const start = rider.position.clone();
                    exhibit.tick(1.5, 1.5);
                    if (!rider.visible || rider.position.y <= start.y + 1) throw Error('Octopus did not climb');
                    exhibit.tick(10, 8.5);
                    const docked = visibleScene(group);
                    exhibit.tick(20, 10);
                    if (visibleScene(group) !== docked) throw Error('Ferry drifted from dock');
                }
            }
        }""")
    pixels = page.locator("#scene").evaluate("c => [c.width, c.height]")
    assert pixels[0] >= width and pixels[1] >= height
    assert pixels[0] * pixels[1] <= 4_200_000
    if density >= 2 and width * height <= 1_050_000:
        assert pixels == [2 * width, 2 * height]
    center = page.screenshot(clip={"x": width // 4, "y": height // 4,
                                   "width": width // 2, "height": height // 2})
    with Image.open(BytesIO(center)) as image:
        assert all(high - low > 32 for low, high in image.convert("RGB").getextrema())
    # Picking uses CSS coordinates while the canvas buffer uses device pixels.
    page.mouse.click(width * 0.47, height * 0.78)
    page.wait_for_function("__play.target !== null")
    yaw = page.evaluate("__play.cam.yaw")
    page.mouse.move(width * 0.35, height * 0.81)
    page.mouse.down(button="right")
    page.mouse.move(width * 0.52, height * 0.81, steps=4)
    page.mouse.up(button="right")
    page.wait_for_function("yaw => Math.abs(__play.cam.yaw - yaw) > 0.1", arg=yaw)
    start = page.evaluate("__play.player.z")
    page.keyboard.down("ArrowUp")
    page.wait_for_function("start => __play.player.z < start - 0.3", arg=start)
    if motion == "no-preference":
        # Check the exported paw cadence at cruising speed through each real input.
        for modifier, gait, speed, slowest, fastest in (
            ("c", "walk", 1.25, 1.9, 2.4),
            (None, "trot", 3.4, 2.9, 3.5),
            ("Shift", "run", 6.0, 3.8, 4.5),
        ):
            if modifier:
                page.keyboard.down(modifier)
            page.wait_for_function("""([gait, speed]) => __play.actor.current === gait
                && Math.abs(__play.player.speed - speed) < .05""", arg=[gait, speed])
            cadence = page.evaluate("""gait => {
                const action = __play.actor.actions.get(gait);
                return action.timeScale / action.getClip().duration;
            }""", gait)
            assert slowest < cadence < fastest, (gait, cadence)
            if modifier:
                page.keyboard.up(modifier)
    page.keyboard.up("ArrowUp")
    page.keyboard.press("Space")
    page.wait_for_function("!__play.player.grounded")
    page.wait_for_function("__play.player.grounded")
    # A building across the fountain must get a walkable route even though
    # the straight line from Tsuki's starting point crosses the basin.
    page.evaluate("""() => {
        Object.assign(__play.player, {x: 4, z: 10, vx: 0, vz: 0});
        document.querySelector('.mark[data-id="ebb"]').focus();
    }""")
    page.wait_for_function("__play.target !== null")
    page.evaluate("""() => {
        const {player, target, solids} = __play;
        let from = player;
        for (const to of target.path) {
            const dx = to.x-from.x, dz = to.z-from.z;
            for (const s of solids) {
                const t = Math.max(0, Math.min(1, ((s.x-from.x)*dx+(s.z-from.z)*dz)/(dx*dx+dz*dz || 1)));
                if (Math.hypot(from.x + t*dx - s.x, from.z + t*dz - s.z) < s.r + 0.395) {
                    throw Error('Route runs through scenery');
                }
            }
            from = to;
        }
    }""")
    page.evaluate("""() => {
        const route = TsukiPaths({x:0,z:0,rx:12,rz:12}, (x,z) => Math.hypot(x,z)/12, [{x:0,z:0,r:2.7}]);
        const nearRim = {x:0,z:3.15};
        for (const start of [{x:0,z:3.6}, {x:0,z:-4}]) {
            const end = route(start, nearRim).at(-1);
            if (!end || end.z !== nearRim.z || end.x !== nearRim.x) throw Error('Walkable tap moved away from fountain rim');
        }
    }""")
    ids = page.evaluate("__play.marks.map(m => m.id)")
    assert set(ids) == set(PUBLIC_TOYS)
    assert page.evaluate("['lawn','work','old'].map(z=>__play.marks.filter(m=>m.zone===z).length)") == [3, 2, 2]
    # Every visible marker and all eight biscuits stay reachable, and clues mention no hidden projects.
    page.evaluate("""() => {
        const forbidden = ['Ownthread', 'LanternOS', 'Crash School', 'Ownbench', 'Commander', 'The Gazette', 'Source Well'];
        for (const fact of __play.facts) {
            if (forbidden.some(name => fact.fact.includes(name))) throw Error('Hidden project in biscuit: ' + fact.fact);
            if (__play.solids.some(s => Math.hypot(fact.x - s.x, fact.z - s.z) < s.r + .35))
                throw Error('Blocked biscuit at ' + fact.x + ',' + fact.z);
        }
    }""")
    for landmark in ids:
        page.evaluate("id => location.hash = id", landmark)
        page.wait_for_function("id => __play.active?.id === id", arg=landmark)
        assert page.locator("#talk .speech-area").text_content().startswith("Mark · ")
        assert page.locator("#town-announcement").text_content().startswith("Mark at ")
        assert page.locator("#talk h2").inner_text() == page.evaluate("__play.active.name")
        assert page.evaluate("__play.active.blurb === document.querySelector('.talk-text .measure').textContent")
        if motion == "reduce":
            assert page.locator(".spoken").inner_text() == page.evaluate("__play.active.blurb")
            assert page.locator(".speech").evaluate("node => getComputedStyle(node).animationName") == "none"
        # Place Tsuki on a walkable patch within sniffing distance. The first
        # discovery shows a separate message and leaves the project card intact.
        page.evaluate("""() => {
            const m = __play.active, egg = m.exhibit.egg;
            const x = m.x + m.nz * egg.x + m.nx * egg.z, z = m.z - m.nx * egg.x + m.nz * egg.z;
            for (let r = 0; r <= 2; r += 0.2) {
                for (let i = 0; i < 24; i++) {
                    const sx = x + r * Math.cos(i*Math.PI/12), sz = z + r * Math.sin(i*Math.PI/12);
                    if (TsukiPlots.contains(m, sx, sz) && __play.solids.every(s => Math.hypot(sx-s.x, sz-s.z) > s.r+0.41)) {
                        Object.assign(__play.player, {x: sx, z: sz, vx: 0, vz: 0});
                        return;
                    }
                }
            }
            throw Error('Unreachable discovery in ' + m.id);
        }""")
        if landmark in TOYS:
            # First arrival on the marker protects this project, even after playing elsewhere.
            page.evaluate("() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))")
            assert page.evaluate("!__play.toy && getComputedStyle(document.querySelector('#talk')).opacity === '1'"), landmark
            # Return to the same marker on a second visit. Skip reveals at once.
            revisit_plot(page)
            page.wait_for_function("id => __play.toy?.id === id && __play.toy.state === 'playing'", arg=landmark, timeout=3000)
            assert page.locator("#toy").is_visible() and not page.evaluate("__play.active.exhibit.egg.found")
            if motion == "reduce":
                page.locator("#toy-skip").click()
            else:
                page.keyboard.press("x")
            page.wait_for_function("__play.toy.state === 'done'")
            assert page.locator("#toy").is_hidden()
        else:
            assert page.evaluate("__play.toy === null && !__play.active.exhibit.toy")
        page.wait_for_function("__play.active?.exhibit.egg.found")
        if landmark == "ownthread" and motion != "reduce":
            # Leave before the loom opens the pocket, then come back for Mark's line.
            page.evaluate("location.hash = 'github'")
            page.wait_for_function("__play.active?.id === 'github'")
            page.evaluate("location.hash = 'ownthread'")
            page.wait_for_function("__play.active?.id === 'ownthread'")
        page.wait_for_function("!document.querySelector('#find').hidden && document.querySelector('#find strong')?.textContent === __play.active.exhibit.egg.title")
        assert page.locator("#find .find-speaker").text_content() == "Mark"
        assert page.locator("#find strong").inner_text() == page.evaluate("__play.active.exhibit.egg.title")
        assert page.locator("#talk").is_visible()
    page.evaluate("""() => {
        const fact = __play.facts[7];
        Object.assign(__play.player, {x: fact.x, z: fact.z, vx: 0, vz: 0});
    }""")
    page.wait_for_function("__play.found.has(7)")
    assert page.locator("#find .find-speaker").text_content() == "Mark"
    assert page.locator("#find span").text_content() == page.evaluate("__play.facts[7].fact")
    # Cross the threshold under normal keyboard control, metres before the door.
    page.evaluate("""() => {
        const m = __play.marks.find(m => m.id === 'lantern-reader');
        Object.assign(__play.player, { x: m.x + m.nx * 14, z: m.z, vx: 0, vz: 0 });
        __play.cam.yaw = m.yaw;
    }""")
    page.wait_for_function("__play.active === null")
    page.keyboard.down("ArrowUp")
    page.wait_for_function("__play.active?.id === 'lantern-reader'")
    page.keyboard.up("ArrowUp")
    assert page.evaluate("Math.hypot(__play.player.x - __play.active.x, __play.player.z - __play.active.z) > 9")
    talk_link = page.locator("#talk a").first
    assert talk_link.get_attribute("href") == "https://lanternreader.com/?utm_source=marklinsey.com&utm_medium=referral"
    assert talk_link.evaluate(BUTTON_TEXT_CENTERED)
    if motion != "reduce":
        assert page.locator(".speech").evaluate("node => getComputedStyle(node).animationName") == "scroll-in"
        page.wait_for_function("document.querySelector('.spoken').textContent === __play.active.blurb")
    # Focusing a building sends Tsuki around its gate and across the plot.
    page.locator('.mark[data-id="lantern-reader"]').focus()
    # Preserve a manually held view through the last steps of a route.
    page.evaluate("Object.assign(__play.cam, {yaw: 0.7, hold: 12})")
    page.wait_for_function("__play.target === null && __play.active && Math.hypot(__play.player.x - __play.active.sx, __play.player.z - __play.active.sz) < .4")
    assert abs(page.evaluate("__play.cam.yaw") - 0.7) < 0.01
    check_wayfinding(page)
    assert not errors, errors


# ---------- toys ----------

TOY_HELPERS = """
    window.__marker = () => {
        const m = __play.active, e = m.exhibit.egg;
        return {x: m.x + m.nz*e.x + m.nx*e.z, z: m.z - m.nx*e.x + m.nz*e.z};
    };
    // Point the camera at a goal each frame so a held arrow key walks there.
    window.__steer = goal => {
        const token = window.__steer.token = {};
        (function aim() {
            if (window.__steer.token !== token) return;
            const p = __play.player, g = goal === 'marker' ? __marker() : goal;
            Object.assign(__play.cam, {yaw: Math.atan2(g.x - p.x, p.z - g.z), hold: 1, face: null});
            requestAnimationFrame(aim);
        })();
    };
    window.__unsteer = () => { window.__steer.token = null; __play.cam.hold = 0; };
    // The exhibit's moving parts, for checking what animates and what holds still.
    // With prop set, only the prop that carries the speech bubble.
    window.__snapshot = (prop) => {
        const rows = [];
        let root = __play.active.group;
        if (prop) root.traverse(node => { if (node.isSprite) root = node.parent; });
        root.updateMatrixWorld(true);
        root.traverseVisible(node => { if (node.isMesh) rows.push(node.matrixWorld.elements.map(v => v.toFixed(4))); });
        return JSON.stringify(rows);
    };
    // The notification or order showing in a speech bubble over the exhibit.
    window.__bubble = () => {
        let text = '';
        __play.active.group.traverseVisible(node => { if (node.isSprite && node.userData.text) text = node.userData.text; });
        return text;
    };
"""


def count_audio(page):
    # Record every audio context, so sound can be shown to wait for a gesture.
    page.add_init_script("""for (const name of ['AudioContext', 'webkitAudioContext']) {
        const Real = window[name];
        if (!Real) continue;
        window[name] = class extends Real { constructor(...a) { super(...a); window.__audioContexts = (window.__audioContexts || 0) + 1; } };
    }""")


def revisit_plot(page):
    position = page.evaluate("""() => {
        const {x, z} = __play.player;
        Object.assign(__play.player, {x: 0, z: 21, vx: 0, vz: 0});
        return {x, z};
    }""")
    page.wait_for_function("!__play.active")
    page.evaluate("position => Object.assign(__play.player, position)", position)
    page.wait_for_function("__play.active !== null")


def open_toy_page(browser, landmark, width=1280, height=800, motion="no-preference", touch=False):
    # Each visit is independent. Unload earlier towns so their WebGL loops don't
    # compete with this game's real-time checks. Keep Chrome's test tabs alive.
    for context in browser.contexts:
        for previous in context.pages:
            if previous.url != "about:blank":
                previous.goto("about:blank")
    page = browser.new_page(viewport={"width": width, "height": height}, reduced_motion=motion,
                            has_touch=touch, is_mobile=touch, device_scale_factor=3 if touch else 1)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("https://**/*", lambda route: route.abort())
    if landmark not in PUBLIC_TOYS:
        page.route("**/js/data.js", lambda route: route.fulfill(
            content_type="application/javascript", body=full_catalog_data_js()))
    count_audio(page)
    page.goto((ROOT / "index.html").as_uri() + "#" + landmark)
    page.wait_for_function("id => window.__play?.active?.id === id && __play.fps > 0", arg=landmark)
    page.evaluate(TOY_HELPERS)
    # Exercise the individual games on return visits, without replaying the reading pause.
    revisit_plot(page)
    return page, errors


HIDE_TAB = """() => {
    Object.defineProperty(document, 'hidden', {value: true, configurable: true});
    document.dispatchEvent(new Event('visibilitychange'));
}"""
SHOW_TAB = "() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); }"


def open_mic_toy(browser, deferred=False):
    """Commander at its marker, with a real MediaStream for a microphone; deferred waits for __grant()."""
    page, errors = open_toy_page(browser, "commander")
    page.evaluate("""deferred => {
        window.__stopped = 0;
        Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: () => new Promise(grant => {
            window.__grant = () => {
                const stream = new AudioContext().createMediaStreamDestination().stream;
                for (const track of stream.getTracks()) {
                    const stop = track.stop.bind(track);
                    track.stop = () => { window.__stopped++; stop(); };
                }
                grant(stream);
            };
            if (!deferred) window.__grant();
        }) } });
    }""", deferred)
    stand_at_marker(page)
    return page, errors


def walk_to_marker(page):
    """Walk from the doorstep to the brass marker with the arrow key."""
    page.evaluate("__steer('marker')")
    page.keyboard.down("ArrowUp")
    page.wait_for_function("__play.toy !== null", timeout=15000)
    page.keyboard.up("ArrowUp")
    page.evaluate("__unsteer()")


def stand_at_marker(page):
    page.evaluate("() => { const m = __marker(); Object.assign(__play.player, {x: m.x, z: m.z, vx: 0, vz: 0}); }")
    page.wait_for_function("__play.toy?.state === 'playing'")


def line(page):
    return page.locator("#toy-line").inner_text()


def finish_with_barks(page, press):
    for barks in range(1, 4):
        press()
        page.wait_for_timeout(400)
        if line(page).startswith("They heard “FORM UP!”"):
            # The winning line holds for a beat before the discovery.
            assert page.evaluate("__play.toy.state") == "playing" and page.evaluate("__bubble()") == "FORM UP!"
            page.wait_for_function("__play.toy.state === 'done'")
            return barks
        assert line(page).startswith("They heard"), "The first bark is always misheard"
    raise AssertionError("The order did not land within three barks")


def walk_to(page, spot):
    page.evaluate("spot => __steer(spot)", spot)
    page.keyboard.down("ArrowUp")
    page.wait_for_function("s => Math.hypot(__play.player.x - s.x, __play.player.z - s.z) < .5", arg=spot, timeout=10000)
    page.keyboard.up("ArrowUp")
    page.evaluate("__unsteer()")


def check_ball_sighting(browser, motion):
    page = browser.new_page(viewport={"width": 760, "height": 580}, reduced_motion=motion)
    count_audio(page)
    page.goto((ROOT / "index.html").as_uri())
    page.wait_for_function("window.__play?.actor && __play.fps > 0")
    start_z = page.evaluate("""() => {
        const {actor, player, cam} = __play;
        window.ball = actor.hero.parent.getObjectByName('TennisBall');
        window.stand = (dx, dz, heading = Math.atan2(-dx, dz)) => {
            Object.assign(player, {x: ball.position.x + dx, z: ball.position.z + dz, heading, idle: 0, vx: 0, vz: 0});
            Object.assign(cam, {yaw: heading, hold: 2, face: null});
        };
        window.woofs = [];
        const bark = actor.bark, pose = actor.pose;
        actor.bark = () => { woofs.push(player.speed); bark(); };
        actor.pose = (...args) => {
            if (player.speed > .5 && Math.abs(args[2].gazeYaw) > .08) window.lookedWhileMoving = true;
            pose(...args);
        };
        return ball.position.z;
    }""")
    # Close, but behind her. Then facing it, with the fountain bench in between.
    for placement in ("stand(0, 4, Math.PI)", "stand(4, -2.4)"):
        page.evaluate(placement)
        page.wait_for_function("__play.player.idle > .6")
        assert page.evaluate("woofs.length === 0 && !__play.target")

    page.evaluate("stand(-1.8, 9.5, 0)")
    page.keyboard.down("ArrowUp")
    page.wait_for_function("woofs.length && window.lookedWhileMoving")
    assert page.evaluate("woofs.length === 1 && woofs[0] > .5 && !__play.target")
    page.keyboard.up("ArrowUp")
    page.wait_for_function("__play.target?.ballApproach")
    page.keyboard.down("ArrowLeft")
    page.wait_for_function("!__play.target")
    page.keyboard.up("ArrowLeft")
    # Turning back nearby must not immediately restart the interrupted approach.
    page.evaluate("stand(-1, 4)")
    page.wait_for_function("__play.player.idle > 1.5")
    assert page.evaluate("woofs.length === 1 && !__play.target")

    page.evaluate("stand(0, 12)")
    page.wait_for_function("__play.player.idle > .3")
    page.evaluate("stand(-1, 6)")
    page.wait_for_function("woofs.length === 2 && __play.target?.ballApproach")
    page.wait_for_function("!__play.target && __play.actor.current === 'sniff'")
    assert page.evaluate("Math.hypot(ball.position.x - __play.player.x, ball.position.z - __play.player.z) < 1.4")
    assert page.evaluate("z => ball.position.z === z && woofs.length === 2 && !window.__audioContexts", start_z)


def check_ball_chase(browser, motion):
    page = browser.new_page(viewport={"width": 760, "height": 580}, has_touch=True, reduced_motion=motion)
    page.goto((ROOT / "index.html").as_uri())
    page.wait_for_function("window.__play?.actor && __play.fps > 0")
    home_z = page.evaluate("""() => {
        const {player, cam, actor} = __play;
        window.ball = actor.hero.parent.getObjectByName('TennisBall');
        Object.assign(player, {x: ball.position.x - 1, z: ball.position.z + 2, heading: 0});
        cam.yaw = 0;
        // Sample the actual frames, including brief bounces and the instant
        // of the sniff. Browser automation can miss these on a busy machine.
        window.watchThrow = () => {
            const fromZ = ball.position.z, playerZ = player.z;
            const trace = window.throwTrace = {seen: false, peak: ball.position.y, earlyDrift: 0};
            function sample() {
                if (__play.target?.ballChase) {
                    trace.seen = true;
                    trace.peak = Math.max(trace.peak, ball.position.y);
                    if (fromZ > playerZ && ball.position.z > playerZ) {
                        trace.earlyDrift = Math.max(trace.earlyDrift, Math.abs(player.z - playerZ));
                    }
                } else if (trace.seen) {
                    trace.catch = {z: ball.position.z, clip: actor.current,
                        gap: Math.hypot(ball.position.x - player.x, ball.position.z - player.z)};
                    return;
                }
                requestAnimationFrame(sample);
            }
            sample();
        };
        watchThrow();
        return ball.position.z;
    }""")
    page.keyboard.press("b")
    page.wait_for_function("throwTrace.catch")
    end_z = page.evaluate("throwTrace.catch.z")
    assert end_z > home_z + 5
    if motion == "reduce":
        assert page.evaluate("ball.rotation.x === 0")
    else:
        assert page.evaluate("throwTrace.peak > .35 && ball.rotation.x > 0")
    assert page.evaluate("throwTrace.catch.gap < 1.2")

    # Throw it back from the fountain side. Tsuki watches it pass, follows it
    # home, and noses the resting ball instead of racing ahead and sniffing air.
    page.evaluate("""() => {
        Object.assign(__play.player, {x: ball.position.x + .4, z: ball.position.z - 5, heading: Math.PI});
        Object.assign(__play.cam, {yaw: Math.PI, face: null, hold: 3});
        watchThrow();
    }""")
    page.wait_for_function("Math.abs(__play.actor.hero.position.z - __play.player.z) < .1")
    x, y = page.evaluate("""() => {
        const p = ball.position.clone().project(__play.camera);
        return [(p.x + 1) * innerWidth / 2, (1 - p.y) * innerHeight / 2];
    }""")
    page.touchscreen.tap(x, y)
    page.wait_for_function("throwTrace.catch")
    assert page.evaluate("throwTrace.earlyDrift < .05")
    assert page.evaluate("z => throwTrace.catch.z === z && throwTrace.catch.clip === 'sniff'", home_z)
    assert page.evaluate("throwTrace.catch.gap < 1.2")

    # Steering takes control back immediately on another throw.
    page.keyboard.press("b")
    page.wait_for_function("__play.target?.ballChase")
    page.keyboard.down("ArrowRight")
    page.wait_for_function("!__play.target")
    page.keyboard.up("ArrowRight")
    page.wait_for_function("z => ball.position.z === z", arg=end_z)
    assert page.evaluate("Math.abs(__play.player.z - ball.position.z) > 3 && !__play.toy")


def check_toys_by_keyboard(browser):
    # Commander: B commands the army; the first bark is misheard, the third lands.
    page, errors = open_toy_page(browser, "commander")
    assert page.evaluate("!window.__audioContexts"), "No sound may be prepared before a gesture"
    assert "B barks" in page.locator(".controls").inner_text()
    walk_to_marker(page)
    assert page.evaluate("__play.toy") == {"id": "commander", "state": "playing", "spots": []}
    assert page.locator("#toy-heading").inner_text() == "Bark an order. They mostly listen."
    assert line(page) == "Eight soldiers, awaiting orders."
    assert page.locator("#town-announcement").text_content() == "Commander. Bark an order. They mostly listen. Eight soldiers, awaiting orders."
    # Only one dark panel while a toy plays; the project card steps aside but stays reachable by Tab.
    assert page.evaluate("getComputedStyle(document.querySelector('#talk')).opacity") == "0"
    assert page.evaluate("getComputedStyle(document.querySelector('#talk')).display") != "none"
    assert page.evaluate("document.activeElement === document.body"), "The card must not take focus"
    assert page.evaluate("!window.__audioContexts")
    buttons = page.locator("#toy .toy-row button").all_inner_texts()
    assert buttons[0].startswith("Bark") and buttons[1] == "Use your mic"
    height = page.locator("#toy").bounding_box()["height"]
    page.keyboard.press("b")
    page.wait_for_function("__play.actor.barking")
    assert page.evaluate("window.__audioContexts === 1")
    page.wait_for_function("document.querySelector('#toy-line').textContent.startsWith('They heard')")
    first = page.evaluate("__bubble()")
    assert first.endswith("?") and page.evaluate("__play.toy.state") == "playing"
    assert page.locator("#town-announcement").text_content() == line(page)
    assert abs(page.locator("#toy").bounding_box()["height"] - height) < 1, "The card keeps its height"
    # Leaving mid-toy puts the game away; returning to the marker restarts it.
    page.evaluate("location.hash = 'crash'")
    page.wait_for_function("__play.active?.id === 'crash' && __play.toy === null")
    assert page.locator("#toy").is_hidden() and page.locator("#talk").is_visible()
    page.evaluate("location.hash = 'commander'")
    page.wait_for_function("__play.active?.id === 'commander'")
    walk_to_marker(page)
    assert line(page) == "Eight soldiers, awaiting orders." and page.evaluate("__bubble()") == ""
    page.wait_for_timeout(400)
    page.evaluate("Math.random = () => 0")
    assert finish_with_barks(page, lambda: page.keyboard.press("b")) == 3
    page.wait_for_function("__play.active.exhibit.egg.found && document.querySelector('#find strong')?.textContent === __play.active.exhibit.egg.title")
    assert page.locator("#toy").is_hidden() and page.locator("#talk").is_visible()
    assert not errors, errors

    # The Bench: walk to each slip, read it, and bark beside the planted one.
    page, errors = open_toy_page(browser, "bench")
    walk_to_marker(page)
    toy = page.evaluate("__play.toy")
    assert toy["state"] == "playing" and len(toy["spots"]) == 3
    assert page.locator("#toy-buttons button").all_inner_texts() == ["1", "2", "3"]
    # Away from the slips, on the same plot, a bark accuses nobody.
    page.evaluate("() => Object.assign(__play.player, {x: __play.active.sx, z: __play.active.sz, vx: 0, vz: 0})")
    page.wait_for_timeout(100)
    page.keyboard.press("b")
    page.wait_for_function("document.querySelector('#toy-line').textContent === 'Bark beside a slip to accuse it.'")
    read = set()
    for i, spot in enumerate(toy["spots"], 1):
        walk_to(page, spot)
        page.wait_for_function("n => document.querySelector('#toy-line').textContent.startsWith('Slip ' + n + ': “')", arg=i)
        read.add(line(page).split("“")[1].rstrip("”"))
        yaw = page.evaluate("__play.cam.yaw")
        page.wait_for_timeout(250)
        page.keyboard.press("b")
        page.wait_for_timeout(300)
        if line(page).startswith("Guilty"):
            page.wait_for_function("__play.toy.state === 'done'")
            break
        # A wrong guess clears the slip without swinging the camera.
        assert f"slip {i}" in line(page).lower() and page.evaluate("__play.toy.state") == "playing"
        assert abs(page.evaluate("__play.cam.yaw") - yaw) < 0.05
    else:
        raise AssertionError("The planted slip was never caught")
    # The plain-language set comes first.
    assert read <= {"Show the error where it happens.", "Give the mystery button a label.", "Hide the error so the screen looks fixed."}
    assert "Hide the error so the screen looks fixed." in read
    page.wait_for_function("document.querySelector('#find strong')?.textContent === 'A Second Opinion'")
    assert not errors, errors

    # LanternOS: sit and stay; moving resets the stay.
    page, errors = open_toy_page(browser, "lanternos")
    walk_to_marker(page)
    assert page.locator("#toy-heading").inner_text() == "Sit. Stay. Ignore the phone." and page.locator("#toy-meter").is_visible()
    page.wait_for_function("__play.actor.current === 'sit'", timeout=6000)
    page.wait_for_function("__bubble() !== ''")
    assert page.evaluate("__bubble()") not in line(page), "The bubble carries the notification"
    page.wait_for_timeout(1500)
    page.keyboard.down("ArrowLeft")
    page.wait_for_timeout(350)
    page.keyboard.up("ArrowLeft")
    page.wait_for_function("document.querySelector('#toy-line').textContent === 'Almost! Stay…'")
    assert page.evaluate("__play.toy.state") == "playing" and not page.evaluate("window.__audioContexts")
    start = page.evaluate("performance.now()")
    page.wait_for_function("document.querySelector('#toy-line').textContent === 'The phone gives up. Shh. Listen.'", timeout=15000)
    assert page.evaluate("start => performance.now() - start", start) < 10000
    assert page.evaluate("__play.toy.state") == "playing", "The win line gets its beat"
    page.wait_for_function("document.querySelector('#find strong')?.textContent === 'A Little More Quiet'")
    assert not page.evaluate("window.__audioContexts"), "Staying still makes no sound"
    assert not errors, errors

    # Skipping straight after a buzz leaves a phone that settles and stays put.
    page, errors = open_toy_page(browser, "lanternos")
    stand_at_marker(page)
    page.wait_for_function("__bubble() !== ''")
    page.keyboard.press("x")
    page.wait_for_function("__play.toy.state === 'done'")
    page.wait_for_timeout(6000)
    settled = page.evaluate("__snapshot(true)")
    page.wait_for_timeout(600)
    assert page.evaluate("__snapshot(true)") == settled, "The phone keeps moving after Skip"
    assert not errors, errors


def check_toys_by_touch(browser):
    tap = lambda page, selector: page.locator(selector).tap()
    page, errors = open_toy_page(browser, "commander", 390, 844, touch=True)
    assert page.locator(".controls").inner_text().strip() == "Tap to walk · drag to look"
    assert page.locator(".bark-fab").is_visible()
    tap(page, ".bark-fab")
    page.wait_for_function("__play.actor.barking")
    tap(page, "#marker-cue")
    page.wait_for_function("__play.toy?.id === 'commander' && __play.toy.state === 'playing'")
    assert page.locator("#marker-cue").is_hidden()
    assert page.locator(".bark-fab").is_hidden() and page.locator("#toy .toy-bark").is_visible()
    assert 2 <= finish_with_barks(page, lambda: tap(page, "#toy .toy-bark")) <= 3
    page.wait_for_function("__play.active.exhibit.egg.found")
    assert page.locator(".bark-fab").is_visible()
    page.reload()
    page.wait_for_function("window.__play?.active?.id === 'commander'")
    assert page.locator("#marker-cue").is_hidden()
    # Reloading the same tab keeps the introduction history, but resets the game.
    page.locator(".visit").tap()
    page.wait_for_function("__play.toy?.id === 'commander'", timeout=5000)
    assert not errors, errors

    # The Bench's doorstep holds a bone, so arrive from the next plot straight onto the marker.
    page, errors = open_toy_page(browser, "crash", 390, 844, touch=True)
    page.evaluate("""() => {
        const m = __play.marks.find(m => m.id === 'bench'), e = m.exhibit.egg;
        Object.assign(__play.player, {x: m.x + m.nz*e.x + m.nx*e.z, z: m.z - m.nx*e.x + m.nz*e.z, vx: 0, vz: 0});
    }""")
    page.wait_for_function("__play.toy?.id === 'bench' && __play.toy.state === 'playing'")
    assert page.evaluate("__play.found.size") == 0
    # A bone found mid-toy waits until the toy is over, and its note stacks below the card.
    bone = page.evaluate("""() => __play.facts.findIndex(f => TsukiPlots.contains(__play.active, f.x, f.z))""")
    assert bone >= 0
    page.evaluate("i => Object.assign(__play.player, {x: __play.facts[i].x, z: __play.facts[i].z, vx: 0, vz: 0})", bone)
    page.wait_for_function("i => __play.found.has(i)", arg=bone)
    assert page.evaluate("__play.toy?.state") == "playing" and page.locator("#find").is_hidden()
    assert page.evaluate("""() => {
        const find = document.querySelector('#find');
        find.hidden = false;
        const below = find.getBoundingClientRect().top >= document.querySelector('#toy').getBoundingClientRect().bottom;
        find.hidden = true;
        return below;
    }""")
    for i in range(3):
        page.locator("#toy-buttons button").nth(i).tap()
        page.wait_for_function("n => document.querySelector('#toy-line').textContent.startsWith('Slip ' + n)", arg=i + 1, timeout=10000)
        page.wait_for_function("__play.target === null")
        tap(page, "#toy .toy-bark")
        page.wait_for_timeout(300)
        if line(page).startswith("Guilty"):
            break
    page.wait_for_function("__play.toy.state === 'done'")
    page.wait_for_function("document.querySelector('#find strong')?.textContent === 'A Second Opinion'")
    page.wait_for_function("document.querySelector('#find strong')?.textContent.startsWith('Bone')", timeout=12000)
    assert not errors, errors

    page, errors = open_toy_page(browser, "lanternos", 390, 844, touch=True)
    stand_at_marker(page)
    page.wait_for_timeout(1500)
    # A tap on the ground walks Tsuki off, which breaks the stay; Sit stops her.
    x, y = page.evaluate("""() => {
        const {player: p, camera} = __play;
        for (const side of [1.5, -1.5, 1, -1, 2, -2]) {
            const v = new THREE.Vector3(p.x + side * Math.cos(__play.cam.yaw), p.y, p.z + side * Math.sin(__play.cam.yaw)).project(camera);
            const x = (v.x + 1) / 2 * innerWidth, y = (1 - v.y) / 2 * innerHeight;
            if (document.elementFromPoint(x, y)?.id === 'scene') return [x, y];
        }
        throw Error('No open ground beside Tsuki');
    }""")
    page.touchscreen.tap(x, y)
    page.wait_for_function("document.querySelector('#toy-line').textContent === 'Almost! Stay…'")
    page.locator("#toy-buttons button", has_text="Sit").tap()
    page.wait_for_function("__play.target === null && __play.player.speed < .3", timeout=2000)
    page.wait_for_function("__play.toy.state === 'done'", timeout=15000)
    assert not errors, errors
    # Skip by tap, on a fresh visit.
    page, errors = open_toy_page(browser, "bench", 390, 844, touch=True)
    stand_at_marker(page)
    tap(page, "#toy-skip")
    page.wait_for_function("__play.toy.state === 'done' && __play.active.exhibit.egg.found")
    assert not errors, errors


def check_dog_attention(browser, motion):
    page, errors = open_toy_page(browser, "commander", motion=motion)
    stand_at_marker(page)
    # The reveal also cues the exhibit camera. Finish a manual orbit facing
    # the other way; both cameras must still see the look throughout its hold.
    page.evaluate("Object.assign(__play.cam, {yaw:__play.active.yaw+Math.PI, face:null, hold:0})")
    page.wait_for_timeout(120)
    page.keyboard.press("x")
    sees_face = """() => {
        const {player, camera} = __play;
        const towards = Math.atan2(camera.position.x-player.x, player.z-camera.position.z);
        return Math.cos(player.heading - towards) > .54;
    }"""
    page.wait_for_function("__play.actor.current === 'discover'")
    page.wait_for_timeout(650)
    assert page.evaluate(sees_face)
    page.wait_for_function("""() => {
        const {player, active:m} = __play, f=m.exhibit.focus;
        const toward = Math.atan2(m.x+m.nz*f.x+m.nx*f.z-player.x, player.z-m.z+m.nx*f.x-m.nz*f.z);
        return Math.cos(player.heading - toward) > .98;
    }""")
    # A fresh reveal must give way to movement even while she faces us.
    # Enter an ordinary discovery with an arrow held, then stop by the marker.
    page.goto((ROOT / "index.html").as_uri() + "?attention#github")
    page.wait_for_function("window.__play?.active?.id === 'github'")
    page.evaluate(TOY_HELPERS)
    page.evaluate("__steer('marker')")
    page.keyboard.down("ArrowUp")
    page.wait_for_function("__play.active.exhibit.egg.found")
    page.wait_for_timeout(100)
    page.keyboard.up("ArrowUp")
    page.evaluate("__unsteer()")
    page.wait_for_function("__play.actor.current === 'discover'")
    page.wait_for_function(sees_face)
    page.keyboard.down("ArrowUp")
    page.wait_for_function("__play.player.speed > .8 && Math.cos(__play.player.heading-__play.cam.yaw) > .8")
    page.keyboard.up("ArrowUp")
    assert not errors, errors


def check_pond(browser, motion):
    page, errors = open_toy_page(browser, "beanmap", motion=motion)
    page.evaluate("""() => {
        const scene = __play.actor.hero.parent;
        const mother = scene.getObjectByName('PondMallard');
        const duckling = mother.parent.children.find(node => node.name === 'Duckling');
        const pond = mother.parent.position;
        window.__duck = mother;
        window.__watching = () => {
            const p = __play.player;
            const toward = Math.atan2(pond.x+duckling.position.x-p.x, p.z-pond.z-duckling.position.z);
            const rig = __play.actor.hero;
            const neck = rig.getObjectByName('neck').getWorldPosition(new THREE.Vector3());
            const chin = rig.getObjectByName('jaw').getWorldPosition(new THREE.Vector3());
            return Math.cos(toward - Math.atan2(chin.x-neck.x, neck.z-chin.z)) > .98;
        };
        Object.assign(__play.player, {x:pond.x, z:pond.z+4.4, vx:0, vz:0, heading:Math.PI/2, idle:0});
    }""")
    page.wait_for_function("__play.actor.current === 'sit' && __watching()")
    planted = page.evaluate("__play.player.heading")
    page.keyboard.press("b")
    # Keep watching from the seated position while the family scatters and regroups.
    page.wait_for_function("__duck.position.z < -2.5 && __watching()")
    page.wait_for_function("Math.hypot(__duck.position.x,__duck.position.z) < 1.96 && __watching()")
    assert abs(page.evaluate("__play.player.heading") - planted) < .001
    # The previous project's speech can finish after Tsuki reaches the pond.
    page.locator("#talk").wait_for(state="hidden")
    assert page.locator("#toy").is_hidden()
    assert not errors, errors


def check_gazette_interview(browser):
    page, errors = open_toy_page(browser, "blog")
    walk_to_marker(page)
    assert page.evaluate("__bubble()") == "On the record?"
    page.keyboard.press("b")
    page.wait_for_function("__bubble() === '“Woof.”'")
    page.wait_for_function("__play.active.exhibit.egg.found")
    page.wait_for_function("""() => {
        const front = __play.active.group.getObjectByName('GazetteInterview');
        return front.visible && front.parent.visible && front.parent.scale.y > .99;
    }""")
    assert not errors, errors
    page.close()


def check_beanmap_shot(browser):
    page, errors = open_toy_page(browser, "beanmap", 390, 844, motion="reduce", touch=True)
    stand_at_marker(page)
    assert page.evaluate("__bubble()") == "CHELSEA"
    assert "Terremoto" in line(page) and "Strada X (2024)" in line(page)
    page.get_by_role("button", name="Inspect West Village").tap()
    assert "Joe Coffee" in line(page) and "The Waverly" in line(page)
    page.get_by_role("button", name="Inspect SoHo").tap()
    page.wait_for_function("__bubble() === 'SOHO'")
    assert "La Cabra" in line(page) and "Mavam undercounter (2023)" in line(page)
    page.locator(".toy-bark").tap()
    page.wait_for_function("__bubble() === 'FRESH SHOT!'")
    page.wait_for_function("__play.active.exhibit.egg.found")
    assert page.evaluate("__play.active.group.getObjectByName('BeanMapReceipt').visible")
    assert not errors, errors
    page.close()


def check_tsukiland_diorama(browser):
    page, errors = open_toy_page(browser, "tsukiland", motion="reduce")
    stand_at_marker(page)
    assert page.evaluate("__bubble()") == "MAIN STREET"
    assert "Main Street: Espresso Map, TsukiLand and Ebb." in line(page)
    page.get_by_role("button", name="Inspect Lantern Quarter").click()
    page.wait_for_function("__bubble() === 'LANTERN QUARTER'")
    assert "Lantern Quarter: Lantern Reader and Lantern Podcasts." in line(page)
    page.get_by_role("button", name="Inspect Workshop Row").click()
    page.wait_for_function("__bubble() === 'WORKSHOP ROW'")
    assert "Workshop Row: Crossboard and Launchmas." in line(page)
    page.keyboard.press("b")
    page.wait_for_function("__bubble() === 'TSUKILAND!'")
    page.wait_for_function("__play.active.exhibit.egg.found")
    assert not errors, errors
    page.close()


LENS_FILTERED = """chosen => ['ownthread', 'beanmap', 'tsukiland'].every(id => {
        const card = __play.active.group.getObjectByName('LensVideo-' + id);
        if (!chosen) return card.visible && card.scale.x === 1;
        if (id !== chosen) return !card.visible;
        return card.visible && card.scale.x > 2 && Math.abs(card.position.x) < .02;
    })"""


def check_ebb(browser):
    page, errors = open_toy_page(browser, "ebb")
    walk_to_marker(page)
    trend = "__play.active.group.getObjectByName('EbbTrend').visible"
    assert not page.evaluate(trend)
    page.keyboard.press("b")
    page.wait_for_function(trend)
    page.get_by_role("button", name="The tide fell").click()
    assert "last buoy dipped" in line(page) and not page.evaluate("__play.active.exhibit.egg.found")
    page.get_by_role("button", name="The tide rose").click()
    page.wait_for_function("__play.active.exhibit.egg.found")
    assert page.evaluate(trend)
    assert not errors, errors
    page.close()


def check_launchmas(browser):
    page, errors = open_toy_page(browser, "launchmas", 390, 844, motion="reduce", touch=True)
    stand_at_marker(page)
    wrapped = """() => ['lantern-reader', 'beanmap', 'crossboard'].filter(id =>
        __play.active.group.getObjectByName('Wrapped-' + id).visible)"""
    assert len(page.evaluate(wrapped)) == 3
    middle = page.get_by_role("button", name="Unwrap middle parcel")
    middle.tap()
    page.wait_for_function("__bubble() === 'ESPRESSO MAP'")
    assert page.evaluate(wrapped) == ["lantern-reader", "crossboard"]
    middle.tap()
    assert "Espresso Map is open" in line(page)
    # Approach on foot from Espresso Map. Its shortcut must work even though
    # this time the browser address already points to Espresso Map.
    page.evaluate("location.hash='beanmap'")
    page.wait_for_function("__play.active?.id==='beanmap'")
    page.evaluate("""() => {
        const m = __play.marks.find(mark => mark.id === 'launchmas');
        Object.assign(__play.player, {x:m.sx, z:m.sz, y:m.group.position.y, vx:0, vz:0});
    }""")
    page.wait_for_function("__play.active?.id==='launchmas'")
    assert page.url.endswith("#beanmap")
    stand_at_marker(page)
    assert len(page.evaluate(wrapped)) == 3
    for title in ["LANTERN READER", "ESPRESSO MAP", "CROSSBOARD"]:
        page.wait_for_function("!__play.actor.barking")
        page.locator(".toy-bark").tap()
        page.wait_for_function("title => __bubble() === title", arg=title)
    page.wait_for_function("__play.active.exhibit.egg.found")
    assert not page.evaluate(wrapped)
    assert page.locator('#talk .talk-links a').count() == 3
    page.get_by_role("link", name="Visit Espresso Map").tap()
    page.wait_for_function("__play.active?.id==='beanmap'")
    page.evaluate("location.hash='launchmas'")
    page.get_by_role("link", name="Visit Crossboard").tap()
    page.wait_for_function("__play.active?.id==='crossboard'")
    assert not errors, errors
    page.close()


def check_lens_swap(browser):
    page, errors = open_toy_page(browser, "lens", 390, 844, motion="reduce", touch=True)
    stand_at_marker(page)
    assert page.evaluate(LENS_FILTERED)
    page.locator(".toy-bark").tap()
    page.wait_for_function("document.querySelector('#toy-line').textContent.includes('first')")
    assert page.evaluate(LENS_FILTERED)
    for goal, clip, title in [
        ("Sew a pocket", "ownthread", "patch pocket"),
        ("Pull a shot", "beanmap", "espresso"),
        ("Teach “sit”", "tsukiland", "Sit with Tsuki"),
    ]:
        page.get_by_role("button", name=goal, exact=True).tap()
        page.wait_for_function(LENS_FILTERED, arg=clip)
        assert title in line(page)
    page.locator(".toy-bark").tap()
    page.wait_for_function("__bubble() === 'IN FOCUS!'")
    page.wait_for_function("__play.active.exhibit.egg.found")
    assert page.evaluate(LENS_FILTERED, "tsukiland"), "The chosen film should stay on screen"
    assert not errors, errors
    page.close()


def check_lens_keyboard(browser):
    page, errors = open_toy_page(browser, "lens")
    walk_to_marker(page)
    page.get_by_role("button", name="Sew a pocket", exact=True).focus()
    page.keyboard.press("Enter")
    page.wait_for_function(LENS_FILTERED, arg="ownthread")
    page.keyboard.press("b")
    page.wait_for_function("__play.active.exhibit.egg.found")
    assert page.evaluate(LENS_FILTERED, "ownthread")
    assert not errors, errors
    page.close()


def check_lens_skip(browser):
    page, errors = open_toy_page(browser, "lens")
    stand_at_marker(page)
    page.get_by_role("button", name="Teach “sit”").click()
    page.get_by_role("button", name="Sew a pocket", exact=True).click()
    page.wait_for_function(LENS_FILTERED, arg="ownthread")
    page.locator("#toy-skip").click()
    page.wait_for_function("__play.active.exhibit.egg.found")
    assert page.evaluate(LENS_FILTERED), "Skipping should put all three posters back"
    assert not errors, errors
    page.close()


def check_feed_filter(browser):
    page, errors = open_toy_page(browser, "lantern-reader", motion="reduce")
    stand_at_marker(page)
    raised = """feed => ['Field','Letters','Tides'].every(name => {
        const leaf = __play.active.group.getObjectByName('Edition' + name);
        return (leaf.rotation.x === 0) === (name === feed);
    })"""
    page.wait_for_function(raised, arg="Field")
    for feed, headline in [("Letters", "Dear Dog, please return my stick"), ("Tides", "Puddle reaches record depth")]:
        page.get_by_role("button", name="Tune to " + feed).click()
        assert page.evaluate("__bubble()") == headline
        page.wait_for_function(raised, arg=feed)
    page.keyboard.press("b")
    page.wait_for_function("__play.active.exhibit.egg.found")
    assert page.evaluate(raised, "Tides"), "The saved filter should match the preview"
    assert not errors, errors
    page.close()


def check_podcast_jingle(browser):
    page, errors = open_toy_page(browser, "lantern-podcasts")
    walk_to_marker(page)
    assert not page.evaluate("window.__audioContexts")
    cue = page.get_by_role("button", name="Cue the horn section")
    for _ in range(2):
        cue.click()
        page.wait_for_function("__bubble() === 'DO!'")
        page.wait_for_function("__bubble() === 'YOUR SOLO!'")
    assert page.evaluate("window.__audioContexts === 1")
    before = page.evaluate("__snapshot()")
    page.keyboard.press("b")
    page.wait_for_function("__bubble() === 'WOOF!'")
    page.wait_for_function("before => __snapshot() !== before", arg=before)
    page.wait_for_function("__play.active.exhibit.egg.found")
    assert not errors, errors
    page.close()


def check_pocket_fitting(browser):
    page, errors = open_toy_page(browser, "ownthread", 390, 844, motion="reduce", touch=True)
    # A ray through the old washing line must be clear above the loom.
    page.evaluate("""() => {
        const tailor = __play.marks.find(m => m.id === 'ownthread').group;
        const ray = new THREE.Raycaster();
        ray.camera = __play.camera;
        ray.far = 2.25;
        for (const [x,z] of [[1.5,2.6], [3.1,.5]]) {
            ray.set(tailor.localToWorld(new THREE.Vector3(x,2.45,z)), new THREE.Vector3(0,-1,0));
            if (ray.intersectObject(tailor, true).some(h => h.object.isMesh))
                throw Error('Stray post in the tailor’s yard');
        }
    }""")
    stand_at_marker(page)
    page.get_by_role("button", name="Walk to the green button").tap()
    page.wait_for_function("__bubble() === 'PIN HERE'")
    tape = "__play.active.group.getObjectByName('PocketMeasure')"
    assert page.evaluate(f"{tape}.visible && {tape}.scale.x === 1")
    page.get_by_role("button", name="Walk to the red button").tap()
    page.wait_for_function("__bubble() === 'FAMILY SIZE'")
    page.wait_for_function("__play.active.exhibit.egg.found")
    assert not page.evaluate(f"{tape}.visible")
    assert not errors, errors
    page.close()


def check_crossboard_captains(browser):
    page, errors = open_toy_page(browser, "crossboard", 390, 844, touch=True)
    page.evaluate("""() => {
        const group = __play.active.group;
        window.visor = group.getObjectByName('Bear visor');
        window.inFrame = () => ['Bear', 'Fox', 'Panda'].every(name => {
            const head = group.getObjectByName(name + ' head');
            const p = head.getWorldPosition(new THREE.Vector3()).project(__play.camera);
            return Math.abs(p.x) < .8 && Math.abs(p.y) < .8 && p.z < 1;
        });
    }""")
    # The bear loses sight of the board on capture, then gets ready for another turn.
    page.wait_for_function("visor.rotation.x > -.05")
    assert page.evaluate("inFrame()")
    page.wait_for_function("visor.rotation.x < -.35")
    page.locator("#talk .visit").tap()
    page.wait_for_function("__play.toy?.state === 'playing' && !__play.target")
    assert page.evaluate("inFrame()")
    page.locator("#toy-skip").tap()
    # Even with the puzzle solved, the captains keep playing to the crowd.
    page.wait_for_function("visor.rotation.x > -.05 && __play.active.exhibit.egg.found")
    page.wait_for_function("visor.rotation.x < -.35")
    page.wait_for_function("visor.rotation.x > -.05")
    assert not errors, errors
    page.close()


def check_knight_drop(browser):
    page, errors = open_toy_page(browser, "crossboard", motion="reduce")
    idle = page.evaluate("__snapshot(true)")
    page.wait_for_timeout(400)
    assert page.evaluate("__snapshot(true)") == idle
    stand_at_marker(page)
    page.evaluate("""() => {
        const group = __play.active.group;
        window.fox = group.getObjectByName('Fox head');
        window.panda = group.getObjectByName('Panda');
    }""")
    ready = page.evaluate("[fox.rotation.z, panda.position.y]")
    # On small screens the game card must clear the faces and the king.
    for width, height in ((750, 348), (568, 320), (480, 480), (600, 540), (320, 568), (1280, 800)):
        page.set_viewport_size({"width": width, "height": height})
        page.wait_for_function("""() => {
            const {camera, active: {group}} = __play;
            if (Math.abs(camera.aspect - innerWidth/innerHeight) > .001) return false;
            const card = document.getElementById('toy').getBoundingClientRect();
            const points = ['Bear', 'Fox', 'Panda'].map(name =>
                group.getObjectByName(name + ' head').getWorldPosition(new THREE.Vector3()));
            points.push(group.getObjectByName('Shogi king').getWorldPosition(new THREE.Vector3()));
            return points.every(p => {
                p.project(camera);
                const x = (1+p.x)*innerWidth/2, y = (1-p.y)*innerHeight/2;
                return Math.abs(p.x)<1 && Math.abs(p.y)<1 && (x>card.right || y>card.bottom);
            });
        }""", timeout=3000)
    page.keyboard.press("Enter")
    assert page.get_by_role("link", name="Play Crossboard").evaluate("link => link === document.activeElement")
    page.keyboard.press("Tab")
    assert page.get_by_role("link", name="Engine fork on GitHub").evaluate("link => link === document.activeElement")
    page.keyboard.press("Tab")
    assert page.locator(".toy-bark").evaluate("button => button === document.activeElement")
    left = page.get_by_role("button", name="Move the knight one file left")
    right = page.get_by_role("button", name="Move the knight one file right")
    page.keyboard.press("b")
    page.wait_for_function("__bubble() === 'MISSED'")
    assert page.evaluate("fox.rotation.z") != ready[0], "The fox should react to a miss"
    for _ in range(4):
        left.click()
    assert "file 5" in line(page)
    page.wait_for_function("!__play.actor.barking")
    page.keyboard.press("b")
    page.wait_for_function("__bubble() === 'OCCUPIED'")
    right.focus()
    page.keyboard.press("Enter")
    page.keyboard.press("Enter")
    assert "file 7" in line(page)
    page.wait_for_function("!__play.actor.barking")
    page.keyboard.press("b")
    page.wait_for_function("__bubble() === 'CHECK!'")
    page.wait_for_function("__play.active.exhibit.egg.found")
    assert page.evaluate("panda.position.y") > ready[1], "The panda celebrates check"
    final = page.evaluate("__snapshot(true)")
    page.wait_for_timeout(400)
    assert page.evaluate("__snapshot(true)") == final
    assert not errors, errors
    page.close()


def check_homework_press(browser):
    page, errors = open_toy_page(browser, "crash", 390, 844, touch=True)
    stand_at_marker(page)
    bark = page.locator(".toy-bark")
    bark.tap()
    page.wait_for_function("document.querySelector('#toy-line').textContent.startsWith('Nothing under the die')")
    for course, grade in [("Fashion", "F: SEE ME"), ("Fashion", "A+: COUTURE"),
                          ("Robotics", "A+: LIFELIKE"), ("AI", "A: ON TOPIC")]:
        page.get_by_role("button", name="Hand in your " + course + " homework").tap()
        assert page.evaluate("__bubble()") == course.upper() + " HOMEWORK"
        page.wait_for_function("!__play.actor.barking")
        bark.tap()
        page.wait_for_function("grade => __bubble() === grade", arg=grade)
        if grade[0] == "A":
            assert page.get_by_role("button", name=course + " homework: passed").is_visible()
    page.wait_for_function("__play.active.exhibit.egg.found")
    assert page.evaluate("""() => {
        const scene = __play.active.group;
        return scene.getObjectByName('GraduationGrade').material === scene.getObjectByName('HomeworkGradeA').material;
    }"""), "Graduation keeps the A earned on the last submission"
    assert not errors, errors
    page.close()


def check_toy_edges(browser):
    # A microphone that fails after permission is granted is released at once.
    page = browser.new_page(viewport={"width": 1280, "height": 800})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("https://**/*", lambda route: route.abort())
    page.route("**/js/data.js", lambda route: route.fulfill(
        content_type="application/javascript", body=full_catalog_data_js()))
    page.add_init_script("""
        window.__stopped = 0;
        const stream = { getTracks: () => [{ stop: () => { window.__stopped++; } }] };
        Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => stream } });
        AudioContext.prototype.createMediaStreamSource = () => { throw Error('no source'); };
    """)
    page.goto((ROOT / "index.html").as_uri() + "#commander")
    page.wait_for_function("window.__play?.active?.id === 'commander' && __play.fps > 0")
    page.evaluate(TOY_HELPERS)
    stand_at_marker(page)
    mic = page.locator("#toy-buttons button", has_text="Use your mic")
    mic.click()
    page.wait_for_function("window.__stopped === 1")
    assert mic.is_hidden()
    assert not errors, errors

    # A hidden tab never keeps the microphone. The toy starts over where Tsuki stands, offering the mic again,
    # even once Tsuki has wandered off the marker.
    page, errors = open_mic_toy(browser)
    mic = page.locator("#toy-buttons button", has_text="Use your mic")
    mic.click()
    page.wait_for_function("document.querySelector('#toy-buttons button')?.textContent === 'Listening…'")
    page.keyboard.press("b")
    page.wait_for_function("document.querySelector('#toy-line').textContent.startsWith('They heard')")
    page.evaluate("""() => {
        const m = __marker(), a = __play.active;
        Object.assign(__play.player, {x: (m.x + a.x) / 2, z: (m.z + a.z) / 2, vx: 0, vz: 0});
    }""")
    page.wait_for_timeout(300)
    away = "Math.hypot(__play.player.x - __marker().x, __play.player.z - __marker().z) > 2.1"
    assert page.evaluate(f"__play.active?.id === 'commander' && {away}"), "Off the marker, still in the plot"
    page.evaluate(HIDE_TAB)
    assert page.evaluate("window.__stopped === 1 && __play.toy?.state === 'playing'")
    assert line(page) == "Eight soldiers, awaiting orders."
    page.evaluate(SHOW_TAB)
    assert mic.is_visible() and mic.is_enabled()
    assert page.evaluate(f"__play.toy?.state === 'playing' && {away}")
    assert not errors, errors

    # A permission grant that arrives after the tab is hidden is released at once.
    page, errors = open_mic_toy(browser, deferred=True)
    mic = page.locator("#toy-buttons button", has_text="Use your mic")
    mic.click()
    page.evaluate(HIDE_TAB)
    page.evaluate("__grant()")
    page.wait_for_function("window.__stopped === 1")
    assert page.evaluate("__play.toy?.state === 'playing'")
    page.evaluate(SHOW_TAB)
    assert mic.is_visible() and mic.is_enabled()
    assert not errors, errors

    # Hiding during the win beat releases the mic and keeps the win for the return.
    page, errors = open_mic_toy(browser)
    page.locator("#toy-buttons button", has_text="Use your mic").click()
    page.wait_for_function("document.querySelector('#toy-buttons button')?.textContent === 'Listening…'")
    for _ in range(3):
        page.keyboard.press("b")
        page.wait_for_timeout(400)
        if line(page).startswith("They heard “FORM UP!”"):
            break
    assert line(page).startswith("They heard “FORM UP!”"), "Won before hiding"
    page.evaluate(HIDE_TAB)
    assert page.evaluate("window.__stopped === 1 && __play.toy?.state === 'playing'"), "Still in the win beat"
    page.evaluate(SHOW_TAB)
    page.wait_for_function("document.querySelector('#find strong')?.textContent === 'Wheel Into Formation'")
    assert not errors, errors

    # Leaving during the win beat keeps the win; the army doesn't start over.
    page, errors = open_toy_page(browser, "commander")
    stand_at_marker(page)
    for _ in range(3):
        page.keyboard.press("b")
        page.wait_for_timeout(400)
        if line(page).startswith("They heard “FORM UP!”"):
            break
    assert page.evaluate("__play.toy.state") == "playing", "Still in the win beat"
    page.evaluate("location.hash = 'crash'")
    page.wait_for_function("__play.active?.id === 'crash' && __play.toy === null")
    assert page.evaluate("__play.marks.find(m => m.id === 'commander').exhibit.egg.found")
    page.evaluate("location.hash = 'commander'")
    page.wait_for_function("document.querySelector('#find strong')?.textContent === 'Wheel Into Formation'")
    assert page.evaluate("__play.toy") is None
    assert not errors, errors

    # Bench: no FINE stamps before the toy; Skip during the win beat files the slip instead of
    # freezing it in mid-air, and is announced.
    def bench(skip_at_win):
        page, errors = open_toy_page(browser, "bench")
        page.evaluate("Math.random = () => 0.99")  # The same planted slip in both runs.
        page.wait_for_timeout(300)
        idle = len(page.evaluate("JSON.parse(__snapshot())"))
        stand_at_marker(page)
        assert len(page.evaluate("JSON.parse(__snapshot())")) == idle, "No stamps show before the first accusation"
        for spot in page.evaluate("__play.toy.spots"):
            page.evaluate("s => Object.assign(__play.player, {x: s.x, z: s.z, vx: 0, vz: 0})", spot)
            page.wait_for_function("document.querySelector('#toy-line').textContent.startsWith('Slip ')")
            page.wait_for_timeout(400)  # Barks are at least 0.34 s apart.
            page.keyboard.press("b")
            page.wait_for_function("!document.querySelector('#toy-line').textContent.startsWith('Slip ')")
            if line(page).startswith("Guilty!"):
                if skip_at_win:
                    page.keyboard.press("x")
                    assert page.evaluate("__play.toy.state") == "done"
                break
        page.wait_for_function("__play.toy.state === 'done'")
        page.wait_for_timeout(6000)
        assert not errors, errors
        return page, len(page.evaluate("JSON.parse(__snapshot())"))
    _, won = bench(False)
    skipped, count = bench(True)
    assert count == won, "The guilty slip must not stay frozen in mid-air"
    assert skipped.evaluate("__play.active.exhibit.egg.found")

    # The bark's pop doesn't pile up on a held pose (a sit, with reduced motion).
    page, errors = open_toy_page(browser, "crash", motion="reduce")
    page.wait_for_function("__play.actor.current === 'sit'", timeout=8000)
    page.wait_for_timeout(300)
    jaw = "__play.actor.hero.getObjectByName('jaw').quaternion.toArray()"
    before = page.evaluate(jaw)
    page.keyboard.press("b")
    page.wait_for_function("__play.actor.barking")
    page.wait_for_function("!__play.actor.barking")
    page.wait_for_timeout(200)
    after = page.evaluate(jaw)
    assert max(abs(a - b) for a, b in zip(before, after)) < 1e-6, (before, after)
    assert not errors, errors

    # A skip is announced in the page's status region.
    page, errors = open_toy_page(browser, "lanternos")
    stand_at_marker(page)
    page.keyboard.press("x")
    page.wait_for_function("__play.toy.state === 'done'")
    assert page.locator("#town-announcement").text_content() == "Skipped."
    assert not errors, errors


def check_toys_reduced(browser):
    page, errors = open_toy_page(browser, "commander", motion="reduce")
    stand_at_marker(page)
    still = page.evaluate("__snapshot()")
    page.keyboard.press("b")
    page.wait_for_function("document.querySelector('#toy-line').textContent.startsWith('They heard')")
    gag = page.evaluate("__snapshot()")
    assert gag != still, "A misheard order must show"
    page.wait_for_timeout(700)
    assert page.evaluate("__snapshot()") == gag, "Reduced motion holds the pose"
    page.evaluate("location.hash = 'crash'")
    page.wait_for_function("__play.toy === null")
    page.evaluate("location.hash = 'commander'")
    page.wait_for_function("__play.active?.id === 'commander'")
    assert page.evaluate("__snapshot()") == still, "Leaving puts the army back"
    stand_at_marker(page)
    page.evaluate("Math.random = () => 0.99")
    page.keyboard.press("b")
    page.wait_for_timeout(400)
    page.keyboard.press("b")
    page.wait_for_function("__play.toy.state === 'done'")
    final = page.evaluate("__snapshot()")
    assert final != still, "The army ends in its saluting line"
    page.wait_for_timeout(500)
    assert page.evaluate("__snapshot()") == final
    assert not errors, errors

    page, errors = open_toy_page(browser, "lanternos", motion="reduce")
    stand_at_marker(page)
    page.wait_for_function("__bubble() !== ''")
    buzzing = page.evaluate("__snapshot()")
    page.wait_for_timeout(400)
    assert page.evaluate("__snapshot()") == buzzing, "The phone may not rattle with reduced motion"
    page.wait_for_function("__play.toy.state === 'done'", timeout=15000)
    assert not errors, errors


def check_hosted(browser, town_glb_missing=False):
    page = browser.new_page()
    requested = []
    # Record every progress reading the loading card shows.
    page.add_init_script("""addEventListener('DOMContentLoaded', () => {
        window.__progress = [];
        const node = document.querySelector('#progress');
        new MutationObserver(() => __progress.push(node.textContent)).observe(node, {childList: true, characterData: true, subtree: true});
    })""")
    def serve(route):
        file = ROOT / urlsplit(route.request.url).path.lstrip("/")
        requested.append(file.name)
        if file.suffix == ".glb":
            assert page.locator("#loading").is_visible()
            assert page.locator("#loading a").get_attribute("href") == "list.html"
            assert page.locator(".controls").is_hidden()
            if town_glb_missing and file.name == "town.glb":
                return route.abort()
        if file.is_file():
            route.fulfill(path=file)
        else:
            route.fulfill(status=404, body="")
    page.route("http://tsuki.test/**", serve)
    page.route("https://**/*", lambda route: route.abort())
    page.goto("http://tsuki.test/index.html#beanmap")
    page.wait_for_function("window.__play?.active?.id === 'beanmap'")
    assert page.locator("#loading").is_hidden() and page.locator(".controls").is_visible()
    assert page.evaluate("__progress.length > 0 && __progress.every(t => /^(\\d{1,2}%|\\d+\\.\\d MB)$/.test(t))"), page.evaluate("__progress")
    assert page.evaluate("!!__play.actor") and "tsuki.glb" in requested and "tsuki-file.js" not in requested
    if town_glb_missing:
        assert "town-file.js" in requested and page.evaluate("!!__play.actor.hero.parent.getObjectByName('LanternHeron')")
    else:
        assert "town.glb" in requested and "town-file.js" not in requested


def check_ball_and_pond_picks(browser):
    page = browser.new_page(viewport={"width": 980, "height": 720}, reduced_motion="reduce")
    page.goto((ROOT / "index.html").as_uri())
    page.wait_for_function("window.__play?.actor && __play.fps > 0")
    page.keyboard.press("Escape")
    page.wait_for_function("document.querySelector('#talk').hidden")
    page.evaluate("""() => {
        const {actor, player, cam, camera} = __play;
        const world = actor.hero.parent;
        window.ball = world.getObjectByName('TennisBall');
        window.hover = world.getObjectByName('walk-hover');
        window.destination = world.getObjectByName('walk-destination');
        window.stand = (x, z) => {
            Object.assign(player, {x, z, vx: 0, vz: 0, heading: Math.PI, idle: 0});
            Object.assign(cam, {yaw: 0, face: null, hold: 10});
        };
        window.project = pos => {
            const p = pos.clone().project(camera);
            return [(1 + p.x)*innerWidth/2, (1 - p.y)*innerHeight/2];
        };
        // Espresso Map's fingerpost is behind the heron from here.
        world.traverse(o => {
            if (o.userData.project === 'beanmap') window.post = o;
            if (o.userData.project === 'ebb') window.westPost = o;
        });
        stand(-3.375, -3.64);
        cam.yaw = player.heading = Math.atan2(3.375,-3.64);
    }""")
    page.wait_for_function("__play.player.idle > .15")
    x, y = page.evaluate("project(post.localToWorld(new THREE.Vector3(0,2.23,0)))")
    page.mouse.move(x, y)
    page.wait_for_function("hover.visible && !stage.classList.contains('over-sign')")
    assert page.evaluate("Math.hypot(hover.position.x, hover.position.z) < 6")
    page.mouse.click(x, y)
    page.wait_for_function("__play.target && destination.visible")
    assert page.evaluate("""!__play.target.landmarkId && Math.hypot(__play.target.x, __play.target.z) < 6 &&
        Math.hypot(__play.target.x-destination.position.x, __play.target.z-destination.position.z) < .12""")
    page.keyboard.down("ArrowLeft")
    page.wait_for_function("!__play.target")
    page.keyboard.up("ArrowLeft")
    # The elm's leaves frame a clear view of Ebb's arrow. A hit on
    # the transparent part of a leaf card should reach the sign behind it.
    page.evaluate("stand(-6.75,17.28)")
    page.wait_for_function("__play.player.idle > .15")
    x, y = page.evaluate("project(westPost.localToWorld(new THREE.Vector3(0,2.23,0)))")
    page.mouse.move(x, y)
    page.wait_for_function("stage.classList.contains('over-sign') && !hover.visible", timeout=3000)
    page.mouse.click(x, y)
    page.wait_for_function("__play.target?.landmarkId === 'ebb'", timeout=3000)
    page.keyboard.down("ArrowLeft")
    page.wait_for_function("!__play.target")
    page.keyboard.up("ArrowLeft")
    page.evaluate("stand(-12,44)")
    page.wait_for_function("__play.actor.hero.position.z === __play.player.z")
    x, y = page.evaluate("project(new THREE.Vector3(-12, .05, 35))")
    page.mouse.move(x, y)
    page.wait_for_function("hover.visible && getComputedStyle(scene).cursor === 'pointer'")
    bank = page.evaluate("({x: hover.position.x, z: hover.position.z})")
    assert 3.6 < page.evaluate("p => Math.hypot(p.x + 12, p.z - 35)", bank) < 7
    page.mouse.click(x, y)
    page.wait_for_function("""p => __play.target && destination.visible &&
        Math.hypot(destination.position.x - p.x, destination.position.z - p.z) < .12""", arg=bank)
    page.wait_for_function("""p => !__play.target && Math.hypot(__play.player.x - p.x, __play.player.z - p.z) < .4""", arg=bank)

    # An actionable ball shows a pointer and throws; no ground selection is advertised.
    page.evaluate("stand(ball.position.x - 1, ball.position.z + 4.4)")
    page.wait_for_function("__play.actor.hero.position.z === __play.player.z")
    x, y = page.evaluate("project(ball.position)")
    page.mouse.move(x, y)
    page.wait_for_function("!hover.visible && getComputedStyle(scene).cursor === 'pointer'")
    page.mouse.click(x, y)
    page.wait_for_function("__play.target?.ballChase && !destination.visible")


def check_pointer_focus(browser):
    page = browser.new_page(viewport={"width": 1280, "height": 800})
    page.route("https://**/*", lambda route: route.abort())
    page.goto((ROOT / "index.html").as_uri())
    page.wait_for_function("window.__play && __play.fps > 0")
    page.keyboard.press("Escape")
    # Project test points only after the welcome's wide lens returns to the desktop field of view.
    page.wait_for_function("document.querySelector('#talk').hidden && __play.cam.lift < .1 && Math.abs(__play.camera.fov - 50) < .05")
    page.evaluate("""() => {
        const world = __play.actor.hero.parent;
        window.hover = world.getObjectByName('walk-hover');
        window.destination = world.getObjectByName('walk-destination');
        window.pickGround = lateral => {
            const {player, cam, camera} = __play, fx = Math.sin(cam.yaw), fz = -Math.cos(cam.yaw);
            const x = player.x + 2.5 * fx - lateral * fz, z = player.z + 2.5 * fz + lateral * fx;
            const p = new THREE.Vector3(x, __play.height(x, z), z).project(camera);
            return {x, z, px: (1 + p.x)*innerWidth/2, py: (1 - p.y)*innerHeight/2};
        };
        window.matchesGround = (point, node) => node.visible &&
            Math.hypot(node.position.x - point.x, node.position.z - point.z) < .12;
    }""")
    ground = page.evaluate("pickGround(-.6)")
    page.mouse.move(ground["px"], ground["py"])
    page.wait_for_function("p => getComputedStyle(scene).cursor === 'pointer' && matchesGround(p, hover)", arg=ground)
    # A press on the scene clears focus, so Enter cannot follow a stale link.
    page.get_by_role("link", name="CV", exact=True).focus()
    x, y = page.evaluate("""() => {
        for (let y = 3; y < 80; y += 10)
            for (let x = 200; x < innerWidth - 200; x += 20)
                if (document.elementFromPoint(x, y)?.id === 'scene') return [x, y];
        throw Error('No open sky');
    }""")
    page.mouse.move(x, y)
    page.wait_for_function("getComputedStyle(scene).cursor === 'default' && !hover.visible")
    page.mouse.click(x, y)
    assert page.evaluate("document.activeElement === document.body && !__play.target")

    # Both a click and a primary drag use the release point, with a marker on the actual ground.
    for drag in (False, True):
        end = page.evaluate("pickGround(.7)")
        start = page.evaluate("pickGround(-.8)") if drag else end
        yaw = page.evaluate("__play.cam.yaw")
        page.mouse.move(start["px"], start["py"])
        page.mouse.down()
        page.mouse.move(end["px"], end["py"], steps=4)
        assert abs(page.evaluate("__play.cam.yaw") - yaw) < .03
        assert page.evaluate("!__play.target")
        page.mouse.up()
        page.wait_for_function("""p => __play.target && matchesGround(p, destination) &&
            Math.hypot(__play.target.x - p.x, __play.target.z - p.z) < .12""", arg=end)
        page.wait_for_function("!__play.target && __play.player.speed < .05")
    # A single-button Mac trackpad can orbit with Control-drag.
    start = page.evaluate("pickGround(-.6)")
    yaw = page.evaluate("__play.cam.yaw")
    page.mouse.move(start["px"], start["py"])
    page.keyboard.down("Control")
    page.mouse.down()
    page.mouse.move(start["px"] + 70, start["py"], steps=4)
    assert page.locator("#scene").evaluate("node => getComputedStyle(node).cursor === 'grabbing'")
    page.mouse.up()
    page.keyboard.up("Control")
    assert abs(page.evaluate("__play.cam.yaw") - yaw) > .25 and page.evaluate("!__play.target")
    # A click on a building focuses its button without a second route.
    x, y = page.evaluate("""() => {
        for (let y = 80; y < innerHeight - 80; y += 10)
            for (let x = 16; x < innerWidth - 120; x += 10)
                if (document.elementFromPoint(x, y)?.closest('.mark')) return [x, y];
        throw Error('No pickable building');
    }""")
    page.mouse.click(x, y)
    assert page.evaluate("document.activeElement.classList.contains('mark')")
    page.wait_for_function("""() => {
        const mark = __play.marks.find(m => m.button === document.activeElement);
        return __play.target?.x === mark.sx && __play.target.z === mark.sz;
    }""")
    # A nearby arrow overlaps a distant roof button from this side of
    # the junction. Follow the arrow and clear the previously focused link.
    page.keyboard.down("ArrowLeft")
    page.wait_for_function("!__play.target")
    page.keyboard.up("ArrowLeft")
    page.evaluate("""() => {
        Object.assign(__play.player, {x:60,z:8.2,heading:Math.PI/2,idle:0,vx:0,vz:0});
        Object.assign(__play.cam, {yaw:Math.PI/2,hold:20,face:null});
    }""")
    page.wait_for_function("__play.player.idle > .25")
    page.get_by_role("link", name="CV", exact=True).focus()
    x, y = page.evaluate("""() => {
        let post;
        __play.actor.hero.parent.traverse(o => { if (o.userData.project === 'crossboard') post = o; });
        const v = post.localToWorld(new THREE.Vector3(0,2.23,0)).project(__play.camera);
        return [(1+v.x)*innerWidth/2,(1-v.y)*innerHeight/2];
    }""")
    assert page.evaluate("([x,y]) => document.elementFromPoint(x,y).closest('.mark')?.dataset.id", [x,y]) == "launchmas"
    page.mouse.click(x, y)
    page.wait_for_function("__play.target?.landmarkId === 'crossboard'", timeout=3000)
    assert page.evaluate("document.activeElement === document.body")


def check_no_script(browser):
    context = browser.new_context(java_script_enabled=False)
    page = context.new_page()
    page.route(lambda url: url.startswith(("http:", "https:")), lambda route: route.abort())
    page.goto((ROOT / "index.html").as_uri())
    assert page.locator("#loading").is_hidden()
    assert page.locator("#blog-link").is_visible() == ('id="blog-link" hidden' not in (ROOT / "index.html").read_text())
    for name in ["CV", "Contact Mark"]:
        assert page.get_by_role("link", name=name, exact=True).is_visible()
    fallback = page.locator("p.nogl", has_text="takes JavaScript")
    assert fallback.is_visible()
    assert fallback.locator("a").get_attribute("href") == "list.html"
    fallback.locator("a").click()
    page.wait_for_url("**/list.html")
    context.close()


if __name__ == "__main__":
    # Each scenario gets its own browser: in Chrome 157 with Playwright 1.65,
    # closing one page can take a shared browser down with it.
    with sync_playwright() as playwright:
        def launch(**options):
            # Playwright turns Chrome's sandbox off unless asked; these pages run in Mark's own Chrome.
            return playwright.chromium.launch(channel="chrome", chromium_sandbox=True, **options)

        for motion in ("no-preference", "reduce"):
            with launch() as browser:
                check_welcome(browser, motion)
            with launch() as browser:
                check_post(browser, motion)
            with launch() as browser:
                check_trails(browser, motion)
        with launch() as browser:
            check_guide(browser)
        with launch() as browser:
            check_list(browser)
        with launch() as browser:
            check_profile(browser)
        with launch() as browser:
            check_landscape_cards(browser)
        with launch() as browser:
            check_town(browser, 1280, 800, 1, "no-preference")
        with launch() as browser:
            check_town(browser, 390, 844, 3, "reduce")
        with launch() as browser:
            # Moving a project onto Main Street extends the street past six plots.
            extra = browser.new_page()
            extra.route("https://**/*", lambda route: route.abort())
            extra.route("**/js/data.js", lambda route: route.fulfill(
                content_type="application/javascript",
                body=full_catalog_data_js() + "\nSITE.landmarks.find(m => m.id === 'commander').district = 'main';\n"
                     + "SITE.landmarks.push({...SITE.landmarks[1], id:'guest', name:'Guest', blurb:'New project.'});",
            ))
            extra.goto((ROOT / "index.html").as_uri() + "#commander")
            extra.wait_for_function("window.__play?.active?.id === 'commander'")
            assert extra.evaluate("__play.active.zone === 'lawn' && __play.marks.every(m => Number.isFinite(m.z))")
            extra.evaluate("location.hash = 'guest'")
            extra.wait_for_function("__play.active?.id === 'guest'")
            assert extra.locator("#talk h2").inner_text() == "Guest"
            assert extra.locator(".measure").text_content() == "New project."
        with launch() as browser:
            check_toys_by_keyboard(browser)
        for motion in ("no-preference", "reduce"):
            with launch() as browser:
                check_ball_sighting(browser, motion)
            with launch() as browser:
                check_ball_chase(browser, motion)
        with launch() as browser:
            check_toys_by_touch(browser)
        with launch() as browser:
            check_toys_reduced(browser)
        with launch() as browser:
            check_feed_filter(browser)
        with launch() as browser:
            check_podcast_jingle(browser)
        with launch() as browser:
            check_pocket_fitting(browser)
        with launch() as browser:
            check_crossboard_captains(browser)
        with launch() as browser:
            check_knight_drop(browser)
        with launch() as browser:
            check_homework_press(browser)
        with launch() as browser:
            check_toy_edges(browser)
        for motion in ("no-preference", "reduce"):
            with launch() as browser:
                check_dog_attention(browser, motion)
            with launch() as browser:
                check_pond(browser, motion)
        with launch() as browser:
            check_gazette_interview(browser)
        with launch() as browser:
            check_beanmap_shot(browser)
        with launch() as browser:
            check_tsukiland_diorama(browser)
        with launch() as browser:
            check_ebb(browser)
        with launch() as browser:
            check_launchmas(browser)
        with launch() as browser:
            check_lens_swap(browser)
        with launch() as browser:
            check_lens_keyboard(browser)
        with launch() as browser:
            check_lens_skip(browser)
        with launch() as browser:
            check_hosted(browser)
        with launch() as browser:
            check_hosted(browser, town_glb_missing=True)
        with launch() as browser:
            check_pointer_focus(browser)
        with launch() as browser:
            check_ball_and_pond_picks(browser)
        with launch() as browser:
            check_no_script(browser)
        with launch() as browser:
            # The linked binary and the file-safe copy are exercised through their normal entry points.
            missing_model = browser.new_page()
            errors = []
            missing_model.on("pageerror", lambda error: errors.append(str(error)))
            missing_model.route("**/assets/tsuki-file.js", lambda route: route.abort())
            missing_model.route("https://**/*", lambda route: route.abort())
            missing_model.goto((ROOT / "index.html").as_uri() + "#beanmap")
            missing_model.wait_for_function("window.__play?.active?.id === 'beanmap'")
            assert missing_model.evaluate("__play.actor === null && !document.querySelector('#scene').hidden")
            assert not errors, errors
        with launch() as browser:
            missing_art = browser.new_page()
            missing_art.route("**/assets/tsuki-art.js", lambda route: route.abort())
            missing_art.route("https://**/*", lambda route: route.abort())
            missing_art.goto((ROOT / "index.html").as_uri())
            missing_art.locator("#nogl a").wait_for(state="visible")
            assert "Something went wrong" in missing_art.locator("#nogl").inner_text()
        with launch(args=["--disable-webgl", "--disable-3d-apis"]) as browser:
            page = browser.new_page()
            page.route("https://**/*", lambda route: route.abort())
            page.goto((ROOT / "index.html").as_uri())
            page.locator("#nogl").wait_for()
            assert "WebGL" in page.locator("#nogl").inner_text()
            for selector in [".controls", ".hud-found", "#loading"]:
                assert page.locator(selector).is_hidden()
            for name in ["CV", "Contact Mark"]:
                assert page.get_by_role("link", name=name, exact=True).is_visible()
    print("Directory, town, model loading, input, discoveries, toys and fallback scenarios passed.")
