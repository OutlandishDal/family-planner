/**
 * Family Planner: Google Apps Script backend.
 * Version: dev  (tv\Push-Script.ps1 replaces this with the date, time and git commit when it uploads)
 * Runs as you, reads your Google Calendars and keeps the planner's
 * chores, to dos and notes in one file in your Google Drive.
 *
 * Setup: see README.md, "Connect Google Calendar".
 * 1. Change KEY below to a long random word (letters and numbers).
 * 2. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone.
 * 3. Copy the web app URL and add ?k=YOUR_KEY to the end.
 */
const SCRIPT_VERSION = 'dev'; // stamped by tv\Push-Script.ps1, shown in g_status
const KEY = 'change-me-to-a-long-random-word';
const FILE_NAME = 'family-planner-data.json';
// ---- What the TV never sees. Filtering happens here, inside Google, so hidden events never leave your account. ----
// Only show calendars that are ticked in Google Calendar's left-hand list (untick one there to take it off the TV).
const ONLY_TICKED = true;
// Whole calendars to leave out (exact names as shown in Google Calendar).
const SKIP_CALENDARS = ['Wife'];
// Events whose title, description or location contains any of these words are left out (not case sensitive).
const PRIVATE_WORDS = ['surprise', 'secret', 'private', 'confidential', 'gift', 'present for', 'sex', 'sexual',
  'intimate', 'romantic', 'date night', 'adult', 'therapy', 'counselling', 'counseling', 'lawyer', 'divorce',
  'pregnan', 'fertility', 'ovulat', 'period', 'std', 'nsfw', '#private', '#hide', '🔒'];
// Personal notes: events whose title starts with "Reminder" are left out ("Send the reminder" still shows).
const PRIVATE_TITLE = /^[^a-z0-9]*reminders?\b/i;
// Events set to "Private" visibility in Google Calendar are always left out.
const HIDE_PRIVATE_VISIBILITY = true;

function doGet(e) {
  if (e && e.parameter && e.parameter.a === 'code') return json_(codeUse_(e.parameter.code)); // the one request that needs no key. (Google rejects a parameter named "c".)
  if (!ok_(e)) return json_({ error: 'bad key' });
  const a = e.parameter.a || 'load';
  if (a === 'events') return json_(events_(Math.min(+e.parameter.days || 14, 60), e.parameter.from));
  if (a === 'load') return json_(load_());
  if (a === 'code_new') return json_(codeNew_());
  if (a === 'teamsnap') return json_(teamsnap_(Math.min(+e.parameter.days || 21, 60)));
  if (a.indexOf('g_') === 0) return json_(groceryGet_(a, e.parameter)); // Groceries.gs
  return json_({ error: 'unknown action' });
}

function doPost(e) {
  if (!ok_(e)) return json_({ error: 'bad key' });
  const body = JSON.parse(e.postData.contents || '{}');
  if (body.a && String(body.a).indexOf('g_') === 0) return json_(groceryPost_(body)); // Groceries.gs
  if (!body.data || !body.data.members) return json_({ error: 'nothing to save' });
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    body.data.rev = body.data.rev || Date.now();
    file_().setContent(JSON.stringify(body.data));
    return json_({ ok: true, rev: body.data.rev });
  } finally { lock.releaseLock(); }
}

function ok_(e) { return KEY && KEY !== 'change-me-to-a-long-random-word' && e && e.parameter && e.parameter.k === KEY; }

/* ---------- sign-in codes: a signed-in phone asks for one (code_new), and a new screen swaps it for the key (code) ----------
 * A code works once, for CODE_MINS minutes. After CODE_TRIES wrong codes in that time, every code is refused until the time is up. */
