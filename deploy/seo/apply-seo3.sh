#!/bin/bash
# SEO pack 2: fixes found by the health check, plus DRAFT product and collection text to review.
#   bash deploy/seo/apply-seo3.sh          (project only)
#   bash deploy/seo/apply-seo3.sh --live   (also updates the running site)
set -euo pipefail
trap 'echo "Stopped at line $LINENO of apply-seo3.sh"' ERR
cd "$(dirname "$0")/../.."
LIVEFLAG=${1:-}
[ -f src/routes/shop-pages.js ] && [ -f content/seo.json ] && [ -f public/policies.html ] || { echo "Run this inside ~/projects/mehrana (the earlier SEO installers must be installed first)"; exit 1; }

python3 - << 'PY'
import json, re

# 1. policies page: title, description, canonical link and share tags
p = 'public/policies.html'
s = open(p, encoding='utf-8').read()
home = open('public/index.html', encoding='utf-8').read()
m = re.search(r'<link rel="canonical" href="([^"]+?)/?">', home)
site = m.group(1) if m else ''
if not site or 'yourdomain.com' in site:
    print('  SKIPPED: policies page (no site address found in index.html)')
else:
    title = 'Shipping, Returns, Privacy and Terms | Mehrana'
    desc = 'Shipping, returns and refunds, privacy and terms for orders from Mehrana, Jodhpur.'
    block = ('<!-- seo:head -->\n<meta name="description" content="%s">\n<link rel="canonical" href="%s/policies.html">\n'
             '<meta property="og:type" content="website"><meta property="og:site_name" content="Mehrana"><meta property="og:title" content="%s">\n'
             '<meta property="og:description" content="%s"><meta property="og:image" content="%s/img/og.jpg"><meta name="twitter:card" content="summary_large_image">\n'
             '<!-- /seo:head -->') % (desc, site, title, desc, site)
    new = re.sub(r'<title>[\s\S]*?</title>', lambda mm: '<title>%s</title>' % title, s, count=1)
    if '<title>' not in new: new = new.replace('<head>', '<head>\n<title>%s</title>' % title, 1)
    if '<!-- seo:head -->' in new: new = re.sub(r'<!-- seo:head -->[\s\S]*?<!-- /seo:head -->', lambda mm: block, new)
    elif '</head>' in new: new = new.replace('</head>', block + '\n</head>', 1)
    else: new = None
    if new is None: print('  SKIPPED: policies page (no </head> found)')
    else:
        new = new.replace('<html lang="en">', '<html lang="en-IN">', 1)
        if new == s: print('  already done: policies page')
        else: open(p, 'w', encoding='utf-8').write(new); print('  patched: policies page head')

# 2. keep product titles at 65 characters or fewer
f = 'src/routes/shop-pages.js'
s = open(f).read()
old = "title: p.name + ' | ' + ci.title + ' from Jodhpur | Mehrana',"
new = "title: (t => (t.length > 65 ? p.name + ' | Mehrana, Jodhpur' : t))(p.name + ' | ' + ci.title + ' from Jodhpur | Mehrana'),"
if new in s: print('  already done: short product titles')
elif s.count(old) == 1: open(f, 'w').write(s.replace(old, new)); print('  patched: long product titles are shortened')
else: print('  SKIPPED: could not find the product title line')

