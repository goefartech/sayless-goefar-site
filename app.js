import {catalog, archive} from './data.js';
import {suggestMetadata, tagScore, safeNomination} from './match.js';
import {GIFEncoder, quantize, applyPalette} from './gifenc.js';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e; };
const norm = s => String(s ?? '').toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const COLS = ['Church Culture', 'Black Comedy', 'Family Culture', 'Black Excellence', 'Musician Culture', 'Sports Culture', 'Everyday'];
const COVERS = ['praise-break', 'big-laugh', 'cookout', 'proud', 'keys', 'sports-disbelief', 'side-eye'];
const MOODS = ['Laughter', 'Surprise', 'Skepticism', 'Agreement', 'Celebration', 'Disbelief', 'Knowing', 'Pride'];
const PAGES = [['social', 'Social'], ['classics', 'Classics'], ['vault', 'CultureVault'], ['radar', 'Viral Radar'], ['gifs', 'GIFs'], ['memes', 'Memes'], ['videos', 'Videos'], ['cues', 'Culture Cues'], ['archive', 'Archive'], ['saved', 'Saved']];
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const S = {page: 'social', q: '', col: '', mood: '', shared: [], mine: [], saved: new Set(), watch: []};
let db, assets, downloads, uid, canUpload = false, ready = false, note = 'Connecting to your vault…';

let toastT;
function toast(t) { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(toastT); toastT = setTimeout(() => $('toast').hidden = true, 3500); }
const why = e => e?.code === 'quota_exceeded' ? 'Storage is full. Delete some uploads first.' : e?.message || 'That did not save. Try again.';

/* ---------- media model ---------- */
const uploads = () => [...S.mine, ...S.shared].sort((a, b) => (b.created || 0) - (a.created || 0));
const all = () => [...uploads(), ...catalog];
const fromDoc = priv => d => ({...d.data(), id: d.id, tags: d.data().tags || [], vault: true, priv, url: '/_blob/' + d.data().blob});
const kindFor = () => ({memes: 'meme', videos: 'video'}[S.page] || 'gif');
const kindOf = (a, k) => a.vault ? a.type : k;
const srcOf = (a, k) => a.vault ? a.url : a.media[k];
function media(a, k, big) {
  k = kindOf(a, k);
  if (k === 'video' && (big || a.vault)) return el('video', {src: srcOf(a, k), controls: !!big, loop: true, muted: true, playsInline: true, preload: 'metadata', poster: a.vault ? '' : a.media.poster});
  const src = !a.vault && (k === 'video' || (k === 'gif' && still && !big)) ? a.media.poster : srcOf(a, k);
  return el('img', {src, alt: a.description || a.title, loading: big ? 'eager' : 'lazy'});
}
function find(q, list) {
  const words = norm(q).split(' ').filter(Boolean); if (!words.length) return list;
  const phrase = words.join(' ');
  return list.map(a => {
    const title = norm(a.title), tags = a.tags.map(norm), text = [title, norm(a.collection), norm(a.emotion), norm(a.description), ...tags].join(' ');
    const hits = words.filter(w => text.includes(w)).length;
    return {a, s: (title.includes(phrase) ? 20 : 0) + (tags.includes(phrase) ? 15 : 0) + hits * 3 + (hits === words.length ? 10 : 0), ok: hits >= Math.ceil(words.length / 2)};
  }).filter(x => x.ok).sort((x, y) => y.s - x.s).map(x => x.a);
}

