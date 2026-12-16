/**
 * Family Planner: groceries.
 * Version: dev  (tv\Push-Script.ps1 replaces this with the date, time and git commit when it uploads)
 * Shows your Microsoft To Do grocery list on the TV, reads fridge photos with Claude,
 * suggests Paprika recipes that use what you have, and adds what's missing to the list.
 *
 * Add this as a second file in the same Apps Script project as Code.gs (+ next to Files > Script).
 * Your passwords and keys go in Project Settings > Script properties, never in this file:
 *
 *   MS_CLIENT_ID       Application (client) ID of your Azure app registration
 *   MS_CLIENT_SECRET   Client secret "Value" from that app registration
 *   TODO_LIST          Name of the To Do list to use (default: Groceries)
 *   PAPRIKA_EMAIL      Your Paprika cloud sync email
 *   PAPRIKA_PASSWORD   Your Paprika cloud sync password
 *   ANTHROPIC_API_KEY  API key from console.anthropic.com
 *   STAPLES            Optional. Things you always have, comma separated (salt, pepper, oil...)
 *   CLAUDE_MODEL       Optional. Default claude-opus-5-5. claude-haiku-5-5 is much cheaper.
 *
 * Then run, from the editor: connectMicrosoft (open the link it logs), syncRecipes, installRecipeSync.
 * Full steps: README.md, "Groceries".
 */
const MS_SCOPE = 'offline_access Tasks.ReadWrite';
const RECIPE_FILE = 'family-planner-recipes.json';
const PAPRIKA = 'https://www.paprikaapp.com/api/';
const DEFAULT_STAPLES = 'salt, pepper, cooking oil, olive oil, butter, flour, sugar, brown sugar, baking soda, baking powder, ' +
  'vinegar, soy sauce, garlic powder, onion powder, dried herbs, spices, ketchup, mustard, mayonnaise, rice, pasta, water';

function prop_(k, d) { return PropertiesService.getScriptProperties().getProperty(k) || d || ''; }
function setProp_(k, v) { PropertiesService.getScriptProperties().setProperty(k, v); }
function qs_(o) { return Object.keys(o).map(k => encodeURIComponent(k) + '=' + encodeURIComponent(o[k])).join('&'); }

/* ---------- web app actions (called from Code.gs doGet / doPost) ---------- */
function groceryGet_(a, p) {
  try {
    if (a === 'g_list') return grocList_();
    if (a === 'g_status') return grocStatus_();
    if (a === 'g_recipes') return recipeList_();
    if (a === 'g_stock') return { items: stock_() };
    if (a === 'g_recipe') return recipeOne_(p.id);
    return { error: 'unknown action' };
  } catch (err) { return { error: String(err.message || err) }; }
}

function groceryPost_(b) {
  try {
    if (b.a === 'g_add') return grocAdd_(b.items || []);
    if (b.a === 'g_done') return grocDone_(b.id);
    if (b.a === 'g_photo') return fridgePhoto_(b.images || []);
    if (b.a === 'g_suggest') return suggest_(b.have || [], b.wish || '', b.skip || []);
    if (b.a === 'g_stock_set') { setProp_('STOCK_LIST', JSON.stringify((b.items || []).map(String).filter(String).slice(0, 80))); return { ok: true, items: stock_() }; }
    if (b.a === 'g_restock') return restock_(b.images || [], b.stock || stock_(), b.meals || []);
    if (b.a === 'g_sync') { const left = syncRecipes(); return Object.assign({ ok: true, left: left }, recipeList_()); }
    return { error: 'unknown action' };
  } catch (err) { return { error: String(err.message || err) }; }
}

function grocStatus_() {
  const r = recipesLoad_();
  return {
    version: typeof SCRIPT_VERSION === 'string' ? SCRIPT_VERSION : '',
    microsoft: !!prop_('MS_REFRESH'), list: prop_('TODO_LIST', 'Groceries'),
    paprika: !!prop_('PAPRIKA_EMAIL'), recipes: Object.keys(r.recipes).length, synced: r.synced || '',
    claude: !!prop_('ANTHROPIC_API_KEY'), staples: staples_()
  };
}

