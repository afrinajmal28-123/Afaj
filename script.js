const $ = s => document.querySelector(s);
const USERS = 'nestora-users', SESSION = 'nestora-session';
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const blank = () => ({user:'', tx:[], family:[], goal:30000, saved:0, limit:0});
let db = blank();
let uid = read(SESSION);
if (uid) db = {...db, ...read('nestora:' + uid)};
const save = () => { try { if (uid) localStorage.setItem('nestora:' + uid, JSON.stringify(db)); } catch (e) { toast('Could not save on this device'); } };

const PAGES = {dashboard:'🏠 Home', income:'💰 Add Income', expense:'➕ Add Transaction', family:'👨‍👩‍👧 Family Members', reports:'📊 Reports', scan:'🧾 Bill Scanning', voice:'🎤 Voice Entry', emergency:'🛡️ Emergency Fund', ai:'🤖 AI Suggestions', predict:'🔮 Financial Prediction', alerts:'🔔 Expense Alerts', help:'❓ Help'};
const CATS = {income:['Salary','Business','Other'], expense:['Food','Shopping','Bills','Travel','Health','Education','Others']};
const COLORS = ['#5b2bbd','#a987f5','#a445b8','#dccdfb','#7442d6','#c4a7fa','#3b1490'];

const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const money = n => '₹' + Math.round(n).toLocaleString('en-IN');
const today = () => new Date().toLocaleDateString('en-CA');
const month = (back = 0) => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() - back, 1).toLocaleDateString('en-CA').slice(0, 7); };
const list = (type, m) => db.tx.filter(t => t.type === type && (!m || t.date.startsWith(m)));
const sum = (type, m) => list(type, m).reduce((a, t) => a + t.amt, 0);
const byCat = m => CATS.expense.map((c, i) => [c, list('expense', m).filter(t => t.cat === c).reduce((a, t) => a + t.amt, 0), COLORS[i]]).filter(x => x[1]).sort((a, b) => b[1] - a[1]);
const card = (title, body) => `<div class="card"><h2>${title}</h2>${body}</div>`;
const meter = p => `<div class="meter"><i style="width:${Math.min(100, p)}%"></i></div>`;
const rows = (items, del, edit = del) => items.map(t => `<div class="row"><span>${esc(t.note || t.cat)}<br><small>${t.date}${t.who ? ', ' + esc(t.who) : ''}</small></span><span class="${t.type === 'income' ? 'in' : 'out'}">${t.type === 'income' ? '+' : '−'}${money(t.amt)}${edit ? ` <button class="del" data-act="edit-tx" data-id="${t.id}" aria-label="Edit">✏️</button>` : ''}${del ? ` <button class="del" data-act="del-tx" data-id="${t.id}" aria-label="Delete">🗑️</button>` : ''}</span></div>`).join('') || '<p>No transactions yet. Add your first one.</p>';
let editing = null, editingMember = null, editFrom = 'reports';
const editTx = type => db.tx.find(t => t.id == editing && t.type === type) || {};
const familyForm = () => {
  const m = db.family[editingMember], e = !!m;
  return `<form class="card" data-f="family">${e ? `<input type="hidden" name="idx" value="${editingMember}">` : ''}<label>Name<input name="name" required value="${e ? esc(m.name) : ''}"></label><label>Relation<input name="rel" value="${e ? esc(m.rel || '') : ''}"></label><button class="btn">${e ? 'Update' : 'Add'} member</button>${e ? '<button type="button" class="btn" data-act="cancel-edit">Cancel</button>' : ''}</form>`;
};
const BACK = '<a class="btn back" href="#dashboard">← Back to Home</a>';
const sorted = () => [...db.tx].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);

