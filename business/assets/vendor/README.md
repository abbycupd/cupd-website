# Vendored libraries

Served as static files so the business pages keep `script-src 'self'`.

| File | Library | Version | Licence | Used for |
|---|---|---|---|---|
| `jsQR.js` | [jsQR](https://github.com/cozmo/jsQR) | 1.4.0 (npm `dist/jsQR.js`, unmodified) | Apache-2.0 (`jsQR-LICENSE.txt`) | Decoding QR codes from the camera where the browser has no `BarcodeDetector` (iOS Safari). Runs in a Web Worker. |
| `qrcode.js` | [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) | 2.0.4 (npm `dist/qrcode.js`, unmodified) | MIT (copyright notice in the file header) | Drawing real QR codes: the countertop enrolment poster and the development customer codes. |

To update: `npm pack <name>@<version>`, check the diff, replace the file, update this table.