/* Things the family always wants in the house (edited on the phone page). */
const DEFAULT_STOCK = ['eggs', 'milk', 'butter', 'bread', 'cheddar cheese', 'yogurt', 'orange juice', 'apples', 'bananas', 'carrots', 'lettuce', 'coffee'];
function stock_() { try { const j = JSON.parse(prop_('STOCK_LIST')); if (Array.isArray(j)) return j; } catch (e) {} return DEFAULT_STOCK.slice(); }

function staples_() { return prop_('STAPLES', DEFAULT_STAPLES).split(',').map(s => s.trim()).filter(String); }

/* ---------- Microsoft To Do ---------- */
function msRedirect_() { return 'https://script.google.com/macros/d/' + ScriptApp.getScriptId() + '/usercallback'; }

/** Run from the editor. Open the link it logs, sign in with the Microsoft account that has the grocery list, and Accept. */
function connectMicrosoft() {
  Logger.log('Redirect URI for your Azure app (Web platform):\n' + msRedirect_());
  if (!prop_('MS_CLIENT_ID') || !prop_('MS_CLIENT_SECRET')) { Logger.log('Next: add MS_CLIENT_ID and MS_CLIENT_SECRET in Project Settings > Script properties, then run connectMicrosoft again.'); return ''; }
  const state = ScriptApp.newStateToken().withMethod('msCallback').withTimeout(900).createToken();
  const url = 'https://login.microsoftonline.com/' + prop_('MS_TENANT', 'common') + '/oauth2/v2.0/authorize?' + qs_({
    client_id: prop_('MS_CLIENT_ID'), response_type: 'code', response_mode: 'query',
    redirect_uri: msRedirect_(), scope: MS_SCOPE, state: state, prompt: 'select_account'
  });
  Logger.log('Now open this link, sign in and click Accept:\n' + url);
  return url;
}

/** Microsoft sends you back here after sign-in. */
function msCallback(req) {
  const p = req.parameter || {};
  if (p.error) return HtmlService.createHtmlOutput('<h2>Microsoft said no</h2><p>' + esc_(p.error_description || p.error) + '</p>');
  try {
    msToken_({ grant_type: 'authorization_code', code: p.code });
    const lists = msLists_().map(l => l.displayName);
    return HtmlService.createHtmlOutput('<h2>✅ Microsoft To Do is connected</h2><p>Lists found: ' + esc_(lists.join(', ')) +
      '</p><p>The planner will use <b>' + esc_(prop_('TODO_LIST', 'Groceries')) + '</b>. You can close this tab.</p>');
  } catch (err) {
    return HtmlService.createHtmlOutput('<h2>Could not connect</h2><p>' + esc_(err.message) + '</p>');
  }
}

function esc_(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

function msToken_(extra) {
  const r = UrlFetchApp.fetch('https://login.microsoftonline.com/' + prop_('MS_TENANT', 'common') + '/oauth2/v2.0/token', {
    method: 'post', muteHttpExceptions: true,
    payload: Object.assign({ client_id: prop_('MS_CLIENT_ID'), client_secret: prop_('MS_CLIENT_SECRET'), scope: MS_SCOPE },
      extra.code ? { redirect_uri: msRedirect_() } : {}, extra)
  });
  const j = JSON.parse(r.getContentText());
  if (!j.access_token) throw new Error('Microsoft sign-in failed: ' + (j.error_description || j.error || r.getResponseCode()));
  if (j.refresh_token) setProp_('MS_REFRESH', j.refresh_token);
  CacheService.getScriptCache().put('ms_at', j.access_token, Math.max(60, (+j.expires_in || 3600) - 300));
  return j.access_token;
}

function msAccess_() {
  const c = CacheService.getScriptCache().get('ms_at');
  if (c) return c;
  const rt = prop_('MS_REFRESH');
  if (!rt) throw new Error('Microsoft To Do is not connected yet. Run connectMicrosoft in the script editor.');
  return msToken_({ grant_type: 'refresh_token', refresh_token: rt });
}

function graph_(path, method, body) {
  const url = path.indexOf('https://') === 0 ? path : 'https://graph.microsoft.com/v1.0' + path;
  const opt = { method: method || 'get', muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + msAccess_() } };
  if (body) { opt.contentType = 'application/json'; opt.payload = JSON.stringify(body); }
  const r = UrlFetchApp.fetch(url, opt);
  const code = r.getResponseCode(), t = r.getContentText();
  if (code >= 300) { const e = new Error('Microsoft To Do said ' + code + ': ' + t.slice(0, 200)); e.code = code; throw e; }
  return t ? JSON.parse(t) : {};
}

