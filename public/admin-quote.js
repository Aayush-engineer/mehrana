(async () => {
  const $ = s => document.querySelector(s), inr = n => '\u20B9' + Number(n).toLocaleString('en-IN');
  const msg = (t, bad) => { const m = $('#msg'); m.textContent = t; m.className = bad ? 'bad' : ''; };
  const get = async u => { const r = await fetch(u); if (r.status === 401) throw new Error('auth'); return r.json(); };
  const post = async (u, b) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { ok: r.ok, status: r.status, d: await r.json().catch(() => ({})) }; };
  let products = [], enqs = [];
  try { [products, enqs] = await Promise.all([get('/api/products'), get('/api/admin/enquiries')]); }
  catch (e) { msg(e.message === 'auth' ? 'Please sign in at /admin.html first, then reload this page.' : 'Could not load the product list.', true); $('#recent').textContent = ''; return; }

  const bulk = enqs.filter(e => e.type === 'bulk');
  bulk.forEach(e => { const o = document.createElement('option'); o.value = e.id; o.textContent = e.id + ' \u00B7 ' + e.name + ' \u00B7 ' + e.quantity + ' pcs \u00B7 ' + e.status; $('#enq').append(o); });

  const remover = row => { const x = document.createElement('button'); x.type = 'button'; x.textContent = '\u00D7'; x.setAttribute('aria-label', 'Remove'); x.onclick = () => row.remove(); return x; };
  const input = (ph, type, val) => { const i = document.createElement('input'); i.placeholder = ph; if (type) i.type = type; if (type === 'number') i.min = 0; if (val != null) i.value = val; return i; };
  function addPiece(id, qty) {
    const row = document.createElement('div'); row.className = 'row'; row.dataset.kind = 'piece';
    const sel = document.createElement('select');
    products.forEach(p => { const o = document.createElement('option'); o.value = p.id; o.textContent = p.name + ' (' + inr(p.price) + ')'; sel.append(o); });
    if (id) sel.value = id;
    row.append(sel, input('Quantity', 'number', qty || ''), remover(row)); $('#pieces').append(row);
  }
  function addExtra() {
    const row = document.createElement('div'); row.className = 'row x'; row.dataset.kind = 'extra';
    row.append(input('Name, e.g. Logo branding'), input('Price each', 'number'), input('Qty (optional)', 'number'), remover(row)); $('#extras').append(row);
  }
  $('#addPiece').onclick = () => addPiece(); $('#addExtra').onclick = addExtra; addPiece();

  $('#enq').onchange = e => {
    const x = bulk.find(b => b.id === e.target.value); if (!x) return;
    $('#name').value = x.name || ''; $('#phone').value = String(x.phone || '').replace(/\D/g, '').slice(-10);
    $('#pieces').textContent = ''; addPiece(null, x.quantity);
    msg('Enquiry notes: ' + (x.interest || 'none') + (x.notes ? ' | ' + x.notes : '') + (x.extras && x.extras.length ? ' | Add-ons asked for: ' + x.extras.join(', ') : ''));
  };

  const copy = async t => { try { await navigator.clipboard.writeText(t); msg('Link copied.'); } catch { msg('Select the link and copy it by hand.', true); } };
  async function recent() {
    try {
      const list = await get('/api/admin/quotes'), box = $('#recent'); box.textContent = list.length ? '' : 'No quotes yet.';
      list.slice(0, 15).forEach(q => {
        const row = document.createElement('div'), t = document.createElement('span'), b = document.createElement('button');
        row.className = 'rq'; t.textContent = q.id + ' \u00B7 ' + q.name + ' \u00B7 ' + inr(q.total) + ' \u00B7 ' + (q.viewedAt ? 'opened' : 'not opened yet');
        b.type = 'button'; b.textContent = 'Copy link'; b.onclick = () => copy(q.url); row.append(t, b); box.append(row);
      });
    } catch { $('#recent').textContent = ''; }
  }
  recent();

  $('#f').onsubmit = async e => {
    e.preventDefault(); msg('');
    const items = [...document.querySelectorAll('#pieces .row')].map(r => ({ id: +r.querySelector('select').value, qty: +r.querySelectorAll('input')[0].value }));
    const total = items.reduce((a, i) => a + (i.qty > 0 ? i.qty : 0), 0);
    const extras = [...document.querySelectorAll('#extras .row')].map(r => { const i = r.querySelectorAll('input'); return { label: i[0].value, unit: i[1].value === '' ? NaN : +i[1].value, qty: i[2].value === '' ? total : +i[2].value }; }).filter(x => x.label.trim());
    const btn = e.target.querySelector('button.go'); btn.disabled = true;
    const r = await post('/api/admin/quotes', { enquiryId: $('#enq').value || undefined, name: $('#name').value, phone: $('#phone').value, items, extras, days: +$('#days').value, note: $('#note').value });
    btn.disabled = false;
    if (!r.ok) return msg(r.status === 401 ? 'Please sign in at /admin.html first, then try again.' : (r.d.error || 'Could not create the quote.'), true);
    $('#out').hidden = false; $('#qid').textContent = r.d.id;
    $('#qsum').textContent = 'Total ' + inr(r.d.total) + ' for ' + r.d.pieces + ' pieces.' + ($('#enq').value ? ' The enquiry is now marked as quoted.' : '');
    $('#qurl').value = r.d.url; $('#copy').onclick = () => copy(r.d.url);
    const ph = $('#phone').value.replace(/\D/g, '').slice(-10);
    $('#wa').href = 'https://wa.me/' + (ph.length === 10 ? '91' + ph : '') + '?text=' + encodeURIComponent(r.d.message);
    recent();
  };
})();
