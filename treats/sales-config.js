/* Cupd. Treats sales page switches.
   checkoutOpen stays false while Treats is a private pilot and live checkout
   isn't approved. When Abby approves commercial checkout, set it to true:
   the hero button becomes "Start Treats" (to the dashboard's Billing page,
   via sign-in) and the pilot wording is swapped for the open wording.
   It changes words and links only. Payment is still switched on separately
   (CUPD_BUSINESS.billing.checkoutEnabled and live Stripe keys). */
window.CUPD_TREATS_SALES = {
  checkoutOpen: false,
  startUrl: '/business/app/billing/',
};