function graphAll_(path, max) {
  let out = [], next = path;
  while (next && out.length < (max || 1000)) { const j = graph_(next); out = out.concat(j.value || []); next = j['@odata.nextLink']; }
  return out;
}

function msLists_() { return graphAll_('/me/todo/lists'); }

function listId_(fresh) {
  let id = prop_('MS_LIST_ID');
  const name = prop_('TODO_LIST', 'Groceries');
  if (id && !fresh && prop_('MS_LIST_NAME') === name) return id;
  const lists = msLists_(), want = name.trim().toLowerCase();
  const l = lists.find(x => x.displayName.trim().toLowerCase() === want) || lists.find(x => x.displayName.toLowerCase().indexOf(want) >= 0);
  if (!l) throw new Error('No To Do list called "' + name + '". Lists found: ' + lists.map(x => x.displayName).join(', '));
  setProp_('MS_LIST_ID', l.id); setProp_('MS_LIST_NAME', name);
  return l.id;
}

function withList_(fn) {
  try { return fn(listId_()); } catch (err) { if (err.code === 404) return fn(listId_(true)); throw err; }
}

function openTasks_(id) {
  return graphAll_('/me/todo/lists/' + id + "/tasks?$top=100&$filter=" + encodeURIComponent("status ne 'completed'"), 500);
}

function grocList_() {
  return withList_(id => ({
    list: prop_('TODO_LIST', 'Groceries'),
    items: openTasks_(id).map(t => ({ id: t.id, title: t.title, note: (t.body && t.body.content || '').trim().slice(0, 200), at: t.createdDateTime }))
      .sort((a, b) => a.at < b.at ? 1 : -1)
  }));
}

function norm_(s) {
  return String(s).toLowerCase().replace(/\(.*?\)/g, ' ').replace(/^[\d\s.,/½¼¾x×-]+/, '')
    .replace(/\b(cups?|tbsp|tsp|tablespoons?|teaspoons?|lbs?|pounds?|oz|ounces?|grams?|g|kg|ml|l|packs?|packages?|cans?|bunch(es)?|cloves?|of|fresh|large|small|medium)\b/g, ' ')
    .replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim().replace(/(es|s)$/, '');
}

/** items: [{title, note}] or strings. Skips anything already on the list. */
function grocAdd_(items) {
  return withList_(id => {
    const have = {};
    openTasks_(id).forEach(t => have[norm_(t.title)] = 1);
    const added = [], skipped = [];
    items.slice(0, 60).forEach(it => {
      if (typeof it === 'string') it = { title: it };
      const title = String(it.title || '').trim().slice(0, 200);
      if (!title) return;
      const k = norm_(title);
      if (have[k]) { skipped.push(title); return; }
      have[k] = 1;
      const body = { title: title };
      if (it.note) body.body = { content: String(it.note).slice(0, 1000), contentType: 'text' };
      graph_('/me/todo/lists/' + id + '/tasks', 'post', body);
      added.push(title);
    });
    return { ok: true, added: added, skipped: skipped };
  });
}

function grocDone_(taskId) {
  if (!taskId) return { error: 'no item' };
  return withList_(id => { graph_('/me/todo/lists/' + id + '/tasks/' + encodeURIComponent(taskId), 'patch', { status: 'completed' }); return { ok: true }; });
}