const CODE_MINS = 10, CODE_TRIES = 20;
function codeNew_() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 characters, without I, O, 0 and 1
  // the first 8 hex digits of a UUID are fully random
  const hex = Utilities.getUuid().slice(0, 8) + Utilities.getUuid().slice(0, 8);
  let c = '';
  for (let i = 0; i < 16; i += 2) c += abc[parseInt(hex.substr(i, 2), 16) % 32];
  CacheService.getScriptCache().put('signin_' + c, '1', CODE_MINS * 60);
  return { code: c.slice(0, 4) + '-' + c.slice(4), mins: CODE_MINS };
}
function codeUse_(raw) {
  const c = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), cache = CacheService.getScriptCache();
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const wrong = +cache.get('signin_wrong') || 0;
    if (wrong >= CODE_TRIES) return { error: 'too many tries' };
    if (c.length !== 8 || !cache.get('signin_' + c)) { cache.put('signin_wrong', String(wrong + 1), CODE_MINS * 60); return { error: 'wrong code' }; }
    cache.remove('signin_' + c);
    return { k: KEY };
  } finally { lock.releaseLock(); }
}

function file_() {
  const it = DriveApp.getFilesByName(FILE_NAME);
  return it.hasNext() ? it.next() : DriveApp.createFile(FILE_NAME, '{}', 'application/json');
}

function load_() {
  try { return JSON.parse(file_().getBlob().getDataAsString() || '{}'); } catch (err) { return {}; }
}

/* from (optional, yyyy-mm-dd): a stretch further away, e.g. when the TV is showing February */
function events_(days, from) {
  let start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - 7);
  let end = new Date(start.getTime() + (days + 8) * 864e5);
  if (/^\d{4}-\d\d-\d\d$/.test(from || '')) { const p = from.split('-'); start = new Date(+p[0], +p[1] - 1, +p[2]); end = new Date(start.getTime() + days * 864e5); }
  const cals = CalendarApp.getAllCalendars().filter(c => !c.isHidden() && (!ONLY_TICKED || c.isSelected()) && SKIP_CALENDARS.indexOf(c.getName()) < 0);
  const out = [];
  cals.forEach(c => c.getEvents(start, end).forEach(ev => { if (hidden_(ev)) return; out.push({
    title: ev.getTitle(),
    start: ev.getStartTime().toISOString(),
    end: ev.getEndTime().toISOString(),
    allDay: ev.isAllDayEvent(),
    cal: c.getName(),
    loc: ev.getLocation()
  }); }));
  return { calendars: cals.map(c => c.getName()), events: out };
}

