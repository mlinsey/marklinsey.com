# /// script
# requires-python = ">=3.10"
# dependencies = ["playwright"]
# ///
"""Bake the first WebGL frame for the responsive loading image. Run with uv run art/render_gate.py."""
from base64 import b64decode
from pathlib import Path

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
# Mirror the picture sources in index.html. The welcome and navigation stay live HTML.
VIEWS = [
    ("phone", 640, 1440, True),
    ("tablet", 870, 1200, True),
    ("desktop", 1600, 1200, False),
    ("wide", 1760, 800, True),
]


def capture(browser, name, width, height, touch):
    page = browser.new_page(viewport={"width": width, "height": height},
                            is_mobile=touch, has_touch=touch)
    page.route("https://**/*", lambda route: route.abort())
    # The initial route draws immediately, then queues the animation loop.
    # Read the canvas in that turn, before the compositor clears its buffer.
    page.add_init_script("""{
        // Include extra sky and pavement for the responsive crop in index.html.
        addEventListener('DOMContentLoaded', () => {
            const original = THREE.PerspectiveCamera.prototype.setViewOffset;
            THREE.PerspectiveCamera.prototype.setViewOffset = function(w,h) {
                this.fov = 90;
                // A short landscape phone needs more pavement below Tsuki.
                original.call(this, w,h,0,(w/h >= 2 ? .23 : .15)*h,w,h);
            };
        });
        const raf = requestAnimationFrame.bind(window);
        window.requestAnimationFrame = callback => {
            if (callback.name !== 'frame') return raf(callback);
            window.gate = document.querySelector('#scene').toDataURL('image/webp', .76);
            return 1;
        };
    }""")
    page.goto((ROOT / "index.html").as_uri())
    page.wait_for_function("window.gate && window.__play?.actor")
    url = page.evaluate("window.gate")
    assert url.startswith("data:image/webp;base64,")
    data = b64decode(url.split(",", 1)[1])
    assert len(data) > 10_000, "Empty WebGL capture"
    dest = ROOT / "assets" / f"gate-{name}.webp"
    dest.write_bytes(data)
    print(dest.name, len(data), "bytes")


if __name__ == "__main__":
    with sync_playwright() as playwright:
        for view in VIEWS:
            with playwright.chromium.launch(channel="chrome", chromium_sandbox=True) as browser:
                capture(browser, *view)