/* ---------- Paprika (unofficial sync link, read only) ---------- */
function paprikaToken_(fresh) {
  const cache = CacheService.getScriptCache();
  const c = !fresh && cache.get('pap_tok');
  if (c) return c;
  const email = prop_('PAPRIKA_EMAIL'), pw = prop_('PAPRIKA_PASSWORD');
  if (!email || !pw) throw new Error('Add PAPRIKA_EMAIL and PAPRIKA_PASSWORD in Project Settings > Script properties.');
  const r = UrlFetchApp.fetch(PAPRIKA + 'v1/account/login/', {
    method: 'post', muteHttpExceptions: true, payload: { email: email, password: pw },
    headers: { Authorization: 'Basic ' + Utilities.base64Encode(email + ':' + pw) }
  });
  let j = {};
  try { j = JSON.parse(r.getContentText()); } catch (e) {}
  const tok = j.result && j.result.token;
  if (!tok) throw new Error('Paprika login failed (' + r.getResponseCode() + '): ' + r.getContentText().slice(0, 150));
  cache.put('pap_tok', tok, 6 * 3600);
  return tok;
}

function paprika_(path) {
  const go = tok => UrlFetchApp.fetch(PAPRIKA + 'v2/sync/' + path, { muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + tok } });
  let r = go(paprikaToken_());
  if (r.getResponseCode() === 401) r = go(paprikaToken_(true));
  if (r.getResponseCode() !== 200) throw new Error('Paprika said ' + r.getResponseCode());
  return JSON.parse(r.getContentText()).result;
}

function recipeFile_() {
  const it = DriveApp.getFilesByName(RECIPE_FILE);
  return it.hasNext() ? it.next() : DriveApp.createFile(RECIPE_FILE, '{"recipes":{}}', 'application/json');
}
function recipesLoad_() {
  try { const j = JSON.parse(recipeFile_().getBlob().getDataAsString()); j.recipes = j.recipes || {}; return j; } catch (e) { return { recipes: {} }; }
}
function recipesSave_(s) { recipeFile_().setContent(JSON.stringify(s)); }

const STORE_V = 2; // 2 = with categories and directions
function slim_(r) {
  return { name: r.name, hash: r.hash || '', ing: String(r.ingredients || '').slice(0, 3000), rating: r.rating || 0,
    time: r.total_time || r.cook_time || '', fav: !!r.on_favorites, cats: r.categories || [],
    dir: String(r.directions || '').slice(0, 6000), serv: r.servings || '', src: r.source_url || '' };
}

/* category ids -> names (an export file already has names) */
function catNames_(store, r) {
  const map = {};
  (store.cats || []).forEach(c => map[c.uid] = c.name);
  return (r.cats || []).map(c => map[c] || (/^[0-9A-F-]{30,}$/i.test(c) ? '' : c)).filter(String);
}

/** Light list for browsing: every recipe's name, categories and time. */
function recipeList_() {
  const store = recipesLoad_(), out = [], count = {};
  Object.keys(store.recipes).forEach(u => {
    const r = store.recipes[u], cats = catNames_(store, r);
    cats.forEach(c => count[c] = (count[c] || 0) + 1);
    out.push({ id: u, name: r.name, cats: cats, time: r.time || '', fav: !!r.fav, rating: +r.rating || 0 });
  });
  out.sort((a, b) => a.name.localeCompare(b.name));
  return { recipes: out, cats: Object.keys(count).sort().map(c => ({ name: c, n: count[c] })),
    synced: store.synced || '', old: store.v !== STORE_V };
}

function recipeOne_(id) {
  const store = recipesLoad_(), r = store.recipes[id];
  if (!r) return { error: 'Recipe not found. It may have been deleted in Paprika.' };
  return { id: id, name: r.name, ing: r.ing, dir: r.dir || '', time: r.time || '', serv: r.serv || '', src: r.src || '',
    cats: catNames_(store, r), rating: +r.rating || 0 };
}

