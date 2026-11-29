/* Yaadkaro – voice-first active recall. Plain JS, no build step. */
const $ = s => document.querySelector(s);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 9);
const MIN = 60000, DAY = 86400000;
const BASE = { again: 30000, hard: MIN, good: 10 * MIN, easy: 3 * DAY };
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const UA = navigator.userAgent;
const IS_IOS = /iPad|iPhone|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const IS_CHROME_IOS = /CriOS/.test(UA);
// Speech recognition needs a secure context (https or localhost) and a browser that really supports it.
const VOICE_OK = !!SR && window.isSecureContext && !IS_CHROME_IOS;
function voiceProblem() {
  if (!window.isSecureContext) return 'Voice needs HTTPS or localhost. Open the https:// link (for example your Vercel link), not an http:// IP address.';
  if (IS_CHROME_IOS) return 'Chrome on iPhone cannot do speech input. Open this page in Safari (Siri must be on), or use Chrome on desktop or Android.';
  if (!SR) return 'This browser has no speech input. Use Chrome or Edge on desktop or Android, or Safari on iPhone.';
  return '';
}
const state = { decks: [], deck: null, session: null, rec: null };
const langCode = d => (d && d.lang === 'hi' ? 'hi-IN' : 'en-IN');

/* ---------- storage ---------- */
function save() { try { localStorage.setItem('yaadkaro.decks', JSON.stringify(state.decks)); } catch (e) {} }
function load() { try { return JSON.parse(localStorage.getItem('yaadkaro.decks')); } catch (e) { return null; } }
const toast = msg => { $('#status').textContent = msg; };
const show = id => document.querySelectorAll('.view').forEach(v => { v.hidden = v.id !== id; });
const newCard = (q, a, k) => ({ id: uid(), q, a, k: k || [], due: 0, interval: 0, last: '' });
const dueCount = d => d.cards.filter(c => c.due <= Date.now()).length;

/* ---------- CSV import / export ---------- */
function parseCsv(t) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      row.push(f); rows.push(row); row = []; f = '';
    } else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}

function rowsToDecks(text) {
  const rows = parseCsv(text);
  const head = (rows.shift() || []).map(h => h.trim().toLowerCase());
  const ix = n => head.indexOf(n);
  if (['deck', 'question', 'answer'].some(n => ix(n) < 0)) return null;
  const out = {}; let bad = 0, cards = 0;
  rows.forEach(r => {
    const get = n => (ix(n) < 0 ? '' : (r[ix(n)] || '').trim());
    if (!get('deck') || !get('question') || !get('answer')) { bad++; return; }
    const d = out[get('deck')] || (out[get('deck')] = {
      id: uid(), name: get('deck'), lang: get('language') === 'hi' ? 'hi' : 'en', cards: []
    });
    d.cards.push(newCard(get('question'), get('answer'), get('keywords').split(';').map(x => x.trim()).filter(Boolean)));
    cards++;
  });
  return { decks: Object.values(out), cards, bad };
}

function mergeDecks(list) {
  list.forEach(n => {
    const ex = state.decks.find(d => d.name === n.name);
    if (ex) ex.cards.push(...n.cards); else state.decks.push(n);
  });
  save();
}