# 3. DRAFT text. Only fills fields that are still empty, so your own edits are never overwritten.
P = {
 "1": (["The Sheesham Jharokha Cabinet is a hand-carved sheesham wood cabinet from Mehrana in Jodhpur, named after the jharokha, the carved overhanging window found in Rajasthani architecture.",
        "Sheesham, also called Indian rosewood, is a dense hardwood widely used for furniture in India. As every piece is finished by hand, no two are identical. Message us on WhatsApp to ask about dimensions, finish and delivery to your city."],
       {"Material": "Sheesham wood", "Work": "Hand-carved"}),
 "2": (["The Blue Pottery Brass Console is a console table with brass inlay and a Jodhpur finish, from Mehrana in Jodhpur.",
        "Blue pottery is a glazed craft associated with Jaipur in Rajasthan, known for its cobalt blue and turquoise colours. Message us on WhatsApp to ask about size, finish and delivery to your city."],
       {"Detail": "Brass inlay", "Finish": "Jodhpur finish"}),
 "3": (["The Marwar Carved Bed is a king-size bed in solid wood with carved detailing, from Mehrana in Jodhpur.",
        "Marwar is the traditional name for the region around Jodhpur in Rajasthan. For a piece this size, message us on WhatsApp to confirm the wood, finish, mattress size and delivery to your city."],
       {"Material": "Solid wood", "Size": "King size"}),
 "4": (["The Meenakari Wall Clock is an 18 inch wall clock in enamel-painted brass, from Mehrana in Jodhpur.",
        "Meenakari is the art of decorating metal with coloured enamel, and it is closely associated with Rajasthan. As every piece is finished by hand, no two are identical. Message us on WhatsApp for help choosing a clock for your wall."],
       {"Material": "Enamel-painted brass", "Size": "18 inch"}),
 "5": (["The Peacock Jaali Wall Clock is a wall clock in laser-cut wood with hand-gilded detail, from Mehrana in Jodhpur.",
        "Jaali is the pierced, lattice-style work seen in the palaces and havelis of Rajasthan, and the peacock is one of the most loved motifs in Indian craft. Message us on WhatsApp for help choosing a clock for your wall."],
       {"Material": "Laser-cut wood", "Finish": "Hand-gilded"}),
 "6": (["The Pichwai Painted Clock is a wall clock hand-painted on wood, from Mehrana in Jodhpur.",
        "Pichwai is a style of painting associated with Nathdwara in Rajasthan, traditionally made as large cloth hangings behind images of Shrinathji. Message us on WhatsApp for size, finish and delivery details."],
       {"Technique": "Hand-painted on wood"}),
 "7": (["The Block-Print Camel Leather Lamp is a lamp in camel leather with Usta art, from Mehrana in Jodhpur.",
        "Usta art, from Bikaner in Rajasthan, is the craft of painting and gold work on camel hide. Block printing with carved wooden blocks is another long-standing craft tradition of Rajasthan. Message us on WhatsApp for size and delivery details."],
       {"Material": "Camel leather", "Craft": "Usta art"}),
 "8": (["The Kundan Mirror Frame is a 24 inch mirror frame with mirror work, from Mehrana in Jodhpur.",
        "Kundan is a traditional Indian technique best known from jewellery, in which stones or glass are set in gold foil, and mirror work is a hallmark of Rajasthani decoration. Message us on WhatsApp for size, finish and delivery details."],
       {"Craft": "Mirror work", "Size": "24 inch"}),
 "9": (["The Brass Elephant Pair is a set of two cast brass elephants, from Mehrana in Jodhpur.",
        "Brass casting is a long-standing metalcraft in India, and the elephant is a traditional symbol in Rajasthani art and architecture. Message us on WhatsApp for size and delivery details, or about gifting."],
       {"Material": "Cast brass", "Set": "Set of two"}),
}
C = {
 "wall-clocks": ["Wall clocks from Mehrana in Jodhpur combine a working clock with Rajasthani craft: enamel-painted brass, laser-cut and hand-gilded wood, and hand-painted designs.",
                 "Check the size in each listing before you order, and message us on WhatsApp if you would like help choosing a clock for a particular wall or room."],
 "furniture": ["Furniture from Mehrana in Jodhpur, including hand-carved sheesham wood, brass inlay and solid wood pieces inspired by the architecture and craft of Rajasthan.",
               "Furniture is a larger purchase, so message us on WhatsApp before you order to confirm size, finish and delivery to your city."],
 "handicrafts": ["Handicrafts from Mehrana in Jodhpur: camel leather work, mirror work and cast brass pieces for the home and for gifting.",
                 "Looking for gifts in numbers? We take bulk and corporate gifting enquiries. Message us on WhatsApp with what you need."],
}
seo = json.load(open('content/seo.json'))
prods = seo.setdefault('products', {}); cats = seo.setdefault('categories', {}); nd = ns = nc = 0
for pid, (paras, specs) in P.items():
    e = prods.setdefault(pid, {})
    if not [x for x in (e.get('description') or []) if isinstance(x, str) and x.strip()]: e['description'] = paras; nd += 1
    if not [v for v in (e.get('specs') or {}).values() if str(v).strip()]: e['specs'] = dict(specs, **{"Delivery time": ""}); ns += 1
for slug, paras in C.items():
    e = cats.setdefault(slug, {})
    if not [x for x in (e.get('intro') or []) if str(x).strip()]: e['intro'] = paras; nc += 1
open('content/seo.json', 'w', encoding='utf-8').write(json.dumps(seo, indent=2, ensure_ascii=False) + '\n')
print('  draft text added: %d product descriptions, %d spec lists, %d collection intros (existing text was kept)' % (nd, ns, nc))
PY

node --check src/routes/shop-pages.js
if [ -z "${SKIP_CHECKS:-}" ]; then
  npm run build && npm test && npm run check | tail -4
fi

if [ "$LIVEFLAG" = "--live" ]; then
  [ -d "$HOME/mehrana-live" ] || { echo "No live site at ~/mehrana-live"; exit 1; }
  bash deploy/home/live-deploy.sh
  sleep 1
  echo; npm run seo:check || true
fi
echo; echo "Done. Review the draft text in content/seo.json, then commit:  git add -A && git commit -m 'SEO pack 2: fixes and draft product text'"