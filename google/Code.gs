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
// Events set to "Private" visibility in Google Calendar are always left out.
const HIDE_PRIVATE_VISIBILITY = true;

function doGet(e) {
  if (!ok_(e)) return json_({ error: 'bad key' });
  const a = e.parameter.a || 'load';
  if (a === 'events') return json_(events_(Math.min(+e.parameter.days || 14, 60), e.parameter.from));
  if (a === 'load') return json_(load_());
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

/** Run this once from the editor to grant Calendar and Drive access. */
function authorize() { CalendarApp.getAllCalendars(); file_(); }
