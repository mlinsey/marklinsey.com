# /// script
# requires-python = ">=3.10"
# dependencies = ["playwright", "pillow"]
# ///
"""Render the standalone town in Chrome: uv run tests/tsuki_smoke.py."""
from io import BytesIO
import json
import math
from pathlib import Path
from urllib.parse import urlsplit

from PIL import Image, ImageChops

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
PUBLIC_PROJECTS = (
    "ownthread", "lantern-reader", "lantern-podcasts",
    "beanmap", "ebb",
    "crossboard", "tsukiland", "launchmas", "bench",
)

# How far one of the shape keys on Tsuki's face is applied.
FACE = """(name => {
    const {morphTargetDictionary: keys, morphTargetInfluences: weights} =
        __play.actor.hero.getObjectByName('Cranium,_stop_and_cheek_folds');
    return weights[keys[name]];
})"""


def full_catalog_data_js():
    """Test-only js/data.js with hidden landmarks unhidden to exercise expanded town layouts."""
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
    headings = page.evaluate("[...document.querySelectorAll('.zone-list h2')].map(h => h.textContent.trim())")
    assert headings == [
        "Main Street startup ideas",
        "Brookside personal software",
        "Workshop Row fun stuff",
    ], headings
    names = page.evaluate("[...document.querySelectorAll('h3:has(.tag)')].map(h => h.firstChild.textContent.trim())")
    assert names == [
        "Ownthread", "Lantern Reader", "Lantern Podcasts",
        "Espresso Map", "Ebb",
        "Crossboard", "TsukiLand", "Launchmas", "Ownbench",
    ], names
    for hidden in ("The Gazette", "The Source Well", "Mockfinch", "LikeSo", "LanternOS", "Lens", "Commander", "Crash School", "Superfast Jellyfish"):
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
    for width, height in [(320, 800), (360, 800), (375, 800), (390, 800), (412, 800), (480, 800), (611, 800),
                          (768, 800), (1280, 800), (667, 375), (844, 390)]:
        page.set_viewport_size({"width": width, "height": height})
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
            // The round buttons share the gate's first row and hang below it in town.
            const stage = document.querySelector('#stage'), atGate = stage.classList.contains('at-gate');
            const clear = [true, false].every(hidden => [true, false].every(gate => {
                blog.hidden = hidden;
                stage.classList.toggle('at-gate', gate);
                const boxes = selector => [...document.querySelectorAll(selector)]
                    .filter(el => el.checkVisibility()).map(el => el.getBoundingClientRect());
                return boxes('.top-toggles > *').every(a => a.left >= 0 && a.right <= innerWidth &&
                    boxes('.hud > *').every(b => a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom)) &&
                    // The ? button takes taps a little past its edge, but never a neighbor's.
                    [...document.querySelectorAll('.hud-btn, #sound-toggle')].filter(el => el.checkVisibility()).every(el => {
                        const {left, right, top, bottom} = el.getBoundingClientRect();
                        return [.1, .3, .5, .7, .9].every(across => [top + 2, bottom - 2].every(y =>
                            document.elementFromPoint(left + (right - left) * across, y)?.id !== 'help-open'));
                    });
            }));
            stage.classList.toggle('at-gate', atGate);
            blog.hidden = original;
            return fits && clear;
        }"""), (width, height)
    page.set_viewport_size({"width": 1280, "height": 800})
    page.get_by_role("link", name="CV", exact=True).click()
    page.get_by_role("heading", name="Mark Linsey").wait_for()
    page.get_by_role("link", name="Projects", exact=True).click()
    assert page.url.endswith("cv.html#projects")
    projects = page.locator(".cv-projects")
    assert projects.locator("li").count() == len(PUBLIC_PROJECTS)
    referral = "?utm_source=marklinsey.com&utm_medium=referral"
    for name, destination in [
        ("TsukiLand", "https://marklinsey.com/"),
        ("Launchmas", "https://launchmas.com/" + referral),
        ("Ownbench", "https://ownbench-app.onrender.com/" + referral),
        ("Ebb", "https://ebbscale.com/" + referral),
    ]:
        assert projects.get_by_role("link", name=name, exact=True).get_attribute("href") == destination
    page.get_by_role("navigation").get_by_text("Contact Mark").click()
    page.set_viewport_size({"width": 320, "height": 680})
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
    assert page.get_by_role("link", name="LinkedIn").get_attribute("href") == "https://www.linkedin.com/in/mark-linsey-a38b773/"
    assert page.get_by_role("link", name="X", exact=True).get_attribute("href") == "https://x.com/mlinsey"
    address = "hello@marklinsey.com"
    assert page.locator("#email").inner_text() == address
    assert page.locator("#email").get_attribute("href") == f"mailto:{address}"
    # Opened directly via file://, the form stays hidden and shows the direct-email fallback.
    assert page.locator("#letter").is_hidden()
    local_fallback = page.locator("#local-fallback")
    assert local_fallback.is_visible()
    assert local_fallback.locator(f'a[href="mailto:{address}"]').count() == 1

    # On the hosted origin, the form submits directly to marklinsey-contact.onrender.com/contact.
    def serve_hosted(route):
        file = ROOT / urlsplit(route.request.url).path.lstrip("/")
        if file.is_file():
            route.fulfill(path=file)
        else:
            route.fulfill(status=404, body="")

    page.route("https://marklinsey.com/**", serve_hosted)

    # The service wakes on focus but is still starting when the visitor submits.
    health_checks = []

    def handle_health(route):
        health_checks.append(route.request.method)
        if len(health_checks) <= 2:
            route.fulfill(content_type="text/html", body="Waking up")
        else:
            route.fulfill(json={"ok": True})

    page.route("https://marklinsey-contact.onrender.com/health", handle_health)
    delivered = []
    mode = {"next": "ok"}

    def handle_contact(route):
        delivered.append(json.loads(route.request.post_data))
        if mode["next"] == "ok":
            route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True}))
        else:
            route.fulfill(
                status=502,
                content_type="application/json",
                body=json.dumps({"ok": False, "error": "Could not deliver your message right now."}),
            )

    page.route("https://marklinsey-contact.onrender.com/contact", handle_contact)
    page.goto("https://marklinsey.com/contact.html")
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
    assert page.locator("#local-fallback").is_hidden()
    assert page.locator("#letter").is_visible()
    page.get_by_label("Your name").fill("T & M")
    page.get_by_label("Your email").fill("t+dog@example.org")
    message = page.get_by_label("Message", exact=True)
    message.fill("   ")
    submit = page.get_by_role("button", name="Send message")
    submit.click()
    assert not message.evaluate("el => el.validity.valid")
    assert delivered == []

    message.fill("Hi! &bcc=example\nCafé #1?")
    submit.click()
    assert page.locator("#letter button").is_disabled()
    assert not message.is_editable()
    page.locator("#letter").evaluate("el => el.requestSubmit()")
    status = page.locator("#form-status")
    page.locator("#form-status[data-state=sent]").wait_for()
    assert status.inner_text() == "Message sent. Thanks for writing!"
    assert health_checks == ["GET", "GET", "GET"]
    assert delivered == [{
        "name": "T & M",
        "email": "t+dog@example.org",
        "message": "Hi! &bcc=example\nCafé #1?",
        "stamp_code": "",
    }]
    assert message.input_value() == ""
    assert page.locator("#mail-fallback").is_hidden()

    mode["next"] = "error"
    page.get_by_label("Your name").fill("T & M")
    page.get_by_label("Your email").fill("t+dog@example.org")
    message.fill("Keep this note on error")
    submit.click()
    page.locator("#form-status[data-state='error']").wait_for()
    assert status.inner_text() == "Could not deliver your message right now."
    assert message.input_value() == "Keep this note on error"
    fallback = page.locator("#mail-fallback")
    assert fallback.is_visible()
    assert fallback.locator("a").get_attribute("href") == f"mailto:{address}"
    message.fill("Edited note")
    assert fallback.is_hidden()
    assert status.inner_text() == ""
    assert not errors, errors


def check_welcome(browser, motion):
    portrait = motion == "reduce"
    viewport = {"width": 390, "height": 844} if portrait else {"width": 1280, "height": 800}
    page = browser.new_page(viewport=viewport, reduced_motion=motion, has_touch=portrait, is_mobile=portrait)
    page.goto((ROOT / "index.html").as_uri())
    card = page.locator("#talk.welcome")
    card.wait_for()
    assert page.locator("#mail-open, #flight").count() == 0
    line = card.locator(".spoken")
    speaker = card.locator(".speaker")
    mouth = speaker.locator(".mark-mouth")
    full_text = card.locator(".speech-copy > .visually-hidden").text_content()
    assert page.title() == "Mark Linsey · TsukiLand"
    intro = "Morning! I’m Mark."
    town = "I built this town for my projects."
    tour = "Tsuki is here to guide you and look for snackies!"
    assert full_text == f"{intro} {town} {tour}"
    assert card.bounding_box()["width"] >= (viewport["width"] * .9 if portrait else 850)
    assert line.evaluate("node => parseFloat(getComputedStyle(node).fontSize)") >= (20 if portrait else 24)
    assert speaker.get_attribute("aria-hidden") == "true"
    assert card.get_by_role("button", name="Bark!").is_visible()
    page.evaluate("""() => {
        const {actor, player, cam, camera} = __play;
        if (Math.cos(player.heading - cam.yaw) > -.8) throw Error('Tsuki should greet the visitor');
        // How hard each joint pulls on one vertex.
        const four = new THREE.Vector4(), root = new THREE.Vector3(), pore = new THREE.Vector3();
        const pulls = ({skinIndex, skinWeight}, i) => {
            const joints = four.fromBufferAttribute(skinIndex, i).toArray(), all = {};
            four.fromBufferAttribute(skinWeight, i).toArray().forEach((pull, n) => all[joints[n]] = (all[joints[n]] || 0) + pull);
            return all;
        };
        for (const name of ['Tsuki', 'Cranium,_stop_and_cheek_folds']) {
            const skin = actor.hero.getObjectByName(name), fur = skin.getObjectByName(name + ' fur');
            const hide = skin.geometry.attributes, hair = fur.geometry.attributes;
            if (!fur.isSkinnedMesh || fur.skeleton !== skin.skeleton || hair.root.count < 30000) throw Error('No coat at ' + name);
            // Hairs move with the nearest skin. The step is no multiple of three, so it tries all the corners of a hair.
            for (let i = 0; i < hair.root.count; i += 401) {
                root.fromBufferAttribute(hair.root, i);
                let nearest = 0, reach = Infinity;
                for (let n = 0; n < hide.position.count; n++) {
                    const far = pore.fromBufferAttribute(hide.position, n).distanceToSquared(root);
                    if (far < reach) [nearest, reach] = [n, far];
                }
                const mine = pulls(hair, i), its = pulls(hide, nearest);
                const total = Object.values(mine).reduce((sum, pull) => sum + pull, 0);
                const apart = Object.keys({...mine, ...its}).reduce((sum, n) => sum + Math.abs((mine[n] || 0) - (its[n] || 0)), 0);
                if (Math.abs(total - 1) > .01 || apart > .8)
                    throw Error(`Detached coat at ${name}: corner ${i} weighs ${total} and is ${apart} off its skin`);
            }
        }
        const gate = new THREE.Vector3(0, __play.height(0,21)+5.42, 21).project(camera);
        const paw = new THREE.Vector3(player.x, player.y, player.z).project(camera);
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
            const path = new THREE.Vector3(.55, __play.height(.55, 22.35), 22.35).project(__play.camera);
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
        assert page.evaluate("Math.hypot(__play.target.x - .55, __play.target.z - 22.35) < .15")
        assert card.is_visible()
        page.wait_for_function("!__play.target")
        page.evaluate("""() => {
            const plot = __play.marks.find(mark => mark.id === 'beanmap');
            Object.assign(__play.player, {x: plot.sx, z: plot.sz, vx: 0, vz: 0});
        }""")
        page.wait_for_function("__play.active?.id === 'beanmap'")
        assert card.evaluate("node => getComputedStyle(node).opacity === '1'")
        page.wait_for_function("!document.querySelector('#talk').classList.contains('welcome')")
        assert page.locator("#talk h2").inner_text() == "Espresso Map"
        assert page.evaluate("""document.querySelector('#town-announcement').textContent ===
            'Mark at ' + __play.active.area + '. Espresso Map. ' + __play.active.blurb""")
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
    page.goto((ROOT / "index.html").as_uri() + "?hidden#lens")
    card.wait_for()
    assert page.evaluate("!__play.active")
    # The project behind the arch is directly selectable during the greeting, from the part of its
    # roof that shows past Tsuki. While the town is still folded, there is only meadow to walk to.
    box = page.locator('.mark[data-id="ownthread"]').bounding_box()
    if portrait:
        page.touchscreen.tap(box["x"] + 7, box["y"] + 70)
        page.wait_for_function("__play.target?.landmarkId === 'ownthread' && !__play.target.tour")
    else:
        page.mouse.click(box["x"] + 7, box["y"] + 70)
        page.wait_for_function("__play.target && !__play.target.landmarkId && __play.popUp.share > 0")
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


def check_wake(browser, motion):
    mobile = motion == "reduce"
    page = browser.new_page(viewport={"width": 390 if mobile else 1100, "height": 780},
                            reduced_motion=motion, is_mobile=mobile, has_touch=mobile)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("https://**/*", lambda route: route.abort())
    page.goto((ROOT / "index.html").as_uri())
    page.wait_for_function("window.__play?.actor?.current === 'sit'")
    button = page.get_by_role("button", name="Bark!", exact=True)
    assert button.is_visible() and page.locator("#guide-open").is_visible()
    assert page.locator(".hud-found").is_hidden()
    page.evaluate("""() => {
        window.prop = name => __play.actor.hero.parent.getObjectByName(name);
        const bark = __play.sound.barkIfReady;
        window.replies = 0;
        __play.sound.barkIfReady = distant => {
            if (distant) replies++;
            bark(distant);
        };
        window.awake = () => !prop('Gate pigeons').visible && !prop('Gate cat').visible &&
            prop('Fresh bread').visible && prop('StripedCanvas').scale.y === 1;
    }""")
    assert page.evaluate("""prop('Gate cat').visible && prop('Gate pigeons').visible &&
        prop('Mill wheel').rotation.z === 0 &&
        !prop('Fresh bread').visible && !prop('StripedCanvas').visible""")
    if mobile:
        button.tap()
        page.wait_for_function("awake() && __play.target?.tour", timeout=2000)
        assert page.evaluate("__play.cam.rise === 0")
    else:
        # The page watches for the bark itself. It is over before a busy machine asks.
        page.evaluate("""() => (function watch() {
            window.barked = __play.actor.barking && __play.target?.tour;
            if (!barked) requestAnimationFrame(watch);
        })()""")
        page.keyboard.press("b")
        page.wait_for_function("barked")
        page.wait_for_function("!prop('Gate cat').visible && !prop('Fresh bread').visible")
        page.wait_for_function("__play.cam.rise > .8 && __play.player.y > 2")
        page.wait_for_function("awake() && prop('Mill wheel').rotation.z !== 0")
    page.wait_for_function("replies === 1")
    page.wait_for_function("__play.active?.id === 'ownthread' && !__play.target")
    assert page.evaluate("replies === 1")
    assert page.locator(".hud-found").is_visible()
    page.evaluate("location.hash='mill-bridge'")
    page.wait_for_function("!__play.active && awake()")
    page.evaluate("location.hash=''")
    button.wait_for()
    assert page.evaluate("!awake() && prop('Gate cat').visible")
    button.click()
    page.keyboard.down("ArrowLeft")
    page.wait_for_function("!__play.target && __play.player.speed > .4")
    page.keyboard.up("ArrowLeft")
    page.wait_for_timeout(1700)
    assert page.evaluate("!__play.target")
    assert not errors, errors


def check_pop_up(browser):
    """The town lies flat behind the gate until she barks, then every piece lands where it was built."""
    page = browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("https://**/*", lambda route: route.abort())
    page.goto((ROOT / "index.html").as_uri() + "#ownthread")
    page.wait_for_function("window.__play?.active?.id === 'ownthread'")
    page.locator("#loading").wait_for(state="hidden")
    page.evaluate("""() => {
        const yards = __play.marks.map(mark => mark.group), streets = yards[0].parent;
        const pieces = [...streets.children, ...yards.flatMap(yard => yard.children)].filter(node => !node.isSprite);
        window.standing = () => pieces.map(({name, scale, position, rotation}) =>
            [name, ...[...scale.toArray(), position.y, rotation.y].map(value => +value.toFixed(3))].join());
        window.shown = () => yards.filter(yard => yard.visible).length;
        window.biscuits = () => __play.facts.filter(fact => fact.node.visible).length;
        // Trees and lamps that are too far away to draw. More turn up from the bridge.
        const far = node => Math.hypot(node.position.x - __play.player.x, node.position.z - __play.player.z);
        const props = new Set();
        window.findProps = () => streets.children.forEach(node => {
            if (!node.visible && !yards.includes(node) && far(node) > 80) props.add(node);
        });
        window.farAway = () => [...props].filter(node => far(node) > 100);
        findProps();
        window.built = standing();
        // An exhibit has put this away. It has to stay away.
        window.stowed = yards[0].children.find(node => node.visible && !node.isSprite);
        stowed.visible = false;
    }""")
    # A few props are always moving, whether the town is folded or not.
    page.wait_for_timeout(700)
    restless = page.evaluate("built.flatMap((was, i) => standing()[i] === was ? [] : [i])")
    assert page.evaluate("__play.popUp.share === 1 && shown() > 0 && biscuits() === 8 && farAway().length > 20")
    assert len(restless) < 20, restless
    page.evaluate("location.hash = ''")
    page.wait_for_function("__play.popUp.share === 0 && shown() === 0 && biscuits() === 0")
    # The map is only drawn once, so it shows the finished town even from the folded gate.
    assert page.evaluate("""() => {
        document.querySelector('#guide-open').click();
        const prop = name => __play.actor.hero.parent.getObjectByName(name);
        return shown() === __play.marks.length && prop('Fresh bread').visible && prop('StripedCanvas').scale.y === 1 &&
            prop('ChimneySmoke').visible && prop('GroundShade').material.opacity === 1;
    }""")
    page.locator("#guide").press("Escape")
    page.wait_for_function("shown() === 0 && __play.actor.hero.parent.getObjectByName('GroundShade').material.opacity === 0")
    # A shop can be clicked once it is up. She runs on to the first one without waiting for the rest.
    clickable = "__play.marks.filter(mark => getComputedStyle(mark.button).pointerEvents === 'auto').length"
    assert page.evaluate(clickable) == 0
    page.keyboard.press("b")
    page.wait_for_function("__play.popUp.share > .3 && __play.popUp.share < 1 && shown() > 0 && __play.target?.tour")
    assert page.evaluate(f"{clickable} === shown()")
    page.wait_for_function("__play.active?.id === 'ownthread'")
    moved = page.evaluate("standing().flatMap((now, i) => now === built[i] ? [] : [[i, built[i], now]])")
    assert page.evaluate("__play.popUp.share === 1") and all(i in restless for i, *_ in moved), moved
    assert page.evaluate(f"{clickable} === shown()" + " && biscuits() === 8 && !stowed.visible")
    # Leaving the gate any other way raises the town too, but not the trees too far away to draw.
    page.evaluate("location.hash = 'mill-bridge'")
    page.wait_for_function("!__play.active")
    page.evaluate("new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))).then(findProps)")
    page.evaluate("location.hash = ''")
    page.wait_for_function("__play.popUp.share === 0")
    page.keyboard.press("Escape")
    page.wait_for_function("__play.popUp.share === 1 && shown() > 0")
    assert page.evaluate("farAway().length > 20 && farAway().every(node => !node.visible)")
    assert not errors, errors


def check_help(browser, motion):
    """A visitor who goes quiet hears how to walk from Mark at the gate and from Tsuki in town."""
    phone = motion == "reduce"
    page = browser.new_page(viewport={"width": 390 if phone else 1100, "height": 844 if phone else 780},
                            reduced_motion=motion, is_mobile=phone, has_touch=phone)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("https://**/*", lambda route: route.abort())
    page.goto((ROOT / "index.html").as_uri())
    page.wait_for_function("window.__play?.actor && __play.fps > 0")
    mark_says = page.locator("#talk .speech-copy > .visually-hidden")
    title = page.locator("#talk h2")
    bark = page.get_by_role("button", name="Bark!", exact=True)
    wait_for_thought = """text => !document.querySelector('#tsuki-thought').hidden &&
        document.querySelector('.tsuki-thought-text').textContent === text"""

    def ring_spot():
        """Where the gold ring shows on screen. A tap there must reach the ground."""
        spot = page.evaluate("""() => {
            const ring = __play.actor.hero.parent.getObjectByName('walk-tip');
            const {x, z} = ring.position, seen = ring.position.clone().project(__play.camera);
            const left = (1 + seen.x) * innerWidth / 2, top = (1 - seen.y) * innerHeight / 2;
            return ring.visible && document.elementFromPoint(left, top)?.id === 'scene' && {x, z, left, top};
        }""")
        assert spot, "No ring in view"
        return spot

    # Mark finishes his greeting, then leaves a few seconds of quiet before he says more.
    bark.focus()
    page.evaluate("__play.player.waited = 3.9")
    page.wait_for_function("__play.player.waited === 0")
    assert mark_says.text_content().startswith("Morning!")
    page.wait_for_function("__play.player.waited > 0", timeout=20000)
    assert mark_says.text_content().startswith("Morning!")
    page.wait_for_function("__play.player.waited > 1")
    page.evaluate("__play.player.waited = 3.9")
    page.wait_for_function("document.querySelector('#talk .speech-copy > .visually-hidden').textContent.startsWith('Press Bark!')")
    assert f"Or {'tap' if phone else 'click'} the ground" in mark_says.text_content()
    assert bark.evaluate("button => button === document.activeElement")
    ring_spot()

    # The walk down to Ownthread is Tsuki's own, so the visitor still hasn't learned to steer her.
    page.keyboard.press("b")
    page.wait_for_function("__play.active?.id === 'ownthread' && !__play.target", timeout=20000)
    assert not page.evaluate("__play.actor.hero.parent.getObjectByName('walk-tip').visible")
    # Tapping Mark's card gets nowhere, so she speaks up without waiting for him to finish.
    title.click()
    page.wait_for_function(wait_for_thought, arg=("Tap" if phone else "Click") + " the ground! I’ll race you there!")
    assert title.inner_text() == "Ownthread"
    page.wait_for_timeout(500)
    spot = ring_spot()
    if phone:
        page.touchscreen.tap(spot["left"], spot["top"])
    else:
        page.mouse.click(spot["left"], spot["top"])
    # The ring floats a little above the paving, so a tap at its center lands just behind it.
    page.wait_for_function("({x, z}) => __play.target && Math.hypot(__play.target.x - x, __play.target.z - z) < .7", arg=spot)
    page.wait_for_function("!__play.target && !__play.actor.hero.parent.getObjectByName('walk-tip').visible")
    # She walks where she's told now, so the next quiet spell is about looking around.
    page.wait_for_function("__play.player.waited > 0", timeout=30000)
    page.evaluate("__play.player.waited = 8.9")
    page.wait_for_function(wait_for_thought, arg="Drag to look around! I smell projects!" if phone else "Right-drag to look! I smell projects!")
    page.wait_for_function("document.querySelector('#tsuki-thought').hidden", timeout=8000)
    page.evaluate("__play.player.waited = 99")
    page.wait_for_timeout(300)
    assert page.locator("#tsuki-thought").is_hidden()

    # The ? button brings Mark back, without the gate's Bark! button, and sends him away again.
    ask = page.get_by_role("button", name="Help", exact=True)
    ask.click()
    assert "the ground" in mark_says.text_content() and "my projects" in mark_says.text_content()
    assert not bark.is_visible()
    ring_spot()
    ask.click()
    assert title.inner_text() == "Ownthread"
    assert not page.evaluate("__play.actor.hero.parent.getObjectByName('walk-tip').visible")
    # Arriving somewhere doesn't cut him off. The project's card follows.
    page.evaluate("Object.assign(__play.player, {x: 0, z: 21, vx: 0, vz: 0})")
    page.wait_for_function("!__play.active")
    page.keyboard.press("h")
    page.locator('.mark[data-id="ownthread"]').focus()
    page.wait_for_function("__play.active?.id === 'ownthread'", timeout=20000)
    assert page.locator("#talk.welcome").is_visible() and "the ground" in mark_says.text_content()
    page.wait_for_function("document.querySelector('#talk h2')?.textContent === 'Ownthread'", timeout=20000)
    # A direct link starts awake, so there is no Bark! to press.
    page.goto((ROOT / "index.html").as_uri() + "?awake#mill-bridge")
    page.wait_for_function("window.__play?.actor && __play.player.waited > 0", timeout=20000)
    page.evaluate("__play.player.waited = 3.9")
    page.wait_for_function(wait_for_thought, arg=("Tap" if phone else "Click") + " the ground! I’ll race you there!")
    assert not errors, errors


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
            if ((m.x - position.x) * arrow.x + (m.z - position.z) * arrow.z <= 1) throw Error('Wrong direction at ' + m.id);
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
        x, y = page.evaluate("""() => {
            const {height, camera} = __play;
            const v = new THREE.Vector3(-4.5, height(-4.5,43), 43).project(camera);
            return [(1+v.x)*innerWidth/2,(1-v.y)*innerHeight/2];
        }""")
        page.touchscreen.tap(x, y)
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
    page.evaluate("standAt(-2,-39,0)")
    page.wait_for_function("__play.actor.hero.position.z === -39 && __play.actor.current === 'idle'")
    assert page.evaluate("""() => {
        const {actor, height} = __play;
        return ['foretoesL','foretoesR','hindtoesL','hindtoesR'].every(name => {
            const p = actor.hero.getObjectByName(name).getWorldPosition(new THREE.Vector3());
            const above = p.y - height(p.x,p.z);
            return above > 0 && above < .12;
        });
    }""")
    for x, z, yaw in [(15, 45.7, 3.14159), (-86.25, -12, -1.571),
                      (95.25, -12, 1.571), (0, -52.75, 0)]:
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
                p.x >= -86.501 && p.x <= 95.501 && p.z >= -53.001 && p.z <= 46.001 &&
                Math.abs(needle.a-Math.cos(a)) < .001 && Math.abs(needle.b-Math.sin(a)) < .001;
        }""")
    # At the north fence she can turn to show the way. The camera stays
    # put and a reduced-motion visitor gets just the illustrated compass.
    page.wait_for_function("__play.player.idle > 1.25")
    assert page.evaluate("""mobile => {
        const {player, cam, marks} = __play;
        const m = marks.find(m => '#' + m.id === document.querySelector('#compass').hash);
        const bearing = Math.atan2(m.x-player.x,player.z-m.z);
        return Math.abs(cam.yaw) < .001 && Math.abs(player.z + 53) < .01 &&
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
    # Beside the open card it already points to the next shop.
    page.wait_for_function("document.querySelector('#compass').checkVisibility() && document.querySelector('#compass').hash === '#' + __play.active.next.id")
    # Follow a district sign from the fountain lane. Both choices should
    # fit the view when she reaches the fork, even on a narrow phone.
    page.evaluate("standAt(18,-3,1.571)")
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
    page.wait_for_function("__play.target?.x === 37", timeout=3000)
    page.wait_for_function("!__play.target && __play.cam.face === null")
    assert page.evaluate("""() => ['crossboard','tsukiland'].every(id => {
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
        page.evaluate("standAt(-30,-3,Math.PI)")
        page.wait_for_function("!__play.active && !document.querySelector('#find').hidden")
        page.keyboard.press("Escape")
        for width, height in [(320,568), (568,240)]:
            page.set_viewport_size({"width": width, "height": height})
            page.wait_for_function("""() => {
                const note = document.querySelector('#find').getBoundingClientRect();
                const bark = document.querySelector('.bark-fab').getBoundingClientRect();
                return note.height && note.bottom < innerHeight &&
                    (note.bottom < bark.top || note.top > bark.bottom || note.right < bark.left);
            }""", timeout=2000)
    else:
        # This shortcut crosses Main Street from Workshop Row and passes other plots.
        # A keyboard visitor should reach the selected project uninterrupted.
        page.locator('.mark[data-id="lantern-reader"]').focus()
        page.wait_for_function("__play.target?.landmarkId === 'lantern-reader'")
        trip = page.evaluate("""async () => {
            const gaits = new Set(), stops = new Set();
            const deadline = performance.now() + 25000;
            while (__play.target && performance.now() < deadline) {
                if (__play.active) stops.add(__play.active.id);
                gaits.add(__play.actor.current);
                await new Promise(requestAnimationFrame);
            }
            return [[...gaits], [...stops], !__play.target && __play.active?.id];
        }""")
        assert {"run", "trot", "walk"} <= set(trip[0]), trip
        assert set(trip[1]) <= {"crossboard", "lantern-reader"} and trip[2] == "lantern-reader", trip
    assert not errors, errors
    page.close()


def check_bridge(browser):
    page = browser.new_page(viewport={"width": 360, "height": 780}, has_touch=True, is_mobile=True,
                            reduced_motion="reduce")
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto((ROOT / "index.html").as_uri())
    page.locator("#guide-open").tap()
    # The southeast courtyard on Main Street is Ownthread.
    rect = page.locator("#atlas").bounding_box()
    page.touchscreen.tap(rect["x"] + rect["width"] * .606, rect["y"] + rect["height"] * .614)
    page.wait_for_function("__play.active?.id === 'ownthread'")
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
    # post. Tap the plank behind it, beside Tsuki, and check where she actually stops.
    pixel = page.evaluate("""async () => {
        const {cam, player, height, camera} = __play;
        Object.assign(player, {x:-37.2,z:25.5,vx:0,vz:0});
        Object.assign(cam, {yaw:0,hold:20});
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
        const p = new THREE.Vector3(-38.7,height(-38.7,24.5),24.5).project(camera);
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
    book = page.get_by_role("button", name="Neighborhood Map", exact=True)
    book.tap()
    assert guide.is_visible()
    assert guide.locator("a canvas").count() == len(PUBLIC_PROJECTS) == page.locator(".mark").count()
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
        const crescent = new THREE.Vector3(0, __play.height(0,21)+5.7, 21).project(camera);
        const paws = new THREE.Vector3(player.x, player.y, player.z).project(camera);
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


def check_compass(browser):
    """Beside an open card the compass names the same shop as the sign out of the yard, and covers nothing."""
    page = browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, reduced_motion="reduce")
    page.route("https://**/*", lambda route: route.abort())
    page.goto((ROOT / "index.html").as_uri() + "#launchmas")
    page.wait_for_function("window.__play?.active && !document.querySelector('#talk').hidden")
    for width, height in ((320, 568), (390, 844), (568, 240), (568, 320), (667, 375), (844, 390), (820, 1180), (1280, 720)):
        page.set_viewport_size({"width": width, "height": height})
        page.wait_for_function("h => __play.camera.aspect && document.querySelector('#stage').clientHeight === h", arg=height)
        covered = page.evaluate("""() => {
            const box = node => node.getBoundingClientRect(), c = box(document.querySelector('#compass'));
            return c.width ? [...document.querySelectorAll('#talk, .bark-fab, .controls button, .controls a, .help-open, .sound-toggle, .mood-toggle')]
                .filter(node => { const r = box(node); return r.width && r.left < c.right && r.right > c.left && r.top < c.bottom && r.bottom > c.top; })
                .map(node => node.id || node.className || node.textContent) : null;
        }""")
        # A sideways phone with its address bar showing has no room for both.
        assert covered == (None if height == 240 else []), (width, height, covered)
    page.set_viewport_size({"width": 1280, "height": 720})
    names_next = "() => document.querySelector('#compass').hash === '#' + __play.active?.next.id"
    page.wait_for_function(names_next)
    # A visitor on the keyboard keeps the compass focused while walking into another yard.
    page.keyboard.press("Tab")
    page.locator("#compass").focus()
    assert page.evaluate("document.querySelector('#compass').matches(':focus-visible')")
    for stop in ("ebb", "ownthread", "crossboard"):
        page.evaluate("""id => {
            const m = __play.marks.find(m => m.id === id);
            Object.assign(__play.player, {x: m.sx, z: m.sz, vx: 0, vz: 0});
        }""", stop)
        page.wait_for_function("id => __play.active?.id === id", arg=stop)
        page.wait_for_function(names_next)


def check_wayfinding(page):
    page.evaluate("""async () => {
        const scene = __play.actor.hero.parent;
        // Each gate names its project on the way in and somewhere else to go on the way out.
        for (const mark of __play.marks) {
            const sides = gateSides(mark);
            if (sides.in !== mark.name || !sides.out || sides.out === mark.name)
                throw Error('Wrong gate labels at ' + mark.name + ': ' + JSON.stringify(sides));
        }
        const first = document.querySelector(".mark");
        const reader = document.querySelector(".mark[data-id='lantern-reader']");
        if (first?.dataset.id !== 'ownthread' || first.nextElementSibling !== reader ||
            reader.nextElementSibling?.dataset.id !== 'lantern-podcasts')
            throw Error('Featured Main Street keyboard tour starts out of order');
        // Tsuki can walk the middle of the fountain lane and turn off to every shop.
        const lanes = [[10,-3,58,-3], [-10,-3,-36,-3], [-50,25.5,-50,2],
            ...__play.marks.map(m => [m.lane.x, m.lane.z, m.sx, m.sz])];
        for (const [x, z, u, v] of lanes) {
            const dx = u - x, dz = v - z;
            for (const solid of __play.solids) {
                const t = Math.max(0, Math.min(1, ((solid.x-x)*dx + (solid.z-z)*dz) / (dx*dx + dz*dz)));
                if (Math.hypot(x + t*dx - solid.x, z + t*dz - solid.z) < solid.r + .4)
                    throw Error('The lane from ' + [x,z] + ' to ' + [u,v] + ' is blocked');
            }
        }
        const {camera, cam, player, height} = __play;
        // From the follow camera at the start of its lane, the crown of each district landmark
        // must lie straight ahead and have a clear view up to its own belfry or bunting.
        for (const [name, east, x, z] of [['Lantern belfry', -1, 0, 25.5], ['RibbonSpool', 1, 10, -3]]) {
            Object.assign(player, {x, z, y: height(x, z), vx: 0, vz: 0, speed: 0});
            Object.assign(cam, {yaw: east * Math.PI/2, hold: 60, face: null});
            player.heading = cam.yaw;
            for (let f = 0; f < 24; f++) await new Promise(requestAnimationFrame);
            const eye = camera.position;
            const bounds = new THREE.Box3().setFromObject(scene.getObjectByName(name));
            const crown = bounds.getCenter(new THREE.Vector3());
            crown.y = bounds.max.y - .75;
            const aim = crown.sub(eye);
            if (east * aim.x <= 0 || Math.abs(aim.z / aim.x) > .20)
                throw Error(name + ' is outside the view down its lane');
            const ray = new THREE.Raycaster(eye, aim.clone().normalize(), .1, aim.length() - 4);
            ray.layers.enable(1); // Kit.batchScene keeps the originals of repeated props there.
            const scenery = [];
            scene.traverseVisible(mesh => {
                if (mesh.isMesh && !mesh.isInstancedMesh && mesh.material.depthWrite) scenery.push(mesh);
            });
            if (ray.intersectObjects(scenery, false).length) throw Error(name + ' is obscured from the start of its lane');
        }
        // Looking west from Ownthread's gate across Main Street, Lantern Reader's beacon stands clear.
        Object.assign(player, {x: 13.3, z: 10, y: height(13.3, 10), vx: 0, vz: 0, speed: 0});
        Object.assign(cam, {yaw: -Math.PI/2, hold: 60, face: null});
        player.heading = cam.yaw;
        for (let f = 0; f < 24; f++) await new Promise(requestAnimationFrame);
        const beaconBounds = new THREE.Box3().setFromObject(scene.getObjectByName('ReaderBeacon'));
        const beaconMid = beaconBounds.getCenter(new THREE.Vector3());
        beaconMid.y = Math.min(beaconBounds.max.y - 0.6, 3.8);
        const proj = beaconMid.clone().project(camera);
        if (Math.abs(proj.x) > 0.9 || Math.abs(proj.y) > 0.9 || proj.z >= 1)
            throw Error('ReaderBeacon is not visible across Main Street from Ownthread');
        // Heading north from Lantern Reader along Main Street guides Tsuki straight to Lantern Podcasts.
        Object.assign(player, {x: -8, z: -2, y: height(-8, -2), vx: 0, vz: 0, speed: 0});
        Object.assign(cam, {yaw: -0.25, hold: 60, face: null});
        player.heading = cam.yaw;
        for (let f = 0; f < 24; f++) await new Promise(requestAnimationFrame);
        if (document.querySelector('#compass').hash !== '#lantern-podcasts')
            throw Error('Expected compass to suggest Lantern Podcasts north of Lantern Reader, got ' + document.querySelector('#compass').hash);
    }""")


# Note the last words painted on each canvas, and read both sides of a yard's name board.
GATE_LABELS = """window.gateLabels = new WeakMap();
const fillText = CanvasRenderingContext2D.prototype.fillText;
CanvasRenderingContext2D.prototype.fillText = function(label, ...args) {
    gateLabels.set(this.canvas, label);
    return fillText.call(this, label, ...args);
};
window.gateSides = mark => {
    const front = new THREE.Vector3(mark.nx, 0, mark.nz), sides = {};
    mark.group.traverse(mesh => {
        const {width, height} = mesh.geometry?.type === 'PlaneGeometry' && mesh.geometry.parameters || {};
        if (width !== 3.12 || height !== .74) return;
        const facing = mesh.getWorldDirection(new THREE.Vector3()).dot(front);
        if (Math.abs(facing) < .99) throw Error('Crooked name board at ' + mark.name);
        sides[facing > 0 ? 'in' : 'out'] = gateLabels.get(mesh.material.map.image);
    });
    return sides;
};"""


def check_wandering(browser, query=""):
    """The shop fronts in sight lead from Ownthread to every project, and so do the signs out of each yard."""
    page = browser.new_page(viewport={"width": 640, "height": 400})
    page.add_init_script(GATE_LABELS)
    page.route("https://**/*", lambda route: route.abort())
    page.goto((ROOT / "index.html").as_uri() + query + "#mill-bridge")
    page.wait_for_function("window.__play?.actor && __play.fps > 0")
    seen = page.evaluate("""() => {
        const {marks, height, actor} = __play, scene = actor.hero.parent;
        for (const m of marks) m.group.visible = true;
        scene.updateMatrixWorld(true);
        const ray = new THREE.Raycaster();
        ray.layers.enable(1); // Kit.batchScene keeps the originals of repeated props there.
        const solid = [];
        const visit = node => {
            // Foliage thins out in front of her. Judge the buildings, signs and rocks.
            if (node === actor.hero || /meadow|border|flower|crown|fence/i.test(node.name)) return;
            if (node.isMesh && node.material.depthWrite && !(node.material.alphaTest > 0)) solid.push(node);
            node.children.forEach(visit);
        };
        visit(scene);
        const within = (node, group) => { for (; node; node = node.parent) if (node === group) return true; };
        const fronts = {};
        for (const from of marks) {
            // Walk three metres out of the yard and look around.
            const x = from.sx + 3 * from.nx, z = from.sz + 3 * from.nz;
            const eye = new THREE.Vector3(x, height(x, z) + 2.4, z);
            fronts[from.id] = marks.filter(to => {
                const dx = x - to.x, dz = z - to.z;
                if (to === from || Math.hypot(dx, dz) > 65 || dx * to.nx + dz * to.nz <= 0) return false;
                let open = 0;
                for (const across of [-2.2, 0, 2.2]) for (const up of [.45, .8]) {
                    const line = new THREE.Vector3(to.x + .6*to.nx + across*to.nz,
                        height(to.x, to.z) + up*to.tall, to.z + .6*to.nz - across*to.nx).sub(eye);
                    ray.far = line.length() - 3.2;
                    ray.set(eye, line.normalize());
                    if (ray.intersectObjects(solid, false).every(hit => within(hit.object, to.group))) open++;
                }
                return open >= 3;
            }).map(to => to.id);
        }
        return fronts;
    }""")
    found, trail = {"ownthread"}, ["ownthread"]
    for stop in trail:
        new = [project for project in seen[stop] if project not in found]
        found.update(new)
        trail += new
    assert found == set(seen), (set(seen) - found, seen)

    # Walk into a yard partway round, then follow the sign on the way out of each one.
    names = page.evaluate("Object.fromEntries(__play.marks.map(m => [m.name, m.id]))")
    stop, visited = "crossboard", []
    while stop:
        page.evaluate("""id => {
            const m = __play.marks.find(m => m.id === id);
            Object.assign(__play.player, {x: m.sx, z: m.sz, vx: 0, vz: 0});
        }""", stop)
        page.wait_for_function("id => __play.active?.id === id", arg=stop)
        visited.append(stop)
        way_out = page.evaluate("gateSides(__play.active).out")
        stop = names.get(way_out)
        assert stop not in visited, (visited, way_out)
        if stop:
            page.wait_for_function("name => document.querySelector('#compass span').textContent === 'Visit ' + name", arg=way_out)
    assert way_out == "You found them all!" and set(visited) == set(seen), (visited, way_out)
    page.wait_for_function("document.querySelector('#compass').hidden")
    # Mark finishes his line at once when she leaves, and the card soon clears the view.
    page.evaluate("Object.assign(__play.player, {x: 0, z: -9, vx: 0, vz: 0})")
    page.wait_for_function("!__play.active && document.querySelector('.spoken').textContent.length > 60")
    page.wait_for_function("document.querySelector('#talk').hidden", timeout=4000)
    page.wait_for_function("document.querySelector('#compass small').checkVisibility()")
    assert page.locator("#compass small").inner_text() == f"All {len(seen)} projects found!"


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
    page.add_init_script(GATE_LABELS)
    track_frames(page)
    page.goto((ROOT / "index.html").as_uri())
    page.wait_for_function("window.__play && __play.fps > 0")
    check_fonts(page, ["400 16px Figtree", "700 16px Figtree", "600 16px Spectral"])
    # A copied paint must fade in front of Tsuki like the original.
    assert page.evaluate("""() => {
      const copy = Kit.cutaway(Kit.cutaway(Kit.toon()).clone());
      return copy.customProgramCacheKey().includes('cutaway');
    }"""), "copied scenery stays solid in front of Tsuki"
    check_resume(page)
    page.keyboard.press("Escape")
    page.wait_for_function("document.querySelector('#talk').hidden && __play.cam.lift < .1 && __play.popUp.share === 1")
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
        for (const id of ['ebb', 'launchmas', 'tsukiland', 'beanmap']) {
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
            if (node.name === 'Tsuki' && node.material.map) {
                // Her flanks carry pale streaks over dark in the painted coat.
                const {image} = node.material.map, {uv} = geometry.attributes;
                const pen = Object.assign(document.createElement('canvas'), {width: image.width, height: image.height}).getContext('2d');
                pen.drawImage(image, 0, 0);
                const {data} = pen.getImageData(0, 0, image.width, image.height), reds = [];
                for (let i = 0; i < uv.count; i++) {
                    if (Math.abs(position.getX(i)) < .15 || position.getY(i) < .5 || Math.abs(position.getZ(i)) > .3) continue;
                    const x = Math.floor(uv.getX(i) * image.width), y = Math.floor(uv.getY(i) * image.height);
                    reds.push(data[(y * image.width + x) * 4]);
                }
                reds.sort((a, b) => a - b);
                window.brindle = [reds.length, reds[Math.floor(reds.length * .1)], reds[Math.floor(reds.length * .9)]];
                brindled = brindle[2] - brindle[1] > 25;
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
        if (!brindled) throw Error("The painted coat has lost its brindle: " + brindle);
    }""")
    if motion == "no-preference":
        # Check both the idle animation and the display after a visit.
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
                exhibit.tick(-1, 0);
                const still = visibleScene(group);
                exhibit.tick(-1, 1.4);
                const animated = visibleScene(group);
                if (still === animated) throw Error(id + ' has no visible animation');
                exhibit.tick(6, 1.4);
                if (visibleScene(group) === animated) throw Error(id + ' did not change on arrival');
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
        document.querySelector('.mark[data-id="lantern-reader"]').focus();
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
    assert set(ids) == set(PUBLIC_PROJECTS)
    assert page.evaluate("['lawn','work','old'].map(z=>__play.marks.filter(m=>m.zone===z).length)") == [3, 4, 2]
    assert page.evaluate("__play.marks.filter(m => m.zone === 'lawn').map(m => [m.id, m.x, m.z])") == [
        ["ownthread", 24, 10], ["lantern-reader", -24, 10], ["lantern-podcasts", -24, -16],
    ]
    assert page.evaluate("__play.marks.filter(m => m.zone === 'old').map(m => [m.id, m.x, m.z])") == [
        ["beanmap", -70, 2], ["ebb", -70, 25.5],
    ]
    assert page.evaluate("__play.marks.filter(m => m.zone === 'work').map(m => [m.id, m.x, m.z])") == [
        ["crossboard", 47, -23], ["tsukiland", 47, 17], ["launchmas", 80, -14.5], ["bench", 80, 8.5],
    ]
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
    # All eight biscuits stay reachable, and clues mention no hidden projects.
    page.evaluate("""() => {
        const forbidden = ['LanternOS', 'Crash School', 'Commander', 'The Gazette', 'Source Well'];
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
        # Stand where the game used to start. Keep the description and links available.
        page.evaluate("""async () => {
            const {active:m, player} = __play;
            const across = {crossboard:0, ebb:-2.36, launchmas:-2.36, beanmap:-3.1, 'lantern-podcasts':-3.1};
            const x = across[m.id] ?? 3.1, z = m.id === 'crossboard' ? 6.1 : 5.9;
            Object.assign(player, {x:m.x + m.nx*z + m.nz*x, z:m.z + m.nz*z - m.nx*x, vx:0, vz:0});
            await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
            if (__play.active !== m || m.exhibit.toy || __play.toy) throw Error(m.id);
        }""")
        assert page.locator("#toy, #marker-cue, #talk button, .game-on").count() == 0
        assert page.locator("#find").is_hidden()
        if landmark == "launchmas":
            assert page.locator("#talk a").all_inner_texts() == [
                "Visit Lantern Reader", "Visit Espresso Map", "Visit Crossboard",
            ]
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


def check_courtyard_thoughts(browser, project, thoughts):
    page = browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    page.goto((ROOT / "index.html").as_uri() + "#" + project)
    page.wait_for_function("id => window.__play?.active?.id === id", arg=project)
    # Direct links skip the arrival thought. Leave and walk back into the yard.
    spot = page.evaluate("({x: __play.player.x, z: __play.player.z})")
    page.evaluate("Object.assign(__play.player, {x: 0, z: 21})")
    page.wait_for_function("!__play.active")
    page.evaluate("spot => Object.assign(__play.player, spot)", spot)
    bubble = page.locator(".tsuki-thought-text")
    bubble.wait_for(timeout=5000)
    for index, expected in enumerate(thoughts):
        if index:
            page.evaluate("__play.interactExhibit()")
        assert bubble.is_visible() and bubble.text_content() == expected
        assert bubble.evaluate("el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight")
    page.close()


def check_podcast_listening(browser, motion):
    page = browser.new_page(reduced_motion=motion)
    page.goto((ROOT / "index.html").as_uri() + "#lantern-podcasts")
    page.wait_for_function("window.__play?.active?.id === 'lantern-podcasts'")
    assert page.locator("#talk .measure").text_content() == (
        "I make daily podcasts to follow any topic. Five top stories before your coffee gets cold."
    )
    bubble = page.locator(".tsuki-thought-text")
    for line in ["Can you make one about snackies?", "Talky-podcasts BORING"]:
        page.keyboard.press("b")
        assert bubble.is_visible() and bubble.text_content() == line
        page.wait_for_function("!__play.actor.barking")
    # Each ear bone points along local Y. Both should turn toward world up.
    page.evaluate("""() => {
        window.earHeights = () => ['earL','earR'].map(name =>
            new THREE.Vector3(0,1,0).transformDirection(__play.actor.hero.getObjectByName(name).matrixWorld).y);
        window.before = earHeights();
    }""")
    page.keyboard.press("b")
    page.keyboard.press("b")  # An immediate repeat must not skip the listening pose.
    assert bubble.is_hidden() and not page.evaluate("__play.actor.barking")
    page.wait_for_function("earHeights().every((y,i) => y > before[i] + .03)", timeout=2000)
    page.wait_for_function("earHeights().every((y,i) => y < before[i] + .03)", timeout=6000)
    # The next selection still wins over the ball chase message.
    page.evaluate("""() => {
        const {actor, player} = __play;
        actor.hero.parent.getObjectByName('TennisBall').position.set(player.x + 2, player.y, player.z);
        document.querySelector('.bark-fab').click();
        if (document.querySelector('#town-announcement').textContent !== 'Lantern Podcasts: Morning Briefing')
            throw Error('Missing podcast announcement');
    }""")
    assert bubble.inner_text() == "Can you make one about snackies?"
    page.close()


def check_courtyards(browser):
    page = browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto((ROOT / "index.html").as_uri() + "#crossboard")
    page.wait_for_function("window.__play?.active?.id === 'crossboard'")
    page.evaluate("""() => {
        const group = __play.active.group;
        window.visor = group.getObjectByName('Bear visor');
        if (!group.getObjectByName('CheckersStack')) throw Error('Missing CheckersStack');
        if (!group.getObjectByName('CrownedChecker')) throw Error('Missing CrownedChecker');
        window.inFrame = () => ['Bear', 'Fox', 'Panda', 'Rabbit'].every(name => {
            const head = group.getObjectByName(name + ' head');
            if (!head) throw Error('Missing ' + name + ' head');
            const p = head.getWorldPosition(new THREE.Vector3()).project(__play.camera);
            return Math.abs(p.x) < .8 && Math.abs(p.y) < .8 && p.z < 1;
        });
    }""")
    # The bear loses sight of the board on capture, then gets ready for another turn.
    page.wait_for_function("visor.rotation.x > -.05")
    assert page.evaluate("inFrame()")
    page.wait_for_function("visor.rotation.x < -.35")
    # Cycle through Crossboard moves until the Checkers Crowned Double-Jump completes on an empty square.
    bubble = page.locator(".tsuki-thought-text")
    for expected in [
        "That knight switched sides!",
        "Shogi drop — sneaky!",
        "Double-jump! Crown that rabbit!",
    ]:
        page.evaluate("__play.interactExhibit()")
        assert bubble.is_visible() and bubble.text_content() == expected
        assert bubble.evaluate("el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight")
    page.wait_for_function("""() => {
        const c = __play.active.group.getObjectByName('CrownedChecker');
        return c && c.visible && Math.abs(c.position.x - 0.265) < 0.02 && Math.abs(c.position.y - (1.75 + 0.53)) < 0.02;
    }""", timeout=3000)
    # Launchmas opens its display on each visit, without a prompt or player input.
    page.evaluate("window.parcel = __play.marks.find(m => m.id === 'launchmas').group.getObjectByName('Wrapped-beanmap')")
    for _ in range(2):
        assert page.evaluate("parcel.visible")
        page.evaluate("location.hash = 'launchmas'")
        page.wait_for_function("__play.active?.id === 'launchmas' && !parcel.visible")
        assert page.locator("#talk a").count() == 3
        page.evaluate("location.hash = 'crossboard'")
        page.wait_for_function("__play.active?.id === 'crossboard' && parcel.visible")
    # Grass grows inside every yard, and no blade or stem comes up through the paving. Look at
    # each yard in turn, because only the grass in view is drawn.
    grass = page.evaluate("""async () => {
        const {actor, cam, marks, player} = __play, bare = [], astray = [];
        const at = new THREE.Vector3(), matrix = new THREE.Matrix4();
        for (const mark of marks) {
            Object.assign(player, {x: mark.sx, z: mark.sz});
            Object.assign(cam, {yaw: mark.yaw, hold: 99});
            for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
            let tufts = 0;
            actor.hero.parent.traverse(mesh => {
                if (mesh.name !== 'Meadow') return;
                const {position} = mesh.geometry.attributes, roots = [];
                for (let i = 0; i < position.count; i++) if (position.getY(i) === 0) roots.push(i);
                for (let i = 0; i < mesh.count; i++) {
                    matrix.fromArray(mesh.instanceMatrix.array, i * 16);
                    at.setFromMatrixPosition(matrix);
                    if (!TsukiPlots.contains(mark, at.x, at.z)) continue;
                    tufts++;
                    if (roots.some(r => (at.fromBufferAttribute(position, r).applyMatrix4(matrix), mark.paved(at.x, at.z)))) astray.push(mark.id);
                }
            });
            if (tufts <= 20) bare.push(mark.id);
        }
        return {bare, astray};
    }""")
    assert grass == {"bare": [], "astray": []}, grass
    assert not errors, errors


def check_plan(browser, query, guests=0):
    """Whichever projects launch first, their yards are level and apart, and every lane joins the rest of the town."""
    page = browser.new_page(viewport={"width": 480, "height": 300}, reduced_motion="reduce")
    page.route("https://**/*", lambda route: route.abort())
    if guests:
        page.route("**/js/data.js", lambda route: route.fulfill(
            content_type="application/javascript",
            body=full_catalog_data_js() + "".join(
                f"\nSITE.landmarks.push({{...SITE.landmarks[1], id:'guest{i}', name:'Guest {i}', blurb:'New project.'}});" for i in range(guests)),
        ))
    page.goto((ROOT / "index.html").as_uri() + query + "#ownthread")
    page.wait_for_function("window.__play?.active")
    problems = page.evaluate("""() => {
        const {marks, paths, terrain} = __play, {contains, front, back, halfWidth} = TsukiPlots, problems = [];
        const near = (x, z, [ax, az, bx, bz], within = .5) => {
            const dx = bx - ax, dz = bz - az;
            const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
            return Math.hypot(x - ax - t * dx, z - az - t * dz) < within;
        };
        const meet = (a, b) => near(a[0], a[1], b) || near(a[2], a[3], b) || near(b[0], b[1], a) || near(b[2], b[3], a);
        const joined = new Set([paths[0]]);
        for (const lane of joined) for (const other of paths) if (meet(lane, other)) joined.add(other);
        for (const lane of paths) if (!joined.has(lane)) problems.push('a lane from ' + lane.slice(0, 2) + ' to ' + lane.slice(2) + ' is cut off');
        // No lane stops more than a few steps past the last turning or shop.
        for (const lane of paths) for (const [x, z] of [lane.slice(0, 2), lane.slice(2)]) {
            if (!paths.some(other => other !== lane && near(x, z, other, 5)) && !marks.some(m => contains(m, x, z, 5))) problems.push('a lane stops at ' + [x, z]);
        }
        for (const m of marks) {
            for (let across = -halfWidth; across <= halfWidth; across += 2) for (let along = back; along <= front; along += 2) {
                const x = m.x + m.nx * along + m.nz * across, z = m.z + m.nz * along - m.nx * across;
                if (Math.abs(terrain(x, z) - m.group.position.y) > .05) problems.push(m.id + ' is not level');
                for (const other of marks) if (other !== m && contains(other, x, z, .5)) problems.push(m.id + ' overlaps ' + other.id);
            }
            for (const [ax, az, bx, bz] of paths) for (let t = 0; t <= 1; t += .02) {
                if (contains(m, ax + (bx - ax) * t, az + (bz - az) * t, -.01)) problems.push('a lane crosses ' + m.id);
            }
        }
        return [...new Set(problems)];
    }""")
    assert not problems, (query, guests, problems)
    page.close()


def check_behind_shops(browser, query):
    """Step out from the back wall and the front step of every shop. The camera is inside it, and must still see Tsuki."""
    page = browser.new_page(viewport={"width": 800, "height": 640}, reduced_motion="reduce")
    page.goto((ROOT / "index.html").as_uri() + query + "#ownthread")
    page.wait_for_function("window.__play")
    seen = page.evaluate("""async () => {
        const {marks, solids, player, cam, actor: {hero}, height} = __play, seen = {};
        const gl = document.querySelector('#scene').getContext('webgl2');
        const shot = async frames => {
            while (frames--) await new Promise(requestAnimationFrame);
            const pixels = new Uint8Array(4 * gl.drawingBufferWidth * gl.drawingBufferHeight);
            gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
            return pixels;
        };
        for (const [side, start, way] of [['back', 3, -1], ['front', 0, 1]]) for (const m of marks) {
            const {x, z} = m, nx = way * m.nx, nz = way * m.nz, id = m.id + ' ' + side;
            let out = start;
            const at = () => [x + out * nx, z + out * nz];
            while (solids.some(s => Math.hypot(s.x - at()[0], s.z - at()[1]) < s.r + .4)) out += .05;
            [player.x, player.z] = at();
            player.y = height(player.x, player.z);
            player.heading = cam.yaw = Math.atan2(nx, -nz);
            cam.hold = 99;
            const there = await shot(5);
            hero.visible = false;
            const gone = await shot(2);
            hero.visible = true;
            seen[id] = 0;
            for (let i = 0; i < there.length; i += 4) if (Math.abs(there[i] - gone[i]) + Math.abs(there[i + 1] - gone[i + 1]) > 24) seen[id]++;
        }
        return seen;
    }""")
    assert len(seen) >= 2 * len(PUBLIC_PROJECTS) and min(seen.values()) > 3200, seen


def check_arrivals(browser, phone):
    """On arrival every shop shows whole beside its exhibit, between the buttons and Mark's text."""
    page = browser.new_page(viewport={"width": 390, "height": 844} if phone else {"width": 1280, "height": 720},
                            is_mobile=phone, has_touch=phone, reduced_motion="reduce")
    page.goto((ROOT / "index.html").as_uri() + "#ownthread")
    page.wait_for_function("window.__play")
    for project in PUBLIC_PROJECTS:
        page.evaluate("id => { location.hash = id; }", project)
        page.wait_for_function("id => __play.active?.id === id && !document.querySelector('#talk').hidden", arg=project)
        page.wait_for_timeout(150)
        shop = page.evaluate("""() => {
            const {active: {x, z, nx, nz, tall, group, exhibit: {focus}}, camera, player} = __play;
            const at = (across, up, along) => {
                const p = new THREE.Vector3(x + nz * across + nx * along, group.position.y + up, z - nx * across + nz * along).project(camera);
                return [(1 + p.x) / 2 * innerWidth, (1 - p.y) / 2 * innerHeight];
            };
            const paws = new THREE.Vector3(player.x, player.y, player.z).project(camera).y;
            const across = [at(-3, 2, 0)[0], at(3, 2, 0)[0], at(focus.x, 2, focus.z)[0]];
            return {roof: at(0, tall, -2.3)[1], paws: (1 - paws) / 2 * innerHeight, left: Math.min(...across), right: Math.max(...across),
                panel: document.querySelector('#talk').getBoundingClientRect().top, width: innerWidth};
        }""")
        assert shop["roof"] > (100 if phone else 40) and shop["paws"] < shop["panel"], (project, shop)
        assert shop["left"] > 0 and shop["right"] < shop["width"], (project, shop)


def check_curled_nap(page, on_laundry):
    page.wait_for_function("__play.actor.behavior.napping === 1", timeout=5000)
    # Check the actual skeleton in dog coordinates, independent of heading and terrain tilt.
    pose = page.evaluate("""() => {
        const {actor: {hero}, player} = __play;
        const joint = name => hero.worldToLocal(hero.getObjectByName(name).getWorldPosition(new THREE.Vector3()));
        return {
            lift: hero.position.y - player.y,
            spine: ['pelvis', 'chest', 'neck', 'head'].map(name => joint(name).y),
            cheek: joint('jowlR').y,
            headBend: joint('head').x - joint('chest').x,
            hipBend: joint('tail').x - joint('chest').x,
            paws: ['foretoesL', 'foretoesR', 'hindtoesL', 'hindtoesR'].map(name => joint(name).y),
        };
    }""")
    assert abs(pose["lift"] - (.14 if on_laundry else 0)) < .02, pose
    assert all(.22 < h < .35 for h in pose["spine"]), pose
    assert 0 < pose["cheek"] < .18 and max(pose["paws"]) < .30, pose
    assert pose["headBend"] > .25 and pose["hipBend"] > .15, pose


def check_cameos(browser, motion="no-preference"):
    page = browser.new_page(viewport={"width": 1280, "height": 800}, reduced_motion=motion)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto((ROOT / "index.html").as_uri() + "#ownthread")
    page.wait_for_function("window.__play?.active?.id === 'ownthread'")
    bubble = page.locator(".tsuki-thought-text")

    # Fast-forward the quiet interval at the shop entrance, away from the clothes.
    page.wait_for_function("__play.actor.current === 'sit'", timeout=6000)
    assert page.evaluate("__play.actor.behavior.napping === 0")
    if motion == "no-preference":
        # Her lids droop just before she curls up, one lower than the other. A blink shuts both alike.
        page.evaluate("__play.player.quiet = 26.1")
        page.wait_for_function(f"{FACE}('Blink_L') > .7 && {FACE}('Blink_R') > {FACE}('Blink_L') + .05 && __play.player.quiet < 30")
    page.evaluate("__play.player.quiet = 29.5")
    page.wait_for_function("__play.player.quiet > 29.7")
    assert page.evaluate("__play.player.quiet < 30 && __play.actor.behavior.napping === 0")
    check_curled_nap(page, on_laundry=False)
    assert page.evaluate("__play.cameos.laundry.state.napBlend === 0")
    page.keyboard.press("b")
    page.wait_for_function("__play.actor.behavior.napping === 0 && __play.player.quiet < 1")
    page.wait_for_function("!__play.actor.barking")

    # 1. Ownthread sunlit laundry pile: waits for an active arrival/exhibit thought instead of
    # discarding its bubble, settles into nap pose, and walks cleanly off the pile under keyboard steering.
    nap_pos = page.evaluate("""() => {
        const own = __play.marks.find(m => m.id === 'ownthread').group;
        for (const name of ['LaundryNest', 'LaundryBasket']) {
            if (!own.getObjectByName(name)) throw Error('Missing ' + name);
        }
        __play.showThought('Arrival bubble check', 2.4);
        const {x, z} = __play.cameos.laundry.worldPos;
        const {yaw} = __play.cam;
        Object.assign(__play.player, {x: x + 1.1 * Math.cos(yaw), z: z + 1.1 * Math.sin(yaw),
            vx: 0, vz: 0, speed: 0, grounded: true});
        return {x, z};
    }""")
    page.wait_for_function("__play.actor.current === 'sit' && __play.actor.behavior.napping > 0.5", timeout=4000)
    assert bubble.text_content() == "Arrival bubble check"
    check_curled_nap(page, on_laundry=True)
    assert page.evaluate("""p => {
        const {actor: {hero}, camera} = __play;
        const anchor = hero.position.clone();
        anchor.y += 1.46;
        const bubbleX = (anchor.project(camera).x + 1) * innerWidth / 2;
        const left = parseFloat(document.querySelector('#tsuki-thought').style.left);
        return Math.hypot(hero.position.x - p.x, hero.position.z - p.z) < .03 &&
            Math.abs(left - bubbleX) < 2;
    }""", nap_pos)
    page.wait_for_function(
        "document.querySelector('.tsuki-thought-text')?.textContent === 'Warm laundry… best bed in town!'",
        timeout=4000,
    )
    assert bubble.evaluate("el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight")
    page.keyboard.down("ArrowRight")
    page.wait_for_function(
        "p => __play.actor.behavior.napping === 0 && Math.hypot(__play.player.x - p.x, __play.player.z - p.z) > 1.25",
        arg=nap_pos,
        timeout=4000,
    )
    assert page.evaluate("__play.player.quiet === 0")
    page.keyboard.up("ArrowRight")

    # 2. Llama Zorco outside Espresso Map: reacts to both automatic arrival pours and manual shots
    # without clobbering Espresso Map's exhibit copy.
    page.evaluate("location.hash = 'beanmap'")
    page.wait_for_function("__play.active?.id === 'beanmap'")
    page.evaluate("""() => {
        const bean = __play.marks.find(m => m.id === 'beanmap').group;
        for (const name of ['LlamaZorco', 'ZorcoGlasses', 'ZorcoClipboard', 'ZorcoStar']) {
            if (!bean.getObjectByName(name)) throw Error('Missing ' + name);
        }
    }""")
    page.wait_for_function("__play.cameos.zorco.state.starVisible === true", timeout=4000)
    page.evaluate("__play.interactExhibit()")
    page.wait_for_function("__play.cameos.zorco.state.starVisible === true", timeout=3000)
    assert bubble.text_content() == "Espresso?! Where’s my breakfast?"

    # 3. Edomae sushi lantern cart near Mill Bridge: passive greeting waits for idle thought slot,
    # bark greeting updates bubble & live announcement, and dusk lantern stays error-free.
    page.evaluate("""() => {
        const scene = __play.actor.hero.parent;
        for (const name of ['SushiCart', 'SushiChef', 'SushiLantern', 'SushiPlate']) {
            if (!scene.getObjectByName(name)) throw Error('Missing ' + name);
        }
        const {x, z} = __play.cameos.sushi.worldPos;
        Object.assign(__play.player, {x: x + 0.5, z: z + 2.8, vx: 0, vz: 0, speed: 0});
    }""")
    page.wait_for_function("__play.cameos.sushi.state.approachBlend > 0.5", timeout=3000)
    page.wait_for_function(
        "document.querySelector('.tsuki-thought-text')?.textContent === 'Smells like fresh salmon!!'",
        timeout=5000,
    )
    page.keyboard.press("b")
    page.wait_for_function(
        "__play.cameos.sushi.state.cheering && document.querySelector('.tsuki-thought-text')?.textContent === 'Salmon roll, hold the wasabi!'",
        timeout=3000,
    )
    assert "Salmon roll" in page.locator("#town-announcement").text_content()
    assert bubble.evaluate("el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight")
    page.evaluate("__play.setMood('dusk', true)")

    # 4. Stray Commander Brightside Helper on Workshop Row: dynamic collider tracks live position,
    # patrol resumes smoothly after greeting without jumping, and bark fetches the pinecone cleanly.
    page.evaluate("""() => {
        const scene = __play.actor.hero.parent;
        for (const name of ['CommanderHelper', 'HelperWheel', 'HelperVisor', 'HelperTray', 'HelperPinecone']) {
            if (!scene.getObjectByName(name)) throw Error('Missing ' + name);
        }
        const {x, z} = __play.cameos.helper.worldPos;
        Object.assign(__play.player, {x: x, z: z + 2.6, vx: 0, vz: 0, speed: 0});
    }""")
    if motion == "no-preference":
        # Pause greeting for a moment, then step away and ensure patrol resumes smoothly with no frame jump.
        page.wait_for_timeout(450)
        max_step = page.evaluate("""async () => {
            const h = __play.cameos.helper;
            const prev = { x: h.state.x, z: h.state.z };
            Object.assign(__play.player, { x: prev.x, z: prev.z + 10, vx: 0, vz: 0, speed: 0 });
            let worst = 0;
            let last = prev;
            for (let i = 0; i < 12; i++) {
                await new Promise(requestAnimationFrame);
                const cur = { x: h.state.x, z: h.state.z };
                worst = Math.max(worst, Math.hypot(cur.x - last.x, cur.z - last.z));
                last = cur;
            }
            return worst;
        }""")
        assert max_step < 0.25, f"Helper patrol jumped {max_step}m in a single frame"
        page.evaluate("""() => {
            const {x, z} = __play.cameos.helper.worldPos;
            Object.assign(__play.player, {x: x, z: z + 2.6, vx: 0, vz: 0, speed: 0});
        }""")
    page.wait_for_function("!__play.actor.barking", timeout=2000)
    page.keyboard.press("b")
    page.wait_for_function(
        "document.querySelector('.tsuki-thought-text')?.textContent === 'Squad, go get that pinecone!'",
        timeout=3000,
    )
    assert "Brightside Helper" in page.locator("#town-announcement").text_content()
    page.wait_for_function("__play.cameos.helper.state.fetchedCount >= 1", timeout=6000)
    # Confirm live solid tracks the Helper and every cameo node keeps finite transforms.
    page.evaluate("""() => {
        const h = __play.cameos.helper;
        if (Math.hypot(h.solid.x - h.state.x, h.solid.z - h.state.z) > 0.05) {
            throw Error('Helper collider drifted from visible robot');
        }
        for (const cameo of Object.values(__play.cameos)) {
            cameo.root.updateMatrixWorld(true);
            cameo.root.traverse(node => {
                if (!node.matrixWorld.elements.every(Number.isFinite)) {
                    throw Error('Non-finite transform in cameo ' + cameo.id);
                }
            });
        }
    }""")
    assert not errors, errors
    page.close()


def check_pelican(browser, motion):
    """Ownbench's easter egg: a pelican rides a bicycle around the building, only where the building is."""
    page = browser.new_page(viewport={"width": 1280, "height": 800}, reduced_motion=motion)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("https://**/*", lambda route: route.abort())
    page.goto((ROOT / "index.html").as_uri() + "#bench")
    page.wait_for_function("window.__play?.active?.id === 'bench' && __play.fps > 0")
    assert page.locator("#talk .speech-area").text_content() == "Mark · Judges’ Yard · Live"
    assert page.locator("#talk a").get_attribute("href").startswith("https://ownbench-app.onrender.com/")
    bubble = page.locator(".tsuki-thought-text")
    page.wait_for_function("document.querySelector('.tsuki-thought-text')?.textContent === 'A pelican riding a bicycle?!'", timeout=20000)
    assert bubble.is_visible()

    # Ride simulated laps in one go. Tsuki stands far away, then in the lane.
    ride = page.evaluate("""() => {
        const {pelican} = __play.cameos, {solid} = pelican, mark = __play.active;
        const others = __play.solids.filter(s => s !== solid);
        const seat = () => ({x: solid.x - mark.x, z: solid.z - mark.z});
        const far = {x: mark.x + 60, z: mark.z};
        let clock = 1000, gap = Infinity, turns = 0, travelled = 0, last = seat();
        const start = pelican.state.rolled;
        const step = player => {
            pelican.update(clock += 1/30, 1/30, player);
            const now = seat();
            travelled += Math.hypot(now.x - last.x, now.z - last.z);
            // The yard's origin is the doorstep, so step back to the middle of the building.
            const [ax, az, bx, bz] = [last.x + 1.7*mark.nx, last.z + 1.7*mark.nz, now.x + 1.7*mark.nx, now.z + 1.7*mark.nz];
            turns += Math.atan2(ax*bz - az*bx, ax*bx + az*bz) / (2*Math.PI);
            for (const s of others) gap = Math.min(gap, Math.hypot(s.x - solid.x, s.z - solid.z) - s.r);
            last = now;
        };
        for (let i = 0; i < 30 * 40; i++) step(far);
        const lap = {turns: Math.abs(turns), gap, travelled, rolled: pelican.state.rolled - start};
        pelican.root.updateWorldMatrix(true, true);
        pelican.root.traverse(node => {
            if (!node.matrixWorld.elements.every(Number.isFinite)) throw Error('Non-finite pelican transform');
        });
        // Put Tsuki in the lane just ahead. He stops short of her, then sets off once she leaves.
        const {angle} = pelican.state;
        const inLane = a => {
            const lx = 6.9 * Math.sin(a), lz = .7 + 6.5 * Math.cos(a);
            return {x: mark.x + mark.nz*lx + mark.nx*lz, z: mark.z - mark.nx*lx + mark.nz*lz};
        };
        const dog = inLane(angle + .5);
        for (let i = 0; i < 30 * 5; i++) step(dog);
        const stopped = {speed: pelican.state.speed, gap: Math.hypot(dog.x - solid.x, dog.z - solid.z)};
        for (let i = 0; i < 30 * 3; i++) step(far);
        return {lap, stopped, resumed: pelican.state.speed};
    }""")
    if motion == "reduce":
        assert ride["lap"]["travelled"] == 0 and ride["lap"]["gap"] > .45, ride
        # Tap the ground beyond the parked bike from three sides, looking past Tsuki from a little
        # to one side. She walks around it and arrives.
        for heading, aside in ((math.pi / 2, -.48), (5 * math.pi / 4, -.55), (7 * math.pi / 4, .38)):
            goal = page.evaluate("""([heading, aside]) => {
                const {player, cam, cameos} = __play, {x, z} = cameos.pelican.solid;
                const dx = Math.sin(heading), dz = -Math.cos(heading);
                Object.assign(player, {x: x - 2.4*dx, z: z - 2.4*dz, vx: 0, vz: 0, speed: 0, heading});
                Object.assign(cam, {yaw: heading + aside, face: null, hold: 20});
                return {x: x + 1.9*dx, z: z + 1.9*dz};
            }""", [heading, aside])
            page.wait_for_timeout(350)
            page.mouse.click(*page.evaluate("""({x, z}) => {
                const v = new THREE.Vector3(x, __play.height(x, z), z).project(__play.camera);
                return [(1+v.x)*innerWidth/2, (1-v.y)*innerHeight/2];
            }""", goal))
            page.wait_for_function("({x, z}) => __play.target && Math.hypot(__play.target.x - x, __play.target.z - z) < .1", arg=goal, timeout=5000)
            page.wait_for_function("!__play.target", timeout=8000)
            miss = page.evaluate("({x, z}) => Math.hypot(__play.player.x - x, __play.player.z - z)", goal)
            assert miss < .4, (heading, miss)
    else:
        assert 1.8 < ride["lap"]["turns"] < 2.3 and ride["lap"]["gap"] > .45, ride
        assert abs(ride["lap"]["travelled"] - ride["lap"]["rolled"]) < .5, ride
        assert ride["stopped"]["speed"] < .05 and ride["stopped"]["gap"] > .88, ride
        assert abs(ride["resumed"] - 2.2) < .1, ride

    page.keyboard.press("b")
    page.wait_for_function("document.querySelector('.tsuki-thought-text')?.textContent === 'Both wheels are round! It passes!'", timeout=3000)
    assert "Pelican on a bicycle" in page.locator("#town-announcement").text_content()
    assert bubble.evaluate("el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight")
    assert not errors, errors
    page.close()


def check_bone_hunt(browser):
    page = browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True,
                            reduced_motion="reduce")
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    # A return shortcut works even if walking to Launchmas left the destination in the URL.
    page.goto((ROOT / "index.html").as_uri() + "#beanmap")
    page.wait_for_function("window.__play?.active?.id === 'beanmap'")
    page.evaluate("""() => {
        const m = __play.marks.find(mark => mark.id === 'launchmas');
        Object.assign(__play.player, {x:m.sx, z:m.sz, y:m.group.position.y, vx:0, vz:0});
    }""")
    page.wait_for_function("__play.active?.id === 'launchmas'")
    assert page.url.endswith("#beanmap")
    page.get_by_role("link", name="Visit Espresso Map").tap()
    page.wait_for_function("__play.active?.id === 'beanmap'")
    assert page.locator("#hud-found").inner_text() == "0/8"
    for i in range(8):
        page.evaluate("""i => {
            const {x, z} = __play.facts[i];
            Object.assign(__play.player, {x, z, vx:0, vz:0});
        }""", i)
        page.wait_for_function("i => __play.found.has(i) && !__play.facts[i].node.visible", arg=i)
        assert page.locator("#find span").inner_text() == page.evaluate("i => __play.facts[i].fact", i)
        assert page.locator("#hud-found").inner_text() == f"{i+1}/8"
    assert "Every bone found!" in page.locator("#find strong").inner_text()
    page.reload()
    page.wait_for_function("window.__play?.found.size === 8")
    assert page.locator("#hud-found").inner_text() == "8/8"
    assert page.evaluate("__play.facts.every(f => !f.node.visible)")

    # Bark still works without a station game and returns to the resting pose,
    # keeping head, ears and body still throughout under reduced motion.
    page.wait_for_function("__play.actor.current === 'sit'", timeout=8000)
    page.wait_for_timeout(2500)  # A dog still sitting down holds her mood back.
    jaw = "__play.actor.hero.getObjectByName('jaw').quaternion.toArray()"
    before = page.evaluate(jaw)
    page.evaluate("""() => {
        const angles = () => ['head', 'earL', 'earR', 'body'].flatMap(name =>
            __play.actor.hero.getObjectByName(name).quaternion.toArray());
        const still = angles();
        window.__barkDrift = 0;
        const orig = __play.actor.pose;
        __play.actor.pose = (...args) => {
            orig(...args);
            window.__barkDrift = Math.max(window.__barkDrift, ...angles().map((value, i) => Math.abs(value - still[i])));
        };
    }""")
    page.locator(".bark-fab").tap()
    page.wait_for_function("__play.actor.barking")
    page.wait_for_function("!__play.actor.barking")
    page.wait_for_timeout(200)
    after = page.evaluate(jaw)
    assert page.evaluate("window.__barkDrift") < 1e-6
    assert max(abs(a - b) for a, b in zip(before, after)) < 1e-6, (before, after)
    assert not errors, errors


def count_audio(page):
    # Record every audio context, so sound can be shown to wait for a gesture.
    page.add_init_script("""for (const name of ['AudioContext', 'webkitAudioContext']) {
        const Real = window[name];
        if (!Real) continue;
        window[name] = class extends Real { constructor(...a) { super(...a); window.__audioContexts = (window.__audioContexts || 0) + 1; } };
    }""")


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
    page.wait_for_function("!__play.target && __play.carryingBall")
    assert page.evaluate("Math.hypot(ball.position.x - __play.player.x, ball.position.z - __play.player.z) < 1.4")
    # Walking away keeps carrying the ball in her mouth, with zero audio contexts created.
    before_z = page.evaluate("ball.position.z")
    page.keyboard.down("ArrowUp")
    page.wait_for_function("z => Math.abs(ball.position.z - z) > 0.4", arg=before_z)
    page.keyboard.up("ArrowUp")
    assert page.evaluate("() => __play.carryingBall && woofs.length === 2 && !window.__audioContexts")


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
                    trace.catch = {z: ball.position.z, carrying: __play.carryingBall,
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
    assert page.evaluate("throwTrace.catch.gap < 1.2 && throwTrace.catch.carrying")
    page.wait_for_function(f"{FACE}('Smirk') > .4")

    # Barking while carrying the ball squeaks it in her mouth instead of throwing or normal barking.
    page.wait_for_timeout(180)
    page.keyboard.press("b")
    page.wait_for_function("__play.squeaking && __play.carryingBall && !__play.actor.barking")
    assert page.evaluate("!__play.target")
    page.wait_for_function("!__play.squeaking")

    # Tap the carried ball to throw it back from the fountain side; Tsuki catches and carries it again.
    page.evaluate("""() => {
        Object.assign(__play.player, {x: 3.65 + .4, z: 14.35 - 5, heading: Math.PI});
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
    assert page.evaluate("throwTrace.catch.carrying && throwTrace.catch.gap < 1.2")
    page.evaluate("() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))")

    # Steering takes control back immediately on another throw.
    x, y = page.evaluate("""() => {
        const p = ball.position.clone().project(__play.camera);
        return [(p.x + 1) * innerWidth / 2, (1 - p.y) * innerHeight / 2];
    }""")
    page.touchscreen.tap(x, y)
    page.wait_for_function("__play.target?.ballChase")
    page.keyboard.down("ArrowRight")
    page.wait_for_function("!__play.target")
    page.keyboard.up("ArrowRight")
    page.wait_for_function("() => !__play.carryingBall && Math.hypot(__play.player.x - ball.position.x, __play.player.z - ball.position.z) > 2")


def check_petting(browser, motion, phone):
    page = browser.new_page(viewport={"width": 390 if phone else 1280, "height": 844 if phone else 800},
                            has_touch=phone, is_mobile=phone, reduced_motion=motion)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto((ROOT / "index.html").as_uri())
    page.wait_for_function("window.__play?.actor && __play.fps > 0")
    page.evaluate("""() => {
        const {actor, player, cam, camera, height} = __play;
        window.ball = actor.hero.parent.getObjectByName('TennisBall');
        window.ring = actor.hero.parent.getObjectByName('walk-hover');
        window.pixel = pos => {
            const p = pos.clone().project(camera);
            return [(1 + p.x)*innerWidth/2, (1 - p.y)*innerHeight/2];
        };
        window.bone = name => pixel(actor.hero.getObjectByName(name).getWorldPosition(new THREE.Vector3()));
        window.chest = () => bone('chest');
        window.ground = (x, z) => pixel(new THREE.Vector3(x, height(x, z), z));
        window.stand = (x, z) => {
            Object.assign(player, {x, z, vx: 0, vz: 0, heading: 0, idle: 0, quiet: 0});
            Object.assign(cam, {yaw: 0, face: null, hold: 20});
        };
        // Every bone and every key on her face, once two frames have passed.
        window.posed = async () => {
            for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
            const all = [];
            actor.hero.traverse(node => {
                if (node.isBone) all.push(...node.matrixWorld.elements);
                if (node.morphTargetInfluences) all.push(...node.morphTargetInfluences);
            });
            return all.join();
        };
        addEventListener('pointerup', () => window.aloft = !player.grounded, true);
    }""")
    press = page.touchscreen.tap if phone else page.mouse.click
    still = motion == "reduce"
    settled = "__play.player.idle > 2"
    blissful = f"__play.petted && __play.actor.current === 'sit' && {FACE}('Beam') > .9"
    asking = f"__play.petted && __play.actor.current === 'sit' && {FACE}('Worry') > .6 && Math.max({FACE}('Pant'), {FACE}('Blink_L')) < .1"
    heart = page.locator(".tsuki-thought.is-heart")

    # At the gate her face covers part of Ownthread's invisible roof button, and her face wins.
    # She enjoys it, and Mark carries on with his greeting. The middle slips out from
    # behind her cheek as she looks around, so press just right of it.
    shop = page.locator('.mark[data-id="ownthread"]')
    page.wait_for_function("__play.actor.current === 'sit'")
    box = shop.bounding_box()
    spot = {"x": box["width"] / 2 + 24, "y": box["height"] / 2}
    press(box["x"] + spot["x"], box["y"] + spot["y"])
    page.wait_for_function(blissful)
    assert heart.is_visible() and "\u2665" in heart.inner_text()
    assert page.locator("#town-announcement").text_content() == "You pet Tsuki. She leans into your hand."
    if not phone:
        page.wait_for_function("!ring.visible && getComputedStyle(scene).cursor === 'grab'")
    # The seventh pat or so in a row finds the spot that sets her leg going.
    for pat in range(2, 11):
        press(*page.evaluate("chest()"))
        page.wait_for_timeout(200)
        if page.evaluate("__play.actor.behavior.scratch > 0"):
            break
    assert pat == 10 if still else 7 <= pat < 10, pat
    if still:
        assert page.evaluate("posed()") == page.evaluate("posed()")
    assert page.evaluate("__play.petted && !__play.target") and page.locator("#talk.welcome").is_visible()
    # She asks for more, then goes back to her greeting.
    page.wait_for_function(asking)
    page.wait_for_function(f"!__play.petted && {FACE}('Pant') > .7 && {FACE}('Beam') < .1")
    assert page.locator("#talk.welcome").is_visible()

    # Ownthread still opens from the part of its roof that shows past her, or from the keyboard while it is folded.
    # Petting her on the way there stops her, and steering ends the petting.
    if still:
        press(box["x"] + 7, box["y"] + 70)
    else:
        shop.press("Enter")
    # Reach for her once the gate's pennants no longer hang in front of her.
    page.wait_for_function("!__play.petted && __play.target?.landmarkId === 'ownthread' && __play.player.speed > 1 && __play.player.x > -4.5")
    press(*page.evaluate("chest()"))
    page.wait_for_function(f"!__play.target && {blissful}")
    assert page.evaluate("__play.player.speed < .05 && !__play.active")
    page.keyboard.down("ArrowUp")
    page.wait_for_function("!__play.petted && __play.player.speed > .5")
    page.keyboard.up("ArrowUp")

    if phone:
        # The hint that mentions petting still fits on one line of a narrow phone.
        page.set_viewport_size({"width": 360, "height": 640})
        assert page.evaluate("document.querySelector('.touch-controls').getClientRects().length") == 1
        page.set_viewport_size({"width": 390, "height": 844})

    # From behind, she turns to show her face. With reduced motion she is there at once.
    page.evaluate("stand(-6, 40)")
    page.wait_for_function(settled)
    press(*page.evaluate("chest()"))
    if still:
        assert page.evaluate("posed()") == page.evaluate("posed()")
    else:
        page.wait_for_function(blissful)
    facing = "Math.cos(__play.player.heading - __play.cam.yaw) < -.85"
    assert page.evaluate(f"__play.petted && {facing}")
    # As it wears off she asks for more, still facing the visitor. Another pat makes her happy again.
    page.wait_for_function(asking)
    assert page.evaluate(facing)
    if still:
        assert page.evaluate("posed()") == page.evaluate("posed()")
    press(*page.evaluate("chest()"))
    page.wait_for_function(blissful)
    page.wait_for_function(asking)
    page.keyboard.press("b")
    page.wait_for_function("!__play.petted")

    # P pets her too, with her head held straight. Holding the key or typing doesn't.
    page.evaluate("stand(-6, 40)")
    page.wait_for_function(settled)
    page.keyboard.down("p")
    page.wait_for_function(blissful)
    tilt = page.evaluate("__play.actor.hero.getObjectByName('head').matrixWorld.elements[1]")
    assert -.05 < tilt < .15, tilt
    page.keyboard.press("b")
    page.wait_for_function("!__play.petted")
    page.keyboard.down("p")
    page.keyboard.up("p")
    page.evaluate("document.body.append(Object.assign(document.createElement('input'), {id: 'field'})); field.focus()")
    page.keyboard.press("p")
    assert page.evaluate("field.value === 'p' && !__play.petted")
    page.evaluate("field.remove()")

    # A click on her in mid-air neither pets her nor sends her walking.
    for _ in range(5):
        page.evaluate("stand(-6, 40)")
        page.wait_for_function(settled)
        page.keyboard.press(" ")
        press(*page.evaluate("chest()"))
        page.wait_for_timeout(100)
        if page.evaluate("aloft"):
            break
    assert page.evaluate("aloft && !__play.petted && !__play.target")

    # A boulder in front of her paws takes the click.
    page.evaluate("""() => {
        window.boulder = __play.rocks.formations.find(f => f.id === 'north-west-boulder');
        stand(boulder.x, boulder.z - 2.3);
    }""")
    page.wait_for_function(settled)
    press(*page.evaluate("bone('forepawL')"))
    page.wait_for_function("__play.target?.z > boulder.z - 2")
    assert not page.evaluate("__play.petted")
    page.wait_for_function("!__play.target")

    # A drag that starts on her still turns the camera.
    page.evaluate("stand(-6, 40)")
    page.wait_for_function(settled)
    x, y = page.evaluate("chest()")
    if phone:
        touch = page.context.new_cdp_session(page)
        for kind, points in ("touchStart", [{"x": x, "y": y}]), ("touchMove", [{"x": x + 70, "y": y}]), ("touchEnd", []):
            touch.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": points})
    else:
        page.mouse.move(x, y)
        page.mouse.down(button="right")
        page.mouse.move(x + 70, y, steps=4)
        page.mouse.up(button="right")
    assert page.evaluate("Math.abs(__play.cam.yaw) > .2 && !__play.petted && !__play.target")
    # The ground beside her is still for walking, and so is the end of a left-drag that starts on her.
    for drag in (False,) if phone else (False, True):
        page.evaluate("stand(-6, 40)")
        page.wait_for_function(settled)
        x, y = page.evaluate("ground(-5.2, 40)")
        if drag:
            page.mouse.move(*page.evaluate("chest()"))
            page.mouse.down()
            page.mouse.move(x, y, steps=4)
            page.mouse.up()
        else:
            press(x, y)
        page.wait_for_function("__play.target && Math.hypot(__play.target.x + 5.2, __play.target.z - 40) < .15")
        assert not page.evaluate("__play.petted")
        page.wait_for_function("!__play.target")

    # Once it wears off she can still doze off. A pat in her sleep leaves her as she is.
    page.evaluate("stand(-6, 40)")
    page.wait_for_function(settled)
    press(*page.evaluate("chest()"))
    page.wait_for_function("__play.petted")
    page.wait_for_function("!__play.petted && !__play.target && __play.actor.current === 'sit'")
    page.evaluate("__play.player.quiet = 29.5")
    page.wait_for_function("__play.actor.behavior.napping === 1")
    page.wait_for_function(f"{FACE}('Pant') < .01")
    press(*page.evaluate("chest()"))
    heart.wait_for()
    page.wait_for_timeout(400)
    assert page.evaluate(f"!__play.petted && {FACE}('Pant') < .01 && __play.actor.behavior.napping === 1")

    # She turns the ball in her mouth under the hand, but keeps it while she is petted. Then it is for throwing.
    page.evaluate("stand(ball.position.x - 1, ball.position.z + 2)")
    page.keyboard.press("b")
    page.wait_for_function("__play.carryingBall && !__play.target && __play.player.speed < .05")
    page.evaluate("stand(-6, 40)")
    page.wait_for_function(settled)
    press(*page.evaluate("bone('pelvis')"))
    page.wait_for_function(blissful)
    page.wait_for_function(asking)  # by now she has finished sitting down, so her leg is free to scratch
    for pat in range(2, 11):
        press(*page.evaluate("pixel(ball.position)"))
        page.wait_for_timeout(200)
        assert page.evaluate("__play.petted && __play.carryingBall && !__play.target")
        if page.evaluate("__play.actor.behavior.scratch > 0"):
            break
    assert pat == 10 if still else 7 <= pat < 10, pat
    page.keyboard.press("b")
    page.wait_for_function("!__play.petted && !__play.squeaking")
    page.evaluate("stand(-6, 40)")
    page.wait_for_function(settled)
    press(*page.evaluate("pixel(ball.position)"))
    page.wait_for_function("__play.target?.ballChase")
    assert not page.evaluate("__play.petted")
    assert not errors, errors


def check_pond(browser, motion):
    page = browser.new_page(reduced_motion=motion)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto((ROOT / "index.html").as_uri() + "#beanmap")
    page.wait_for_function("window.__play?.active?.id === 'beanmap'")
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
    assert not errors, errors


def check_hosted(browser, town_glb_missing=False):
    page = browser.new_page()
    requested = []
    # Record every progress reading the cover shows.
    page.add_init_script("""addEventListener('DOMContentLoaded', () => {
        window.__progress = [];
        const node = document.querySelector('#progress');
        new MutationObserver(() => __progress.push(node.textContent)).observe(node, {childList: true, characterData: true, subtree: true});
        window.__leaked = false;
        const cover = document.querySelector('#loading'), stage = document.querySelector('.stage');
        new MutationObserver(() => {
            if (!cover.classList.contains('open')) __leaked ||= ['#compass', '#tsuki-thought', '#talk'].some(id => !document.querySelector(id).hidden);
        }).observe(stage, {attributes: true, subtree: true});
    });
    // Note the programs first drawn once the cover is open.
    const GL = WebGL2RenderingContext.prototype, {useProgram} = GL, drawn = new Set();
    let program;
    window.__late = 0;
    GL.useProgram = function (next) { program = next; return useProgram.call(this, next); };
    for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
        const draw = GL[name];
        GL[name] = function (...args) {
            if (!drawn.has(program) && document.querySelector('#loading.open')) __late++;
            drawn.add(program);
            return draw.apply(this, args);
        };
    }""")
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
    assert page.locator(".controls").is_visible()
    page.locator("#loading").wait_for(state="hidden")
    # The number only goes up, and keeps moving while the finished town is drawn behind the cover.
    shares = [int(reading.removesuffix("%")) for reading in page.evaluate("__progress")]
    assert shares == sorted(shares) and len({share for share in shares if share > 58}) > 3, shares
    assert not page.evaluate("__leaked"), "nothing but the cover shows, or takes focus, before it opens"
    # Every shader has been used by then, even for the stars, so nothing stutters later.
    page.evaluate("__play.setMood('dusk', true)")
    page.wait_for_timeout(500)
    assert page.evaluate("__late") == 0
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
    page.wait_for_function("document.querySelector('#talk').hidden && __play.popUp.share === 1")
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
        // Ownthread's fingerpost is behind the heron from here.
        world.traverse(o => {
            if (o.userData.project === 'ownthread') window.post = o;
            if (o.userData.project === 'lantern-reader') window.westPost = o;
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
    # The elm's leaves frame a clear view of Lantern Reader's arrow. A hit on
    # the transparent part of a leaf card should reach the end of it that shows past Tsuki.
    page.evaluate("stand(-6.75,17.28)")
    page.wait_for_function("__play.player.idle > .15")
    x, y = page.evaluate("project(westPost.localToWorld(new THREE.Vector3(-1.4,2.23,0)))")
    page.mouse.move(x, y)
    page.wait_for_function("stage.classList.contains('over-sign') && !hover.visible", timeout=3000)
    page.mouse.click(x, y)
    page.wait_for_function("__play.target?.landmarkId === 'lantern-reader'", timeout=3000)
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
    page.wait_for_function("document.querySelector('#talk').hidden && __play.cam.lift < .1 && Math.abs(__play.camera.fov - 50) < .05 && __play.popUp.share === 1")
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
        end = page.evaluate("pickGround(1.1)")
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
        Object.assign(__play.player, {x:37,z:-3,heading:Math.PI/2,idle:0,vx:0,vz:0});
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
    # Double-clicking open ground, clear of her ears, sends Tsuki straight into a zoomie gallop.
    page.keyboard.down("ArrowLeft")
    page.wait_for_function("!__play.target")
    page.keyboard.up("ArrowLeft")
    page.evaluate("""() => {
        Object.assign(__play.player, {x: 0, z: 24, heading: 0, idle: 0, vx: 0, vz: 0});
        Object.assign(__play.cam, {yaw: 0, hold: 20, face: null});
    }""")
    page.wait_for_function(
        "Math.abs(__play.actor.hero.position.z - 24) < .05 && Math.abs(__play.camera.position.x) < .2 && __play.player.idle > .45"
    )
    gx, gy = page.evaluate("""() => {
        const v = new THREE.Vector3(2, __play.height(2, 14), 14).project(__play.camera);
        return [(1 + v.x) * innerWidth / 2, (1 - v.y) * innerHeight / 2];
    }""")
    page.mouse.dblclick(gx, gy)
    page.wait_for_function("__play.target?.gallop && __play.actor.current === 'run' && __play.player.speed > 5.0", timeout=3000)


def check_preview_areas(browser):
    base = (ROOT / "index.html").as_uri()
    # 1. Public site without ?preview= does not load js/preview-data.js and keeps hidden areas disabled even by hash.
    page = browser.new_page(viewport={"width": 1280, "height": 800}, reduced_motion="reduce")
    errors = []
    preview_requests = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("request", lambda req: preview_requests.append(req.url) if "preview-data.js" in req.url else None)
    page.route("https://**/*", lambda route: route.abort())
    page.goto(base + "#likeso")
    page.wait_for_function("window.__play && __play.fps > 0")
    assert preview_requests == [], preview_requests
    assert page.evaluate("__play.preview") == []
    assert page.evaluate("__play.active === null")
    assert page.evaluate("!__play.marks.some(m => m.id === 'mockfinch' || m.id === 'likeso' || m.id === 'commander')")
    assert not errors, errors

    # 2. ?preview=likeso works on both hosted /?preview=likeso and /index.html?preview=likeso,
    # unlocks only LikeSo, lands at Preview Court, appears on Neighborhood Map, and swaps 3D prototypes on bark.
    page = browser.new_page(viewport={"width": 1280, "height": 800}, reduced_motion="reduce")
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    def serve_hosted(route):
        parts = urlsplit(route.request.url)
        if parts.hostname != "marklinsey.com":
            route.abort()
            return
        path = parts.path.lstrip("/") or "index.html"
        file = ROOT / path
        if file.is_file():
            route.fulfill(path=file)
        else:
            route.fulfill(status=404, body="")
    page.route("https://**/*", serve_hosted)
    page.goto("https://marklinsey.com/?preview=likeso")
    page.wait_for_function("window.__play?.active?.id === 'likeso' && __play.fps > 0")
    assert page.evaluate("__play.preview") == ["likeso"]
    assert page.locator("#talk h2").inner_text() == "LikeSo"
    assert page.locator("#talk .speech-area").text_content() == "Mark · Preview Court · Active · Preview"
    assert page.evaluate("__play.active.group.getObjectByName('LikeSoProtoSlider').visible")
    page.evaluate("""() => {
        const mark = __play.active;
        let instanced = 0;
        mark.group.traverse(n => { if (n.isInstancedMesh) instanced++; });
        if (instanced < 1) throw Error('LikeSo bulbs missing');
        const mx = mark.x + mark.nz * 1.4 + mark.nx * 2.6;
        const mz = mark.z - mark.nx * 1.4 + mark.nz * 2.6;
        if (!__play.solids.some(s => Math.hypot(s.x - mx, s.z - mz) <= s.r)) {
            throw Error('LikeSo mailbox lacks collision coverage');
        }
    }""")
    page.keyboard.press("b")
    assert page.locator(".tsuki-thought-text").text_content() == "Slide it left! More biscuit!"
    page.wait_for_function("!__play.actor.barking")
    page.keyboard.press("b")
    assert page.locator(".tsuki-thought-text").text_content() == "Heart that one! And that one!"
    assert page.evaluate("__play.active.group.getObjectByName('LikeSoProtoFavorites').visible")
    assert page.evaluate("!__play.active.group.getObjectByName('LikeSoProtoSlider').visible")
    page.wait_for_function("!__play.actor.barking")
    page.keyboard.press("b")
    assert page.locator(".tsuki-thought-text").text_content() == "Seven stars for snacks! Sent!"
    assert page.evaluate("__play.active.group.getObjectByName('LikeSoProtoStarVote').visible")
    assert page.evaluate("__play.active.group.getObjectByName('LikeSoInboxSent').visible")
    page.locator("#guide-open").click()
    assert page.locator('#guide a[data-stop="likeso"]').is_visible()
    assert "Try feature prototypes in chat" in page.locator('#guide a[data-stop="likeso"]').text_content()
    assert page.locator('#guide a[data-stop="mockfinch"]').count() == 0
    page.keyboard.press("Escape")
    # Also verify /index.html?preview=likeso directly.
    page.goto("https://marklinsey.com/index.html?preview=likeso")
    page.wait_for_function("window.__play?.active?.id === 'likeso' && __play.fps > 0")
    assert page.evaluate("__play.preview") == ["likeso"]
    assert not errors, errors

    # 3. ?preview=mockfinch unlocks only Mockfinch, starts on Songbird Stage, and cycles interview rounds.
    page = browser.new_page(viewport={"width": 1280, "height": 800}, reduced_motion="reduce")
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("https://**/*", lambda route: route.abort())
    page.goto(base + "?preview=mockfinch")
    page.wait_for_function("window.__play?.active?.id === 'mockfinch' && __play.fps > 0")
    assert page.evaluate("__play.preview") == ["mockfinch"]
    assert page.locator("#talk h2").inner_text() == "Mockfinch"
    assert page.locator("#talk .speech-area").text_content() == "Mark · Songbird Stage · Active · Preview"
    page.evaluate("""() => {
        let instanced = 0;
        __play.active.group.traverse(n => { if (n.isInstancedMesh) instanced++; });
        if (instanced < 1) throw Error('Mockfinch bulbs missing');
    }""")
    page.locator("#guide-open").click()
    assert "Practice spoken job interviews" in page.locator('#guide a[data-stop="mockfinch"]').text_content()
    page.keyboard.press("Escape")
    for expected in (
        "Cut squirrel latency 40%!",
        "Two blind sniff tests, Dad!",
        "Strong hire! Where’s my snackie?",
    ):
        page.keyboard.press("b")
        assert page.locator(".tsuki-thought-text").text_content() == expected
        page.wait_for_function("!__play.actor.barking")
    assert page.evaluate("__play.active.group.getObjectByName('MockfinchDebrief').visible")
    assert not errors, errors

    # 4. Existing disabled areas (e.g. commander) also unlock cleanly via ?preview=<id>.
    page = browser.new_page(viewport={"width": 1280, "height": 800}, reduced_motion="reduce")
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("https://**/*", lambda route: route.abort())
    page.goto(base + "?preview=commander")
    page.wait_for_function("window.__play?.active?.id === 'commander' && __play.fps > 0")
    assert page.evaluate("__play.preview") == ["commander"]
    assert page.locator("#talk h2").inner_text() == "Commander"
    assert "Preview" in page.locator("#talk .speech-area").text_content()
    assert page.locator("#talk .talk-links a").first.get_attribute("href").startswith("https://commander-aizh.onrender.com/")
    assert not errors, errors

    # 5. ?preview=mockfinch,likeso unlocks both and lands at the first requested area.
    page = browser.new_page(viewport={"width": 1280, "height": 800}, reduced_motion="reduce")
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("https://**/*", lambda route: route.abort())
    page.goto(base + "?preview=mockfinch,likeso")
    page.wait_for_function("window.__play?.active?.id === 'mockfinch' && __play.fps > 0")
    assert page.evaluate("__play.preview") == ["mockfinch", "likeso"]
    assert not errors, errors

    # 6. ?preview=all unlocks every disabled area, checks idle + arrival exhibit animation for Mockfinch & LikeSo,
    # and supports hash routing to any unlocked area including #blog.
    page = browser.new_page(viewport={"width": 1280, "height": 800})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("https://**/*", lambda route: route.abort())
    page.goto(base + "?preview=all")
    page.wait_for_function("window.__play && __play.fps > 0")
    assert set(page.evaluate("__play.preview")) == {
        "mockfinch", "likeso", "blog", "github", "lanternos", "lens", "commander", "crash",
    }
    assert page.evaluate("__play.active === null")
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
        for (const id of ['mockfinch', 'likeso']) {
            const group = new THREE.Group();
            const exhibit = TsukiExhibits[id](group, () => {});
            exhibit.tick(-1, 0);
            const still = visibleScene(group);
            exhibit.tick(-1, 1.4);
            const animated = visibleScene(group);
            if (still === animated) throw Error(id + ' has no visible animation');
            exhibit.tick(6, 1.4);
            if (visibleScene(group) === animated) throw Error(id + ' did not change on arrival');
        }
    }""")
    for landmark in ("mockfinch", "likeso", "blog", "bench"):
        page.evaluate("id => location.hash = id", landmark)
        page.wait_for_function("id => __play.active?.id === id", arg=landmark)
        assert page.locator("#talk h2").inner_text() == page.evaluate("__play.active.name")
    assert not errors, errors


def check_visit_events(browser):
    """One visit on the live address, with every request to PostHog recorded instead of sent."""
    context = browser.new_context(viewport={"width": 1280, "height": 800}, reduced_motion="reduce")
    events = []

    def serve(route):
        parts = urlsplit(route.request.url)
        file = ROOT / (parts.path.lstrip("/") or "index.html")
        if parts.hostname == "us.i.posthog.com":
            sent = json.loads(route.request.post_data)
            events.append((sent["event"], sent["properties"]))
            route.fulfill(json={"status": "Ok"}, headers={"Access-Control-Allow-Origin": "*"})
        elif parts.hostname == "marklinsey.com" and file.is_file():
            route.fulfill(path=file)
        else:
            route.fulfill(content_type="text/html", body="<title>Another site</title>")

    context.route("**/*", serve)
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda message: errors.append(message.text) if "Content Security Policy" in message.text else None)

    def wait_for(name, count=1):
        for _ in range(100):
            found = [properties for event, properties in events if event == name]
            if len(found) >= count:
                return found[count - 1]
            page.wait_for_timeout(100)
        raise AssertionError((name, count, events))

    page.goto("https://marklinsey.com/?utm_source=linkedin", referer="https://www.linkedin.com/")
    page.wait_for_function("window.__play?.fps > 0")
    landing = wait_for("$pageview")
    assert (landing["$pathname"], landing["$referring_domain"], landing["utm_source"]) == ("/", "www.linkedin.com", "linkedin")
    page.wait_for_timeout(1500)
    assert len(events) == 1, events  # Tsuki waits at the gate until the visitor acts.

    # Barking sends her to Ownthread. The map jumps to Ebb.
    page.keyboard.press("b")
    wait_for("started_moving")
    first = wait_for("place_reached")
    assert (first["place"], first["how"]) == ("ownthread", "bark"), first
    page.evaluate("location.hash = 'ebb'")
    second = wait_for("place_reached", 2)
    assert (second["place"], second["how"]) == ("ebb", "jump"), second
    page.locator('.mark[data-id="beanmap"]').focus()
    third = wait_for("place_reached", 3)
    assert (third["place"], third["how"]) == ("beanmap", "walk"), third

    # A second look at Ownthread doesn't count again.
    page.evaluate("location.hash = 'ownthread'")
    page.wait_for_function("__play.active?.id === 'ownthread'")
    with context.expect_page() as opened:
        page.locator("#talk .talk-links a").first.click()
    opened.value.close()
    assert wait_for("link_opened")["link"] == "www.ownthread.com/"

    # Playwright can't record a request from a closing page, so hide the tab while it stays open.
    page.evaluate("""() => {
        Object.defineProperty(document, 'hidden', { value: true });
        document.dispatchEvent(new Event('visibilitychange'));
    }""")
    left = wait_for("page_left")
    assert left["seconds"] >= 1 and left["places"] == 3, left

    page.get_by_role("link", name="CV", exact=True).click()
    page.get_by_role("heading", name="Mark Linsey").wait_for()
    cv = wait_for("$pageview", 2)
    assert (cv["$pathname"], cv["$referrer"]) == ("/cv.html", "https://marklinsey.com/")
    assert [event for event, _ in events].count("started_moving") == 1

    # A jump at the gate counts as moving, once, and reaches no project.
    page.goto("https://marklinsey.com/")
    page.wait_for_function("window.__play?.fps > 0")
    reached = [event for event, _ in events].count("place_reached")
    page.keyboard.press("Space")
    wait_for("started_moving", 2)
    page.keyboard.down("ArrowUp")
    page.wait_for_function("__play.player.speed > 1")
    page.keyboard.up("ArrowUp")
    assert [event for event, _ in events].count("started_moving") == 2
    assert [event for event, _ in events].count("place_reached") == reached
    assert not errors, errors
    context.close()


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
        def launch(args=(), **options):
            # Playwright turns Chrome's sandbox off unless asked; these pages run in Mark's own Chrome.
            # Page routes miss what a closing page sends, so keep page_left out of the live PostHog project.
            return playwright.chromium.launch(
                channel="chrome", chromium_sandbox=True,
                args=["--host-resolver-rules=MAP us.i.posthog.com ~NOTFOUND", *args], **options)

        for motion in ("no-preference", "reduce"):
            with launch() as browser:
                check_welcome(browser, motion)
            with launch() as browser:
                check_wake(browser, motion)
            with launch() as browser:
                check_help(browser, motion)
            with launch() as browser:
                check_trails(browser, motion)
        with launch() as browser:
            check_pop_up(browser)
        with launch() as browser:
            check_bridge(browser)
        with launch() as browser:
            check_guide(browser)
        with launch() as browser:
            check_list(browser)
        with launch() as browser:
            check_profile(browser)
        with launch() as browser:
            check_landscape_cards(browser)
        with launch() as browser:
            check_compass(browser)
        for query in ("", "?preview=all"):
            with launch() as browser:
                check_wandering(browser, query)
        with launch() as browser:
            check_town(browser, 1280, 800, 1, "no-preference")
        with launch() as browser:
            check_town(browser, 390, 844, 3, "reduce")
        with launch() as browser:
            # Moving a project onto Main Street extends it past the eight plots around the fountain and windmill.
            extra = browser.new_page()
            errors = []
            extra.on("pageerror", lambda error: errors.append(str(error)))
            extra.route("https://**/*", lambda route: route.abort())
            extra.route("**/js/data.js", lambda route: route.fulfill(
                content_type="application/javascript",
                body=full_catalog_data_js() + "\nSITE.landmarks.find(m => m.id === 'commander').district = 'main';\n"
                     + "SITE.landmarks.push({...SITE.landmarks[1], id:'guest', name:'Guest', blurb:'New project.'});",
            ))
            extra.goto((ROOT / "index.html").as_uri() + "#commander")
            extra.wait_for_function("window.__play?.active?.id === 'commander'")
            assert extra.evaluate("__play.active.zone === 'lawn' && __play.marks.every(m => Number.isFinite(m.z))")
            for landmark in extra.evaluate("__play.marks.map(m => m.id).filter(id => id !== 'guest')"):
                extra.evaluate("id => location.hash = id", landmark)
                extra.wait_for_function("id => __play.active?.id === id", arg=landmark)
                assert extra.locator("#toy, #marker-cue, #talk button, .game-on").count() == 0
            extra.evaluate("location.hash = 'guest'")
            extra.wait_for_function("__play.active?.id === 'guest'")
            assert extra.locator("#talk h2").inner_text() == "Guest"
            assert extra.locator(".measure").text_content() == "New project."
            assert not errors, errors
        with launch() as browser:
            # The first tap advances from jade to coral, then the parka, then jade again.
            check_courtyard_thoughts(browser, "ownthread", [
                "I hope those clothes aren’t for me",
                "No Dad, I don’t want to wear clothes",
                "Is that a ball in the pocket??",
                "That one looks a lot prettier, it’s probably mom’s",
            ])
        with launch() as browser:
            check_courtyard_thoughts(browser, "lantern-reader", [
                "What’s the gossip? *sniffs a lot*",
                "My podcast is this fence!",
                "Don’t worry about the world, live in the moment like me. BALL!",
                "What’s the gossip? *sniffs a lot*",
            ])
        with launch() as browser:
            check_courtyard_thoughts(browser, "ebb", [
                "I’ll eat that for you, Dad!",
                "Carrying me around is good exercise, Dad!",
            ])
        for motion in ("no-preference", "reduce"):
            with launch() as browser:
                check_podcast_listening(browser, motion)
        with launch() as browser:
            check_courtyards(browser)
        for query in ("", "?preview=all"):
            with launch() as browser:
                check_behind_shops(browser, query)
        for query, guests in (("", 0), ("?preview=lens", 0), ("?preview=commander", 0), ("?preview=likeso", 0), ("", 3)):
            with launch() as browser:
                check_plan(browser, query, guests)
        for phone in (False, True):
            with launch() as browser:
                check_arrivals(browser, phone)
        for motion in ("no-preference", "reduce"):
            with launch() as browser:
                check_cameos(browser, motion)
            with launch() as browser:
                check_pelican(browser, motion)
        with launch() as browser:
            check_bone_hunt(browser)
        for motion in ("no-preference", "reduce"):
            with launch() as browser:
                check_ball_sighting(browser, motion)
            with launch() as browser:
                check_ball_chase(browser, motion)
            with launch() as browser:
                check_pond(browser, motion)
            for phone in (False, True):
                with launch() as browser:
                    check_petting(browser, motion, phone)
        with launch() as browser:
            check_hosted(browser)
        with launch() as browser:
            check_hosted(browser, town_glb_missing=True)
        with launch() as browser:
            check_pointer_focus(browser)
        with launch() as browser:
            check_ball_and_pond_picks(browser)
        with launch() as browser:
            check_preview_areas(browser)
        with launch() as browser:
            check_visit_events(browser)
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
            # The project buttons are built before the art arrives. None may stay in the tab order.
            assert missing_art.evaluate("""() => {
                const button = document.querySelector('#world button');
                button.focus();
                return document.activeElement !== button;
            }""")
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
    print("Directory, town, model loading, input, bone hunt and fallback scenarios passed.")