function hidden_(ev) {
  if (HIDE_PRIVATE_VISIBILITY) {
    const v = ev.getVisibility();
    if (v === CalendarApp.Visibility.PRIVATE || v === CalendarApp.Visibility.CONFIDENTIAL) return true;
  }
  if (PRIVATE_TITLE.test(ev.getTitle())) return true;
  const text = [ev.getTitle(), ev.getDescription(), ev.getLocation()].join(' ').toLowerCase();
  return PRIVATE_WORDS.some(w => {
    w = w.toLowerCase();
    // short words must match on their own ("std", "sex"), longer ones anywhere ("pregnan" -> pregnancy)
    return w.length <= 4 && /^[a-z]+$/.test(w) ? new RegExp('\\b' + w + '\\b').test(text) : text.indexOf(w) >= 0;
  });
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- TeamSnap: team messages and schedule changes, read from the TeamSnap emails in this Gmail ----------
 * Only mail from TeamSnap's own sending address is read. TeamSnap ads, invites and account emails are left out.
 * Kinds: msg (a coach or manager's message), club (association news), new, changed, deleted, assign, remind. */
const TEAMSNAP_QUERY = 'from:email.teamsnap.com';
const TEAMSNAP_SKIP_FROM = ['scout@', 'noreply@', 'noreply-invited@', 'marketing@'];
function teamsnap_(days) {
  const ck = 'ts' + days, cache = CacheService.getScriptCache(), hit = cache.get(ck);
  if (hit) return JSON.parse(hit);
  const since = Date.now() - days * 864e5, out = [];
  GmailApp.search(TEAMSNAP_QUERY + ' newer_than:' + days + 'd', 0, 80).forEach(th => th.getMessages().forEach(m => {
    const from = m.getFrom(), at = m.getDate();
    if (+at < since || from.indexOf('teamsnap.com') < 0 || TEAMSNAP_SKIP_FROM.some(x => from.indexOf(x) >= 0)) return;
    const it = tsParse_(m.getSubject(), from.replace(/<.*>/, '').replace(/"/g, '').trim(), m.getPlainBody() || '');
    it.id = m.getId(); it.at = at.toISOString(); it.unread = m.isUnread();
    out.push(it);
  }));
  out.sort((a, b) => a.at < b.at ? 1 : -1);
  const res = { items: out.slice(0, 60) };
  try { cache.put(ck, JSON.stringify(res), 300); } catch (err) {}
  return res;
}
function tsParse_(subject, sender, body) {
  let t = body.replace(/\r/g, '')
    .replace(/\(\s*https?:\/\/[^)]*\)/g, '').replace(/\(\s*\)/g, '')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n\n').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  const kidM = t.match(/Add ([A-Z][a-z]+)'s Availability/) || t.match(/^\s*Hi ([A-Z][a-z]+),/m);
  const cut = t.search(/\n\s*(View Message|Get the TeamSnap App|-+\s*\n\s*Availability|-+\s*\n\s*Assignments|Don't want these)/);
  if (cut > 0) t = t.slice(0, cut);
  t = t.replace(/^.*TeamSnap Logo.*$/m, '').replace(/^\s*-{3,}\s*$/gm, '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n(\s*\n)+/g, '\n\n').trim();
  let kind = 'other', team = '', title = subject, m;
  if ((m = subject.match(/^\[([^\]]+)\]\s*(.*)$/))) { kind = 'msg'; team = m[1]; title = m[2] || subject;
    t = t.replace(/^\*?[^\n]*\*? has sent a message on TeamSnap\.\s*/, ''); }
  else if (/^Message from /.test(t)) { kind = 'club'; team = sender; t = t.replace(/^Message from [^\n]*\n?/, '').replace(new RegExp('^\\s*' + sender.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*'), ''); }
  else if (/reminder/i.test(subject)) kind = 'remind';
  else if (/^New (game|event)/i.test(subject)) kind = 'new';
  else if (/^(Deleted|Cancel)/i.test(subject) || /event deleted|cancell?ed/i.test(t.slice(0, 80))) kind = 'deleted';
  else if (/^Updated|updated/i.test(subject)) kind = 'changed';
  else if (/assignment/i.test(subject)) kind = 'assign';
  if (!team) { m = subject.match(/(?:for|Updated) (U\d+[^,]*?)(?: Event)?$/i) || t.match(/(?:A new|The new|upcoming) (.+?) (?:game|event)/i); if (m) team = m[1].trim(); }
  if (kind !== 'msg' && kind !== 'club') {  // event emails: "Arrival Time / 7:45 PM" becomes "Arrival Time: 7:45 PM", empty fields go
    const L = ['Arrival Time', 'Location', 'Label', 'Uniform', 'Notes', 'Score', 'Opponent', 'Home or Away'], ln = t.replace(/ View map/g, '').split('\n').map(x => x.trim()).filter(String), o = [];
    for (let i = 0; i < ln.length; i++) {
      if (/^(event (updated|deleted)|The new .* event details are below:|A new .* has been created:)$/i.test(ln[i])) continue;
      if (L.indexOf(ln[i]) >= 0) { if (ln[i + 1] && L.indexOf(ln[i + 1]) < 0) o.push(ln[i] + ': ' + ln[++i]); continue; }
      o.push(ln[i]);
    }
    t = o.join('\n');
    if (kind === 'changed' && o[0]) title = 'Changed: ' + o[0];
    if (kind === 'deleted') title = 'Cancelled: ' + title.replace(/^Deleted (event|game)\s*/i, '');
  }
  return { kind: kind, team: team, from: kind === 'club' ? '' : sender, title: title, kid: kidM ? kidM[1] : '', text: t.slice(0, 1500) };
}

/** Run this once from the editor to grant Calendar, Drive and Gmail (TeamSnap emails) access. */
function authorize() { CalendarApp.getAllCalendars(); file_(); GmailApp.search(TEAMSNAP_QUERY, 0, 1); }