/* ---------- cards ---------- */
const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5 4.2 12.8a5 5 0 0 1 7.1-7.1l.7.7.7-.7a5 5 0 0 1 7.1 7.1z"/></svg>';
function heart(a) {
  const on = S.saved.has(a.id), b = el('button', {className: 'heart' + (on ? ' on' : ''), innerHTML: HEART});
  b.setAttribute('aria-label', (on ? 'Unsave ' : 'Save ') + a.title); b.setAttribute('aria-pressed', on);
  b.onclick = () => { toggleSave(a); b.replaceWith(heart(a)); if (S.page === 'saved') drawLib(); };
  return b;
}
function card(a, k) {
  const kind = kindOf(a, k), pic = el('button', {className: 'pic', onclick: () => open(a, k)}, media(a, k));
  pic.setAttribute('aria-label', 'Open ' + a.title);
  return el('article', {className: 'card' + (a.vault ? ' fit' : '')}, pic, el('span', {className: 'tag', textContent: {gif: 'GIF', meme: a.vault ? 'Image' : 'Meme', video: 'Video'}[kind]}), heart(a),
    el('div', {className: 'cap'}, el('h3', {textContent: a.title}), el('p', {textContent: a.collection + (a.vault ? a.priv ? ' · only you' : ' · shared' : '')})));
}
const empty = (title, text, label, go) => el('div', {className: 'empty'}, el('h3', {textContent: title}), el('p', {textContent: text}), label && el('button', {className: 'btn go', textContent: label, onclick: go}));

/* ---------- library ---------- */
function drawLib() {
  const home = S.page === 'social' && !S.q && !S.col;
  $('hero').hidden = $('strip').hidden = !home; $('vibeBox').hidden = !!S.q || !['social', 'gifs', 'memes', 'videos'].includes(S.page);
  $('vibes').replaceChildren(...COLS.map((c, i) => { const b = el('button', {className: S.col === c ? 'active' : '', onclick: () => { S.col = S.col === c ? '' : c; drawLib(); if (S.col) $('lib').scrollIntoView({behavior: still ? 'auto' : 'smooth'}); }}, el('img', {src: `media/${COVERS[i]}.jpg`, alt: ''}), el('strong', {textContent: c})); b.setAttribute('aria-pressed', S.col === c); return b; }));
  $('moods').replaceChildren(...['All', ...MOODS].map(m => el('button', {className: 'chip' + ((S.mood || 'All') === m ? ' active' : ''), textContent: m, onclick: () => { S.mood = m === 'All' ? '' : m; drawLib(); }})),
    S.col ? el('button', {className: 'chip active', textContent: S.col + ' ×', onclick: () => { S.col = ''; drawLib(); }}) : '');
  const k = kindFor(), want = {gifs: 'gif', memes: 'meme', videos: 'video'}[S.page];
  let list = all().filter(a => (!want || !a.vault || a.type === want) && (S.page !== 'classics' || a.collection === 'Classics') && (S.page !== 'saved' || S.saved.has(a.id)) && (!S.col || a.collection === S.col) && (!S.mood || a.emotion === S.mood));
  list = find(S.q, list);
  if ($('sort').value === 'az') list = [...list].sort((a, b) => a.title.localeCompare(b.title));
  if ($('sort').value === 'new') list = [...list].sort((a, b) => (b.created || 0) - (a.created || 0));
  $('libTitle').textContent = S.q ? `Results for “${S.q}”` : S.col || {classics: 'Culture Classics', gifs: 'GIFs', memes: 'Memes', videos: 'Videos', saved: 'Saved reactions'}[S.page] || 'The reaction library';
  $('libSub').textContent = S.page === 'classics' ? 'The internet reactions everybody knows, from your own uploads' : '';
  $('count').textContent = list.length + (list.length === 1 ? ' reaction' : ' reactions');
  $('grid').replaceChildren(...list.map(a => card(a, k)));
  if (!list.length) $('grid').append(
    S.page === 'classics' && !S.q && !S.mood ? empty('Your classics go here', 'Upload the stills and GIFs you already have and choose the Classics collection. They stay private unless you say otherwise.', 'Upload classics', () => { go('vault'); $('upCol').value = 'Classics'; }) :
    S.page === 'saved' && !S.q && !S.mood ? empty('Nothing saved yet', 'Tap the heart on any reaction to keep it here.', 'Browse reactions', () => go('social')) :
    empty('No reactions match', 'Try another phrase, or clear the filters.', 'Clear filters', () => { S.q = S.col = S.mood = $('q').value = ''; drawLib(); }));
}

