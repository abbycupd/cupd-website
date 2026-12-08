/* Real QR codes as inline SVG (qrcode-generator, MIT). No inline styles,
   so it works under the pages' strict CSP. */
(function () {
  'use strict';
  window.CupdQR = {
    svg: function (text, opts) {
      opts = opts || {};
      var qr = window.qrcode(0, opts.level || 'M');
      qr.addData(String(text));
      qr.make();
      return qr.createSvgTag({ cellSize: 4, margin: opts.margin == null ? 4 : opts.margin, scalable: true, alt: opts.alt || 'QR code' });
    },
  };
})();