/**
 * Copies your Paprika recipes (name + ingredients) into a file in your Drive.
 * Only changed recipes are fetched, slowly, so Paprika isn't hammered. Run it once by hand, then installRecipeSync.
 */
function syncRecipes() {
  const t0 = Date.now(), store = recipesLoad_();
  const list = paprika_('recipes/') || [];
  const seen = {}, todo = [];
  const all = store.v !== STORE_V; // first run of this version: fetch everything again to get categories
  try { store.cats = paprika_('categories/') || store.cats || []; } catch (e) {}
  list.forEach(r => { seen[r.uid] = 1; const old = store.recipes[r.uid]; if (all ? !(old && old.v2) : (!old || old.hash !== r.hash)) todo.push(r.uid); });
  Object.keys(store.recipes).forEach(u => { if (!seen[u]) delete store.recipes[u]; });
  let done = 0;
  for (let i = 0; i < todo.length && Date.now() - t0 < 240e3; i += 8) {
    const tok = paprikaToken_();
    const batch = todo.slice(i, i + 8);
    UrlFetchApp.fetchAll(batch.map(u => ({ url: PAPRIKA + 'v2/sync/recipe/' + u + '/', muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + tok } })))
      .forEach((resp, k) => {
        if (resp.getResponseCode() !== 200) return;
        const r = JSON.parse(resp.getContentText()).result || {};
        done++;
        if (r.in_trash) delete store.recipes[batch[k]]; else { store.recipes[batch[k]] = slim_(r); if (all) store.recipes[batch[k]].v2 = 1; }
      });
    Utilities.sleep(1200);
  }
  store.synced = new Date().toISOString();
  store.left = Math.max(0, todo.length - done);
  if (!store.left) { store.v = STORE_V; Object.keys(store.recipes).forEach(u => delete store.recipes[u].v2); }
  recipesSave_(store);
  Logger.log('Recipes saved: ' + Object.keys(store.recipes).length + '. Updated now: ' + done + (store.left ? '. Still to fetch: ' + store.left + ' (run syncRecipes again)' : ''));
  return store.left;
}

/** Fallback if the Paprika link stops working: in Paprika, export all recipes, put the .paprikarecipes file in Google Drive, run this. */
function importPaprikaExport() {
  const it = DriveApp.searchFiles("title contains '.paprikarecipes' and trashed = false");
  if (!it.hasNext()) throw new Error('No .paprikarecipes file found in your Google Drive.');
  const f = it.next(), store = { recipes: {} };
  Utilities.unzip(f.getBlob().setContentType('application/zip')).forEach(b => {
    try {
      const r = JSON.parse(Utilities.ungzip(b.setContentType('application/x-gzip')).getDataAsString());
      if (r && r.name) store.recipes[r.uid || Utilities.getUuid()] = slim_(r);
    } catch (e) {}
  });
  store.synced = new Date().toISOString(); store.from = f.getName(); store.v = STORE_V;
  recipesSave_(store);
  Logger.log('Imported ' + Object.keys(store.recipes).length + ' recipes from ' + f.getName());
}

/** Keeps the recipe copy fresh: once a night around 3am. */
function installRecipeSync() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'syncRecipes').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('syncRecipes').timeBased().everyDays(1).atHour(3).create();
  Logger.log('Recipes will refresh every night.');
}

