/* Cupd. Business — enquiry types and fields.
   ---------------------------------------------------------------------------
   One definition drives the form (enquiry-form.js), the stored row
   (enquiries.js) and the tests. To add a question, add a field here.

   Field properties
     name        form name, and key in `details` unless `column` is set
     column      a top-level column in business_enquiries (shared fields)
     types       enquiry types the field appears for ('*' = all)
     section     'you' | 'business' | 'enquiry'
     kind        text | email | tel | textarea | radio | checks | consent
     label       string, or { type: string } to vary by enquiry type
     required    true, or a function (data) => boolean
     showIf      optional function (data) => boolean, for follow-up questions
     options     [[value, label], ...] for radio and checks
     max         maximum length (text) or nothing
     pattern     RegExp a non-empty value must match, with `patternMessage`

   Hidden questions are never validated and never stored.
   ------------------------------------------------------------------------- */
(function () {
  'use strict';

  var TYPES = [
    ['loyalty', 'Cupd. Treats founding partner', 'For cafés: digital loyalty, from the founding partner pilot.'],
    ['advertising', 'Advertising campaign', 'Featured placements and campaigns. No café needed.'],
    ['partnership', 'Brand partnership', 'Roasters, equipment brands, hospitality groups and chains.'],
    ['licensing', 'Technology and licensing', 'Integrations, licensing and white-label conversations.'],
    ['general', 'General business enquiry', 'Anything else, including Offers and Insights.'],
  ];

  var LOCATIONS = [['1', '1'], ['2', '2'], ['3-5', '3–5'], ['6+', '6 or more']];
  var GROUP_SIZE = [['2-5', '2–5'], ['6-20', '6–20'], ['21-100', '21–100'], ['100+', 'over 100']];

  var FIELDS = [
    /* ---- about you (all types) ---- */
    { name: 'contactName', column: 'contact_name', types: '*', section: 'you', kind: 'text', autocomplete: 'name',
      label: { '*': 'Your name', loyalty: 'Owner or manager name' }, required: true, max: 100,
      requiredMessage: 'Enter your name.' },
    { name: 'role', column: 'contact_role', types: '*', section: 'you', kind: 'text', autocomplete: 'organization-title',
      label: 'Your role', optional: true, max: 100, placeholder: 'e.g. owner, head of marketing' },
    { name: 'email', column: 'email', types: '*', section: 'you', kind: 'email', autocomplete: 'email',
      label: 'Business email', required: true, max: 254,
      requiredMessage: 'Enter a business email address.',
      pattern: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, patternMessage: 'Enter an email address like name@yourbusiness.co.uk.' },
    { name: 'phone', column: 'phone', types: '*', section: 'you', kind: 'tel', autocomplete: 'tel',
      label: 'Phone number', optional: true, max: 24,
      pattern: /^\+?[0-9 ()-]{7,20}$/, patternMessage: 'Enter a phone number, like 028 9000 0000 or +44 28 9000 0000.' },

    /* ---- about the business ---- */
    { name: 'organisation', column: 'organisation_name', types: '*', section: 'business', kind: 'text', autocomplete: 'organization',
      label: { '*': 'Business name', loyalty: 'Café name', advertising: 'Business or brand name', partnership: 'Company name', licensing: 'Company name' },
      required: true, max: 120, requiredMessage: { '*': 'Enter your business name.', loyalty: 'Enter your café’s name.' } },
    { name: 'website', column: 'website', types: '*', section: 'business', kind: 'text', autocomplete: 'url',
      label: 'Website or Instagram', optional: true, max: 200, placeholder: 'yourcafe.co.uk or @yourcafe' },

    // loyalty
    { name: 'cafeLocation', types: ['loyalty'], section: 'business', kind: 'text', autocomplete: 'street-address',
      label: 'Café location', hint: 'Town or city, and postcode if you have one. If you have more than one café, the main one.',
      required: true, max: 160, requiredMessage: 'Enter your café’s location.' },
    { name: 'locationCount', types: ['loyalty'], section: 'business', kind: 'radio', cols: 4,
      label: 'Number of locations', required: true, options: LOCATIONS, requiredMessage: 'Choose how many locations you have.' },
    { name: 'currentLoyalty', types: ['loyalty'], section: 'enquiry', kind: 'radio', cols: 3,
      label: 'Current loyalty system', required: true, requiredMessage: 'Choose your current loyalty system.',
      options: [['paper', 'paper stamp cards'], ['app', 'another loyalty app'], ['pos', 'through my till'], ['none', 'no loyalty scheme'], ['other', 'something else']] },
    { name: 'dailyCustomers', types: ['loyalty'], section: 'enquiry', kind: 'radio', cols: 3,
      label: 'Approximate daily customers', hint: 'Per location, on a typical day. A rough guess is fine.',
      required: true, requiredMessage: 'Choose roughly how many customers you have a day.',
      options: [['under-50', 'under 50'], ['50-150', '50–150'], ['150-300', '150–300'], ['300+', 'over 300'], ['unsure', 'not sure']] },

    // advertising
    { name: 'advertiserType', types: ['advertising'], section: 'business', kind: 'radio', cols: 3,
      label: 'What kind of business are you?', required: true, requiredMessage: 'Choose what kind of business you are.',
      options: [['cafe', 'a café'], ['roaster', 'a coffee roaster'], ['brand', 'a coffee or drinks brand'], ['equipment', 'an equipment brand'], ['hospitality', 'a hospitality group'], ['other', 'something else']] },
    { name: 'cafeLocation', types: ['advertising'], section: 'business', kind: 'text', id: 'adCafeLocation',
      label: 'Where is your café?', optional: true, max: 160,
      showIf: function (d) { return d.advertiserType === 'cafe'; } },
    { name: 'adFormats', types: ['advertising'], section: 'enquiry', kind: 'checks', cols: 2,
      label: 'Which formats interest you?', optional: true,
      options: [['featured-cafe', 'featured café'], ['explore', 'promoted Explore placement'], ['feed', 'sponsored feed campaign'], ['brand-campaign', 'coffee brand campaign'], ['bespoke', 'bespoke partnership'], ['unsure', 'not sure yet']] },
    { name: 'areas', types: ['advertising'], section: 'enquiry', kind: 'text',
      label: 'Where would you like to reach people?', hint: 'Towns, cities or regions, or “UK-wide”.', optional: true, max: 200 },
    { name: 'timing', types: ['advertising'], section: 'enquiry', kind: 'radio', cols: 4,
      label: 'When would you like to start?', optional: true,
      options: [['month', 'within a month'], ['quarter', 'in 1–3 months'], ['later', 'later'], ['unsure', 'not sure']] },
    { name: 'budget', types: ['advertising'], section: 'enquiry', kind: 'radio', cols: 3,
      label: 'Rough budget', optional: true, hint: 'Helps us suggest the right starting point. Not a commitment.',
      options: [['under-100', 'under £100'], ['100-500', '£100–£500'], ['500-2000', '£500–£2,000'], ['2000+', 'over £2,000'], ['unsure', 'not sure']] },

    // partnership
    { name: 'partnerType', types: ['partnership'], section: 'business', kind: 'radio', cols: 3,
      label: 'What kind of organisation are you?', required: true, requiredMessage: 'Choose what kind of organisation you are.',
      options: [['roaster', 'a coffee roaster'], ['equipment', 'an equipment brand'], ['hospitality', 'a hospitality group'], ['chain', 'a multi-location chain'], ['other', 'something else']] },
    { name: 'groupSize', types: ['partnership'], section: 'business', kind: 'radio', cols: 4,
      label: 'How many locations?', optional: true, options: GROUP_SIZE,
      showIf: function (d) { return d.partnerType === 'hospitality' || d.partnerType === 'chain'; } },

    // licensing
    { name: 'techType', types: ['licensing'], section: 'business', kind: 'radio', cols: 3,
      label: 'What kind of organisation are you?', required: true, requiredMessage: 'Choose what kind of organisation you are.',
      options: [['loyalty-platform', 'a loyalty platform'], ['pos', 'a till or payments provider'], ['tech', 'another technology company'], ['hospitality', 'a hospitality group'], ['other', 'something else']] },
    { name: 'techInterests', types: ['licensing'], section: 'enquiry', kind: 'checks', cols: 2,
      label: 'What would you like to explore?', hint: 'Choose any that apply.', required: true,
      requiredMessage: 'Choose at least one thing you’d like to explore.',
      options: [['integration', 'an integration'], ['licensing', 'licensing'], ['white-label', 'a white-label product'], ['unsure', 'not sure yet']] },

    // general
    { name: 'products', types: ['general'], section: 'enquiry', kind: 'checks', cols: 3,
      label: 'Which products are you interested in?', optional: true,
      options: [['loyalty', 'Loyalty'], ['advertising', 'Advertising'], ['offers', 'Offers'], ['insights', 'Insights'], ['other', 'something else']] },

    /* ---- the message (all types; required for some) ---- */
    { name: 'message', column: 'message', types: '*', section: 'enquiry', kind: 'textarea', max: 1000,
      label: {
        '*': 'How can we help?',
        loyalty: 'Anything else we should know?',
        advertising: 'Tell us about your campaign',
        partnership: 'What do you have in mind?',
        licensing: 'Tell us about your product and what you’d like to explore',
      },
      hint: {
        loyalty: 'What you’d want from a loyalty programme, how your team works, questions for us.',
        advertising: 'What you’d like to promote and who you’d like to reach.',
        partnership: 'For example a launch, a co-branded campaign, or a group rollout.',
        licensing: 'We can’t commit to specific integrations yet, but we’d like to hear what you need.',
      },
      required: function (d) { return d.type === 'partnership' || d.type === 'licensing' || d.type === 'general'; },
      optional: function (d) { return d.type === 'loyalty' || d.type === 'advertising'; },
      requiredMessage: 'Tell us a little about your enquiry.' },
  ];

  function forType(value, type) {
    if (value == null || typeof value !== 'object' || value instanceof RegExp || Array.isArray(value)) return value;
    return Object.prototype.hasOwnProperty.call(value, type) ? value[type] : value['*'];
  }
  function appliesTo(field, type) { return field.types === '*' || field.types.indexOf(type) !== -1; }
  function visible(field, data) {
    return !!data.type && appliesTo(field, data.type) && (!field.showIf || field.showIf(data));
  }
  function isRequired(field, data) {
    return typeof field.required === 'function' ? field.required(data) : !!field.required;
  }

  window.CupdEnquirySchema = {
    types: TYPES,
    typeValues: TYPES.map(function (t) { return t[0]; }),
    fields: FIELDS,
    forType: forType,
    visible: visible,
    isRequired: isRequired,

    /* Errors for the visible fields, in form order: [{ field, id, message }]. */
    validate: function (data) {
      var errors = [];
      if (!data.type || this.typeValues.indexOf(data.type) === -1) {
        errors.push({ field: 'type', message: 'Choose what your enquiry is about.' });
        return errors;
      }
      FIELDS.forEach(function (f) {
        if (!visible(f, data)) return;
        var v = data[f.name];
        var empty = v == null || v === '' || (Array.isArray(v) && v.length === 0);
        if (empty) {
          if (isRequired(f, data)) errors.push({ field: f.name, id: f.id, message: forType(f.requiredMessage, data.type) || 'Answer this question.' });
          return;
        }
        if (f.max && typeof v === 'string' && v.length > f.max) {
          errors.push({ field: f.name, id: f.id, message: 'Keep this to ' + f.max + ' characters or fewer.' });
        } else if (f.pattern && typeof v === 'string' && !f.pattern.test(v)) {
          errors.push({ field: f.name, id: f.id, message: f.patternMessage });
        } else if (f.options) {
          var allowed = f.options.map(function (o) { return o[0]; });
          var vals = Array.isArray(v) ? v : [v];
          if (vals.some(function (x) { return allowed.indexOf(x) === -1; })) errors.push({ field: f.name, id: f.id, message: 'Choose one of the options.' });
        }
      });
      if (!data.consent) errors.push({ field: 'consent', message: 'Tick the box so we can reply to you.' });
      return errors;
    },

    /* The row for public.business_enquiries. Only visible answers are kept. */
    toRow: function (data, id, consentText, source) {
      var row = {
        id: id,
        enquiry_type: data.type,
        contact_name: null, contact_role: null, email: null, phone: null,
        organisation_name: null, website: null, message: null,
        details: {},
        contact_consent: data.consent === true,
        consent_text: consentText,
        source: source,
      };
      FIELDS.forEach(function (f) {
        if (!visible(f, data)) return;
        var v = data[f.name];
        var empty = v == null || v === '' || (Array.isArray(v) && v.length === 0);
        if (f.column) row[f.column] = empty ? null : v;
        else if (!empty) row.details[f.name] = v;
      });
      return row;
    },
  };
})();