const form = (type, d = {}) => `<form class="card" data-f="tx">${d.id ? `<input type="hidden" name="id" value="${d.id}">` : ''}<input type="hidden" name="type" value="${type}">
<label>Amount (₹)<input name="amt" type="number" min="1" step="any" required value="${d.amt || ''}"></label>
<label>Category<select name="cat">${CATS[type].map(c => `<option ${c === d.cat ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
<label>Note<input name="note" value="${esc(d.note || '')}"></label>
<label>Date<input name="date" type="date" required value="${d.date || today()}"></label>
<label>Family member<select name="who"><option value=""${d.who ? '' : ' selected'}>${esc(db.user)}</option>${db.family.map(f => `<option ${f.name === d.who ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label>
<button class="btn">${d.id ? 'Update' : 'Save'} ${type}</button>${d.id ? '<button type="button" class="btn" data-act="cancel-edit">Cancel</button>' : ''}</form>`;

function tips() {
  const inc = sum('income', month()), exp = sum('expense', month()), top = byCat(month())[0], out = [];
  if (!inc && !exp) return ['Add this month’s income and expenses to get suggestions.'];
  if (exp > inc) out.push(`You spent ${money(exp - inc)} more than you earned this month. Pause non-essential buying.`);
  else out.push(`You are saving ${Math.round((inc - exp) / inc * 100)}% of this month’s income. Aim for at least 20%.`);
  if (top) out.push(`You can save about ${money(top[1] * .15)} by cutting ${top[0]} spending by 15%.`);
  if (db.saved < db.goal) out.push(`Put ${money((db.goal - db.saved) / 6)} a month aside to reach your emergency goal in 6 months.`);
  return out;
}
function alerts() {
  const exp = sum('expense', month()), inc = sum('income', month()), out = [];
  if (db.limit && exp > db.limit) out.push(`Budget crossed by ${money(exp - db.limit)}.`);
  else if (db.limit && exp >= db.limit * .8) out.push(`You have used ${Math.round(exp / db.limit * 100)}% of your monthly budget.`);
  if (inc && exp > inc) out.push('Expenses are higher than income this month.');
  list('expense', month()).filter(t => inc && t.amt > inc * .25).forEach(t => out.push(`Large expense: ${esc(t.note || t.cat)}, ${money(t.amt)}.`));
  return out;
}

const V = {
  dashboard() {
    const change = type => { const a = sum(type, month()), b = sum(type, month(1)); return b ? `<small>${a >= b ? '↑' : '↓'} ${Math.abs(Math.round((a - b) / b * 100))}% from last month</small>` : ''; };
    const stat = (icon, name, val, extra, cls = '') => `<div class="card stat ${cls}"><span>${icon}</span> ${name}<b>${money(val)}</b>${extra}</div>`;
    const months = [5,4,3,2,1,0].map(month), max = Math.max(1, ...months.flatMap(m => [sum('income', m), sum('expense', m)]));
    const cats = byCat(), total = sum('expense'); let at = 0;
    const slices = cats.map(c => `${c[2]} ${at}% ${at += c[1] / total * 100}%`).join();
    return `<div class="stats">${stat('👛','Total Income',sum('income'),change('income'))}${stat('🛒','Total Expenses',total,change('expense'),'pink')}${stat('⚖️','Available Balance',sum('income') - total,'')}${stat('🐷','Emergency Fund',db.saved,meter(db.saved / db.goal * 100))}</div>
<div class="glance">${card('Monthly budget', db.limit ? `<b>${money(sum('expense', month()))}</b> of ${money(db.limit)}${meter(sum('expense', month()) / db.limit * 100)}` : '<a href="#alerts">Set a budget</a>')}
${card('Saved this month', `<b>${money(sum('income', month()) - sum('expense', month()))}</b><br><small>income minus expenses</small>`)}
${card('Top spending this month', byCat(month())[0] ? `<b>${byCat(month())[0][0]}</b><br><small>${money(byCat(month())[0][1])}</small>` : '<small>No expenses yet</small>')}</div>
<div class="cols">${card('Monthly Overview', `<div class="bars">${months.map(m => `<div><div class="bars plot"><i style="height:${sum('income', m) / max * 100}%" title="Income"></i><i style="height:${sum('expense', m) / max * 100}%" title="Expense"></i></div><small>${new Date(m + '-02').toLocaleString('en', {month:'short'})}</small></div>`).join('')}</div><small><i class="dot" style="background:#5b21b6"></i>Income <i class="dot" style="background:#c4a7f7"></i>Expenses</small>`)}
${card('Expense Categories', total ? `<div class="pie" style="background:conic-gradient(${slices})"></div>${cats.map(c => `<div><i class="dot" style="background:${c[2]}"></i>${c[0]} ${Math.round(c[1] / total * 100)}%</div>`).join('')}` : '<p>No expenses yet.</p>')}
${card('🤖 AI Financial Assistant', `<p>💡 ${tips()[0]}</p><a class="btn" href="#voice">🎤 Speak to Assistant</a>`)}</div>
<div class="two">${card('Recent Transactions', rows(sorted().slice(0, 4), false, true) + '<a href="#reports">View all</a>')}
${card('⚡ Quick Actions', `<div class="quick">${[['income','👛','Add Income'],['expense','🛒','Add Expense'],['scan','🧾','Scan Bill'],['reports','📊','View Reports']].map(q => `<a href="#${q[0]}"><span>${q[1]}</span>${q[2]}</a>`).join('')}</div>`)}</div>`;
  },
  income: () => form('income', editTx('income')),
  expense: () => form('expense', editTx('expense')),
  family: () => familyForm() + card('Members <span class="count" title="Total family members">' + db.family.length + '</span>', db.family.map((f, i) => `<div class="row"><span>${esc(f.name)} <small>${esc(f.rel)}</small></span><span>Spent ${money(list('expense').filter(t => t.who === f.name).reduce((a, t) => a + t.amt, 0))} <button class="del" data-act="edit-member" data-id="${i}" aria-label="Edit">✏️</button> <button class="del" data-act="del-member" data-id="${i}" aria-label="Remove">🗑️</button></span></div>`).join('') || '<p>No members added.</p>'),
  reports: () => card('Spending by category', byCat().map(c => `<div>${c[0]}: ${money(c[1])}${meter(c[1] / sum('expense') * 100)}</div>`).join('') || '<p>No expenses yet.</p>') + card('All transactions', rows(sorted(), true) + '<button class="btn" data-act="csv">Download CSV</button>'),
  scan: () => card('Scan a bill', `<label>Take or choose a photo<input id="bill" type="file" accept="image/*"></label><p id="status" role="status">The amount is read from the photo. Check it before saving.</p>`) + `<div id="filled">${form('expense')}</div>`,
  voice: () => `<form class="card" data-f="tx"><h2>Voice-Based Expense Entry</h2><input type="hidden" name="type" value="expense"><input type="hidden" name="cat" value="Others"><input type="hidden" name="date" value="${today()}"><input type="hidden" name="who" value="">
<label>Choose your preferred language.<select id="lang"><option value="en-IN">English</option><option value="ta-IN">தமிழ்</option></select></label>
<button type="button" class="btn" data-act="listen">🎤 Start Speaking</button><p id="status" role="status">Waiting for voice input.</p>
<textarea id="said" rows="4" placeholder="Your spoken expense will appear here"></textarea>
<input name="amt" type="number" min="1" step="any" required placeholder="Expense amount" aria-label="Expense amount">
<input name="note" placeholder="Expense description" aria-label="Expense description">
<button class="btn">Save Voice Expense</button></form>` + card('How to speak / எப்படி பேசுவது', `<p>1. Choose தமிழ் or English.<br>2. Tap Speak and allow the microphone.<br>3. Say what it was for and the amount.<br>4. Check the form, then tap Save.</p><p><br><b>தமிழ்</b><br>“மளிகைக்கு 500 செலவு”<br>“பெட்ரோல் 300”<br>“சம்பளம் 25 ஆயிரம்”</p><p><br><b>English</b><br>“Spent 500 on groceries”<br>“Petrol 300”<br>“Received salary 25000”</p>`),
  emergency: () => card('Emergency Fund', `<b>${money(db.saved)}</b> of ${money(db.goal)}${meter(db.saved / db.goal * 100)}`) + `<form class="card" data-f="fund"><label>Amount<input name="amt" type="number" min="1" required></label><button class="btn" name="op" value="1">Add money</button><button class="btn" name="op" value="-1">Withdraw</button></form><form class="card" data-f="saved"><label>Set saved amount (₹)<input name="saved" type="number" min="0" step="any" required value="${db.saved}"></label><button class="btn">Update saved amount</button></form><form class="card" data-f="goal"><label>Goal<input name="goal" type="number" min="1" required value="${db.goal}"></label><button class="btn">Save goal</button></form>`,
  ai: () => card('Suggestions for you', tips().map(t => `<div class="row">💡 ${t}</div>`).join('')),
  predict() {
    const ms = [1,2,3].map(month).filter(m => db.tx.some(t => t.date.startsWith(m)));
    if (!ms.length) return card('Financial Prediction', '<p>Add at least one past month of transactions to see a forecast.</p>');
    const avg = type => ms.reduce((a, m) => a + sum(type, m), 0) / ms.length, i = avg('income'), e = avg('expense');
    return card('Next month forecast', `<p>Based on your last ${ms.length} month(s).</p><div class="row">Income<span class="in">${money(i)}</span></div><div class="row">Expenses<span class="out">${money(e)}</span></div><div class="row">Savings<b>${money(i - e)}</b></div><div class="row">Savings in 6 months<b>${money((i - e) * 6)}</b></div>`);
  },
  alerts: () => card('Expense Alerts', alerts().map(a => `<div class="row out">⚠️ ${a}</div>`).join('') || '<p>No alerts. You are on track.</p>') + `<form class="card" data-f="limit"><label>Monthly budget (₹)<input name="limit" type="number" min="0" value="${db.limit || ''}"></label><button class="btn">Save budget</button></form>`,
  help: () => card('How to use', '<p>Add income and expenses, scan bills or speak an entry. The dashboard updates by itself. Data stays on this device only.</p>') + card('Settings', '<button class="btn" data-act="demo">Load sample data</button><button class="btn" data-act="clear">Delete all data</button>')
};

function render() {
  const page = V[location.hash.slice(1)] ? location.hash.slice(1) : 'dashboard';
  if (!['income', 'expense'].includes(page)) editing = null;
  if (page !== 'family') editingMember = null;
  $('#login').hidden = !!db.user;
  $('#nav').innerHTML = Object.entries(PAGES).filter(([k]) => !['dashboard','reports','help'].includes(k)).map(([k, v]) => `<a href="#${k}" class="${k === page ? 'on' : ''}">${v}</a>`).join('');
  $('#title').textContent = page === 'dashboard' ? `Hello, ${db.user}! 👋` : PAGES[page];
  $('#view').innerHTML = (page === 'dashboard' ? '' : BACK) + V[page]();
  $('#badge').textContent = alerts().length || '';
  checkAlerts();
  document.body.classList.remove('open');
}
function toast(msg) { $('#toast').textContent = msg; setTimeout(() => $('#toast').textContent = '', 4000); }

async function hash(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
}
async function auth(form, mode) {
  const d = Object.fromEntries(new FormData(form)), id = d.uid.trim().toLowerCase(), users = read(USERS) || {};
  const found = Object.hasOwn(users, id) ? users[id] : null;
  if (!id) return toast('Enter a user ID');
  if (mode === 'register') {
    if (found) return toast('That ID is already registered');
    if (d.pass.length < 6) return toast('Use at least 6 characters for the password');
    if (!d.name.trim()) return toast('Enter your name');
    const salt = String(crypto.getRandomValues(new Uint32Array(1))[0]);
    const old = Object.keys(users).length ? null : read('nestora');
    users[id] = {salt, hash: await hash(salt + d.pass)};
    db = {...blank(), ...old, user: d.name.trim()};
    uid = id; save();
    localStorage.setItem(USERS, JSON.stringify(users));
  } else {
    if (!found || found.hash !== await hash(found.salt + d.pass)) return toast('Wrong ID or password');
    uid = id; db = {...blank(), ...read('nestora:' + id)};
  }
  localStorage.setItem(SESSION, JSON.stringify(uid));
  form.reset(); location.hash = 'dashboard'; render();
}

function fillFromSpeech() {
  const s = $('#said').value, m = s.replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*(thousand|lakh|ஆயிர|லட்ச)?/i);
  const amt = m ? m[1] * (/thousand|ஆயிர/i.test(m[2]) ? 1000 : /lakh|லட்ச/i.test(m[2]) ? 100000 : 1) : '';
  const type = /salary|received|income|earned|சம்பள|வருமான|வரவு|கிடைத்த/i.test(s) ? 'income' : 'expense';
  const keys = {Salary:/salary|சம்பள/i, Business:/business|வியாபார|தொழில்/i, Food:/food|grocer|restaurant|lunch|dinner|சாப்பா|உணவு|மளிகை|ஹோட்டல்/i, Shopping:/shop|cloth|துணி|ஷாப்பிங்/i, Bills:/bill|electric|rent|recharge|பில்|மின்சார|கரண்ட்|வாடகை|ரீசார்ஜ்/i, Travel:/travel|petrol|\bbus\b|\bauto\b|பயண|பெட்ரோல்|பஸ்|பேருந்து|ஆட்டோ/i, Health:/medic|doctor|hospital|மருந்து|மருத்துவ|டாக்டர்/i, Education:/school|fees|book|பள்ளி|கல்வி|புத்தக/i};
  const cat = CATS[type].find(c => keys[c]?.test(s)) || CATS[type].at(-1);
  const f = $('#said').form.elements;
  f.type.value = type; f.cat.value = cat; f.amt.value = amt; f.note.value = s;
  $('#status').textContent = `Detected: ${type}, ${cat}. Check, then save.`;
}
const BILL_CATS = {
  Food: /restaurant|hotel|cafe|bakery|biryani|meals|tiffin|swiggy|zomato|grocer|supermarket|mart|kirana|milk|vegetable|fruit|provision|sweets|dairy|juice/gi,
  Travel: /petrol|diesel|fuel|bunk|pump|ticket|\bbus\b|train|metro|\bcab\b|uber|\bola\b|toll|parking|irctc|flight/gi,
  Health: /pharma|medical|medicine|hospital|clinic|chemist|\blab\b|diagnostic|dental|apollo/gi,
  Bills: /electricity|tneb|tangedco|water\s*(bill|tax)|broadband|recharge|airtel|\bjio\b|vodafone|cylinder|consumer|meter|insurance|postpaid/gi,
  Education: /school|college|tuition|fees|books?\b|stationery|exam/gi,
  Shopping: /textile|cloth|garment|fashion|mall|electronics|jewel|footwear|shoe|amazon|flipkart|\bstore\b/gi
};

function parseBill(text) {
  const lines = text.replace(/[₹]|\b(rs|inr)\b\.?/gi, ' ').replace(/,/g, '').split('\n').map(l => l.trim()).filter(Boolean);
  const nums = l => (l.replace(/\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{4}-\d{2}-\d{2}/g, ' ').replace(/\d{1,2}:\d{2}(:\d{2})?/g, ' ').replace(/\d+(\.\d+)?\s*%/g, ' ').replace(/\d{6,}/g, ' ').match(/\d+(?:\.\d{1,2})?/g) || []).map(Number).filter(n => n > 0 && n < 100000);
  const lastNum = i => nums(lines[i]).pop() ?? (lines[i + 1] ? nums(lines[i + 1])[0] : undefined);
  const tier1 = /grand\s*total|net\s*(amt|amount|payable|total|pay)|amount\s*(payable|due|paid)|total\s*(amt|amount|payable|due)|bill\s*(amt|amount)|to\s*pay|payable|you\s*pay/i;
  const tier2 = /\btotal\b|\bamount\b|\bamt\b|balance|\bdue\b/i;
  const skip1 = /sub\s*-?\s*total|discount|saved|savings|change|tendered|round/i;
  const skip2 = /sub\s*-?\s*total|qty|quantity|items?|tax|gst|vat|discount|saved|savings|change|cash|tendered|received|round|mrp|points|rate|unit/i;
  const find = (re, skip) => lines.map((l, i) => re.test(l) && !skip.test(l) ? {n: lastNum(i), l} : null).filter(x => x && x.n);
  const h1 = find(tier1, skip1), h2 = find(tier2, skip2), plain = lines.filter(l => !skip2.test(l)).flatMap(nums);
  let amt = '', from = '';
  if (h1.length) ({n: amt, l: from} = h1.at(-1));
  else if (h2.length) ({n: amt, l: from} = h2.reduce((a, b) => b.n > a.n ? b : a));
  else if (plain.length) amt = Math.max(...plain);
  const others = [...new Set(lines.filter(l => !skip2.test(l)).flatMap(nums))].filter(n => n !== amt).sort((a, b) => b - a).slice(0, 6);

  const junk = /invoice|receipt|gst|tel\b|phone|\bph\b|date|cash|thank|welcome|www|\.com|consumer/i;
  const shop = lines.slice(0, 6).find(l => (l.match(/[A-Za-z]/g) || []).length >= 4 && !junk.test(l) && !/\d/.test(l));
  let cat = 'Others', best = 0;
  for (const [c, re] of Object.entries(BILL_CATS)) { const n = (text.match(re) || []).length; if (n > best) { best = n; cat = c; } }

  let date = '';
  const d = text.match(/\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4}|\d{2})\b/), iso = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (iso) date = iso[0];
  else if (d) { const y = d[3].length === 2 ? '20' + d[3] : d[3]; date = `${y}-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}`; }
  if (date && (isNaN(new Date(date)) || new Date(date) > new Date())) date = '';
  return {amt, from, others, cat, date, note: shop ? 'Bill: ' + shop.replace(/[^\w &.'-]/g, '').trim().slice(0, 40) : 'Scanned bill'};
}

const prepImage = file => new Promise(done => {
  const img = new Image(), url = URL.createObjectURL(file);
  img.onload = () => {
    const k = Math.min(3, Math.max(.5, 1800 / Math.max(img.width, img.height))), c = document.createElement('canvas');
    c.width = img.width * k; c.height = img.height * k;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height);
    const px = g.getImageData(0, 0, c.width, c.height), d = px.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.max(0, Math.min(255, ((d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114) - 128) * 1.4 + 128));
      d[i] = d[i + 1] = d[i + 2] = v;
    }
    g.putImageData(px, 0, 0); URL.revokeObjectURL(url);
    c.toBlob(b => done(b || file), 'image/png');
  };
  img.onerror = () => { URL.revokeObjectURL(url); done(file); };
  img.src = url;
});

async function scanBill(file) {
  const status = $('#status');
  if (!window.Tesseract) return status.textContent = 'The scanner needs internet. Type the amount below.';
  status.textContent = 'Reading bill…';
  const logger = m => { if (m.status === 'recognizing text') status.textContent = `Reading bill… ${Math.round(m.progress * 100)}%`; };
  try {
    let r = parseBill((await Tesseract.recognize(await prepImage(file), 'eng', {logger})).data.text);
    if (!r.amt) r = parseBill((await Tesseract.recognize(file, 'eng', {logger})).data.text);
    $('#filled').innerHTML = form('expense', {amt: r.amt, cat: r.cat, note: r.note, date: r.date}) +
      (r.others.length ? `<p>Not right? Tap the correct amount:</p><div class="chips">${r.others.map(n => `<button type="button" class="chip" data-act="pick" data-id="${n}">₹${n}</button>`).join('')}</div>` : '');
    status.textContent = r.amt ? `Detected ₹${r.amt}${r.from ? ' from “' + r.from.slice(0, 40) + '”' : ''} (${r.cat}). Check, then save.` : 'No amount found. Type it or tap one below.';
  } catch (e) { status.textContent = 'Could not read the bill. Type the amount below.'; }
}

/* ---------- alert sound + spoken user name ---------- */
let actx, ringTimer = null, speakTimer = null, ringing = false, ackSig = null;
const ackKey = () => 'nestora-ack:' + uid;
const plain = s => String(s).replace(/&#\d+;/g, '').replace(/₹/g, 'rupees ');
function audio() {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
  } catch (e) {}
  return actx;
}
function beep() {
  const c = audio();
  if (!c || c.state !== 'running') return;
  [880, 660, 880].forEach((f, i) => {
    const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + i * .22;
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(.35, t + .02);
    g.gain.exponentialRampToValueAtTime(.001, t + .2);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + .22);
  });
}
/* Female, clear voice. Browsers do not report gender, so the voice is chosen by name. */
const FEMALE = /female|zira|heera|neerja|swara|aria|jenny|sonia|libby|hazel|susan|samantha|veena|tessa|karen|moira|fiona|allison|\bava\b|serena|kalpana|google us english/i;
const MALE = /\bmale\b|david|\bmark\b|ravi|prabhat|rishi|george|\bguy\b|ryan|james|daniel|\balex\b|fred|thomas|oliver|aaron|arthur|gordon|\btom\b/i;
let voice = null;
function pickVoice() {
  if (!('speechSynthesis' in window)) return null;
  const score = v => (FEMALE.test(v.name) ? 10 : 0) - (MALE.test(v.name) ? 20 : 0)
    + (/natural|neural|online/i.test(v.name) ? 5 : 0)   // neural voices are the clearest
    + (/^en[-_]IN/i.test(v.lang) ? 3 : 0) + (/^en[-_](GB|US)/i.test(v.lang) ? 1 : 0);
  return speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang)).sort((a, b) => score(b) - score(a))[0] || null;
}
if ('speechSynthesis' in window) {
  voice = pickVoice();
  speechSynthesis.onvoiceschanged = () => { voice = pickVoice(); };  // voices load a moment after the page
}
function speak() {
  if (!('speechSynthesis' in window) || !ringing) return;
  const a = alerts(), n = a.length;
  const u = new SpeechSynthesisUtterance(`Hello ${db.user}. You have ${n} expense alert${n > 1 ? 's' : ''}. ${plain(a[0] || '')}`);
  voice = voice || pickVoice();
  if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = 'en-IN';
  u.rate = .9; u.volume = 1;
  u.pitch = voice && FEMALE.test(voice.name) ? 1 : 1.25;  // lift the pitch if only a male voice exists
  speechSynthesis.cancel(); speechSynthesis.speak(u);
}
function ringOnce() { beep(); clearTimeout(speakTimer); speakTimer = setTimeout(speak, 800); }
function startRing() {
  if (ringing) return;
  ringing = true; $('.bell').classList.add('ring');
  ringOnce(); ringTimer = setInterval(ringOnce, 8000);
}
function stopRing() {
  ringing = false; clearInterval(ringTimer); ringTimer = null; clearTimeout(speakTimer); speakTimer = null;
  if ('speechSynthesis' in window) { speechSynthesis.cancel(); setTimeout(() => speechSynthesis.cancel(), 150); }
  $('.bell').classList.remove('ring');
}
function checkAlerts() {
  const sig = db.user ? alerts().join('|') : '';
  let acked = ackSig;
  if (acked === null) { try { acked = sessionStorage.getItem(ackKey()) || ''; } catch (e) { acked = ''; } }
  if (!sig) { ackSig = null; stopRing(); try { sessionStorage.removeItem(ackKey()); } catch (e) {} }
  else if (sig !== acked) startRing();
}
// Browsers only allow sound after a tap/click, so unlock audio on the first one.
document.addEventListener('pointerdown', audio);

