"""Run the town counter with a recording fetch and no network access."""

import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def test_town_pageview():
    assert (ROOT / "index.html").read_text().count('src="js/pageview.js"') == 1
    subprocess.run(
        ["node", "-e", """
        const assert = require('node:assert/strict');
        const script = require('node:fs').readFileSync('js/pageview.js', 'utf8');
        const site = 'https://marklinsey.com';
        function visits(url) {
          const calls = [];
          require('node:vm').runInNewContext(script, {
            location: new URL(url),
            navigator: { userAgent: 'browser' },
            fetch: async (target, options) => calls.push({ target, options }),
          });
          return calls;
        }
        for (const url of ['file:///index.html', 'https://localhost/', site + '/#list', site + '/contact.html']) {
          assert.equal(visits(url).length, 0);
        }
        for (const url of [site + '/', site + '/index', site + '/index.html?private=1#ebb']) {
          const calls = visits(url);
          assert.equal(calls.length, 1);
          const { target, options } = calls[0];
          assert.equal(target, 'https://us.i.posthog.com/i/v0/e/');
          assert.equal(options.method, 'POST');
          assert.equal(options.headers['Content-Type'], 'application/json');
          assert.equal(options.keepalive, true);
          assert.equal(options.credentials, 'omit');
          assert.equal(options.referrerPolicy, 'no-referrer');
          assert.deepEqual(JSON.parse(options.body), {
            api_key: 'phc_x6i3riXSBoG93Kd7psq73cJ485ey6hdRz5kmefSanCDq',
            event: '$pageview',
            distinct_id: '$posthog_cookieless',
            properties: {
              app: 'tsukiland', $host: 'marklinsey.com', $pathname: '/',
              $current_url: site + '/', $cookieless_mode: true,
              $process_person_profile: false, $raw_user_agent: 'browser',
            },
          });
        }
        """],
        cwd=ROOT,
        check=True,
    )
