#!/bin/bash
# SEO pack 4: landing pages for the searches people make (Jodhpur handicrafts, Rajasthani handicrafts, gifts, home decor),
# a /visit page for when your address is public, site name and favicon data for Google, and links between all of them.
#   bash deploy/seo/apply-brand.sh          (project only)
#   bash deploy/seo/apply-brand.sh --live   (also updates the running site)
set -euo pipefail
trap 'echo "Stopped at line $LINENO of apply-brand.sh"' ERR
cd "$(dirname "$0")/../.."
LIVEFLAG=${1:-}
[ -f src/routes/shop-pages.js ] && [ -f scripts/seo-home.js ] && [ -f client/css/shop-pages.css ] || { echo "Run this inside ~/projects/mehrana (the earlier SEO installers must be installed first)"; exit 1; }
grep -q 'google-products.xml' src/routes/shop-pages.js || { echo "Install the SEO pack 1 installer (apply-seo2.sh) first"; exit 1; }
mkdir -p src/routes content

cat > src/routes/guides.js << '__MEHRANA_EOF__'
// Landing pages for the searches people actually make (text lives in content/guides.json),
// plus a /visit page that appears once your address is in content/seo.json.
const express = require('express'), fs = require('fs'), path = require('path');
const { shell, esc } = require('../lib/render');
const shop = require('./shop-pages');

const ROOT = path.resolve(__dirname, '../..');
const GUIDES = path.join(ROOT, 'content', 'guides.json'), SEO = path.join(ROOT, 'content', 'seo.json');
const SAFE = /^[a-z0-9-]{1,80}$/;
const RESERVED = new Set(['our-story', 'art-of-marwar', 'artisans', 'bespoke', 'corporate-gifting', 'journal', 'policies', 'collections', 'product', 'sitemap', 'robots', 'feeds', 'api', 'admin', 'img', 'assets', 'visit']);
const okHref = h => typeof h === 'string' && /^\/(?!\/)[A-Za-z0-9\-._~\/#?=&%]*$/.test(h);
const cache = new Map();
const loadJSON = (file, fb) => { try { const t = fs.statSync(file).mtimeMs, c = cache.get(file); if (c && c.t === t) return c.d; const d = JSON.parse(fs.readFileSync(file, 'utf8')); cache.set(file, { t, d }); return d; } catch { return fb; } };
const text = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max) : '');
const paras = v => (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).map(x => text(x, 1500)).filter(Boolean).slice(0, 10);
const day = f => { try { return fs.statSync(f).mtime.toISOString().slice(0, 10); } catch { return null; } };

function guides() {
  const d = loadJSON(GUIDES, {}), out = {};
  for (const [slug, g] of Object.entries(d && typeof d === 'object' ? d : {})) {
    if (slug.startsWith('_') || !SAFE.test(slug) || RESERVED.has(slug) || !g || typeof g !== 'object' || !text(g.h1, 120) || g.status === 'draft') continue;
    out[slug] = g;
  }
  return out;
}
function pick(filter) {
  const all = shop.catalog(), f = filter && typeof filter === 'object' ? filter : {};
  let l = Array.isArray(f.ids) && f.ids.length ? f.ids.map(id => all.find(p => String(p.id) === String(id))).filter(Boolean) : all;
  if (Array.isArray(f.categories) && f.categories.length) l = l.filter(p => f.categories.includes(p.category));
  if (Number(f.maxPrice) > 0) l = l.filter(p => p.price <= Number(f.maxPrice));
  return l.filter(p => !p.soldOut).slice(0, 8);
}
const business = () => { const b = (loadJSON(SEO, {}) || {}).business; return b && typeof b === 'object' ? b : {}; };
const visitOn = () => !!text(business().streetAddress, 200);
shop.extraUrls = () => Object.keys(guides()).map(s => ({ loc: '/' + s, lastmod: day(GUIDES) })).concat(visitOn() ? [{ loc: '/visit', lastmod: day(SEO) }] : []);

