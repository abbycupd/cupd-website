# Cupd. Objects (preview)

A preview of Cupd. Objects at `/objects/`. It's plain HTML, CSS and JS with no build step. It is part of the main site: the pages load `/styles.css` and use the site's own header, footer, mobile menu (`/site.js`), type, colours and buttons. `objects/assets/objects.css` only adds what the site doesn't already have (the product grid, product page, bag and preview switcher), with every class prefixed `ob-`.

**This is not a live shop.** There are no payments, no network requests, and no customer data is collected. Each page's Content Security Policy blocks all outgoing connections (`connect-src 'none'`) and all form submissions (`form-action 'none'`). Pages are marked `noindex`. The main site links to it only from the footer ("Objects preview"). The only thing stored is the simulated bag (product ids, colours, sizes and quantities), in the visitor's own browser.

> The preview is deployed at https://cupd.co.uk/objects/ so it can be tested across devices. Anyone with the URL can open it: `noindex` keeps it out of search results, but it does not make the pages private. Every page is labelled "Preview".

## Pages

| URL | What |
|---|---|
| `/objects/` | The collection: title and one line, the four objects, how made-to-order works, early access |
| `/objects/?c=001` | Any collection by id (the archive links here) |
| `/objects/product/?id=label-tee-01` | Product page: photographs, colour (`&colour=sand`), sizes, add to bag, description, then details, materials, care, size and fit, made to order |
| `/objects/archive/` | Every collection, newest first |

Every page has the site header, a small Objects bar (Objects, Preview, Archive, Bag) and the site footer. The bag opens as a drawer.

## Editing content

Edit **`objects/assets/config.js`**. Nothing else needs to change to edit:

- **Products, prices and copy:** `products`. Prices are whole pounds.
- **Photographs:** each `images[].src`, shown at 4:5 (800 × 1000 or larger). The current SVGs are plain placeholders captioned "photograph to come". Replace them with product photographs (JPG or WebP), and update each `alt` to describe the photograph. Please don't use generated lifestyle images.
- **Colourways:** a product's `colourways` (each with a name, swatch colour and its own images) adds a colour selector. The Label Tee has Midnight and Sand at one price. The Complete Order. takes its colour and size options from the tee (`optionsFrom`).
- **Release dates:** Collection 001 is `'coming_soon'` with `opens: null` (no confirmed date). To schedule it, set `opens` and change `state` to `'auto'`. The window closes `windowDays` (7) later.
- **Collection state:** set `state` to `'auto'` (worked out from the dates), `'coming_soon'`, `'open'` or `'closed'`.
- **Collection copy:** a collection's `intro` (one line). Keep copy short and plain, in the site's voice.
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
  assets/objects.css    Objects-only additions, on top of /styles.css
  assets/objects.js     state, bag, the Objects bar, early access, preview switcher
  assets/pages/*.js     page renderers
  assets/images/        placeholder SVGs (photographs to come)
```

## Before this becomes a real shop

Checkout, the early-access list and order data would need a backend. The existing `/shop/` Supabase and Stripe setup (`docs/shop/README.md`) is the natural place to start. Until then, keep payment and email collection out of this folder.
