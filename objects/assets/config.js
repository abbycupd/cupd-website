/* ==========================================================================
   Cupd. Objects — central configuration
   --------------------------------------------------------------------------
   Everything editable lives here: collections, release dates, states,
   products, prices, imagery, copy, size guides and pre-order information.
   No other file needs to change to add or edit products.

   PRIVATE PROTOTYPE. Payments are not enabled, nothing is sent anywhere and
   no customer information is collected. The page's security policy blocks
   all network requests and form submissions.

   Quick reference
   - Prices are whole pounds (GBP).
   - Dates are ISO 8601. Use "Z" for UK winter time and "+01:00" for BST.
   - Collection `state`:
       'auto'         work it out from `opens` + `windowDays` (needs `opens`)
       'coming_soon'  visible, cannot be ordered
       'open'         pre-orders open, discreet countdown to the close
       'closed'       closed and archived
   - Colourways: a product with `colourways` gets a colour selector; each
     colourway has its own images. The first colourway is the default.
   - Images: replace each `src` with a real photograph (JPG/WebP), shown
     at 4:5, and update its `alt` to describe the photograph. Until then the
     placeholders are plain panels captioned "photograph to come".
   ========================================================================== */

window.CUPD_OBJECTS = {
  brand: {
    name: 'Cupd. Objects',
    mainSiteUrl: '/',
    contactLine: 'Questions: support@cupd.co.uk',
  },

  currency: 'GBP',
  locale: 'en-GB',
  timeZone: 'Europe/London',

  /* The collection shown at /objects/. */
  currentCollection: '001',

  preview: {
    /* Marks every page as a preview (status bar, page titles, footer). */
    label: 'Preview',
    /* Shows the small "Preview state" switcher at the foot of every page,
       so the three collection states can be reviewed without changing dates.
       "Default" uses the collection's configured `state`. */
    showStateSwitcher: true,
  },

  /* ------------------------------------------------------------------------
     Collections — newest last. Listed in reverse order on the archive.
     ------------------------------------------------------------------------ */
  collections: [
    {
      id: '001',
      label: 'Collection 001',
      title: 'The Usual Order.',
      state: 'coming_soon', // no confirmed release date yet
      opens: null, // e.g. '2027-02-04T09:00:00Z', then set state to 'auto'
      windowDays: 7, // pre-orders close seven days after `opens`
      productionWeeks: '4–6 weeks',
      dispatch: 'four to six weeks after the window closes', // reads as "dispatched …"

      /* One short line under the title on the collection page. */
      intro: 'A T-shirt, a tote and a mug, for the order you never have to think about.',

      /* Products in display order. */
      products: ['label-tee-01', 'canvas-01', 'ceramic-01', 'the-complete-order'],
    },
    {
      id: '002',
      label: 'Collection 002',
      title: 'In development.',
      placeholder: true, // shown in the archive as forthcoming, no page yet
      note: 'In development.',
    },
  ],

  /* ------------------------------------------------------------------------
     Products
     ------------------------------------------------------------------------ */
  products: [
    {
      id: 'label-tee-01',
      collection: '001',
      name: 'Label Tee 01.',
      kind: 'T-shirt',
      price: 36, // same price for every colourway
      colour: 'Midnight or Sand, with a woven label',
      summary: 'Heavyweight cotton, cut boxy, with a small woven Cupd. label on the chest.',
      description: [
        'A boxy, slightly cropped T-shirt with dropped shoulders, in jersey dense enough to keep its shape wash after wash.',
        'The label sits on the outside: small, woven and stitched at the centre of the chest, in the other colour.',
      ],
      details: [
        'Boxy fit, dropped shoulder',
        'Ribbed crew neck, taped shoulder seams',
        'Woven Cupd. label stitched at the centre front',
        'Garment-dyed for a soft, lived-in finish',
      ],
      materials: ['100% organic cotton jersey', '280 gsm heavyweight', 'Woven cotton label'],
      care: [
        'Machine wash at 30°C, inside out',
        'Do not tumble dry; dry flat',
        'Iron on the reverse, avoiding the label',
        'Garment-dyed: wash with similar colours',
      ],
      sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
      sizeGuide: 'tee',
      fitNote: 'Cut boxy. Take your usual size for a relaxed fit, or one down for a closer fit.',
      colourways: [
        {
          id: 'midnight',
          name: 'Midnight',
          swatch: '#192536',
          description: 'Midnight with a Sand label',
          images: [
          { src: '/objects/assets/images/label-tee-01-midnight-front.svg', alt: 'Label Tee 01. in Midnight, front. Placeholder, photograph to come.' },
          { src: '/objects/assets/images/label-tee-01-midnight-detail.svg', alt: 'Label Tee 01. in Midnight, label detail. Placeholder, photograph to come.' },
          { src: '/objects/assets/images/label-tee-01-midnight-back.svg', alt: 'Label Tee 01. in Midnight, back. Placeholder, photograph to come.' },
          { src: '/objects/assets/images/label-tee-01-midnight-folded.svg', alt: 'Label Tee 01. in Midnight, folded. Placeholder, photograph to come.' },
          ],
        },
        {
          id: 'sand',
          name: 'Sand',
          swatch: '#D8CCB6',
          description: 'Sand with a Midnight label',
          images: [
          { src: '/objects/assets/images/label-tee-01-sand-front.svg', alt: 'Label Tee 01. in Sand, front. Placeholder, photograph to come.' },
          { src: '/objects/assets/images/label-tee-01-sand-detail.svg', alt: 'Label Tee 01. in Sand, label detail. Placeholder, photograph to come.' },
          { src: '/objects/assets/images/label-tee-01-sand-back.svg', alt: 'Label Tee 01. in Sand, back. Placeholder, photograph to come.' },
          { src: '/objects/assets/images/label-tee-01-sand-folded.svg', alt: 'Label Tee 01. in Sand, folded. Placeholder, photograph to come.' },
          ],
        },
      ],
    },
    {
      id: 'canvas-01',
      collection: '001',
      name: 'Canvas 01.',
      kind: 'Tote',
      price: 28,
      colour: 'Natural with navy handles',
      summary: 'Heavy natural canvas with navy handles. Room for a laptop, a book and a bag of beans.',
      description: [
        'A structured tote in 16 oz natural canvas, with a gusseted base so it stands up on its own.',
        'The navy handles run the full depth of the bag and are box-stitched. The wordmark is embroidered in navy.',
      ],
      details: [
        '38 × 42 × 10 cm, with a gusseted base',
        'Shoulder-length navy webbing handles, 64 cm',
        'Internal slip pocket',
        'Navy embroidery on the front',
      ],
      materials: ['100% cotton canvas, 16 oz', 'Cotton webbing handles', 'Cotton embroidery thread'],
      care: [
        'Spot clean where possible',
        'Hand wash cold if needed; do not bleach',
        'Reshape and dry flat',
        'Natural canvas softens and may crease with use',
      ],
      sizes: null, // one size
      images: [
        { src: '/objects/assets/images/canvas-01-front.svg', alt: 'Canvas 01., front. Placeholder, photograph to come.' },
        { src: '/objects/assets/images/canvas-01-still.svg', alt: 'Canvas 01. in use. Placeholder, photograph to come.' },
        { src: '/objects/assets/images/canvas-01-detail.svg', alt: 'Canvas 01., handle and embroidery. Placeholder, photograph to come.' },
      ],
    },
    {
      id: 'ceramic-01',
      collection: '001',
      name: 'Ceramic 01.',
      kind: 'Mug',
      price: 24,
      colour: 'Ivory with navy rim',
      summary: 'A straight-sided stoneware mug with a navy rim, dipped by hand.',
      description: [
        'Sized for a flat white with room to spare. The ivory glaze has a soft, slight sheen.',
        'Each rim is dipped by hand, so no two lines are quite the same.',
      ],
      details: ['340 ml capacity', '9 cm tall, 8.5 cm across', 'Hand-dipped navy rim', 'Navy wordmark'],
      materials: ['Glazed stoneware', 'Lead-free glazes'],
      care: [
        'Dishwasher and microwave safe',
        'Hand washing will keep the rim at its best',
        'Avoid sudden changes in temperature',
      ],
      sizes: null,
      images: [
        { src: '/objects/assets/images/ceramic-01-front.svg', alt: 'Ceramic 01., side. Placeholder, photograph to come.' },
        { src: '/objects/assets/images/ceramic-01-still.svg', alt: 'Ceramic 01. on the table. Placeholder, photograph to come.' },
        { src: '/objects/assets/images/ceramic-01-top.svg', alt: 'Ceramic 01. from above. Placeholder, photograph to come.' },
      ],
    },
    {
      id: 'the-complete-order',
      collection: '001',
      name: 'The Complete Order.',
      kind: 'Set of three',
      price: 80,
      colour: 'Label Tee 01., Canvas 01., Ceramic 01.',
      summary: 'The tee, the tote and the mug, packed and sent together.',
      description: [
        'Label Tee 01., Canvas 01. and Ceramic 01. in one parcel.',
        'Choose the T-shirt colour and size. The tote and mug are one size.',
      ],
      includes: ['label-tee-01', 'canvas-01', 'ceramic-01'],
      optionsFrom: 'label-tee-01', // colour and size selectors come from this product
      details: [],
      materials: [],
      care: [],
      images: [
        { src: '/objects/assets/images/the-complete-order.svg', alt: 'The Complete Order., all three laid flat. Placeholder, photograph to come.' },
        { src: '/objects/assets/images/the-complete-order-still.svg', alt: 'The Complete Order., packed together. Placeholder, photograph to come.' },
      ],
    },
  ],

  /* ------------------------------------------------------------------------
     Size guides (measurements laid flat, in cm)
     ------------------------------------------------------------------------ */
  sizeGuides: {
    tee: {
      title: 'Label Tee 01. size guide',
      note: 'Measured flat, in centimetres. Allow ±1 cm.',
      columns: ['Size', 'Chest', 'Length', 'Sleeve'],
      rows: [
        ['XS', 52, 66, 21],
        ['S', 55, 68, 22],
        ['M', 58, 70, 23],
        ['L', 61, 72, 24],
        ['XL', 64, 74, 25],
        ['XXL', 67, 76, 26],
      ],
    },
  },

  /* ------------------------------------------------------------------------
     Pre-order information, shown on the collection page and product pages.
     {opens}, {closes}, {dispatch}, {production} are filled in automatically.
     ------------------------------------------------------------------------ */
  preorder: {
    heading: 'Made to order.',
    buyNote: 'Pre-order. Made after the window closes. Free UK delivery over £60.',
    lede: 'Each collection is open for seven days. We make what’s ordered, then close it.',
    steps: [
      { title: 'Seven days.', text: 'Pre-orders open {opens} and close {closes}.' },
      { title: 'Then we make it.', text: 'Making starts when the window closes and takes around {production}. Nothing is made in advance.' },
      { title: 'Sent together.', text: 'Orders are packed by hand and dispatched {dispatch}. We’ll email you when yours is on its way.' },
    ],
    notes: [
      'Payment is taken when you place your pre-order.',
      'You can cancel for a full refund until the window closes.',
      'Free UK delivery on orders over £60. International delivery is available at checkout.',
      'Because every piece is made to order, we cannot hold or restock sizes after the window closes.',
    ],
  },

  earlyAccess: {
    heading: 'Hear when it opens.',
    text: 'One email when a collection opens and one before it closes. Nothing else.',
    success: 'Thanks. You’re on the list.',
  },
};