function render(req, slug, g) {
  const base = shop.site(req), here = '/' + slug, h1 = text(g.h1, 120), wa = shop.waNumber();
  const crumbList = [['Home', '/'], [h1, null]];
  const sections = (Array.isArray(g.sections) ? g.sections : []).slice(0, 14).map(s => {
    if (!s || typeof s !== 'object') return '';
    const items = (Array.isArray(s.list) ? s.list : []).map(x => text(x, 300)).filter(Boolean).slice(0, 12);
    return '<section class="pg-sec"><div class="pg-prose">' + (text(s.h2, 120) ? '<h2>' + esc(text(s.h2, 120)) + '</h2>' : '') +
      paras(s.paras).map(p => '<p>' + esc(p) + '</p>').join('') + (items.length ? '<ul>' + items.map(i => '<li>' + esc(i) + '</li>').join('') + '</ul>' : '') +
      (s.link && okHref(s.link.href) && text(s.link.label, 80) ? '<p><a class="more" href="' + esc(s.link.href) + '">' + esc(text(s.link.label, 80)) + '</a></p>' : '') + '</div></section>';
  }).join('');
  const prods = pick(g.products);
  const shopBlock = prods.length ? '<section class="pg-sec"><h2>' + esc(text(g.productsHeading, 100) || 'Shop the pieces') + '</h2><div class="pd-grid">' + prods.map(shop.card).join('') + '</div></section>' : '';
  const faq = (Array.isArray(g.faq) ? g.faq : []).filter(f => f && text(f.q, 200) && text(f.a, 900)).slice(0, 10);
  const faqBlock = faq.length ? '<section class="pg-sec"><div class="pg-prose gd-faq"><h2>Questions</h2>' + faq.map(f => '<details><summary>' + esc(text(f.q, 200)) + '</summary><p>' + esc(text(f.a, 900)) + '</p></details>').join('') + '</div></section>' : '';
  const cta = wa ? '<section class="pg-cta"><h2>' + esc(text(g.ctaHeading, 120) || 'Questions about a piece?') + '</h2><a class="btn" href="https://wa.me/' + wa + '?text=' + encodeURIComponent(text(g.ctaMessage, 200) || 'Hello Mehrana') + '" rel="noopener">Message us on WhatsApp</a></section>' : '';
  const body = shop.crumbs(crumbList) + shop.hero(text(g.kicker, 60) || 'Mehrana', h1, paras(g.intro)) + sections + shopBlock + faqBlock + cta;
  const photo = prods.length ? shop.photosOf(prods[0].id)[0] : null;
  const page = { '@context': 'https://schema.org', '@type': 'WebPage', name: h1, url: base + here, description: text(g.meta, 300), isPartOf: { '@type': 'WebSite', name: 'Mehrana', url: base + '/' } };
  return shell({ title: text(g.title, 70) || h1 + ' | Mehrana', desc: text(g.meta, 160), path: here, pages: shop.navPages(), live: true,
    head: shop.head(base, photo || '/img/og.jpg') + shop.ld(page) + shop.ld(shop.crumbLd(base, [['Home', '/'], [h1, here]])), body });
}

const r = express.Router();
const send = (res, html) => res.set('Cache-Control', 'no-cache').type('html').send(html);

r.get('/visit', (req, res, next) => {
  try {
    const b = business(), street = text(b.streetAddress, 200); if (!street) return next();
    const base = shop.site(req), wa = shop.waNumber(), postal = text(b.postalCode, 10);
    const hours = (Array.isArray(b.hours) ? b.hours : []).filter(h => h && Array.isArray(h.days) && /^\d\d:\d\d$/.test(h.opens || '') && /^\d\d:\d\d$/.test(h.closes || ''))
      .map(h => '<li>' + esc(h.days.map(d => text(d, 12)).join(', ')) + ': ' + esc(h.opens) + ' to ' + esc(h.closes) + '</li>').join('');
    const map = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(street + ', ' + postal + ' Jodhpur Rajasthan');
    const body = shop.crumbs([['Home', '/'], ['Visit us', null]]) + shop.hero('Jodhpur, Rajasthan', 'Visit Mehrana in Jodhpur', ['Come and see the pieces in person. Message us on WhatsApp before you travel so we can confirm we are open.']) +
      '<section class="pg-sec"><div class="pg-prose"><h2>Address</h2><address>' + esc(street) + '<br>Jodhpur, Rajasthan' + (postal ? ' ' + esc(postal) : '') + '</address>' +
      '<p><a class="more" href="' + esc(map) + '" rel="noopener">Get directions on Google Maps</a></p>' + (hours ? '<h2>Opening hours</h2><ul>' + hours + '</ul>' : '') + '</div></section>' +
      (wa ? '<section class="pg-cta"><h2>Planning a visit?</h2><a class="btn" href="https://wa.me/' + wa + '?text=' + encodeURIComponent('Hello Mehrana, I would like to visit.') + '" rel="noopener">Message us on WhatsApp</a></section>' : '');
    send(res, shell({ title: 'Visit Mehrana in Jodhpur | Address and Hours', desc: 'Visit Mehrana in Jodhpur, Rajasthan. Address, opening hours and directions.', path: '/visit', pages: shop.navPages(), live: true,
      head: shop.head(base, '/img/og.jpg') + shop.ld(shop.crumbLd(base, [['Home', '/'], ['Visit us', '/visit']])), body }));
  } catch (e) { next(e); }
});
r.get('/:slug', (req, res, next) => {
  const g = guides()[req.params.slug]; if (!g) return next();
  try { send(res, render(req, req.params.slug, g)); } catch (e) { next(e); }
});