const cell = v => (/[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
function exportDeck(d) {
  const rows = [['deck', 'language', 'question', 'answer', 'keywords'],
    ...d.cards.map(c => [d.name, d.lang, c.q, c.a, c.k.join(';')])];
  const blob = new Blob([rows.map(r => r.map(cell).join(',')).join('\n')], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = d.name.replace(/\W+/g, '_') + '.csv';
  a.click();
}

/* ---------- screens ---------- */
function renderHome() {
  $('#decks').innerHTML = state.decks.map(d => {
    const n = dueCount(d), cls = n >= 10 ? 'red' : n ? 'amber' : 'green';
    return `<li data-id="${d.id}"><div><b>${esc(d.name)}</b><small>${d.cards.length} cards</small></div>` +
      `<span class="badge ${cls}">${n ? n + ' due' : '✓ all done'}</span></li>`;
  }).join('') || '<p class="mut">No decks yet. Tap + to create one, or import a CSV.</p>';
  show('home');
}

function renderDeck() {
  const d = state.deck;
  $('#dName').textContent = d.name;
  const n = dueCount(d), mastered = d.cards.filter(c => c.interval >= DAY).length;
  $('#dStats').textContent = `${d.cards.length} cards · ${n} due · ${mastered} mastered`;
  $('#dMeter').style.width = d.cards.length ? (mastered / d.cards.length * 100) + '%' : '0';
  $('#dLang').value = d.lang;
  $('#start').disabled = !n;
  $('#start').textContent = n ? 'Start' : 'Nothing due right now';
  $('#cards').innerHTML = d.cards.map(c =>
    `<li><span>${esc(c.q)}</span><button class="link" data-del="${c.id}">Delete</button></li>`).join('');
  show('deck');
}

function addCard(q, a, k) {
  if (!q || !a) { toast('Add both a question and an answer.'); return false; }
  state.deck.cards.push(newCard(q.trim(), a.trim(), (k || '').split(';').map(x => x.trim()).filter(Boolean)));
  save(); renderDeck();
  return true;
}

/* ---------- speech ---------- */
function say(text, lang) {
  return new Promise(res => {
    if (!('speechSynthesis' in window)) return res();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang || 'en-IN';
    const t = setTimeout(res, text.length * 90 + 2500);
    u.onend = u.onerror = () => { clearTimeout(t); res(); };
    speechSynthesis.speak(u);
  });
}

function startRec(lang, ms) {
  return new Promise(res => {
    const r = new SR();
    state.rec = r;
    r.lang = lang; r.interimResults = true; r.maxAlternatives = 1;
    let text = '', conf = 0, error = '';
    const t = setTimeout(() => r.stop(), ms || 20000);
    r.onresult = e => {
      text = Array.from(e.results).map(x => x[0].transcript).join(' ');
      conf = e.results[e.results.length - 1][0].confidence || 0.8;
      $('#heard').textContent = text;
    };
    r.onerror = e => { error = e.error; };
    r.onend = () => { clearTimeout(t); state.rec = null; res({ text: text.trim(), conf, error }); };
    try { r.start(); } catch (e) { clearTimeout(t); res({ text: '', conf: 0, error: 'start' }); }
  });
}

function listen(lang, ms) {
  if (!VOICE_OK) return Promise.resolve({ text: '', conf: 0, unsupported: true });
  if (!IS_IOS) return startRec(lang, ms);
  // iOS Safari only lets recognition start from a tap, so wait for one.
  return new Promise(res => {
    const b = $('#tapSpeak');
    b.hidden = false;
    state.tap = res;
    b.onclick = () => { b.hidden = true; state.tap = null; res(startRec(lang, ms)); };
  });
}
function cancelTap() {
  $('#tapSpeak').hidden = true;
  if (state.tap) { const r = state.tap; state.tap = null; r({ text: '', conf: 0, error: 'aborted' }); }
}

function command(t) {
  const w = (t || '').toLowerCase().replace(/[^a-z\s]/g, '').trim();
  if (/^(repeat|say again|repeat question)$/.test(w)) return 'repeat';
  if (/^(skip|next)$/.test(w)) return 'skip';
  if (/^pause$/.test(w)) return 'pause';
  if (/^resume|continue$/.test(w)) return 'resume';
  if (/^(finish|stop|done)$/.test(w)) return 'finish';
  return '';
}
const isNo = t => /\bno\b|\bnope\b|nahi|नहीं/i.test(t || '');

/* ---------- study session ---------- */
function schedule(card, r) {
  const wasGood = card.last === 'good' || card.last === 'easy';
  let iv = BASE[r];
  if ((r === 'good' || r === 'easy') && wasGood) iv = Math.max(iv, card.interval * 2.5);
  card.interval = iv; card.last = r; card.due = Date.now() + iv;
  save();
}

async function getScore(card, text) {
  try {
    const r = await fetch('/api/score', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ question: card.q, answer: card.a, keywords: card.k, transcript: text })
    });
    if (!r.ok) throw new Error('bad');
    return (await r.json()).score;
  } catch (e) {
    return Score.localScore(card.a, card.k, text);
  }
}

const setMic = on => $('#micDot').classList.toggle('on', on);
const feedback = t => { $('#fb').textContent = t; };
const interrupted = s => s.stop || s.paused;

async function gate(s) {
  while (s.paused && !s.stop) {
    const h = IS_IOS ? { text: '' } : await listen('en-IN', 6000);   // voice "resume" / "finish" while paused
    const c = command(h.text);
    if (c === 'resume') resume(); else if (c === 'finish') finish();
    await sleep(300);
  }
}