/* ---------- Claude ---------- */
function claude_(content, schema, maxTokens) {
  const key = prop_('ANTHROPIC_API_KEY');
  if (!key) throw new Error('Add ANTHROPIC_API_KEY in Project Settings > Script properties.');
  const model = prop_('CLAUDE_MODEL', 'claude-opus-5-5');
  const body = { model: model, max_tokens: maxTokens || 16000, messages: [{ role: 'user', content: content }],
    output_config: { format: { type: 'json_schema', schema: schema } } };
  const headers = { 'x-api-key': key, 'anthropic-version': '2026-10-21' };
  // If a safety check ever declines, let the API retry on a suitable model instead of failing.
  if (/^claude-(opus-5|sonnet-5-5|fable)/.test(model)) { body.fallbacks = 'default'; headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'; }
  const r = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: headers, payload: JSON.stringify(body)
  });
  const j = JSON.parse(r.getContentText());
  if (r.getResponseCode() !== 200) throw new Error('Claude: ' + (j.error && j.error.message || r.getResponseCode()));
  if (j.stop_reason === 'refusal') throw new Error('Claude could not help with that one. Try another photo.');
  if (j.stop_reason === 'max_tokens') throw new Error('Claude ran out of room. Try fewer photos.');
  return JSON.parse((j.content || []).filter(b => b.type === 'text').map(b => b.text).join(''));
}

/** images: [{data: base64 jpeg, type: 'image/jpeg'}], up to 4. */
function fridgePhoto_(images) {
  images = images.filter(i => i && i.data).slice(0, 4);
  if (!images.length) return { error: 'no photo' };
  const content = images.map(i => ({ type: 'image', source: { type: 'base64', media_type: i.type || 'image/jpeg', data: i.data } }));
  content.push({ type: 'text', text:
    'These are photos of our fridge (and maybe pantry or freezer). List the food you can see, as short grocery names ' +
    'like "milk", "cheddar cheese", "eggs", "baby spinach", "chicken thighs". One line per kind of food, no quantities, ' +
    'no brands unless the brand is the food (e.g. "Nutella"). Skip drinks like water and things you cannot identify. ' +
    'If unsure, include it with a "?" at the end so we can untick it.' });
  const out = claude_(content, {
    type: 'object', additionalProperties: false, required: ['items'],
    properties: { items: { type: 'array', items: { type: 'string' } } }
  }, 4000);
  return { items: out.items || [] };
}

/** have: foods we have. wish: optional note like "quick weeknight". skip: recipe ids to leave out (for "show me others"). */
function suggest_(have, wish, skip) {
  const store = recipesLoad_(), all = store.recipes, ids = Object.keys(all).filter(u => skip.indexOf(u) < 0);
  if (!ids.length) throw new Error('No recipes copied from Paprika yet. Run syncRecipes in the script editor.');
  // Score locally so only the most promising recipes go to Claude (cheaper, faster).
  const words = [];
  have.forEach(h => norm_(h).split(' ').forEach(w => { if (w.length >= 3 && words.indexOf(w) < 0) words.push(w); }));
  const scored = ids.map(u => {
    const lines = all[u].ing.toLowerCase().split('\n').filter(l => l.trim());
    const hits = lines.filter(l => words.some(w => l.indexOf(w) >= 0)).length;
    return { u: u, s: hits * 2 - lines.length * 0.25 + (all[u].fav ? 1 : 0) + (+all[u].rating || 0) * 0.3 + Math.random() };
  }).sort((a, b) => b.s - a.s).slice(0, 60);
  const index = scored.map(x => {
    const r = all[x.u];
    return 'ID ' + x.u + ' | ' + r.name + (r.time ? ' | time ' + r.time : '') + '\n' + r.ing.split('\n').map(l => l.trim()).filter(String).join('; ');
  }).join('\n\n');
  const out = claude_([{ type: 'text', text:
    'We want to cook from our own recipe collection.\n\nFood we have right now:\n' + have.join(', ') +
    '\n\nThings we always have (never put these on the shopping list): ' + staples_().join(', ') +
    (wish ? '\n\nWhat we are in the mood for: ' + wish : '') +
    '\n\nOur recipes:\n\n' + index +
    '\n\nPick up to 6 recipes that make the best use of what we have, favouring ones that use up fresh food and need the fewest extra ' +
    'things. For each give its ID exactly as shown, its name, a short friendly reason (under 15 words), the ingredients from our list ' +
    'that it uses, and what we would need to buy. Shopping items are short grocery names with a rough amount where helpful, ' +
    'like "2 onions", "sour cream", "1 lb ground beef". Leave out anything we have or always have.' }], {
    type: 'object', additionalProperties: false, required: ['recipes'],
    properties: { recipes: { type: 'array', items: {
      type: 'object', additionalProperties: false, required: ['id', 'name', 'why', 'uses', 'buy'],
      properties: { id: { type: 'string' }, name: { type: 'string' }, why: { type: 'string' },
        uses: { type: 'array', items: { type: 'string' } }, buy: { type: 'array', items: { type: 'string' } } }
    } } }
  }, 8000);
  return { recipes: (out.recipes || []).filter(r => all[r.id]).map(r => Object.assign(r, { time: all[r.id].time })), total: Object.keys(all).length };
}