/* ---------- detail ---------- */
async function save(blob, filename) {
  if (!downloads) return toast('Downloads are not available here. Press and hold the picture to save it.');
  try { await downloads.save({filename, data: blob}); toast('Saved to your device.'); }
  catch (e) { if (e?.code !== 'declined') toast(e?.message || 'Download did not work.'); }
}
const EXT = {'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'video/mp4': 'mp4'};
async function download(a, k) {
  try { const r = await fetch(srcOf(a, k)); if (!r.ok) throw Error('The file could not be loaded.'); const b = await r.blob(); const ext = a.vault ? EXT[a.mime] || 'jpg' : {gif: 'gif', meme: 'jpg', video: 'mp4'}[k]; await save(b, (norm(a.title).replace(/ /g, '-') || 'reaction') + '.' + ext); }
  catch (e) { toast(e.message); }
}
function show(m, ...info) { $('dMedia').replaceChildren(m); $('dInfo').replaceChildren(...info); if (!$('dlg').open) $('dlg').showModal(); }
const h2 = t => el('h2', {id: 'dTitle', textContent: t}), p = t => el('p', {className: 'muted', textContent: t});
const btn = (t, f, c = '') => el('button', {type: 'button', className: 'btn ' + c, textContent: t, onclick: f});
function open(a, k) {
  const kind = kindOf(a, k), sv = btn(S.saved.has(a.id) ? 'Saved' : 'Save', () => { toggleSave(a); sv.textContent = S.saved.has(a.id) ? 'Saved' : 'Save'; sv.classList.toggle('on', S.saved.has(a.id)); }, S.saved.has(a.id) ? 'on' : '');
  show(media(a, k, true), h2(a.title), p(a.collection + ' · ' + a.emotion), a.description ? p(a.description) : null,
    ...[a.vault ? null : el('div', {className: 'row'}, ...[['gif', 'GIF'], ['meme', 'Meme'], ['video', 'Video']].map(([x, t]) => btn(t, () => open(a, x), x === kind ? 'on' : '')))].filter(Boolean),
    el('div', {className: 'row'}, btn('Download', () => download(a, kind), 'go'), sv, btn('Copy caption', async () => { try { await navigator.clipboard.writeText(a.title); toast('Caption copied.'); } catch { toast('Copying is blocked here.'); } })),
    el('div', {className: 'chips'}, ...a.tags.slice(0, 7).map(t => el('button', {className: 'chip', textContent: t, onclick: () => { $('dlg').close(); search(t); }}))),
    a.vault && canUpload ? editor(a) : '');
}
const options = (list, v) => list.map(c => el('option', {value: c, textContent: c, selected: c === v}));
function editor(a) {
  const f = (t, n) => el('label', {className: 'f'}, t, n);
  const t = el('input', {value: a.title, maxLength: 120}), c = el('select', {}, ...options([...COLS, 'Classics'], a.collection)), m = el('select', {}, ...options([...MOODS, 'Other'], a.emotion)), g = el('input', {value: a.tags.join(', '), maxLength: 500}), pr = el('input', {type: 'checkbox', checked: a.priv, disabled: !uid});
  let armed = false;
  const del = btn('Delete', async () => {
    if (!armed) { armed = true; del.textContent = 'Tap again to delete for good'; return; }
    del.disabled = true;
    try { await db.doc(path(a.priv) + '/' + a.id).delete(); $('dlg').close(); toast('Deleted.'); try { await assets.delete(a.blob); } catch { toast('Removed from the vault, but its file could not be deleted.'); } } catch (e) { del.disabled = false; toast(why(e)); }
  });
  const sv = btn('Save changes', async () => {
    sv.disabled = true;
    const {id, vault, priv, url, ...old} = a, body = {...old, title: t.value.trim() || a.title, collection: c.value, emotion: m.value, tags: splitTags(g.value)};
    try { await db.doc(path(pr.checked) + '/' + id).set(body); if (pr.checked !== priv) await db.doc(path(priv) + '/' + id).delete(); $('dlg').close(); toast('Changes saved.'); } catch (e) { toast(why(e)); } finally { sv.disabled = false; }
  }, 'go');
  return el('details', {}, el('summary', {textContent: 'Edit details', style: 'cursor:pointer;min-height:44px;font-weight:700'}), el('div', {style: 'display:grid;gap:12px'}, f('Title', t), f('Collection', c), f('Feeling', m), f('Search words', g), el('label', {className: 'check'}, pr, 'Private to me'), el('div', {className: 'row'}, sv, del)));
}
const splitTags = s => [...new Set(s.split(',').map(x => x.trim()).filter(Boolean))].slice(0, 25);
$('close').onclick = () => $('dlg').close();
$('dlg').onclick = e => { if (e.target === $('dlg')) $('dlg').close(); };
$('dlg').onclose = () => { $('dMedia').replaceChildren(); draw(); };

/* ---------- vault ---------- */
const path = priv => priv ? `data/users/${uid}/lists/vault` : 'vault';
const TYPES = {'image/jpeg': 'meme', 'image/png': 'meme', 'image/webp': 'meme', 'image/gif': 'gif', 'video/mp4': 'video'};
async function store(blob, meta, priv) {
  const up = await assets.upload(blob);
  try { await db.collection(path(priv && !!uid)).add({...meta, type: TYPES[blob.type], mime: blob.type, blob: up.id, created: Date.now()}); }
  catch (e) { assets.delete(up.id).catch(() => {}); throw e; }
}
let picked = [];
const pick = fs => { picked = [...fs]; $('upLog').textContent = picked.length ? picked.length + (picked.length === 1 ? ' file ready' : ' files ready') : ''; };
$('files').onchange = e => pick(e.target.files);
$('drop').ondragover = e => { e.preventDefault(); $('drop').classList.add('over'); };
$('drop').ondragleave = () => $('drop').classList.remove('over');
$('drop').ondrop = e => { e.preventDefault(); $('drop').classList.remove('over'); pick(e.dataTransfer.files); };
$('upForm').onsubmit = async e => {
  e.preventDefault(); if (!picked.length) return toast('Choose at least one file.');
  if (!canUpload) return toast(note);
  const list = picked, bad = []; let ok = 0; $('upBtn').disabled = true;
  for (const f of list) {
    $('upLog').textContent = `Adding ${ok + bad.length + 1} of ${list.length}: ${f.name}`;
    try {
      if (!TYPES[f.type]) throw Error('not a supported type'); if (f.size > 30 * 1024 * 1024) throw Error('over 30 MB');
      const m = suggestMetadata(f.name, $('upCol').value);
      await store(f, {title: m.title, collection: m.collection, emotion: m.emotion, tags: [...new Set([...splitTags($('upTags').value), ...m.tags.filter(t => t !== 'needs tags')])].slice(0, 25), description: ''}, $('upPrivate').checked); ok++;
    } catch (x) { bad.push([f, `${f.name}: ${x.code ? why(x) : x.message}`]); }
  }
  picked = bad.map(b => b[0]); $('files').value = ''; $('upBtn').disabled = false;
  $('upLog').replaceChildren(el('div', {textContent: `${ok} added.` + (ok ? ' Open one to fix its title or search words.' : '')}), ...bad.map(b => el('div', {textContent: b[1]})));
};
function drawVault() {
  $('offline').hidden = canUpload; $('offline').textContent = note;
  $('upBtn').disabled = !canUpload;
  const u = uploads(); $('vaultInfo').textContent = u.length ? u.length + (u.length === 1 ? ' upload' : ' uploads') : '';
  $('vaultGrid').replaceChildren(...u.map(a => card(a)));
  if (!u.length) $('vaultGrid').append(empty(ready ? 'Your vault is empty' : 'Loading', ready ? 'Upload a folder of reactions, or make your first meme above.' : note));
}

/* ---------- studio ---------- */
let made = null, madeUrl = '', srcUrl = '';
function caption(ctx, w, h, text) {
  if (!text) return;
  let size = Math.round(w / 11), lines;
  do { ctx.font = `900 ${size}px Inter, Arial, sans-serif`; lines = ['']; for (const word of text.toUpperCase().split(/\s+/)) { const t = (lines.at(-1) + ' ' + word).trim(); if (lines.at(-1) && ctx.measureText(t).width > w * .92) lines.push(word); else lines[lines.length - 1] = t; } } while ((lines.length > 3 || lines.some(l => ctx.measureText(l).width > w * .94)) && --size > 9);
  Object.assign(ctx, {textAlign: 'center', textBaseline: 'alphabetic', lineJoin: 'round', lineWidth: size / 5, strokeStyle: '#000', fillStyle: '#fff'});
  lines.forEach((l, i) => { const y = h - size * .5 - (lines.length - 1 - i) * size * 1.12; ctx.strokeText(l, w / 2, y); ctx.fillText(l, w / 2, y); });
}
const wait = (t, ok, ms = 10000) => new Promise((res, rej) => { const end = f => () => { clearTimeout(c); t.removeEventListener(ok, y); t.removeEventListener('error', n); f(); }, y = end(res), n = end(() => rej(Error('This device cannot open that file.'))), c = setTimeout(n, ms); t.addEventListener(ok, y); t.addEventListener('error', n); });
$('stFile').onchange = () => {
  const f = $('stFile').files[0]; if (!f) return; made = null; $('stSave').hidden = $('stDown').hidden = true; $('stMsg').textContent = '';
  URL.revokeObjectURL(srcUrl); srcUrl = URL.createObjectURL(f); const v = f.type.startsWith('video/');
  $('stName').textContent = f.name; $('stTimes').hidden = !v; $('stage').replaceChildren(v ? el('video', {src: srcUrl, controls: true, muted: true, playsInline: true}) : el('img', {src: srcUrl, alt: 'Your photo'}));
};
$('studio').onsubmit = async e => {
  e.preventDefault(); const f = $('stFile').files[0]; if (!f) return toast('Choose a photo or video first.');
  const text = $('stCap').value.trim(), c = document.createElement('canvas'), x = c.getContext('2d', {willReadFrequently: true}); $('stMake').disabled = true;
  try {
    await document.fonts.load('900 40px Inter').catch(() => {});
    if (f.type.startsWith('image/')) {
      const im = el('img'), loaded = wait(im, 'load'); im.src = srcUrl; await loaded; const r = Math.min(1, 1200 / Math.max(im.naturalWidth, im.naturalHeight));
      c.width = Math.round(im.naturalWidth * r); c.height = Math.round(im.naturalHeight * r); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); caption(x, c.width, c.height, text);
      made = await new Promise(r => c.toBlob(r, 'image/jpeg', .9));
    } else {
      const v = el('video', {muted: true, playsInline: true, preload: 'auto'}), loaded = wait(v, 'loadeddata', 20000); v.src = srcUrl; v.load(); await loaded;
      const start = Math.max(0, +$('stStart').value || 0), dur = Number.isFinite(v.duration) ? v.duration : 1e9; if (start >= dur) throw Error('The start time is past the end of the video.');
      const len = Math.min(4, Math.max(.5, +$('stLen').value || 2), dur - start), n = Math.max(2, Math.round(len * 10)), r = Math.min(1, 360 / Math.max(v.videoWidth, v.videoHeight));
      c.width = Math.round(v.videoWidth * r); c.height = Math.round(v.videoHeight * r); const g = GIFEncoder();
      for (let i = 0; i < n; i++) {
        $('stMsg').textContent = `Making frame ${i + 1} of ${n}`; const at = start + i * len / n;
        if (Math.abs(v.currentTime - at) > .001) { const s = wait(v, 'seeked'); v.currentTime = at; await s; }
        x.drawImage(v, 0, 0, c.width, c.height); caption(x, c.width, c.height, text);
        const {data} = x.getImageData(0, 0, c.width, c.height), pal = quantize(data, 256); g.writeFrame(applyPalette(data, pal), c.width, c.height, {palette: pal, delay: Math.round(len * 1000 / n)});
        await new Promise(r => setTimeout(r));
      }
      g.finish(); made = new Blob([g.bytes()], {type: 'image/gif'});
    }
    URL.revokeObjectURL(madeUrl); madeUrl = URL.createObjectURL(made); $('stage').replaceChildren(el('img', {src: madeUrl, alt: text || 'Your creation'}));
    $('stMsg').textContent = `Ready, ${Math.max(1, Math.round(made.size / 1024))} KB`; $('stSave').hidden = !canUpload; $('stDown').hidden = !downloads;
  } catch (x) { $('stMsg').textContent = x.message; } finally { $('stMake').disabled = false; }
};
$('stSave').onclick = async () => {
  $('stSave').disabled = true; const t = $('stCap').value.trim() || 'Untitled reaction', m = suggestMetadata(t);
  try { await store(made, {title: t, collection: m.collection, emotion: m.emotion, tags: m.tags.filter(t => t !== 'needs tags'), description: ''}, true); $('stSave').hidden = true; toast('Saved to your vault, private to you.'); } catch (e) { toast(why(e)); } finally { $('stSave').disabled = false; }
};
$('stDown').onclick = () => save(made, 'sayless-' + (made.type === 'image/gif' ? 'reaction.gif' : 'meme.jpg'));

