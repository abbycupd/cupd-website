# Vendored libraries

Served as static files so the business pages keep `script-src 'self'`.

| File | Library | Version | Licence | Used for |
|---|---|---|---|---|
| `jsQR.js` | [jsQR](https://github.com/cozmo/jsQR) | 1.4.0 (npm `dist/jsQR.js`, unmodified) | Apache-2.0 (`jsQR-LICENSE.txt`) | Decoding QR codes from the camera where the browser has no `BarcodeDetector` (iOS Safari). Runs in a Web Worker. |
| `supabase.js` | [supabase-js](https://github.com/supabase/supabase-js) | 2.112.4 (npm `dist/umd/supabase.js`, unmodified; the same version the Cupd. app uses). sha256 `f8ce7fab799af1916019cbd0b485b39bb80dbdbc6dc062909a751c9e5198e04c` | MIT (`supabase-js-LICENSE.txt`) | The real backend on the account pages (`supabase-adapter.js`): Supabase Auth, RPCs and Storage. No `eval`, so `script-src 'self'` stays. |
| `qrcode.js` | [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) | 2.0.4 (npm `dist/qrcode.js`, unmodified) | MIT (copyright notice in the file header) | Drawing real QR codes: the countertop enrolment poster and the development customer codes. |

To update: `npm pack <name>@<version>`, check the diff, replace the file, update this table.