module.exports = r;
__MEHRANA_EOF__
if [ ! -f content/guides.json ]; then
cat > content/guides.json << '__MEHRANA_EOF__'
{
  "_help": "Landing pages for what people search for. Edit the text freely; changes show on the next page load. Set \"status\": \"draft\" on a page to hide it. Only write facts you can stand behind.",
  "jodhpur-handicrafts": {
    "title": "Jodhpur Handicrafts Online | Mehrana",
    "h1": "Handicrafts from Jodhpur, Rajasthan",
    "kicker": "Jodhpur \u00b7 Marwar",
    "meta": "Shop handicrafts from Jodhpur: wall clocks, brass, camel leather and mirror-work pieces, plus Sheesham furniture. Order online or on WhatsApp.",
    "intro": [
      "Jodhpur, in the Marwar region of Rajasthan, has long been known for its handicrafts and furniture. Mehrana is a home d\u00e9cor and handicraft brand based here, offering wall clocks, brass, camel leather and mirror-work pieces, and Sheesham furniture."
    ],
    "sections": [
      {
        "h2": "What you will find at Mehrana",
        "paras": [
          "Our collection brings traditional Rajasthani craft into everyday homes. Browse by type:"
        ],
        "list": [
          "Wall clocks in enamel-painted brass, laser-cut and hand-gilded wood, and hand-painted designs.",
          "Handicrafts such as camel leather lamps, mirror-work frames and cast brass pieces.",
          "Furniture in hand-carved sheesham wood, brass inlay and solid wood."
        ],
        "link": {
          "label": "See every piece",
          "href": "/collections"
        }
      },
      {
        "h2": "The crafts behind the pieces",
        "paras": [
          "Many Jodhpur handicrafts are built on techniques passed between generations of artisans in Rajasthan. A few you will see in our collection:"
        ],
        "list": [
          "Meenakari: decorating metal with coloured enamel.",
          "Usta art: painting and gold work on camel hide, from Bikaner.",
          "Jaali: pierced, lattice-style work seen in Rajasthani palaces and havelis.",
          "Mirror work: small mirrors set into a decorative surface, a hallmark of Rajasthani decoration."
        ],
        "link": {
          "label": "Read the guide to Rajasthani handicrafts",
          "href": "/rajasthani-handicrafts"
        }
      },
      {
        "h2": "Choosing a handicraft for your home",
        "paras": [
          "Start with the space. A wall clock suits a living room or an entrance wall, a mirror frame works in a hallway or bedroom, and brass pieces look at home on a console or shelf. Check the size on each product page, and message us if you would like help choosing."
        ],
        "link": {
          "label": "Rajasthani home decor ideas",
          "href": "/rajasthani-home-decor"
        }
      },
      {
        "h2": "Gifts, custom sizes and bulk orders",
        "paras": [
          "We take enquiries for gifts, custom sizes, and bulk and corporate orders. Message us on WhatsApp with what you need and we will confirm what is possible."
        ],
        "link": {
          "label": "Handicraft gift ideas",
          "href": "/handicraft-gifts"
        }
      }
    ],
    "productsHeading": "Handicrafts and wall clocks from Jodhpur",
    "products": {
      "categories": [
        "wall-clocks",
        "handicrafts"
      ]
    },
    "faq": [
      {
        "q": "Where is Mehrana based?",
        "a": "Mehrana is based in Jodhpur, Rajasthan."
      },
      {
        "q": "Do you sell wall clocks?",
        "a": "Yes. Our wall clocks include enamel-painted brass, laser-cut wood and hand-painted designs. See the wall clocks collection for the current range."
      },
      {
        "q": "How do I place an order?",
        "a": "Add pieces to your cart and place your order. We confirm availability, delivery and payment with you on WhatsApp."
      }
    ],
    "ctaHeading": "Looking for something specific?",
    "ctaMessage": "Hello Mehrana, I am looking for a Jodhpur handicraft."
  },
  "rajasthani-handicrafts": {
    "title": "Rajasthani Handicrafts: A Guide to the Crafts | Mehrana",
    "h1": "Rajasthani handicrafts: a short guide",
    "kicker": "Crafts of Rajasthan",
    "meta": "Meenakari, Pichwai, blue pottery, jaali, Usta art and more: a short guide to Rajasthani handicrafts, with pieces from Mehrana in Jodhpur.",
    "intro": [
      "Rajasthan has one of India's richest handicraft traditions, shaped by royal courts, desert trade routes and generations of skilled artisans. This short guide explains some of the crafts you will see in Rajasthani homes and where they come from."
    ],
    "sections": [
      {
        "h2": "Meenakari",
        "paras": [
          "Meenakari is the art of decorating metal with coloured enamel. It is closely associated with Rajasthan and is often seen on brass pieces and jewellery."
        ],
        "link": {
          "label": "Wall clocks",
          "href": "/collections/wall-clocks"
        }
      },
      {
        "h2": "Pichwai",
        "paras": [
          "Pichwai is a style of painting associated with Nathdwara in Rajasthan. It was traditionally made as large cloth hangings behind images of Shrinathji, and its detailed motifs now appear on many home d\u00e9cor pieces."
        ]
      },
      {
        "h2": "Blue pottery",
        "paras": [
          "Blue pottery is a glazed craft associated with Jaipur, known for its cobalt blue and turquoise colours. It is traditionally made from a quartz-based mixture rather than ordinary clay."
        ]
      },
      {
        "h2": "Jaali",
        "paras": [
          "Jaali is pierced, lattice-style work seen in the palaces, forts and havelis of Rajasthan. It lets light and air through while keeping the pattern of a screen, and it is now used on wall clocks, lamps and furniture."
        ]
      },
      {
        "h2": "Usta art",
        "paras": [
          "Usta art, from Bikaner, is the craft of painting and gold work on camel hide. It is used for lamps, boxes and other decorative pieces."
        ]
      },
      {
        "h2": "Block printing",
        "paras": [
          "Block printing uses carved wooden blocks to stamp patterns, and it is a long-standing craft tradition of Rajasthan."
        ]
      },
      {
        "h2": "Kundan and mirror work",
        "paras": [
          "Kundan is a traditional Indian technique best known from jewellery, in which stones or glass are set in gold foil. Mirror work, with small mirrors set into a decorative surface, is a hallmark of Rajasthani decoration."
        ]
      },
      {
        "h2": "Brass casting",
        "paras": [
          "Brass casting is a long-standing metalcraft in India, used for figures, lamps and household pieces. The elephant is a traditional symbol in Rajasthani art and architecture."
        ]
      },
      {
        "h2": "See the crafts at Mehrana",
        "paras": [
          "Mehrana is a home d\u00e9cor and handicraft brand in Jodhpur. Browse the collection to see pieces inspired by these crafts."
        ],
        "link": {
          "label": "Handicrafts from Jodhpur",
          "href": "/jodhpur-handicrafts"
        }
      }
    ],
    "productsHeading": "Pieces inspired by Rajasthani craft",
    "products": {
      "categories": [
        "wall-clocks",
        "handicrafts"
      ]
    },
    "faq": [
      {
        "q": "What is the most famous Rajasthani handicraft?",
        "a": "There is no single answer. Blue pottery, Meenakari enamel work, Pichwai painting, Usta art on camel hide, block printing and carved wooden furniture are all well known."
      },
      {
        "q": "Are Rajasthani handicrafts handmade?",
        "a": "Traditionally, yes, although methods vary by craft and maker. Message us on WhatsApp to ask how a particular piece is made."
      }
    ],
    "ctaHeading": "Curious about a craft?",
    "ctaMessage": "Hello Mehrana, I would like to know more about a craft."
  },
  "handicraft-gifts": {
    "title": "Handicraft Gifts from Rajasthan | Mehrana",
    "h1": "Handicraft gifts from Rajasthan",
    "kicker": "Gifting",
    "meta": "Gift ideas from Jodhpur: wall clocks, mirror frames, brass and camel leather pieces. Corporate and bulk gifting enquiries welcome.",
    "intro": [
      "A handmade piece from Rajasthan makes a gift that is meant to last: something for the wall, the shelf or the table that carries a craft tradition into someone's home."
    ],
    "sections": [
      {
        "h2": "Gift ideas",
        "paras": [
          "Wall clocks, mirror frames, lamps and brass figures suit housewarmings, weddings, anniversaries and festivals such as Diwali."
        ],
        "list": [
          "For a housewarming: a wall clock or a mirror frame.",
          "For a festival: a brass piece or a lamp.",
          "For a wedding or anniversary: a hand-painted or enamelled piece.",
          "Not sure? Message us with your budget and who the gift is for."
        ]
      },
      {
        "h2": "Corporate and bulk gifting",
        "paras": [
          "We take enquiries for corporate and bulk gifting. Message us on WhatsApp with the quantity, your budget and the date you need the pieces by, and we will confirm what is possible."
        ]
      },
      {
        "h2": "Packing and delivery",
        "paras": [
          "Clocks are padded and furniture is crated to travel safely. Message us on WhatsApp to confirm delivery to your city before you order."
        ]
      }
    ],
    "productsHeading": "Gift ideas",
    "products": {
      "categories": [
        "wall-clocks",
        "handicrafts"
      ],
      "maxPrice": 6000
    },
    "faq": [
      {
        "q": "Can you send a gift directly to someone?",
        "a": "Message us on WhatsApp with the delivery address and we will confirm whether we can ship it there."
      },
      {
        "q": "Do you take bulk or corporate gift orders?",
        "a": "Yes. Message us on WhatsApp with the quantity, your budget and the date you need the pieces by."
      }
    ],
    "ctaHeading": "Need help choosing a gift?",
    "ctaMessage": "Hello Mehrana, I need help choosing a gift."
  },
  "rajasthani-home-decor": {
    "title": "Rajasthani Home Decor Online | Mehrana",
    "h1": "Rajasthani home decor from Jodhpur",
    "kicker": "Home d\u00e9cor",
    "meta": "Wall clocks, mirror frames, lamps and brass pieces inspired by Rajasthani craft, from Mehrana in Jodhpur. Order online or on WhatsApp.",
    "intro": [
      "Rajasthani home d\u00e9cor brings colour, pattern and craft into everyday rooms. Mehrana offers wall clocks, mirror frames, lamps and brass pieces from Jodhpur, along with Sheesham furniture."
    ],
    "sections": [
      {
        "h2": "Start with a statement wall",
        "paras": [
          "A wall clock is both useful and decorative, and works well on a living room or entrance wall. Check the size on the product page and leave some space around it."
        ],
        "link": {
          "label": "See the wall clocks",
          "href": "/collections/wall-clocks"
        }
      },
      {
        "h2": "Add light, texture and shine",
        "paras": [
          "Camel leather lamps give a warm glow, brass pieces catch the light, and mirror work adds sparkle to a hallway or bedroom wall."
        ],
        "link": {
          "label": "See the handicrafts",
          "href": "/collections/handicrafts"
        }
      },
      {
        "h2": "Pair crafts with simple furniture",
        "paras": [
          "Carved furniture in sheesham wood, brass inlay and solid wood pairs well with a few handmade accents. Message us on WhatsApp if you would like help choosing sizes and finishes."
        ],
        "link": {
          "label": "See the furniture",
          "href": "/collections/furniture"
        }
      }
    ],
    "productsHeading": "Home d\u00e9cor from Mehrana",
    "products": {
      "categories": [
        "wall-clocks",
        "handicrafts"
      ]
    },
    "faq": [
      {
        "q": "How do I choose a wall clock size?",
        "a": "Measure the space and leave some wall around the clock. Each product page lists the size where we know it, and you can message us for help."
      }
    ],
    "ctaHeading": "Styling a room?",
    "ctaMessage": "Hello Mehrana, I need help choosing home decor."
  }
}
__MEHRANA_EOF__
fi

