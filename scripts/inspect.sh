#!/usr/bin/env bash
# READ-ONLY. Prints facts about the project. Changes nothing and prints no customer data.
cd "$(dirname "$0")/.." || exit 1
hr(){ printf '\n== %s\n' "$1"; }

hr "1. Node and top-level sizes"
node -v; du -sh --exclude=node_modules --exclude=.git ./* 2>/dev/null | sort -h | tail -15

hr "2. Project files (node_modules, .git, photos and _archive summarised)"
find . \( -path ./node_modules -o -path ./.git -o -path ./public/img -o -path ./_archive \) -prune -o -type f -print | sort
echo "photos in public/img: $(ls public/img 2>/dev/null | wc -l)    files in _archive: $(find _archive -type f 2>/dev/null | wc -l)"

hr "3. package.json"
node -e "const p=require('./package.json');console.log('scripts:',p.scripts);console.log('dependencies:',p.dependencies);console.log('devDependencies:',p.devDependencies)"

hr "4. server.js"
cat server.js

hr "5. Every API route"
grep -rnE "(router|app)\.(get|post|put|patch|delete|use)\(" server.js src | sed -E 's/^([^:]+):([0-9]+):\s*/\1:\2  /' | cut -c1-125

hr "6. Data files (names and sizes only)"
ls -l data | awk 'NR>1{printf "%8s  %s\n",$5,$9}'

hr "7. Front-end manifest vs files"
node - <<'EOF'
const fs=require('fs'),m=require('./client/manifest.json');
for(const k of ['css','js']){const have=fs.readdirSync('client/'+k),used=m[k];
 console.log(k+': '+used.length+' in manifest, '+have.length+' on disk');
 console.log('  not in manifest:',have.filter(f=>!used.includes(f)).join(', ')||'none');
 console.log('  missing on disk:',used.filter(f=>!have.includes(f)).join(', ')||'none');}
EOF

hr "8. Front-end files: size and warning signs"
for f in client/css/*.css client/js/*.js; do
  kb=$(awk -v s="$(stat -c%s "$f")" 'BEGIN{printf "%.1f", s/1024}')
  imp=$(grep -o '!important' "$f" | wc -l)
  pf=$(grep -c "fetch('/api/products" "$f")
  ov=$(grep -cE "window\.fetch *=|render *= *function" "$f")
  ti=$(grep -c "setInterval" "$f")
  mo=$(grep -c "MutationObserver" "$f")
  printf '%7s KB  %-22s important=%-3s productFetch=%-2s overrides=%-2s timers=%-2s observers=%s\n' "$kb" "$(basename "$f")" "$imp" "$pf" "$ov" "$ti" "$mo"
done

hr "9. Photos: size and product match"
node - <<'EOF'
const fs=require('fs'),p=JSON.parse(fs.readFileSync('data/products.json','utf8'));
p.forEach(x=>{const f='public/img/p'+x.id+'.jpg',s=fs.existsSync(f)?Math.round(fs.statSync(f).size/1024)+' KB':'NO PHOTO';console.log(String(x.id).padStart(3),s.padEnd(9),String(x.category).padEnd(13),x.name)});
EOF
echo "-- largest images:"; find public/img -type f -printf '%s %p\n' | sort -rn | head -12 | awk '{printf "%7.0f KB  %s\n",$1/1024,$2}'

hr "10. _archive contents"
find _archive -type f 2>/dev/null | sed 's#^_archive/##' | head -60

hr "11. Placeholders still in the site"
grep -rnE "00000|EDIT THIS|\[EDIT\]|ChangeThisSecret|Test mode|your-private-code" public/*.html client src server.js data/products.json 2>/dev/null | cut -c1-130

hr "12. Private data safety"
for f in data/orders.json data/users.json data/admins.json data/session.key; do git check-ignore -q "$f" && echo "ok       ignored by git: $f" || echo "WARNING  not ignored: $f"; done
echo "tracked data files:"; git ls-files | grep '^data/' | sed 's/^/   /'
grep -rlE "scryptSync|SESSION_SECRET|ADMIN_KEY" public 2>/dev/null | sed 's/^/WARNING secret-like text in: /' ; echo "(end)"

hr "13. Git and dependency health"
git log --oneline | head -3; echo "uncommitted changes: $(git status --short | wc -l)"
timeout 40 npm audit --omit=dev 2>&1 | tail -6

echo; echo "Done. Nothing was changed."