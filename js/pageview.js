// Count one visit to the town, including deep links, without sending the query or fragment.
if (location.origin === 'https://marklinsey.com' &&
    ['/', '/index', '/index.html'].includes(location.pathname) && location.hash !== '#list') {
  fetch('https://us.i.posthog.com/i/v0/e/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    keepalive: true,
    body: JSON.stringify({
      api_key: 'phc_x6i3riXSBoG93Kd7psq73cJ485ey6hdRz5kmefSanCDq',
      event: '$pageview',
      distinct_id: '$posthog_cookieless',
      properties: {
        app: 'tsukiland',
        $host: 'marklinsey.com',
        $pathname: '/',
        $current_url: 'https://marklinsey.com/',
        $cookieless_mode: true,
        $process_person_profile: false,
        $raw_user_agent: navigator.userAgent,
      },
    }),
  }).catch(() => {
    // A blocked analytics request should have no effect on the page.
  });
}
