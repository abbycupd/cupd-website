/* Decodes QR codes off the main thread with jsQR (used where the browser
   has no BarcodeDetector, e.g. iOS Safari). Receives { id, data, width,
   height } (RGBA pixels), replies { id, text|null }. */
/* global jsQR */
importScripts('../vendor/jsQR.js');

self.onmessage = function (e) {
  var m = e.data;
  var text = null;
  try {
    var r = jsQR(new Uint8ClampedArray(m.data), m.width, m.height, { inversionAttempts: 'attemptBoth' });
    text = r && r.data ? r.data : null;
  } catch (err) { text = null; }
  self.postMessage({ id: m.id, text: text });
};