python3 - << 'PY'
import re
def edit(path, label, fn):
    s = open(path, encoding='utf-8').read(); new = fn(s)
    if new is None: print('  already done:', label); return
    if new is False: print('  SKIPPED (not found):', label); return
    open(path, 'w', encoding='utf-8').write(new); print('  patched:', label)

def shop_hooks(s):
    if 'Object.assign(r, {' in s: return None
    a = "  cats().forEach(c => add('/collections/' + c.slug, pd));"
    b = "\nmodule.exports = r;"
    if s.count(a) != 1 or s.count(b) != 1: return False
    s = s.replace(a, a + "\n  (r.extraUrls ? r.extraUrls() : []).forEach(u => add(u.loc, u.lastmod));")
    return s.replace(b, "\nObject.assign(r, { catalog, card, crumbs, crumbLd, hero, head, ld, navPages, site, waNumber, photosOf });\nmodule.exports = r;")
edit('src/routes/shop-pages.js', 'shop-pages.js shares its helpers and lists the new pages in the sitemap', shop_hooks)

def server_mount(s):
    if 'routes/guides' in s: return None
    lines = s.split('\n'); idx = [i for i, l in enumerate(lines) if 'src/routes/shop-pages' in l]
    if len(idx) != 1: return False
    lines.insert(idx[0] + 1, "app.use('/', require('./src/routes/guides')); // landing pages and /visit")
    return '\n'.join(lines)