// Ask one card. Returns { text } to score, { skip: true }, { score: 0 }, or { interrupted: true }.
async function askCard(s, card) {
  const lang = langCode(s.deck);
  $('#sQ').textContent = card.q; $('#heard').textContent = ''; feedback('');
  $('#sNum').textContent = `Card ${s.done + 1} of ${s.total}`;
  await say(`Question ${s.done + 1}. ${card.q}`, lang);
  let retries = 0, silent = 0;
  while (true) {
    if (interrupted(s)) return { interrupted: true };
    setMic(true); $('#heard').textContent = '';
    let h = await listen(lang, 20000);
    setMic(false);
    if (interrupted(s)) return { interrupted: true };
    if (h.unsupported) {
      h = { text: prompt(voiceProblem() + '\n\nType your answer instead:') || '', conf: 1 };
    }
    if (h.error === 'not-allowed' || h.error === 'service-not-allowed') {
      feedback('Microphone is blocked. Allow it in your browser settings, then tap Resume.');
      pause(); return { interrupted: true };
    }
    const cmd = command(h.text);
    if (cmd === 'repeat') { await say(card.q, lang); continue; }
    if (cmd === 'skip') return { skip: true };
    if (cmd === 'pause') { pause(); return { interrupted: true }; }
    if (cmd === 'finish') { finish(); return { interrupted: true }; }
    if (!h.text) {
      if (++silent >= 2) return { score: 0 };
      await say("Take your time. Say 'repeat' to hear the question again.", lang);
      continue;
    }
    if (h.conf < 0.6) {
      if (++retries > 2) return { score: 0 };
      await say("I couldn't hear that clearly. Please say it again.", lang);
      continue;
    }
    if (h.conf < 0.75) {
      await say(`I heard: ${h.text}. Is that right?`, lang);
      const yn = await listen('en-IN', 5000);
      if (isNo(yn.text)) continue;
    }
    return { text: h.text };
  }
}

async function runSession() {
  const deck = state.deck, now = Date.now();
  const queue = deck.cards.filter(c => c.due <= now).map(c => c.id);
  if (!queue.length) return;
  const s = state.session = { deck, queue, total: queue.length, done: 0, good: 0, paused: false, stop: false };
  $('#pause').textContent = 'Pause'; $('#sBar').style.width = '0';
  show('session');

  while (s.queue.length && !s.stop) {
    await gate(s);
    if (s.stop) break;
    const card = deck.cards.find(c => c.id === s.queue[0]);
    const lang = langCode(deck);
    const r = await askCard(s, card);
    if (s.stop) break;
    if (r.interrupted) continue;
    if (r.skip) { s.queue.shift(); s.done++; continue; }

    const score = r.text ? await getScore(card, r.text) : 0;
    let rating = Score.rate(score);
    feedback(`${score}% · ${rating.toUpperCase()}  ${IS_IOS ? '' : '  (say easy, good, hard or again to change)'}`);
    await say(`You got ${score} percent.`, 'en-IN');
    if (score < 70) await say('The answer is: ' + card.a, lang);
    if (!s.stop && !s.paused && !IS_IOS) {
      const o = await listen('en-IN', 3000);
      const ov = ['easy', 'good', 'hard', 'again'].find(w => (o.text || '').toLowerCase().includes(w));
      if (ov) rating = ov;
    }
    feedback(rating.toUpperCase());
    schedule(card, rating);
    s.queue.shift();
    if (rating === 'again') s.queue.splice(Math.min(2, s.queue.length), 0, card.id);
    else { s.done++; if (rating !== 'hard') s.good++; }
    $('#sBar').style.width = (s.done / s.total * 100) + '%';
    await sleep(1500);
  }
  if (!s.stop) finish();
}

function pause() {
  const s = state.session; if (!s || s.stop) return;
  s.paused = true; $('#pause').textContent = 'Resume';
  speechSynthesis.cancel(); if (state.rec) state.rec.abort(); setMic(false); cancelTap();
}
function resume() {
  const s = state.session; if (!s) return;
  s.paused = false; $('#pause').textContent = 'Pause';
}
function finish() {
  const s = state.session; if (!s || s.stop) return;
  s.stop = true; s.paused = false;
  speechSynthesis.cancel(); if (state.rec) state.rec.abort(); setMic(false); cancelTap();
  $('#sumText').textContent = `${s.done} cards reviewed, ${s.good} good or easy.`;
  $('#summary').showModal();
}