/* ---------- cues, radar, archive ---------- */
function runCue(text) {
  if (text) { $('cue').value = text; $('cueCtx').value = ''; $('cueCol').value = ''; }
  const t = $('cue').value.trim(); if (!t) return toast('Type a line or a situation first.');
  const hits = all().map(a => ({a, s: tagScore(a, t, $('cueCtx').value, $('cueCol').value)})).filter(x => x.s > 0).sort((x, y) => y.s - x.s).slice(0, 5);
  $('cueOut').replaceChildren(...hits.map(({a}, i) => { const b = el('button', {onclick: () => open(a, 'gif')}, media(a, 'gif')); b.setAttribute('aria-label', 'Open ' + a.title); return el('div', {className: 'match'}, b, el('div', {}, el('h3', {textContent: a.title}), el('p', {textContent: (i ? '' : 'Top match · ') + a.collection + ' · ' + a.emotion}), btn('Open', () => open(a, 'gif')))); }));
  if (!hits.length) $('cueOut').append(empty('No match for that one', 'Try naming the feeling, like “shocked” or “proud”, or choose all collections.'));
}
$('cueForm').onsubmit = e => { e.preventDefault(); runCue(); };
const chip = t => el('button', {type: 'button', className: 'chip', textContent: t, onclick: () => { go('cues'); runCue(t); }});
$('cueEx').append(...["The math ain't mathing", "Won't He do it!", 'Wait a minute, what?', 'We finally made it'].map(chip));
$('starters').append(...["When the pastor says he's closing for the third time", 'Not another key change', 'When auntie already knew', 'We finally made it'].map(chip));
$('srcs').append(...[['TikTok Creative Center', 'Trending hashtags', 'https://ads.tiktok.com/creative/creativeCenter/trends/hashtag?region=US'], ['YouTube', 'Creators and Shorts', 'https://www.youtube.com/'], ['Instagram Explore', 'Reels and moments', 'https://www.instagram.com/explore/'], ['GIPHY Trending', 'What people are sending', 'https://giphy.com/trending-gifs'], ['ESSENCE', 'Black entertainment news', 'https://www.essence.com/entertainment-2/'], ['Gospel Music Association', 'Gospel and faith music news', 'https://gospelmusic.org/news']].map(([t, s, href]) => el('a', {href, target: '_blank', rel: 'noopener'}, t, el('small', {textContent: s}))));
const watchPath = () => `data/users/${uid}/lists/watch`;
$('watchForm').onsubmit = async e => {
  e.preventDefault(); if (!db || !uid) return toast(note);
  const raw = $('wUrl').value.trim(), url = raw ? safeNomination(raw) : ''; if (raw && !url) return toast('Use a full https:// link.');
  try { await db.collection(watchPath()).add({title: $('wTitle').value.trim(), url, notes: $('wNote').value.trim(), at: Date.now()}); e.target.reset(); } catch (x) { toast(why(x)); }
};
function drawWatch() {
  $('watch').replaceChildren(...S.watch.map(w => el('div', {className: 'item'}, el('h3', {textContent: w.title, style: 'color:var(--ink)'}), el('span', {textContent: [new Date(w.at).toLocaleDateString(), w.notes].filter(Boolean).join(' · ')}),
    el('div', {className: 'row'}, btn('Find reaction', () => { go('cues'); runCue(w.title); }, 'go'), safeNomination(w.url) ? el('a', {className: 'btn', href: safeNomination(w.url), target: '_blank', rel: 'noopener', textContent: 'Source'}) : null, btn('Remove', () => db.doc(watchPath() + '/' + w.id).delete().catch(x => toast(why(x))))))));
  if (!S.watch.length) $('watch').textContent = 'No moments tracked yet.';
}
const rights = a => a.copyright_status === 'public-domain' ? 'Public domain' : 'No known restrictions';
function drawArchive() {
  const list = find(S.q, archive.map(a => ({...a, emotion: a.creator, description: a.source_title, tags: [a.year]}))).filter(a => !$('archCol').value || a.collection === $('archCol').value);
  $('archInfo').textContent = list.length + (list.length === 1 ? ' photograph' : ' photographs') + (S.q ? ` for “${S.q}”` : '');
  $('archGrid').replaceChildren(...list.map(a => { const b = el('button', {className: 'pic', onclick: () => show(el('img', {src: a.preview, alt: a.title}), h2(a.title), p(a.source_title), p('Copyright: ' + rights(a) + ', checked ' + a.checked_at), p(a.source_advisory), p(a.other_rights), p('Credit: ' + a.source_credit), el('a', {className: 'btn go', href: a.source_url, target: '_blank', rel: 'noopener', textContent: 'View official record'}))}, el('img', {src: a.preview, alt: a.title, loading: 'lazy'})); return el('article', {className: 'card'}, b, el('div', {className: 'cap'}, el('h3', {textContent: a.title}), el('p', {textContent: a.year + ' · ' + rights(a)}))); }));
  if (!list.length) $('archGrid').append(empty('No photographs match', 'Try a name, a year or “church”.'));
}
$('archCol').onchange = drawArchive;