edit('server.js', 'server.js mounts the landing pages', server_mount)

def home_gen(s):
    if "'@type': 'WebSite'" in s: return None
    t_old = "|| 'Mehrana | Wall Clocks, Furniture & Handicrafts from Jodhpur';"
    t_new = "|| 'Mehrana | Jodhpur Handicrafts, Wall Clocks & Home Decor';"
    l_old = r"""const ldBlock = '<!-- seo:ld -->\n<script type="application/ld+json">' + JSON.stringify(ld).replace(/</g, '\\u003c') + '</script>\n<!-- /seo:ld -->';"""
    l_new = r"""const json = o => '<script type="application/ld+json">' + JSON.stringify(o).replace(/</g, '\\u003c') + '</script>';
const web = { '@context': 'https://schema.org', '@type': 'WebSite', '@id': site + '/#website', name: 'Mehrana', alternateName: ['Mehrana Jodhpur', 'Mehrana Handicrafts'], url: site + '/', inLanguage: 'en-IN', publisher: { '@id': site + '/#store' } };
const ldBlock = '<!-- seo:ld -->\n' + json(ld) + '\n' + json(web) + '\n<link rel="icon" type="image/png" sizes="192x192" href="/img/icon-192.png">\n<!-- /seo:ld -->';"""
    if s.count(t_old) != 1 or s.count(l_old) != 1: return False
    return s.replace(t_old, t_new).replace(l_old, l_new)
