/* Cupd. Treats page: the small "tap to stamp" card and the sample cards.
   Runs in the page only; nothing is saved or sent. */
(function () {
  'use strict';
  var P = window.CupdPreview;
  if (!P) return;
  var box = document.querySelector('[data-tr-try]');
  if (box) {
    var n = 3, req = 8;
    var cardEl = box.querySelector('[data-tr-card]'), stamp = box.querySelector('[data-tr-stamp]'), reset = box.querySelector('[data-tr-reset]'), note = box.querySelector('[data-tr-note]');
    var draw = function (fresh) {
      cardEl.innerHTML = P.card({ cafe: 'Halfway Coffee', stamps: n, required: req, reward: 'Any drink', bg: '#1F2A24', fg: '#F5F1E8', justStamped: fresh });
      P.paint(cardEl);
      var full = n >= req;
      stamp.hidden = full; reset.hidden = !full;
      note.textContent = full ? 'Card complete. In the café, staff redeem this from the scanner.' : (req - n) + ' more for a free drink · sample card, fictional café';
    };
    stamp.addEventListener('click', function () { n += 1; draw(true); if (n >= req) reset.focus(); });
    reset.addEventListener('click', function () { n = 0; draw(false); stamp.focus(); note.textContent = 'Enjoy! The card has started again.'; });
    draw(false);
  }
  var cards = document.querySelector('[data-tr-cards]');
  if (cards) {
    cards.innerHTML = [
      P.card({ cafe: 'Halfway Coffee', stamps: 6, required: 8, reward: 'Any drink', bg: '#1F2A24', fg: '#F5F1E8' }),
      P.card({ cafe: 'Little Fern', stamps: 4, required: 10, reward: 'Free coffee', bg: '#E7E1D2', fg: '#17261C' }),
      P.card({ cafe: 'North Pour', stamps: 6, required: 6, reward: 'Any pastry', bg: '#3B2A20', fg: '#F2E6D2' }),
    ].join('') + '<p class="tr-try-note">Sample cards for fictional cafés</p>';
    P.paint(cards);
  }
})();
