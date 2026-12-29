const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rs = n => '₹' + Number(n).toLocaleString('en-IN', {minimumFractionDigits: 2});
const today = () => new Date().toLocaleDateString('en-CA', {timeZone: 'Asia/Kolkata'});
const say = t => { $('#msg').textContent = t; clearTimeout(say.t); say.t = setTimeout(() => $('#msg').textContent = '', 6000); };
function words(amount) {
  const a = 'Zero One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen Seventeen Eighteen Nineteen'.split(' ');
  const t = '  Twenty Thirty Forty Fifty Sixty Seventy Eighty Ninety'.split(' ');
  const w = n => n < 20 ? a[n] : n < 100 ? t[Math.floor(n/10)] + (n%10 ? ' ' + a[n%10] : '')
    : [[1e7,'Crore'],[1e5,'Lakh'],[1e3,'Thousand'],[100,'Hundred']].filter(([v]) => n >= v).slice(0,1)
      .map(([v,name]) => w(Math.floor(n/v)) + ' ' + name + (n%v ? ' ' + w(n%v) : ''))[0];
  const p = Math.round(amount * 100), r = Math.floor(p/100);
  return 'Rupees ' + w(r) + (p%100 ? ' and ' + w(p%100) + ' Paise' : '') + ' Only';
}
let db, role, org;
const run = async q => { const {data, error} = await q; if (error) throw error; return data; };
async function all(table, cols) { // Supabase caps each response, so page through
  let out = [];
  for (;;) {
    const rows = await run(db.from(table).select(cols).order('id').range(out.length, out.length + 999));
    if (!rows.length) return out;
    out = out.concat(rows);
  }
}
const donations = () => all('donations', '*, donors(name,mobile), purposes(name)');
const table = (head, rows) => `<div class="scroll"><table><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${head.length}">No records yet.</td></tr>`}</table></div>`;
const sum = (list, key) => { const m = {}; list.forEach(d => m[key(d)] = (m[key(d)] || 0) + Math.round(d.amount*100)); return Object.entries(m).sort().map(([k,v]) => [esc(k), rs(v/100)]); };
const total = list => rs(list.reduce((s,d) => s + Math.round(d.amount*100), 0) / 100);
const options = list => list.map(x => `<option value="${x.id}">${esc(x.name)}${x.mobile ? ' (' + esc(x.mobile) + ')' : ''}</option>`).join('');
function form(id, fn) {
  $(id).onsubmit = async e => {
    e.preventDefault(); const b = e.target.querySelector('button'); b.disabled = true;
    try { await fn(Object.fromEntries(new FormData(e.target))); } catch (x) { say(x.message); }
    b.disabled = false;
  };
}
const pages = {
  async Dashboard(el) {
    const v = (await donations()).filter(d => !d.cancelled_at), t = today();
    el.innerHTML = `<h2>Total ${total(v)}</h2><p>Today ${total(v.filter(d => d.donated_on === t))}. This month ${total(v.filter(d => d.donated_on.startsWith(t.slice(0,7))))}. Valid receipts: ${v.length}.</p>`;
  },
  async Donors(el) {
    const list = await all('donors', '*');
    el.innerHTML = `<h2>Add donor</h2><form id="f"><input name="name" placeholder="Name" required minlength="2"><input name="mobile" placeholder="10-digit mobile" pattern="[0-9]{10}"><input name="address" placeholder="Address"><select name="type"><option>Individual</option><option>Organization</option><option>Anonymous</option></select><button>Save donor</button></form><h2>Donors</h2>` + table(['Name','Mobile','Type'], list.map(d => [esc(d.name), esc(d.mobile), esc(d.type)]));
    form('#f', async v => { v.mobile = v.mobile || null; await run(db.from('donors').insert(v)); say('Donor saved'); show('Donors'); });
  },
  async Donate(el) {
    const [d, p] = await Promise.all([all('donors','id,name,mobile'), all('purposes','*')]);
    let request = crypto.randomUUID();
    el.innerHTML = `<h2>New donation</h2><form id="f"><select name="donor" required><option value="">Choose donor</option>${options(d)}</select><select name="purpose" required>${options(p)}</select><input name="amount" type="number" min="0.01" step="0.01" placeholder="Amount" required><input name="date" type="date" max="${today()}" value="${today()}" required><select name="method"><option>Cash</option><option>UPI</option><option>Bank</option><option>Cheque</option></select><input name="ref" placeholder="Reference no. (required unless cash)"><input name="remarks" placeholder="Remarks"><button>Save and make receipt</button></form>`;
    form('#f', async v => {
      const row = await run(db.rpc('create_donation', {p_request: request, p_donor: +v.donor, p_purpose: +v.purpose, p_amount: v.amount, p_date: v.date, p_method: v.method, p_ref: v.ref, p_remarks: v.remarks}));
      request = crypto.randomUUID(); receipt(row.id);
    });
  },
  async Receipts(el) {
    const list = (await donations()).reverse();
    el.innerHTML = '<h2>Receipts</h2><input id="q" placeholder="Search receipt no., name or mobile"><div id="out"></div>';
    const draw = () => {
      const q = $('#q').value.toLowerCase();
      $('#out').innerHTML = table(['Receipt','Donor','Amount',''], list.filter(d => `${d.receipt_no} ${d.donors.name} ${d.donors.mobile}`.toLowerCase().includes(q)).map(d => [esc(d.receipt_no) + (d.cancelled_at ? ' (cancelled)' : ''), esc(d.donors.name), rs(d.amount), `<button data-id="${d.id}">Open</button>`]));
      $('#out').querySelectorAll('button').forEach(b => b.onclick = () => receipt(+b.dataset.id));
    };
    $('#q').oninput = draw; draw();
  },
  async Reports(el) {
    const list = await donations();
    const fy = d => { const y = +d.donated_on.slice(0,4) - (+d.donated_on.slice(5,7) < 4 ? 1 : 0); return `${y}-${String(y+1).slice(2)}`; };
    const years = [...new Set(list.map(fy))].sort().reverse();
    el.innerHTML = `<h2>Financial year (April to March)</h2><select id="y">${years.map(y => `<option>${y}</option>`).join('')}</select><div id="out"></div><button id="csv">Download CSV</button>`;
    const chosen = () => list.filter(d => fy(d) === $('#y').value);
    const draw = () => { const v = chosen().filter(d => !d.cancelled_at); $('#out').innerHTML = `<h3>Total ${total(v)}</h3>` + table(['Purpose','Amount'], sum(v, d => d.purposes.name)) + table(['Month','Amount'], sum(v, d => d.donated_on.slice(0,7))) + table(['Method','Amount'], sum(v, d => d.method)); };
    $('#y').onchange = draw; draw();
    $('#csv').onclick = () => {
      const cell = x => { let s = String(x ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g,'""') + '"'; };
      const rows = [['Receipt','Date','Donor','Purpose','Method','Amount','Status'], ...chosen().map(d => [d.receipt_no, d.donated_on, d.donors.name, d.purposes.name, d.method, d.amount, d.cancelled_at ? 'Cancelled' : 'Valid'])];
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(cell).join(',')).join('\n')], {type: 'text/csv'}));
      a.download = `donations-${$('#y').value}.csv`; a.click();
    };
  },
  async Settings(el) {
    el.innerHTML = `<h2>Organisation</h2><form id="f"><input name="name" value="${esc(org.name)}" required><input name="address" value="${esc(org.address)}"><input name="phone" value="${esc(org.phone)}" placeholder="Phone"><button>Save details</button></form><h2>Add purpose</h2><form id="g"><input name="name" required><button>Add purpose</button></form>`;
    form('#f', async v => { await run(db.from('org').update(v).eq('id', 1)); org = v; $('#orgName').textContent = v.name; say('Details saved'); });
    form('#g', async v => { await run(db.from('purposes').insert(v)); say('Purpose added'); });
  }
};
async function receipt(id) {
  try {
    const d = await run(db.from('donations').select('*, donors(name,mobile), purposes(name)').eq('id', id).single());
    $('#app').innerHTML = `<div class="receipt"><h2>${esc(org.name)}</h2><p>${esc(org.address)} ${esc(org.phone)}</p>${d.cancelled_at ? `<p class="void">CANCELLED: ${esc(d.cancel_reason)}</p>` : ''}<p>Receipt ${esc(d.receipt_no)}, dated ${esc(d.donated_on)}</p><p>Received from <b>${esc(d.donors.name)}</b></p><h3>${rs(d.amount)}</h3><p>${words(d.amount)}</p><p>Purpose: ${esc(d.purposes.name)}. Paid by ${esc(d.method)} ${esc(d.ref)}</p><p style="margin-top:48px">Authorised signature</p></div><p class="noprint"><button id="p">Print or save PDF</button> ${role === 'admin' && !d.cancelled_at ? '<button id="c">Cancel receipt</button>' : ''}</p>`;
    $('#p').onclick = () => print();
    if ($('#c')) $('#c').onclick = async () => {
      const reason = prompt('Why is this receipt being cancelled?'); if (!reason) return;
      try { await run(db.rpc('cancel_donation', {p_id: id, p_reason: reason})); receipt(id); } catch (x) { say(x.message); }
    };
  } catch (x) { say(x.message); }
}
async function show(name) {
  try { await pages[name]($('#app')); } catch (x) { say(x.message); }
}
async function start() {
  const {data} = await db.auth.getSession();
  if (!data.session) {
    $('#nav').hidden = true;
    $('#app').innerHTML = '<h2>Staff sign in</h2><form id="f"><input name="email" type="email" placeholder="Email" required><input name="password" type="password" placeholder="Password" required><button>Sign in</button></form>';
    return form('#f', async v => { const {error} = await db.auth.signInWithPassword(v); if (error) throw error; await start(); });
  }
  const me = await run(db.from('staff').select('role').maybeSingle());
  if (!me) { await db.auth.signOut(); say('This account has no staff access'); return start(); }
  role = me.role; org = await run(db.from('org').select('*').single()); $('#orgName').textContent = org.name;
  const names = Object.keys(pages).filter(n => n !== 'Settings' || role === 'admin');
  $('#nav').innerHTML = names.map(n => `<button data-p="${n}">${n}</button>`).join('') + '<button id="out_">Sign out</button>';
  $('#nav').hidden = false;
  $('#nav').querySelectorAll('[data-p]').forEach(b => b.onclick = () => show(b.dataset.p));
  $('#out_').onclick = async () => { await db.auth.signOut(); location.reload(); };
  show('Dashboard');
}
if (typeof supabase === 'undefined' || SUPABASE_KEY.includes('YOUR-')) $('#app').textContent = 'Setup needed: put your Supabase URL and key in config.js (see README).';
else { db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY); start().catch(x => say(x.message)); }