edit('scripts/seo-home.js', 'home page generator adds the site name, favicon and a better title', home_gen)

def footer(s):
    if 'href="/jodhpur-handicrafts"' in s: return None
    pat = re.compile(r'(<h4>Shop</h4>(?:\s*<a\b[^>]*>[^<]*</a>)+)')
    if len(pat.findall(s)) != 1: return False
    links = '<a href="/jodhpur-handicrafts">Jodhpur handicrafts</a><a href="/rajasthani-handicrafts">Rajasthani handicrafts</a><a href="/handicraft-gifts">Handicraft gifts</a><a href="/rajasthani-home-decor">Home decor</a>'
    return pat.sub(lambda m: m.group(1) + links, s, count=1)
edit('public/index.html', 'footer links to the new pages (appear on every page)', footer)

def css(s):
    if '.gd-faq' in s: return None
    return s.rstrip('\n') + '\n\n/* landing pages */\n.gd-faq details{border-bottom:1px solid rgba(0,0,0,.12);padding:.7rem 0}\n.gd-faq summary{cursor:pointer;font-weight:600}\n.gd-faq details p{margin:.6rem 0 0}\n.pg-prose ul{padding-left:1.2rem;line-height:1.7}\n'
edit('client/css/shop-pages.css', 'landing page styles', css)
PY

node --check src/routes/guides.js && node --check src/routes/shop-pages.js && node --check scripts/seo-home.js
node scripts/seo-home.js
if [ -z "${SKIP_CHECKS:-}" ]; then
  npm run build && npm test && npm run check | tail -4
fi

if [ "$LIVEFLAG" = "--live" ]; then
  [ -d "$HOME/mehrana-live" ] || { echo "No live site at ~/mehrana-live"; exit 1; }
  bash deploy/home/live-deploy.sh
  sleep 1
  for u in /jodhpur-handicrafts /rajasthani-handicrafts /handicraft-gifts /rajasthani-home-decor /sitemap.xml; do printf '%s -> HTTP %s\n' "$u" "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3000$u)"; done
  echo; npm run seo:check || true
fi
echo; echo "Done. Commit with:  git add -A && git commit -m 'SEO pack 4: landing pages, site name data'"