(async function(){let tiers=[];try{tiers=await(await fetch("/api/bulk/tiers")).json()}catch{}tiers.sort((a,b)=>a.min-b.min);const pct=q=>tiers.reduce((p,t)=>q>=t.min?t.percent:p,0),minQ=tiers.length?tiers[0].min:10,html=`
<section class="bulk" id="bulk">
  <div class="bulk-left">
    <h2>Bulk and gifting orders</h2>
    <p>Gifts for your team or clients, festival hampers, wedding favours, or pieces for a hotel, caf\xE9 or home project. The more you order, the less each piece costs.</p>
    <div class="tiers">${tiers.map(t=>`<div class="tier"><b>${t.min}+ pieces</b><span>${t.percent}% off</span></div>`).join("")||""}</div>
    <div class="est">
      <h3>Estimate your price</h3>
      <div class="est-row">
        <select id="bkProd" aria-label="Choose a piece"><option>Loading pieces\u2026</option></select>
        <input id="bkQty" type="number" min="1" value="${minQ}" inputmode="numeric" aria-label="Quantity">
      </div>
      <p id="bkOut" class="est-out" role="status"></p>
      <p class="est-note">This is an estimate. Our team confirms the final price, branding costs and delivery with you.</p>
    </div>
  </div>
  <form id="bulkForm">
    <h3>Tell us what you need</h3>
    <input name="name" placeholder="Your name" required autocomplete="name">
    <input name="company" placeholder="Company or organisation (optional)" autocomplete="organization">
    <div class="two"><input name="phone" placeholder="Phone number" required inputmode="tel" autocomplete="tel">
      <input name="email" type="email" placeholder="Email (optional)" autocomplete="email"></div>
    <select name="occasion" aria-label="Occasion">
      <option>Corporate gifting</option><option>Wedding favours</option><option>Festival hampers (Diwali etc.)</option>
      <option>Hotel, resort or restaurant decor</option><option>Resale or retail</option><option>Something else</option></select>
    <div class="two"><input name="quantity" type="number" min="1" placeholder="How many pieces" required inputmode="numeric">
      <input name="neededBy" type="date" aria-label="Needed by date"></div>
    <input name="budget" placeholder="Budget per piece or total (optional)">
    <fieldset><legend>Add-ons</legend>
      <label><input type="checkbox" name="extras" value="Logo or name branding"> Logo or name branding</label>
      <label><input type="checkbox" name="extras" value="Gift packaging"> Gift packaging</label>
      <label><input type="checkbox" name="extras" value="Personal message cards"> Personal message cards</label>
    </fieldset>
    <textarea name="notes" rows="3" placeholder="Anything else that helps us quote (pieces you like, delivery city)"></textarea>
    <button class="btn" type="submit">Request a bulk quote</button>
    <p class="muted" id="bkMsg" role="status"></p>
  </form>
</section>`;(document.querySelector("#custom")||document.querySelector(".story")).insertAdjacentHTML("beforebegin",html),document.querySelector(".nav nav")?.insertAdjacentHTML("beforeend",'<a href="#bulk">Bulk &amp; gifting</a>'),document.querySelector(".hero .btn")?.insertAdjacentHTML("afterend",'<a class="btn2" href="#bulk">Bulk &amp; gifting orders</a>');const dt=document.querySelector("#bulkForm [name=neededBy]");dt&&(dt.min=new Date().toISOString().slice(0,10));const sel=$("#bkProd"),qty=$("#bkQty"),out=$("#bkOut");function calc(){const p=(typeof products<"u"?products:[]).find(x=>x.id===+sel.value),q=Math.floor(+qty.value);if(!p||!(q>0)){out.textContent="";return}const d=pct(q);if(!d){out.textContent=`Bulk pricing starts at ${minQ} pieces. At ${q}, the price is ${inr(p.price)} each.`;return}const unit=Math.round(p.price*(1-d/100));out.textContent=`${d}% off: ${inr(unit)} each, about ${inr(unit*q)} for ${q} pieces.`}function fill(){if(typeof products>"u"||!products.length)return setTimeout(fill,300);sel.textContent="",products.forEach(p=>{const o=document.createElement("option");o.value=p.id,o.textContent=`${p.name} (${inr(p.price)})`,sel.append(o)}),calc()}fill(),sel.onchange=qty.oninput=calc,$("#bulkForm").onsubmit=async e=>{e.preventDefault();const f=e.target,btn=f.querySelector("button[type=submit]"),m=$("#bkMsg"),fd=new FormData(f),body=Object.fromEntries(fd);body.extras=fd.getAll("extras");const p=products.find(x=>x.id===+sel.value);p&&(body.interest=`${p.name} x ${qty.value}`),btn.disabled=!0,m.textContent="";try{const r=await fetch("/api/bulk/enquiries",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}),d=await r.json();if(!r.ok){m.textContent=d.error;return}f.reset(),m.textContent=`Request ${d.id} received. We will contact you on the number you gave.`}catch{m.textContent="Network problem. Please try again."}finally{btn.disabled=!1}}})();
