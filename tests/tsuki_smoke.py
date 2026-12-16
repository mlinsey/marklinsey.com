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
PUBLIC_PROJECTS = (
    "ownthread", "beanmap", "tsukiland", "ebb",
    "lantern-reader", "lantern-podcasts",
    "crossboard", "launchmas",
)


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
    names = page.evaluate("[...document.querySelectorAll('h3:has(.tag)')].map(h => h.firstChild.textContent.trim())")
    assert names == [
        "Ownthread", "Espresso Map", "TsukiLand", "Ebb",
        "Lantern Reader", "Lantern Podcasts",
        "Crossboard", "Launchmas",
    ], names
    for hidden in ("The Gazette", "The Source Well", "LanternOS", "Lens", "Commander", "Crash School", "Ownbench", "Superfast Jellyfish"):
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
    page.get_by_role("link", name="Projects", exact=True).click()
    assert page.url.endswith("cv.html#projects")
    assert page.locator(".cv-projects li").count() == len(PUBLIC_PROJECTS)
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
                gaits.add(__play.actor.current);
                await new Promise(requestAnimationFrame);
            }
            return [[...gaits], [...stops], !__play.target && __play.active?.id];
        }""")
        assert {"run", "trot", "walk"} <= set(trip[0]), trip
        assert set(trip[1]) <= {"crossboard", "ebb"} and trip[2] == "ebb", trip
    assert not errors, errors
    page.close()


def check_bridge(browser):
    page = browser.new_page(viewport={"width": 360, "height": 780}, has_touch=True, is_mobile=True,
                            reduced_motion="reduce")
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto((ROOT / "index.html").as_uri())
    page.locator("#guide-open").tap()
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
    assert set(ids) == set(PUBLIC_PROJECTS)
    assert page.evaluate("['lawn','work','old'].map(z=>__play.marks.filter(m=>m.zone===z).length)") == [4, 2, 2]
    assert page.evaluate("__play.marks.filter(m => m.zone === 'lawn').map(m => [m.id, m.x, m.z])") == [
        ["ebb", -24, 10], ["beanmap", 24, 10], ["tsukiland", -24, -16], ["ownthread", 24, -16],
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
        const forbidden = ['LanternOS', 'Crash School', 'Ownbench', 'Commander', 'The Gazette', 'Source Well'];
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
            Object.assign(player, {x:m.x + m.nx*z, z:m.z - m.nx*x, vx:0, vz:0});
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


def check_courtyards(browser):
    page = browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto((ROOT / "index.html").as_uri() + "#crossboard")
    page.wait_for_function("window.__play?.active?.id === 'crossboard'")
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
    # Launchmas opens its display on each visit, without a prompt or player input.
    page.evaluate("window.parcel = __play.marks.find(m => m.id === 'launchmas').group.getObjectByName('Wrapped-beanmap')")
    for _ in range(2):
        assert page.evaluate("parcel.visible")
        page.evaluate("location.hash = 'launchmas'")
        page.wait_for_function("__play.active?.id === 'launchmas' && !parcel.visible")
        assert page.locator("#talk a").count() == 3
        page.evaluate("location.hash = 'crossboard'")
        page.wait_for_function("__play.active?.id === 'crossboard' && parcel.visible")
    assert not errors, errors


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

    # Bark still works without a station game and returns to the resting pose.
    page.wait_for_function("__play.actor.current === 'sit'", timeout=8000)
    page.wait_for_timeout(300)
    jaw = "__play.actor.hero.getObjectByName('jaw').quaternion.toArray()"
    before = page.evaluate(jaw)
    page.locator(".bark-fab").tap()
    page.wait_for_function("__play.actor.barking")
    page.wait_for_function("!__play.actor.barking")
    page.wait_for_timeout(200)
    after = page.evaluate(jaw)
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
    assert page.evaluate("Math.abs(__play.player.z - ball.position.z) > 3")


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
                check_trails(browser, motion)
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
            check_town(browser, 1280, 800, 1, "no-preference")
        with launch() as browser:
            check_town(browser, 390, 844, 3, "reduce")
        with launch() as browser:
            # Moving a project onto Main Street extends the street past six plots.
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
            check_courtyards(browser)
        with launch() as browser:
            check_bone_hunt(browser)
        for motion in ("no-preference", "reduce"):
            with launch() as browser:
                check_ball_sighting(browser, motion)
            with launch() as browser:
                check_ball_chase(browser, motion)
            with launch() as browser:
                check_pond(browser, motion)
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
    print("Directory, town, model loading, input, bone hunt and fallback scenarios passed.")
