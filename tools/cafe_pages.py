"""Shared header and footer for the /cafes/ pages. Run: python3 tools/cafe_pages.py
Each page's body lives in tools/cafe-pages/<name>.html; this wraps it and
writes cafes/<name>/index.html. Keeps the navigation identical everywhere."""
import pathlib, re
ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'tools' / 'cafe-pages'

PAGES = {
  'pricing': dict(title='Pricing | Cupd. for cafés', desc='Cupd. Café Profile is free forever. Cupd. Treats digital loyalty is optional at £19.99 per café location per month. No hidden fees.',
                  ogt='Free café profile. Optional Cupd. Treats at £19.99 a month.', js=[]),
  'faq': dict(title='Questions from cafés | Cupd.', desc='Answers for café owners: claiming your café on Cupd., verification, team access, menus, ratings, Cupd. Treats pricing, cancelling and customer data.',
              ogt='Questions from café owners, answered.', js=[]),
  'claim': dict(title='Claim your café | Cupd.', desc='Find your café on Cupd., sign in and send your claim. We check every claim by hand. Free.',
                ogt='Claim your café on Cupd. It’s free.', js=['/business/assets/config.js', '/business/assets/service/fixtures-seed.js', '/business/assets/service/fixtures.js',
                     '/business/assets/service/supabase-adapter.js', '/business/assets/service/service.js', '/cafes/assets/claim.js'], noindex=True,
                csp="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self' https://*.supabase.co; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"),
}

NAV = [('/#how', 'The app'), ('/#map', 'Coffee map'), ('/treats/', 'Treats'), ('/cafes/', 'For cafés'), ('/journal/', 'Journal')]

def head(name, p):
    js = ''.join(f'\n  <script src="{s}" defer></script>' for s in ['/site.js', '/cafes/assets/preview.js', '/cafes/assets/sample.js', '/cafes/assets/cafes.js'] + p['js'])
    robots = '\n  <meta name="robots" content="noindex">' if p.get('noindex') else ''
    if p.get('csp'): robots += f'\n  <meta http-equiv="Content-Security-Policy" content="{p["csp"]}">\n  <meta name="referrer" content="no-referrer">'
    url = f'https://cupd.co.uk/cafes/{name}/'
    return f'''<!doctype html>
<html lang="en-GB">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{p['title']}</title>
  <meta name="description" content="{p['desc']}">{robots}
  <link rel="canonical" href="{url}">
  <meta name="theme-color" content="#F5F1E8">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Cupd.">
  <meta property="og:locale" content="en_GB">
  <meta property="og:url" content="{url}">
  <meta property="og:title" content="{p['ogt']}">
  <meta property="og:description" content="{p['desc']}">
  <meta property="og:image" content="https://cupd.co.uk/images/cafes-og.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:image" content="https://cupd.co.uk/images/cafes-og.png">
  <link rel="stylesheet" href="/styles.css">
  <link rel="stylesheet" href="/cafes/assets/cafes.css">
  <link rel="stylesheet" href="/cafes/assets/preview.css">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">{js}
</head>'''

def header():
    cur = ' aria-current="page"'
    links = lambda: '\n'.join(f'        <a href="{h}"{cur if t == "For cafés" else ""}>{t}</a>' for h, t in NAV)
    return f'''<body>
  <a class="skip-link" href="#main">Skip to content</a>
  <header class="site-header">
    <div class="wrap site-header-inner">
      <a class="brand" href="/" aria-label="Cupd. home">Cupd.</a>
      <nav class="site-nav" aria-label="Main navigation">
{links()}
      </nav>
      <a class="btn btn-small header-cta" href="/cafes/claim/">Claim your café <span class="arrow" aria-hidden="true">→</span></a>
      <details class="menu">
        <summary><span class="menu-icon" aria-hidden="true"></span> Menu</summary>
        <nav class="menu-panel" aria-label="Mobile navigation">
{links().replace("        <a", "          <a")}
          <a class="btn" href="/cafes/claim/">Claim your café</a>
        </nav>
      </details>
    </div>
  </header>
'''

FOOTER = (ROOT / 'cafes' / 'index.html').read_text().split('  <footer class="site-footer">')[1]
FOOTER = '  <footer class="site-footer">' + FOOTER

for name, p in PAGES.items():
    body = (SRC / f'{name}.html').read_text()
    out = ROOT / 'cafes' / name / 'index.html'
    out.parent.mkdir(exist_ok=True)
    out.write_text(head(name, p) + '\n' + header() + body.rstrip() + '\n\n' + FOOTER)
    print('wrote', out.relative_to(ROOT))