/* ---------- add cards by voice ---------- */
async function voiceField(label, lang) {
  for (let i = 0; i < 3; i++) {
    await say(label, lang);
    toast('Listening…');
    const h = await listen(lang, 12000);
    if (!h.text) continue;
    await say(`I heard: ${h.text}. Is that right?`, lang);
    const yn = await listen('en-IN', 5000);
    if (!isNo(yn.text)) return h.text;
  }
  return '';
}
async function addByVoice() {
  if (!VOICE_OK) return toast(voiceProblem());
  const lang = langCode(state.deck);
  const q = await voiceField('Say the question.', lang); if (!q) return toast('No question heard.');
  $('#fq').value = q;
  const a = await voiceField('Now say the answer.', lang); if (!a) return toast('No answer heard.');
  $('#fa').value = a;
  if (addCard(q, a, '')) { await say('Card saved.', lang); toast(''); }
}
async function dictate(btn) {
  if (!VOICE_OK) return toast(voiceProblem());
  toast('Listening…');
  const h = await listen(langCode(state.deck), 10000);
  if (h.text) $('#' + btn.dataset.for).value = h.text;
  toast(h.text ? '' : 'Nothing heard. Try again.');
}

/* ---------- wiring ---------- */
$('#decks').addEventListener('click', e => {
  const li = e.target.closest('li[data-id]'); if (!li) return;
  state.deck = state.decks.find(d => d.id === li.dataset.id); renderDeck();
});
$('#back').onclick = renderHome;
$('#start').onclick = () => {
  try { speechSynthesis.speak(new SpeechSynthesisUtterance('')); } catch (e) {}   // unlock speech on iOS
  runSession();
};
$('#pause').onclick = () => (state.session.paused ? resume() : pause());
$('#finish').onclick = finish;
$('#sumOk').onclick = () => { $('#summary').close(); renderDeck(); };
$('#newDeck').onclick = () => {
  const name = (prompt('Deck name') || '').trim(); if (!name) return;
  state.decks.push({ id: uid(), name, lang: 'en', cards: [] }); save();
  state.deck = state.decks[state.decks.length - 1]; renderDeck();
};
$('#addCard').onclick = () => {
  if (addCard($('#fq').value, $('#fa').value, $('#fk').value)) ['#fq', '#fa', '#fk'].forEach(i => { $(i).value = ''; });
};
$('#addVoice').onclick = addByVoice;
document.querySelectorAll('.mic').forEach(b => { b.onclick = () => dictate(b); });
$('#cards').addEventListener('click', e => {
  const id = e.target.dataset.del; if (!id) return;
  state.deck.cards = state.deck.cards.filter(c => c.id !== id); save(); renderDeck();
});
$('#dLang').onchange = e => { state.deck.lang = e.target.value; save(); };
$('#export').onclick = () => exportDeck(state.deck);
$('#import').onclick = () => $('#file').click();
$('#file').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const res = rowsToDecks(await f.text());
  if (!res || !res.cards) return alert('Could not read this file. The first row must be:\ndeck,language,question,answer,keywords');
  const msg = `${res.decks.length} deck${res.decks.length > 1 ? 's' : ''}, ${res.cards} cards found` +
    (res.bad ? `. ${res.bad} rows are missing a deck, question or answer and will be skipped` : '') + '. Import?';
  if (confirm(msg)) { mergeDecks(res.decks); renderHome(); }
};
$('#theme').onclick = () => {
  const h = document.documentElement;
  h.dataset.theme = h.dataset.theme === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem('yaadkaro.theme', h.dataset.theme); } catch (e) {}
};

/* ---------- boot ---------- */
(function boot() {
  try { document.documentElement.dataset.theme = localStorage.getItem('yaadkaro.theme') || 'dark'; } catch (e) {}
  const saved = load();
  if (saved && saved.length) state.decks = saved; else mergeDecks(rowsToDecks(window.SAMPLE_CSV).decks);
  renderHome();
  fetch('/api/status').then(r => r.json())
    .then(s => toast(VOICE_OK ? (s.ai ? 'AI scoring on' : 'AI key not set: using keyword scoring') : voiceProblem()))
    .catch(() => toast('Offline: using keyword scoring'));
})();