/* ---------- navigation ---------- */
const VIEW = {vault: 'vault', cues: 'cues', radar: 'radar', archive: 'archive'};
function draw() { const v = VIEW[S.page]; if (!v) drawLib(); if (v === 'vault') drawVault(); if (v === 'radar') drawWatch(); if (v === 'archive') drawArchive(); }
function show1(page) {
  if (!PAGES.some(x => x[0] === page)) page = 'social';
  Object.assign(S, {page, col: '', mood: '', q: ''}); $('q').value = '';
  const view = VIEW[page] || 'library'; for (const v of ['library', 'vault', 'cues', 'radar', 'archive']) $('p-' + v).hidden = v !== view;
  for (const b of $('nav').children) { const on = b.dataset.go === page; b.classList.toggle('active', on); if (on) { b.setAttribute('aria-current', 'page'); $('nav').scrollTo({left: b.offsetLeft - $('nav').clientWidth / 2 + b.offsetWidth / 2 - $('nav').offsetLeft}); } else b.removeAttribute('aria-current'); }
  draw(); scrollTo(0, 0);
}
function go(page) { if (location.hash.slice(1) !== page) history.pushState(null, '', '#' + page); show1(page); }
function search(q) { if ((VIEW[S.page] && S.page !== 'archive') || ['saved', 'classics'].includes(S.page)) go('social'); S.q = $('q').value = q; S.col = S.mood = ''; draw(); scrollTo(0, 0); }
$('nav').append(...PAGES.map(([k, t]) => { const b = el('button', {textContent: t}); b.dataset.go = k; return b; }));
document.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); });
$('search').onsubmit = e => { e.preventDefault(); search($('q').value.trim()); $('q').blur(); };
$('q').addEventListener('input', () => { if (!$('q').value && S.q) search(''); });
$('heroChurch').onclick = () => { S.col = 'Church Culture'; drawLib(); scrollTo(0, 0); };
$('sort').onchange = drawLib;
addEventListener('hashchange', () => { if (location.hash.slice(1) !== S.page) show1(location.hash.slice(1)); });
addEventListener('popstate', () => { if ((location.hash.slice(1) || 'social') !== S.page) show1(location.hash.slice(1)); });
$('upCol').append(el('option', {value: '', textContent: 'Guess from the file name'}), ...options([...COLS, 'Classics']));
$('cueCol').append(el('option', {value: '', textContent: 'All collections'}), ...options([...COLS, 'Classics']));

