/* ==========================================================================
   Sample café for the public pages and the demo. Halfway Coffee is
   fictional: the same café the dashboard demo signs you in to, so the
   story carries from the profile demo into the dashboard.
   ========================================================================== */
(function () {
  'use strict';
  var PH = '/cafes/assets/photos/';
  window.CupdSample = {
    photos: [
      { url: PH + 'counter.svg', label: 'The counter' },
      { url: PH + 'latte.svg', label: 'Latte art' },
      { url: PH + 'pastry.svg', label: 'Cardamom buns' },
      { url: PH + 'window.svg', label: 'Window seat' },
      { url: PH + 'beans.svg', label: 'House espresso' },
      { url: PH + 'table.svg', label: 'Coffee for two' },
    ],
    features: ['Oat milk at no extra cost', 'Decaf available', 'Dog friendly', 'Step-free access', 'Wi-Fi', 'Outdoor seating', 'Card only', 'Takeaway cups welcome'],
    profile: function () {
      return {
        name: 'Halfway Coffee', address: '14 Market Street, Exampletown', claimed: true,
        stats: { rating: 4.6, cupds: 212, people: 148 },
        tagline: 'Small-batch coffee and slow mornings by the market.',
        story: 'We opened in 2019 with one grinder and a borrowed table. Our coffee is roasted 20 minutes away and changes with the seasons, and everything on the counter is baked in our own kitchen before 7am. Come for a quick espresso or stay for the afternoon. There’s always a seat by the window.',
        cover: PH + 'counter.svg', photos: [PH + 'latte.svg', PH + 'pastry.svg', PH + 'window.svg'],
        menu: [
          { section: 'Coffee', items: [
            { name: 'Espresso', price_minor: 260, note: 'Seasonal single origin', tags: [] },
            { name: 'Flat white', price_minor: 360, note: '', tags: [] },
            { name: 'Filter of the week', price_minor: 380, note: 'Ask what’s on', tags: [] },
            { name: 'Iced latte', price_minor: 410, note: '', tags: [] } ] },
          { section: 'Bakes', items: [
            { name: 'Cardamom bun', price_minor: 340, note: 'Baked here every morning', tags: ['v'] },
            { name: 'Orange and almond cake', price_minor: 380, note: '', tags: ['gf'] } ] },
        ],
        hours: { mon: [['07:30', '17:00']], tue: [['07:30', '17:00']], wed: [['07:30', '17:00']], thu: [['07:30', '17:00']], fri: [['07:30', '17:00']], sat: [['08:30', '17:00']], sun: [['10:00', '15:00']] },
        hours_note: 'Closed 25 and 26 December.',
        links: { website: 'https://halfway.example', instagram: 'halfway.coffee' },
        features: ['Oat milk at no extra cost', 'Dog friendly', 'Step-free access'],
      };
    },
    /* The same café before anyone claimed it: what Cupd. shows today. */
    unclaimed: function () {
      return { name: 'Halfway Coffee', address: '14 Market Street, Exampletown', claimed: false, stats: { rating: 4.6, cupds: 212, people: 148 } };
    },
  };
})();
