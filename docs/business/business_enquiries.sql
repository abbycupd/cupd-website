-- =============================================================================
-- Cupd. for Business: commercial enquiries (all types)
-- -----------------------------------------------------------------------------
-- DRAFT. NOT APPLIED. Kept outside supabase/migrations/ on purpose so that no
-- `supabase db push` picks it up. Apply to an isolated development project
-- first, never to production without approval.
--
-- Ownership: this is the only table the website owns. It does not create or
-- touch the app's tables (businesses, business_locations, business_members,
-- commercial_*, billing_*, loyalty_*, cafes, profiles). Turning an enquiry
-- into a business is a later admin step, done with the app's functions.
--
-- Matches business/assets/enquiries.js ('supabase' backend) and the row built
-- by CupdEnquirySchema.toRow():
--   POST /rest/v1/business_enquiries   (anon key, Prefer: return=minimal)
--
-- Security model
-- - The anon role may INSERT only, and only the columns the form sends. It
--   cannot read, update or delete, so enquiries can't be listed or altered
--   from the browser.
-- - `status`, `created_at` and review fields are not insertable by anon.
-- - The browser generates `id`, so a retry after a network error hits the
--   primary key (409) instead of creating a duplicate.
-- - Every column is bounded. `details` holds the type-specific answers (e.g.
--   advertiserType, adFormats) as a small JSON object, capped at 4 KB. It
--   must never hold payment data.
-- - Not covered here: rate limiting and spam. Before launch, put an Edge
--   Function (business-enquire) in front with a per-IP limit and Cloudflare
--   Turnstile (free), using the app's business_rate_limits pattern, and revoke
--   the anon insert grant.
-- =============================================================================

create table if not exists public.business_enquiries (
  id                 uuid primary key,
  created_at         timestamptz not null default now(),

  enquiry_type       text not null
                     check (enquiry_type in ('loyalty', 'advertising', 'partnership', 'licensing', 'general')),

  contact_name       text not null check (char_length(contact_name) between 1 and 100),
  contact_role       text check (contact_role is null or char_length(contact_role) <= 100),
  email              text not null check (char_length(email) <= 254 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$'),
  phone              text check (phone is null or phone ~ '^\+?[0-9 ()-]{7,20}$'),
  organisation_name  text not null check (char_length(organisation_name) between 1 and 120),
  website            text check (website is null or char_length(website) <= 200),
  message            text check (message is null or char_length(message) <= 1000),

  -- Type-specific answers. No physical location is required except for the
  -- loyalty pilot, whose form requires cafeLocation.
  details            jsonb not null default '{}'::jsonb
                     check (jsonb_typeof(details) = 'object' and octet_length(details::text) <= 4000),

  -- Consent: must be true, and the exact wording agreed to is stored.
  contact_consent    boolean not null check (contact_consent),
  consent_text       text not null check (char_length(consent_text) between 10 and 500),
  source             text not null default 'website' check (char_length(source) <= 80),

  -- Review (service role or a future admin function only)
  status             text not null default 'new'
                     check (status in ('new', 'reviewing', 'contacted', 'converted', 'declined', 'closed', 'spam')),
  reviewed_at        timestamptz,
  review_notes       text,
  converted_business_id uuid,   -- set when an enquiry becomes a business (app's businesses.id); no FK so this file stands alone

  constraint business_enquiries_message_required
    check (enquiry_type not in ('partnership', 'licensing', 'general') or char_length(coalesce(message, '')) >= 1),
  constraint business_enquiries_loyalty_location
    check (enquiry_type <> 'loyalty' or char_length(coalesce(details->>'cafeLocation', '')) between 2 and 160)
);

create index if not exists business_enquiries_created_at_idx on public.business_enquiries (created_at desc);
create index if not exists business_enquiries_type_status_idx on public.business_enquiries (enquiry_type, status);

alter table public.business_enquiries enable row level security;

-- Start from nothing, then grant exactly what the form sends.
revoke all on table public.business_enquiries from anon, authenticated;

grant insert (
  id, enquiry_type, contact_name, contact_role, email, phone, organisation_name,
  website, message, details, contact_consent, consent_text, source
) on table public.business_enquiries to anon, authenticated;

drop policy if exists "Anyone can send an enquiry" on public.business_enquiries;
create policy "Anyone can send an enquiry"
  on public.business_enquiries
  for insert
  to anon, authenticated
  with check (status = 'new' and reviewed_at is null and review_notes is null and converted_business_id is null);

-- No select/update/delete policies: with RLS on, those are denied to anon and
-- authenticated. The service role bypasses RLS for review.

comment on table public.business_enquiries is
  'Cupd. for Business enquiries from the website (loyalty pilot, advertising, partnerships, licensing, general). Insert-only for the public; reviewed with the service role. Website-owned.';

-- Rollback:
--   drop table if exists public.business_enquiries;