const actions = {
  bell: () => { ackSig = alerts().join('|'); stopRing(); try { sessionStorage.setItem(ackKey(), ackSig); } catch (e) {} },
  pick: v => { $('#filled input[name=amt]').value = v; },
  menu: () => document.body.classList.toggle('open'),
  logout: () => { stopRing(); ackSig = null; save(); uid = null; db = blank(); localStorage.removeItem(SESSION); location.hash = ''; render(); },
  'del-tx': id => { db.tx = db.tx.filter(t => t.id != id); save(); render(); },
  'del-member': i => { db.family.splice(i, 1); editingMember = null; save(); render(); },
  'edit-tx': id => { const t = db.tx.find(t => t.id == id); if (!t) return; editFrom = location.hash.slice(1) || 'dashboard'; editing = t.id; location.hash = t.type; render(); window.scrollTo(0, 0); },
  'edit-member': i => { editingMember = +i; render(); window.scrollTo(0, 0); },
  'cancel-edit': () => { const wasTx = editing !== null; editing = editingMember = null; if (wasTx) location.hash = editFrom; render(); },
  parse: fillFromSpeech,
  listen() {
    const R = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!R) return toast('Voice is not supported in this browser. Try Chrome or Edge.');
    const r = new R(); r.lang = $('#lang').value;
    const why = {'not-allowed':'Microphone is blocked. Allow it in the address bar.', 'audio-capture':'No microphone found.', 'no-speech':'No speech heard. Try again.', network:'Speech service unreachable. Check internet or try Chrome or Edge.', 'service-not-allowed':'This browser blocks speech recognition. Try Chrome or Edge.'};
    r.onresult = e => { $('#said').value = e.results[0][0].transcript; fillFromSpeech(); };
    r.onerror = e => { const msg = why[e.error] || 'Voice error: ' + e.error; toast(msg); if ($('#status')) $('#status').textContent = msg; };
    try { r.start(); toast('Listening…'); } catch (e) { toast('Could not start the microphone'); }
  },
  csv() {
    const csv = [['Date','Type','Category','Note','Member','Amount'], ...sorted().map(t => [t.date, t.type, t.cat, t.note, t.who, t.amt])].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join()).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], {type:'text/csv'})); a.download = 'nestora.csv'; a.click();
  },
  demo() {
    if (db.tx.length && !confirm('Replace your transactions with sample data?')) return;
    db.tx = [60000,65000,70000,62000,74000,75000].flatMap((inc, i) => [['income','Salary',inc], ['expense','Food',19400], ['expense','Shopping',14550], ['expense','Bills',7275], ['expense','Others',7275]].map(([type, cat, amt], j) => ({id:i * 10 + j, type, cat, amt, note:'', who:'', date:month(5 - i) + '-01'})));
    db.saved = 12000; save(); location.hash = 'dashboard'; toast('Sample data loaded');
  },
  clear() { if (confirm('Delete all data?')) { db = {...blank(), user:db.user}; save(); render(); } }
};

