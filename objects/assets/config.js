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
   - Images: replace each `src` with a real photograph (JPG/WebP).
     Product images are shown at 4:5. The hero is shown at about 16:9.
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

      tagline: 'Three everyday objects for the order you never have to think about.',
      intro:
        'Some orders never change. The same cup, the same corner, the same quiet ten minutes before the day begins. Collection 001 is made for that ritual: a label T-shirt in Midnight or Sand, a canvas tote and a ceramic mug.',
      essay: [
        'We started with the things that come with us to the café: something to wear, something to carry, something to drink from when we get home.',
        'Every piece is made to order in a single seven-day window. Nothing is made in advance and nothing is left over.',
      ],

      hero: {
        src: '/objects/assets/images/hero.svg',
        alt: 'Folded Midnight and Sand T-shirts, a natural canvas tote and an ivory mug on a table in soft morning light.',
      },
      editorial: [
        {
          src: '/objects/assets/images/editorial-01.svg',
          alt: 'An ivory Cupd. mug on a dark ledge, lit by a single beam of light.',
          caption: 'Ceramic 01. Morning, before anyone else.',
        },
        {
          src: '/objects/assets/images/editorial-02.svg',
          alt: 'Label Tee 01. in Midnight and Sand, folded in a loose stack.',
          caption: 'Label Tee 01. Folded, worn, folded again.',
        },
      ],
      /* Products in display order. The last one is shown as a feature. */
      products: ['label-tee-01', 'canvas-01', 'ceramic-01', 'the-complete-order'],
      featured: 'the-complete-order',
    },
    {
      id: '002',
      label: 'Collection 002',
      title: 'In development.',
      placeholder: true, // shown in the archive as forthcoming, no page yet
      note: 'Join early access to hear first.',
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
      summary: 'A heavyweight cotton T-shirt with a woven Cupd. label stitched at the centre front.',
      description: [
        'A heavyweight T-shirt with a boxy, slightly cropped body and dropped shoulders. The jersey is dense enough to keep its shape through every wash.',
        'Instead of a label hidden at the neck, ours is stitched on the outside: a small woven Cupd. label at the centre of the chest, in a contrasting colour.',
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
          { src: '/objects/assets/images/label-tee-01-midnight-front.svg', alt: 'Label Tee 01. in Midnight, front, laid flat, with a Sand woven label at the centre of the chest.' },
          { src: '/objects/assets/images/label-tee-01-midnight-detail.svg', alt: 'Close-up of the Sand woven Cupd. label on Midnight jersey.' },
          { src: '/objects/assets/images/label-tee-01-midnight-back.svg', alt: 'Label Tee 01. in Midnight, back.' },
          { src: '/objects/assets/images/label-tee-01-midnight-folded.svg', alt: 'Label Tee 01. in Midnight, folded.' },
          ],
        },
        {
          id: 'sand',
          name: 'Sand',
          swatch: '#D8CCB6',
          description: 'Sand with a Midnight label',
          images: [
          { src: '/objects/assets/images/label-tee-01-sand-front.svg', alt: 'Label Tee 01. in Sand, front, laid flat, with a Midnight woven label at the centre of the chest.' },
          { src: '/objects/assets/images/label-tee-01-sand-detail.svg', alt: 'Close-up of the Midnight woven Cupd. label on Sand jersey.' },
          { src: '/objects/assets/images/label-tee-01-sand-back.svg', alt: 'Label Tee 01. in Sand, back.' },
          { src: '/objects/assets/images/label-tee-01-sand-folded.svg', alt: 'Label Tee 01. in Sand, folded.' },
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
      summary: 'A heavyweight natural canvas tote with navy handles and navy embroidery.',
      description: [
        'A structured tote in heavyweight natural canvas, big enough for a laptop, a paperback and a bag of beans.',
        'Navy webbing handles run the full depth of the bag and are box-stitched for strength. The wordmark is embroidered in navy.',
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
        { src: '/objects/assets/images/canvas-01-front.svg', alt: 'Canvas 01. natural canvas tote with navy handles, front.' },
        { src: '/objects/assets/images/canvas-01-still.svg', alt: 'Canvas 01. standing on a table beside a Ceramic 01. mug.' },
        { src: '/objects/assets/images/canvas-01-detail.svg', alt: 'Close-up of navy embroidery and handle stitching on natural canvas.' },
      ],
    },
    {
      id: 'ceramic-01',
      collection: '001',
      name: 'Ceramic 01.',
      kind: 'Mug',
      price: 24,
      colour: 'Ivory with navy rim',
      summary: 'An ivory ceramic coffee mug with a hand-dipped navy rim and wordmark.',
      description: [
        'A straight-sided stoneware mug, sized for a flat white with room to spare. The ivory glaze is soft to the touch with a slight sheen.',
        'Each rim is dipped by hand in navy glaze, so no two lines are quite the same.',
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
        { src: '/objects/assets/images/ceramic-01-front.svg', alt: 'Ceramic 01. ivory mug with navy rim, against navy.' },
        { src: '/objects/assets/images/ceramic-01-still.svg', alt: 'Ceramic 01. on a table in morning light.' },
        { src: '/objects/assets/images/ceramic-01-top.svg', alt: 'Ceramic 01. from above, filled with coffee.' },
      ],
    },
    {
      id: 'the-complete-order',
      collection: '001',
      name: 'The Complete Order.',
      kind: 'Set of three',
      price: 80,
      colour: 'Label Tee 01., Canvas 01., Ceramic 01.',
      summary: 'All three objects from Collection 001, together.',
      description: [
        'The whole collection: Label Tee 01., Canvas 01. and Ceramic 01., packed and sent together.',
        'Choose your T-shirt colour and size below. The tote and mug are one size.',
      ],
      includes: ['label-tee-01', 'canvas-01', 'ceramic-01'],
      optionsFrom: 'label-tee-01', // colour and size selectors come from this product
      details: [],
      materials: [],
      care: [],
      images: [
        { src: '/objects/assets/images/the-complete-order.svg', alt: 'The Complete Order. laid flat: T-shirt, tote and mug.' },
        { src: '/objects/assets/images/the-complete-order-still.svg', alt: 'A stack of navy T-shirts with a mug on top, beside the canvas tote.' },
        { src: '/objects/assets/images/hero.svg', alt: 'All three objects on a table.' },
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
    lede: 'Each collection is available for seven days only. We make exactly what is ordered, then close the window.',
    steps: [
      { title: 'Seven days.', text: 'Pre-orders open {opens} and close {closes}. That is the only time each collection is available.' },
      { title: 'Then we make it.', text: 'Production begins once the window closes and takes around {production}. Nothing is made in advance.' },
      { title: 'Delivered together.', text: 'Orders are packed by hand and dispatched {dispatch}. We will email you when yours is on its way.' },
    ],
    notes: [
      'Payment is taken when you place your pre-order.',
      'You can cancel for a full refund until the window closes.',
      'Free UK delivery on orders over £60. International delivery is available at checkout.',
      'Because every piece is made to order, we cannot hold or restock sizes after the window closes.',
    ],
  },

  earlyAccess: {
    heading: 'Early access.',
    text: 'Hear about each collection before it opens: one email when the window opens, one before it closes. Nothing else.',
    success: 'Thank you. You are on the list.',
  },
};