/** Run once from the editor to grant the extra permissions (external requests, triggers). */
function authorizeGroceries() { UrlFetchApp.getRequest('https://graph.microsoft.com/v1.0/'); ScriptApp.getProjectTriggers(); recipeFile_(); }

/**
 * Restock: what's out or low from the always-stocked list, and what the planned meals need.
 * images: fridge/pantry photos (optional). meals: [{id, label}] recipe ids from the Meals tab.
 */
function restock_(images, stock, meals) {
  const store = recipesLoad_();
  const ms = meals.filter(m => m && store.recipes[m.id]).slice(0, 21);
  const ing = m => store.recipes[m.id].ing.split('\n').map(l => l.trim()).filter(l => l && !(/:$/.test(l) && l.length < 40));
  images = images.filter(i => i && i.data).slice(0, 4);
  if (!prop_('ANTHROPIC_API_KEY')) {
    if (images.length) return { error: 'Add ANTHROPIC_API_KEY in the Google script (Script properties) so photos can be read.' };
    // No Claude: the family ticks things off by hand.
    return { noai: true, seen: [], stock: stock.map(x => ({ item: x, status: 'unsure', note: '' })),
      meals: ms.map(m => ({ id: m.id, need: ing(m).map(l => ({ item: l, have: false })) })) };
  }
  const content = images.map(i => ({ type: 'image', source: { type: 'base64', media_type: i.type || 'image/jpeg', data: i.data } }));
  content.push({ type: 'text', text:
    (images.length ? 'These are photos of our fridge (and maybe pantry or freezer).\n\n' : 'We have no photo this time.\n\n') +
    '1) Things we always keep in stock:\n' + stock.map(x => '- ' + x).join('\n') +
    '\nFor each one give a status: "have" (clearly there and not nearly used up), "low" (there but nearly gone, e.g. a carton with 1 or 2 eggs, an almost empty milk jug), ' +
    '"missing" (not there although you can see where it would be), or "unsure" (you cannot tell, e.g. it would be in a cupboard not in the photos' + (images.length ? '' : '; with no photo everything is unsure') + '). Add a few words of note when helpful.\n\n' +
    '2) Meals we plan to cook:\n' + ms.map(m => 'RECIPE ' + m.id + ' | ' + store.recipes[m.id].name + '\n' + ing(m).join('\n')).join('\n\n') +
    '\n\nFor each recipe, turn every ingredient into a short shopping item with the amount (e.g. "2 onions", "1 can diced tomatoes", "500 g ground beef"). ' +
    'Set have=true if it is clearly in the photos or is one of these staples we always have: ' + staples_().join(', ') + '. Otherwise have=false. Skip water.\n\n' +
    '3) List the food you can see in the photos as short grocery names.' });
  const out = claude_(content, {
    type: 'object', additionalProperties: false, required: ['seen', 'stock', 'meals'],
    properties: {
      seen: { type: 'array', items: { type: 'string' } },
      stock: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['item', 'status', 'note'],
        properties: { item: { type: 'string' }, status: { type: 'string', enum: ['have', 'low', 'missing', 'unsure'] }, note: { type: 'string' } } } },
      meals: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'need'],
        properties: { id: { type: 'string' }, need: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['item', 'have'],
          properties: { item: { type: 'string' }, have: { type: 'boolean' } } } } } } }
    }
  }, 16000);
  return out;
}
