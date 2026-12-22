"""Run the visit counter with a recording fetch and no network access."""

import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

HARNESS = """
const assert = require('node:assert/strict');
const script = require('node:fs').readFileSync('js/pageview.js', 'utf8');
const site = 'https://marklinsey.com';
function visit(url, { referrer = '', hidden = false } = {}) {
  const calls = [], listeners = {}, window = {}, time = { now: 0 };
  const document = { referrer, hidden, addEventListener: (type, run) => { listeners[type] = run; } };
  require('node:vm').runInNewContext(script, {
    location: new URL(url), navigator: { userAgent: 'browser' }, performance: { now: () => time.now },
    fetch: async (target, options) => calls.push({ target, options }), document, window, URL, URLSearchParams,
  });
  return {
    calls, listeners, time, town: window.TownVisit,
    show(shown) { document.hidden = !shown; listeners.visibilitychange(); },
    // What each event adds to the properties every event shares.
    events: () => calls.map(({ options }) => {
      const { event, properties } = JSON.parse(options.body);
      const { app, $host, $pathname, $current_url, $cookieless_mode, $process_person_profile, $raw_user_agent, ...own } = properties;
      return [event, own];
    }),
  };
}
"""


def run(script):
    subprocess.run(["node", "-e", HARNESS + script], cwd=ROOT, check=True)


def test_town_and_cv_send_a_pageview():
    for page in ("index.html", "cv.html"):
        assert (ROOT / page).read_text().count('src="js/pageview.js"') == 1
    # The game reports to the counter, so the counter runs first.
    town = (ROOT / "index.html").read_text()
    assert 0 < town.find('<script src="js/pageview.js"></script>') < town.find('<script src="js/tsuki.js"></script>')
    run("""
        for (const url of ['file:///index.html', 'https://localhost/', site + '/#list', site + '/contact.html']) {
          const { calls, town } = visit(url);
          assert.equal(calls.length, 0);
          assert.equal(town, undefined);
        }
        for (const [url, page] of [
          ['/', '/'], ['/index', '/'], ['/index.html?private=1#ebb', '/'],
          ['/cv', '/cv.html'], ['/cv.html#projects', '/cv.html'],
        ]) {
          const { calls } = visit(site + url);
          assert.equal(calls.length, 1);
          const { target, options } = calls[0];
          assert.equal(target, 'https://us.i.posthog.com/i/v0/e/');
          assert.equal(options.method, 'POST');
          assert.equal(options.headers['Content-Type'], 'text/plain');
          assert.equal(options.keepalive, true);
          assert.equal(options.credentials, 'omit');
          assert.equal(options.referrerPolicy, 'no-referrer');
          assert.deepEqual(JSON.parse(options.body), {
            api_key: 'phc_x6i3riXSBoG93Kd7psq73cJ485ey6hdRz5kmefSanCDq',
            event: '$pageview',
            distinct_id: '$posthog_cookieless',
            properties: {
              app: 'tsukiland', $host: 'marklinsey.com', $pathname: page,
              $current_url: site + page, $cookieless_mode: true,
              $process_person_profile: false, $raw_user_agent: 'browser',
              $referrer: '$direct', $referring_domain: '$direct',
            },
          });
        }
    """)


def test_pageview_says_where_the_visitor_came_from():
    run("""
        const source = (url, referrer) => visit(site + url, { referrer }).events()[0][1];
        assert.deepEqual(source('/', 'https://www.linkedin.com/messaging/thread/private/'),
          { $referrer: 'https://www.linkedin.com/', $referring_domain: 'www.linkedin.com' });
        assert.deepEqual(source('/', 'android-app://com.linkedin.android/'),
          { $referrer: 'android-app://com.linkedin.android/', $referring_domain: 'com.linkedin.android' });
        // On this site, the page that led to the CV, without its query or fragment.
        assert.deepEqual(source('/cv.html', site + '/list.html?q=private#x'),
          { $referrer: site + '/list.html', $referring_domain: 'marklinsey.com' });
        assert.deepEqual(source('/?utm_source=linkedin&utm_medium=social&utm_campaign=launch&utm_term=x&preview=likeso', ''), {
          $referrer: '$direct', $referring_domain: '$direct',
          utm_source: 'linkedin', utm_medium: 'social', utm_campaign: 'launch',
        });
    """)


def test_walk_counts_once_per_page_load():
    run("""
        const { town, events } = visit(site + '/');
        town.moved(); town.moved();
        town.reached('ownthread', 'bark'); town.reached('ebb', 'walk'); town.reached('ownthread', 'jump');
        assert.deepEqual(events().slice(1), [
          ['started_moving', {}],
          ['place_reached', { place: 'ownthread', how: 'bark' }],
          ['place_reached', { place: 'ebb', how: 'walk' }],
        ]);
    """)


def test_links_to_other_sites_are_counted():
    run("""
        const { listeners, events } = visit(site + '/');
        const press = (type, href, button = 0) =>
          listeners[type]({ button, target: { closest: () => href && new URL(href, site) } });
        press('click', 'https://www.ownthread.com/?utm_source=marklinsey.com');
        press('auxclick', 'https://github.com/mlinsey/marklinsey.com', 1);
        press('auxclick', 'https://ebbscale.com/', 2); // opens the context menu
        press('click', '/cv.html');
        press('click', 'mailto:hello@marklinsey.com');
        press('click', null);
        assert.deepEqual(events().slice(1), [
          ['link_opened', { link: 'www.ownthread.com/' }],
          ['link_opened', { link: 'github.com/mlinsey/marklinsey.com' }],
        ]);
    """)


def test_leaving_reports_time_on_screen_and_places():
    run("""
        const stay = visit(site + '/');
        stay.town.reached('ownthread', 'walk');
        stay.time.now = 4200;
        stay.show(false);
        stay.time.now = 60000; // a minute in another tab doesn't count
        stay.show(true);
        stay.town.reached('ownthread', 'walk');
        stay.town.reached('ebb', 'walk');
        stay.town.reached('beanmap', 'walk');
        stay.time.now = 70000;
        stay.show(false);
        assert.deepEqual(stay.events().filter(([event]) => event === 'page_left'), [
          ['page_left', { seconds: 4, places: 1 }],
          ['page_left', { seconds: 10, places: 2 }],
        ]);

        // Opened in a background tab: the clock starts when the visitor looks.
        const background = visit(site + '/', { hidden: true });
        background.time.now = 30000;
        background.show(true);
        background.time.now = 33000;
        background.show(false);
        assert.deepEqual(background.events()[1], ['page_left', { seconds: 3, places: 0 }]);
    """)