document.addEventListener('click', e => { const el = e.target.closest('[data-act]'); if (el) actions[el.dataset.act](el.dataset.id); });
document.addEventListener('change', e => { if (e.target.id === 'bill' && e.target.files[0]) scanBill(e.target.files[0]); });
document.addEventListener('input', e => { if (e.target.id === 'said') fillFromSpeech(); });
document.addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target, d = Object.fromEntries(new FormData(f));
  if (f.dataset.f === 'login') return auth(f, e.submitter?.value || 'login');
  switch (f.dataset.f) {
    case 'tx': {
      const t = d.id && db.tx.find(x => x.id == d.id);
      if (t) { Object.assign(t, d, {id: t.id, amt: +d.amt}); editing = null; location.hash = editFrom; }
      else { db.tx.push({...d, id: Date.now(), amt: +d.amt}); location.hash = 'dashboard'; }
      break;
    }
    case 'family': {
      const m = d.idx === undefined ? null : db.family[+d.idx];
      if (m) { db.tx.forEach(t => { if (t.who === m.name) t.who = d.name; }); m.name = d.name; m.rel = d.rel; editingMember = null; }
      else db.family.push(d);
      break;
    }
    case 'saved': db.saved = Math.max(0, +d.saved); break;
    case 'fund': db.saved = Math.max(0, db.saved + d.amt * e.submitter.value); break;
    case 'goal': db.goal = +d.goal; break;
    case 'limit': db.limit = +d.limit; break;
  }
  save(); f.reset(); render(); toast('Saved');
});
window.addEventListener('hashchange', render);

render();