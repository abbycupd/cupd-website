# Cupd. Objects — prototype

A preview prototype of the Cupd. Objects storefront at `/objects/`. It's plain HTML, CSS and JS with no build step, and it's separate from the main site and from `/shop/`.

**This is not a live shop.** There are no payments, no network requests, and no customer data is collected. Each page's Content Security Policy blocks all outgoing connections (`connect-src 'none'`) and all form submissions (`form-action 'none'`). Pages are marked `noindex`, and nothing on the main site links to `/objects/`. The only thing stored is the simulated bag (product ids, colours, sizes and quantities), in the visitor's own browser.

> The preview is deployed at https://cupd.co.uk/objects/ so it can be tested across devices. Anyone with the URL can open it: `noindex` keeps it out of search results, but it does not make the pages private. Every page is labelled "Preview".

## Pages

| URL | What |
|---|---|
| `/objects/` | Collection landing page: hero, intro, objects, The Complete Order., editorial, pre-order information, early access |
| `/objects/?c=001` | Any collection by id (the archive links here) |
| `/objects/product/?id=label-tee-01` | Product page: gallery, colour (`&colour=sand`), sizes, add to bag, description, materials, care, size guide, pre-order information |
| `/objects/archive/` | Every collection, newest first |

The bag drawer, the early-access dialog and the mobile menu are on every page.

## Editing content

Edit **`objects/assets/config.js`**. Nothing else needs to change to edit:

- **Products, prices and copy:** `products`. Prices are whole pounds.
- **Imagery:** each `images[].src`. Product images are shown at 4:5 and the hero at about 16:9. Replace the placeholder SVGs in `objects/assets/images/` with photographs (JPG or WebP) and update the paths.
- **Colourways:** a product's `colourways` (each with a name, swatch colour and its own images) adds a colour selector. The Label Tee has Midnight and Sand at one price. The Complete Order. takes its colour and size options from the tee (`optionsFrom`).
- **Release dates:** Collection 001 is `'coming_soon'` with `opens: null` (no confirmed date). To schedule it, set `opens` and change `state` to `'auto'`. The window closes `windowDays` (7) later.
- **Collection state:** set `state` to `'auto'` (worked out from the dates), `'coming_soon'`, `'open'` or `'closed'`.
- **Pre-order copy, the size guide and the early-access text:** `preorder`, `sizeGuides` and `earlyAccess`.
- **Adding a collection:** add an entry to `collections`, add its products, and set `currentCollection`.

## Previewing states

While `preview.showStateSwitcher` is `true`, a small switcher at the bottom-left lets you flip between Default (the configured state), Soon, Open and Closed for the current browser tab. You can also add `?state=open` (or `coming_soon`, `closed`, or `auto` for the default) to any URL. The choice sticks for that tab until you change it. Previewing "open" outside the real window uses a simulated countdown.

Run locally from the repo root:

```sh
python3 -m http.server 8000   # then open http://localhost:8000/objects/
```

## Files

```
objects/
  index.html, product/index.html, archive/index.html   page shells
  assets/config.js      all content and settings
  assets/objects.css    all styles (isolated from /styles.css)
  assets/objects.js     state, bag, header/footer, dialogs
  assets/pages/*.js     page renderers
  assets/fonts/         Cormorant Garamond (SIL OFL 1.1, see OFL.txt)
  assets/images/        placeholder SVGs
```

## Before this becomes a real shop

Checkout, the early-access list and order data would need a backend. The existing `/shop/` Supabase and Stripe setup (`docs/shop/README.md`) is the natural place to start. Until then, keep payment and email collection out of this folder.