/* ---------- saved data: hearts, uploads, watchlist ---------- */
const saveDoc = id => db.doc(`data/users/${uid}/lists/saved/${id}`);
function toggleSave(a) {
  const on = !S.saved.has(a.id); on ? S.saved.add(a.id) : S.saved.delete(a.id);
  if (!db || !uid) return toast(on ? 'Saved for this visit only.' : 'Removed.');
  (on ? saveDoc(a.id).set({at: Date.now()}) : saveDoc(a.id).delete()).catch(e => { on ? S.saved.delete(a.id) : S.saved.add(a.id); draw(); toast(why(e)); });
}
show1(location.hash.slice(1));
{
  const use = async n => { try { return await window.claude?.use(n) ?? null; } catch { return null; } };
  use('downloads').then(d => { downloads = d; if (made) $('stDown').hidden = !d; });
  const [d, a, u] = await Promise.all(['db', 'assets', 'user'].map(use));
  db = d; assets = a; uid = await u?.id?.() ?? null; canUpload = !!(db && assets);
  if (!uid) { $('upPrivate').checked = false; $('upPrivate').disabled = true; }
  note = canUpload ? 'Loading your vault…' : db ? 'Only the owner and editors of this page can upload. You can still search, save and download.' : 'Uploads and saved lists need you to be signed in to Claude.';
  if (!db) { ready = true; draw(); } else {
    const refresh = () => { if (!$('dlg').open) draw(); };
    const late = setTimeout(() => { if (!ready) { note = 'Your vault is taking a while to answer. It will appear here when it does.'; refresh(); } }, 10000);
    const listen = (path, set) => db.collection(path).onSnapshot(s => { set(s.docs); if (!s.metadata.fromCache) { ready = true; clearTimeout(late); } refresh(); }, e => { ready = true; clearTimeout(late); toast('Saved items could not load. Reopen the page to try again.'); refresh(); });
    listen('vault', x => S.shared = x.map(fromDoc(false)));
    if (uid) {
      listen(path(true), x => S.mine = x.map(fromDoc(true)));
      listen(`data/users/${uid}/lists/saved`, x => S.saved = new Set(x.map(i => i.id)));
      listen(watchPath(), x => S.watch = x.map(i => ({...i.data(), id: i.id})).sort((a, b) => b.at - a.at));
    }
    refresh();
  }
}
