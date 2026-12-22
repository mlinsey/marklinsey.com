// Count visits to the town and the CV and what people do there, without cookies or stored identifiers.
// PostHog ties one visitor's events together with a hash it changes daily. Other queries, fragments and
// anything typed stay in the browser.
(() => {
  const page = {
    '/': '/', '/index': '/', '/index.html': '/', '/cv': '/cv.html', '/cv.html': '/cv.html',
  }[location.pathname];
  if (location.origin !== 'https://marklinsey.com' || !page || location.hash === '#list') return;

  function send(event, properties) {
    fetch('https://us.i.posthog.com/i/v0/e/', {
      method: 'POST',
      // Plain text needs no preflight request, which a closing page may not finish.
      headers: { 'Content-Type': 'text/plain' },
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      keepalive: true,
      body: JSON.stringify({
        api_key: 'phc_x6i3riXSBoG93Kd7psq73cJ485ey6hdRz5kmefSanCDq',
        event,
        distinct_id: '$posthog_cookieless',
        properties: {
          app: 'tsukiland',
          $host: 'marklinsey.com',
          $pathname: page,
          $current_url: 'https://marklinsey.com' + page,
          $cookieless_mode: true,
          $process_person_profile: false,
          $raw_user_agent: navigator.userAgent,
          ...properties,
        },
      }),
    }).catch(() => {
      // A blocked analytics request should have no effect on the page.
    });
  }

  // Where the visitor came from: the last site, or the page on this one, and the campaign tags on a link Mark shared.
  const source = { $referrer: '$direct', $referring_domain: '$direct' };
  if (document.referrer) {
    const { protocol, host, pathname } = new URL(document.referrer);
    source.$referrer = protocol + '//' + host + (host === location.host ? pathname : '/');
    source.$referring_domain = host;
  }
  const query = new URLSearchParams(location.search);
  for (const tag of ['utm_source', 'utm_medium', 'utm_campaign']) {
    if (query.get(tag)) source[tag] = query.get(tag);
  }
  send('$pageview', source);

  // js/tsuki.js reports the walk. Each place counts once per page load.
  let moved = false;
  const places = new Set();
  let newPlaces = 0;
  window.TownVisit = {
    moved() {
      if (moved) return;
      moved = true;
      send('started_moving');
    },
    reached(place, how) {
      if (places.has(place)) return;
      places.add(place);
      newPlaces++;
      send('place_reached', { place, how });
    },
  };

  function followed(event) {
    const link = event.button < 2 && event.target.closest('a[href]');
    if (link && link.protocol.startsWith('http') && link.origin !== location.origin) {
      send('link_opened', { link: link.host + link.pathname });
    }
  }
  document.addEventListener('click', followed);
  document.addEventListener('auxclick', followed); // a middle click opens a new tab

  // Phones often close a hidden tab without another event, so report every time the page is hidden.
  // Each report covers the time since the last one, so a visit's reports add up across pages.
  let shownAt = document.hidden ? null : 0; // 0 is when the visitor opened the page
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      shownAt = performance.now();
    } else if (shownAt !== null) {
      send('page_left', { seconds: Math.round((performance.now() - shownAt) / 1000), places: newPlaces });
      shownAt = null;
      newPlaces = 0;
    }
  });
})();
