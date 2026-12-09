/* ==========================================================================
   Cupd. for cafés: small behaviours shared by the public café pages.
     - gentle reveal of sections as they scroll in (off for reduced motion)
     - [data-preview="sample"]: renders the sample café phone
     - [data-mini-demo]: the "try it" panel on /cafes/ (edit the short
       description and cover photo, watch the café profile change)
     - [data-price="treats"]: price text from one place
   Nothing here sends data anywhere.
   ========================================================================== */
(function () {
  'use strict';
  var P = window.CupdPreview, S = window.CupdSample;

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }

  /* Reveal */
  var rv = $$('.rv');
  if (rv.length && 'IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -8% 0px' });
    rv.forEach(function (el) { io.observe(el); });
  } else {
    rv.forEach(function (el) { el.classList.add('is-in'); });
  }

  /* Price: one source for the Treats price on the public pages. */
  var PRICE = '£19.99';
  $$('[data-price="treats"]').forEach(function (el) { el.textContent = PRICE; });

  if (!P || !S) return;

  /* Static previews */
  $$('[data-preview]').forEach(function (el) {
    var kind = el.getAttribute('data-preview');
    var p = kind === 'unclaimed' ? S.unclaimed() : S.profile();
    el.innerHTML = P.cafe(p, { label: el.getAttribute('data-label') || 'Preview of a café page in the Cupd. app', size: el.getAttribute('data-size') || '' });
    P.paint(el);
  });

  /* The Treats card on the ink band: fills a stamp every couple of seconds. */
  var shot = $('[data-treats-shot]');
  if (shot) {
    var n = 5, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    var drawCard = function (fresh) {
      shot.innerHTML = P.card({ cafe: 'Cupd Café', stamps: n, required: 8, reward: 'Any drink', bg: '#F5F1E8', fg: '#111111', justStamped: fresh }) +
        '<p class="tc-caption">Sample card · ' + (n >= 8 ? 'reward ready' : n + ' of 8 stamps') + '</p>';
      P.paint(shot);
    };
    drawCard(false);
    if (!still) setInterval(function () { if (document.hidden) return; n = n >= 8 ? 1 : n + 1; drawCard(true); }, 2200);
  }

  /* Mini demo on /cafes/ */
  var mini = $('[data-mini-demo]');
  if (mini) {
    var p = S.profile();
    var phone = $('[data-mini-phone]', mini);
    var tag = $('#mini-tagline', mini), count = $('[data-mini-count]', mini);
    var photos = $('[data-mini-photos]', mini);
    function draw() {
      phone.innerHTML = P.cafe(p, { label: 'Live preview of the sample café page', size: 'small' });
      P.paint(phone);
    }
    photos.innerHTML = S.photos.slice(0, 4).map(function (ph, i) {
      return '<label class="mini-ph"><input type="radio" name="mini-cover" value="' + ph.url + '"' + (i === 0 ? ' checked' : '') + '><img src="' + ph.url + '" alt=""><span>' + P.esc(ph.label) + '</span></label>';
    }).join('');
    var MAX = 600;
    tag.value = p.owner.description;
    count.textContent = (MAX - tag.value.length) + ' characters left';
    tag.addEventListener('input', function () { p.owner.description = tag.value; count.textContent = (MAX - tag.value.length) + ' characters left'; draw(); });
    photos.addEventListener('change', function (e) {
      if (e.target.name !== 'mini-cover') return;
      p.media = p.media.filter(function (m) { return m.kind !== 'cover'; }).concat([{ media_id: 'mini-cover', kind: 'cover', url: e.target.value, sort: 0 }]);
      draw();
    });
    draw();
  }
})();
