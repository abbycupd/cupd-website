/* ==========================================================================
   Sample café for the public pages and the demo. Cupd Café is fictional:
   it's the same café the dashboard demo signs you in to, so the story
   carries from the profile demo into the dashboard. The shape is what
   get_cafe_public_profile returns (contract §9): owner fields and media.
   ========================================================================== */
(function () {
  'use strict';
  var PH = '/cafes/assets/photos/';
  function weekly(open, close, sat, sun) {
    var w = [];
    for (var d = 1; d <= 5; d++) w.push({ day: d, opens: open, closes: close });
    if (sat) w.push({ day: 6, opens: sat[0], closes: sat[1] });
    if (sun) w.push({ day: 7, opens: sun[0], closes: sun[1] });
    return w;
  }
  function m(id, kind, file, caption, sort) { return { media_id: id, kind: kind, url: PH + file, caption: caption || null, sort: sort || 0 }; }

  window.CupdSample = {
    /* Photos the demo offers to pick from, so nobody needs to upload anything. */
    photos: [
      { url: PH + 'counter.svg', label: 'The counter' },
      { url: PH + 'latte.svg', label: 'Oat flat white' },
      { url: PH + 'pastry.svg', label: 'Cardamom buns' },
      { url: PH + 'window.svg', label: 'Window seat' },
      { url: PH + 'beans.svg', label: 'House espresso' },
      { url: PH + 'table.svg', label: 'Coffee for two' },
      { url: PH + 'menu.svg', label: 'Menu board' },
    ],
    profile: function () {
      return {
        cafe_name: 'Cupd Café', cafe_address: '14 Market Street, Exampletown', claimed: true, verified: true,
        stats: { rating: 8.6, cupds: 212, people: 148 },
        owner: {
          description: 'Small-batch coffee and slow mornings by the market.',
          story: 'We opened in 2019 with one grinder and a borrowed table. Our coffee is roasted 20 minutes away and changes with the seasons, and everything on the counter is baked in our own kitchen before 7am. Come for a quick espresso or stay for the afternoon. There’s always a seat by the window.',
          website_url: 'https://cupdcafe.example',
          socials: { instagram: 'cupd.cafe', tiktok: null, facebook: null, x: null },
          contact_email: 'hello@cupdcafe.example', contact_phone: '028 9000 0000',
          coffee: {
            roasters: [{ name: 'Example Roasting Co.', website_url: 'https://roaster.example' }],
            beans: [
              { name: 'House espresso', roaster: 'Example Roasting Co.', origin: 'Brazil and Colombia', notes: 'Milk chocolate, hazelnut' },
              { name: 'Filter of the month', roaster: 'Example Roasting Co.', origin: 'Ethiopia', notes: 'Peach, jasmine' },
            ],
          },
          dietary_options: ['oat_milk', 'soy_milk', 'decaf', 'vegan_food', 'gluten_free_food'],
          amenities: ['wifi', 'dog_friendly', 'step_free_access', 'reusable_cup_discount'],
          opening_hours: { weekly: weekly('07:30', '17:00', ['08:30', '17:00'], ['10:00', '15:00']), notes: 'Closed 25 and 26 December.' },
        },
        media: [
          m('s-1', 'cover', 'counter.svg'),
          m('s-2', 'gallery', 'latte.svg', 'Oat flat white', 1),
          m('s-3', 'gallery', 'pastry.svg', 'Cardamom buns, baked here', 2),
          m('s-4', 'gallery', 'window.svg', 'The window seat', 3),
          m('s-5', 'menu_image', 'menu.svg', 'Drinks and bakes', 1),
        ],
      };
    },
    /* The same café before anyone claimed it: what Cupd. shows today. */
    unclaimed: function () {
      return { cafe_name: 'Cupd Café', cafe_address: '14 Market Street, Exampletown', claimed: false, owner: null, media: [], stats: { rating: 8.6, cupds: 212, people: 148 } };
    },
  };
})();
