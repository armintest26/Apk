/**
 * Code.gs - الخلفية لمركز التجميل (Google Apps Script)
 *
 * الإعداد المرة الأولى:
 *  1) Project Settings > Script Properties:
 *       ADMIN_KEY   = مفتاح دخول لوحة الإدارة (اختاريه بنفسك)
 *       ADMIN_EMAIL = الإيميل اللي هيوصله إشعار كل حجز جديد
 *       SHEET_ID    = (اختياري) ID الشيت لو السكريبت مش مربوط بالشيت مباشرة
 *  2) Deploy > New deployment > Web app
 *       Execute as: Me | Who has access: Anyone
 *  3) الرابط اللي بيطلع (بينتهي بـ /exec) يتحط في config.js
 *
 * أي تعديل في الكود: Deploy > Manage deployments > Edit > New version
 * لازم CODE_VERSION يفضل مساوي لـ SERVER_VERSION في admin.html
 */

const CODE_VERSION = '2026-12-14-a';
const TZ = 'Africa/Cairo';
const SLOT_MIN = 30;
const DEFAULT_DURATION = 60;
const STATUS_NEW = 'قيد الانتظار';
const STATUS_CANCEL = 'ملغي';
const TABS = ['العروض', 'العملاء', 'الخدمات', 'المنتجات', 'الموظفات', 'الحجوزات',
              'المبيعات', 'المصروفات', 'الإشعارات', 'الأرشيف', 'الإعدادات', 'الملف الشخصي'];

/* ================= نقاط الدخول ================= */

function doGet(e) {
  const p = (e && e.parameter) || {};
  let out;
  try {
    out = route(p);
  } catch (err) {
    out = { error: String(err && err.message ? err.message : err) };
  }
  return respond(out, p.callback);
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    checkKey(body.key);
    withLock(() => {
      (body.ops || []).forEach(op => {
        if (op.op === 'upsert' && op.record) upsert(op.tab, op.record);
        else if (op.op === 'delete' && op.id !== undefined) removeRow(op.tab, op.id);
      });
    });
    return ContentService.createTextOutput('ok');
  } catch (err) {
    return ContentService.createTextOutput('error: ' + err.message);
  }
}

function respond(obj, cb) {
  const json = JSON.stringify(obj);
  if (cb && /^[A-Za-z_][A-Za-z0-9_.]*$/.test(cb)) {
    return ContentService.createTextOutput(cb + '(' + json + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

function route(p) {
  switch (p.action) {
    // عامة: صفحة الحجز
    case 'config':      return publicConfig();
    case 'month':       return { days: monthDays(p) };
    case 'slots':       return { slots: slotsFor(ctxData(), p.date, p.service, p.staff, p.exclude) };
    case 'myBookings':  return { items: myBookings(p.wa) };
    case 'book':        return bookAppt(p);
    case 'reschedule':  return rescheduleAppt(p);

    // محمية بالمفتاح: لوحة الإدارة
    case 'status':
      checkKey(p.key);
      return { version: CODE_VERSION, adminEmailSet: !!getProp('ADMIN_EMAIL') };
    case 'loadAll':
      checkKey(p.key);
      return { tabs: loadAll() };
    case 'newBookings':
      checkKey(p.key);
      return { items: newBookings(Number(p.since) || 0) };

    default:
      throw new Error('الطلب ده مش معروف');
  }
}

/* ================= الأمان والأدوات ================= */

function getProp(k) {
  return PropertiesService.getScriptProperties().getProperty(k) || '';
}

function checkKey(k) {
  const real = getProp('ADMIN_KEY');
  if (!real) throw new Error('ADMIN_KEY مش متظبط في Script Properties');
  if (String(k || '') !== real) throw new Error('المفتاح غلط');
}

function withLock(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function openBook() {
  const id = getProp('SHEET_ID');
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}

function sheetOf(name, create) {
  const book = openBook();
  return book.getSheetByName(name) || (create ? book.insertSheet(name) : null);
}

function pad(n) { return ('0' + n).slice(-2); }

function toMin(s) {
  const parts = String(s || '').split(':').map(Number);
  return parts[0] * 60 + (parts[1] || 0);
}

function fromMin(t) { return pad(Math.floor(t / 60)) + ':' + pad(t % 60); }

function normWa(n) {
  let d = String(n || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('0')) d = '20' + d.slice(1);
  return d;
}

function parseArr(v) {
  if (Array.isArray(v)) return v;
  try {
    const x = JSON.parse(String(v || '[]'));
    return Array.isArray(x) ? x : [];
  } catch (e) {
    return [];
  }
}

/* ================= قراءة الشيت ================= */

function cellToText(v, key) {
  if (v instanceof Date) {
    if (v.getFullYear() <= 1900) return Utilities.formatDate(v, TZ, 'HH:mm');
    const midnight = v.getHours() === 0 && v.getMinutes() === 0 && v.getSeconds() === 0;
    return Utilities.formatDate(v, TZ, midnight ? 'yyyy-MM-dd' : 'yyyy-MM-dd HH:mm');
  }
  if (v === '' || v === null || v === undefined) return '';
  return key === 'id' ? String(v) : v;
}

function readTab(name) {
  const sh = sheetOf(name, false);
  if (!sh || sh.getLastRow() < 2 || sh.getLastColumn() < 1) return [];
  const values = sh.getDataRange().getValues();
  const headers = values[0].map(h => String(h).trim());
  const out = [];
  for (let i = 1; i < values.length; i++) {
    const row = values[i];
    if (row.every(c => c === '' || c === null)) continue;
    const o = {};
    headers.forEach((h, j) => { if (h) o[h] = cellToText(row[j], h); });
    out.push(o);
  }
  return out;
}

function loadAll() {
  const tabs = {};
  TABS.forEach(t => { tabs[t] = readTab(t); });
  return tabs;
}

/* ================= الكتابة في الشيت ================= */

function ensureHeaders(sh, record) {
  const lastCol = sh.getLastColumn();
  let headers = lastCol ? sh.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h).trim()) : [];
  const missing = Object.keys(record).filter(k => k && headers.indexOf(k) < 0);
  if (missing.length) {
    sh.getRange(1, headers.length + 1, 1, missing.length).setValues([missing]);
    headers = headers.concat(missing);
  }
  if (headers.indexOf('id') < 0) throw new Error('الشيت لازم يكون فيه عمود id');
  return headers;
}

function findRow(sh, idCol, id) {
  const last = sh.getLastRow();
  if (last < 2) return 0;
  const ids = sh.getRange(2, idCol, last - 1, 1).getValues();
  const want = String(id);
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === want) return i + 2;
  }
  return 0;
}

function writeRow(sh, row, headers, record) {
  const values = headers.map(h => {
    const v = record[h];
    if (v === undefined || v === null) return '';
    if (typeof v === 'object') return JSON.stringify(v);
    return v;
  });
  const range = sh.getRange(row, 1, 1, headers.length);
  range.setNumberFormat('@');   // نص عشان الشيت ميحولش التواريخ والأرقام
  range.setValues([values]);
}

function upsert(tab, record) {
  const sh = sheetOf(tab, true);
  const headers = ensureHeaders(sh, record);
  const idCol = headers.indexOf('id') + 1;
  const found = findRow(sh, idCol, record.id);
  const target = found || sh.getLastRow() + 1;
  writeRow(sh, target, headers, record);
}

function removeRow(tab, id) {
  const sh = sheetOf(tab, false);
  if (!sh || sh.getLastColumn() < 1) return;
  const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(h => String(h).trim());
  const idCol = headers.indexOf('id') + 1;
  if (!idCol) return;
  const found = findRow(sh, idCol, id);
  if (found) sh.deleteRow(found);
}

/* ================= بيانات الحجز ================= */

function ctxData() {
  const settings = readTab('الإعدادات').find(r => r.id === 'settings') || {};
  const services = readTab('الخدمات').filter(s => s.name).map(s => ({
    name: String(s.name),
    price: Number(s.price) || 0,
    duration: Number(s.duration) || DEFAULT_DURATION
  }));
  const staff = readTab('الموظفات').filter(s => s.name).map(s => ({
    name: String(s.name),
    leaves: parseArr(s.leaves)
  }));
  const products = readTab('المنتجات').filter(p => p.name).map(p => ({
    name: String(p.name),
    price: Number(p.price) || 0,
    image: p.image || ''
  }));
  const offers = readTab('العروض').filter(o => o.name).map(o => ({
    name: String(o.name),
    service: o.service || '',
    items: parseArr(o.items),
    discount_type: o.discount_type || '',
    discount: Number(o.discount) || 0,
    active: o.active || ''
  }));
  const appts = readTab('الحجوزات');
  const now = new Date();
  return {
    settings: settings,
    services: services,
    staff: staff,
    products: products,
    offers: offers,
    appts: appts,
    today: Utilities.formatDate(now, TZ, 'yyyy-MM-dd'),
    nowMin: toMin(Utilities.formatDate(now, TZ, 'HH:mm'))
  };
}

function slotsFor(c, date, service, staffName, exclude) {
  if (!date) return [];
  const svc = c.services.find(s => s.name === service) || { duration: DEFAULT_DURATION };
  const dur = svc.duration;
  const open = toMin(c.settings.open || '10:00');
  const close = toMin(c.settings.close || '21:00');
  const staffList = staffName ? c.staff.filter(s => s.name === staffName) : c.staff;
  const isToday = date === c.today;
  const out = [];

  staffList.forEach(st => {
    if (st.leaves.some(l => date >= l.from && date <= l.to)) return;

    const busy = c.appts
      .filter(a => a.date === date && a.staff === st.name &&
                   a.status !== STATUS_CANCEL && String(a.id) !== String(exclude || ''))
      .map(a => {
        const s0 = c.services.find(s => s.name === a.service);
        const start = toMin(a.time);
        return [start, start + ((s0 && s0.duration) || DEFAULT_DURATION)];
      })
      .filter(r => isFinite(r[0]));

    for (let t = open; t + dur <= close; t += SLOT_MIN) {
      if (isToday && t <= c.nowMin) continue;
      const end = t + dur;
      if (busy.some(r => t < r[1] && r[0] < end)) continue;
      out.push({ time: fromMin(t), staff: st.name });
    }
  });

  return out.sort((a, b) => toMin(a.time) - toMin(b.time) || a.staff.localeCompare(b.staff, 'ar'));
}

function monthDays(p) {
  const c = ctxData();
  const y = Number(p.y), m = Number(p.m);
  const n = new Date(y, m, 0).getDate();
  const days = {};
  for (let d = 1; d <= n; d++) {
    const date = y + '-' + pad(m) + '-' + pad(d);
    days[date] = date < c.today ? 0 : slotsFor(c, date, p.service, p.staff, p.exclude).length;
  }
  return days;
}

function offerView(o, c) {
  const items = o.items.map(it => {
    const src = it.type === 'product'
      ? c.products.find(p => p.name === it.name)
      : c.services.find(s => s.name === it.name);
    return { type: it.type, name: it.name, price: src ? src.price : (Number(it.price) || 0) };
  });
  const orig = items.reduce((s, it) => s + it.price, 0);
  const disc = Number(o.discount) || 0;
  let final = o.discount_type === 'مبلغ ثابت' ? orig - disc : orig * (1 - disc / 100);
  final = items.length ? Math.max(0, Math.round(final)) : orig;
  return { name: o.name, service: o.service, items: items, final: final, savings: orig - final };
}

function publicConfig() {
  const c = ctxData();
  return {
    today: c.today,
    open: c.settings.open || '10:00',
    close: c.settings.close || '21:00',
    services: c.services.map(s => ({ name: s.name, price: s.price, duration: s.duration })),
    staff: c.staff.map(s => s.name),
    products: c.products,
    offers: c.offers.filter(o => o.active !== 'متوقف').map(o => offerView(o, c))
  };
}

function myBookings(wa) {
  const c = ctxData();
  const n = normWa(wa);
  if (!n) return [];
  return c.appts
    .filter(a => normWa(a.wa) === n && a.status !== STATUS_CANCEL && a.date >= c.today)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
    .map(a => ({
      id: a.id, client: a.client, service: a.service, staff: a.staff,
      date: a.date, time: a.time, offer: a.offer || '',
      products: parseArr(a.products), status: a.status
    }));
}

function bookAppt(p) {
  ['client', 'wa', 'service', 'date', 'time'].forEach(k => {
    if (!p[k]) throw new Error('بيانات الحجز ناقصة: ' + k);
  });
  return withLock(() => {
    const c = ctxData();
    const slot = slotsFor(c, p.date, p.service, p.staff || '', '').find(s => s.time === p.time);
    if (!slot) throw new Error('الموعد ده مش متاح، اختاري وقت تاني');
    const rec = {
      id: Utilities.getUuid().replace(/-/g, '').slice(0, 12),
      client: String(p.client).trim(),
      wa: String(p.wa).trim(),
      service: p.service,
      staff: slot.staff,
      date: p.date,
      time: p.time,
      offer: p.offer || '',
      products: p.products || '[]',
      status: STATUS_NEW,
      created: Date.now()
    };
    upsert('الحجوزات', rec);
    notifyAdmin(rec);
    return { ok: true, id: rec.id };
  });
}

function rescheduleAppt(p) {
  return withLock(() => {
    const c = ctxData();
    const a = c.appts.find(x => String(x.id) === String(p.id));
    if (!a) throw new Error('الحجز ده مش موجود');
    if (normWa(a.wa) !== normWa(p.phone)) throw new Error('رقم الواتساب مش مطابق للحجز');
    const slot = slotsFor(c, p.date, p.service, p.staff || '', p.id).find(s => s.time === p.time);
    if (!slot) throw new Error('الموعد ده مش متاح، اختاري وقت تاني');
    // created بيتحدّث عشان لوحة الإدارة تعرف إن الموعد اتعدّل
    const rec = Object.assign({}, a, {
      service: p.service, staff: slot.staff, date: p.date, time: p.time,
      offer: p.offer || '', products: p.products || '[]', created: Date.now()
    });
    upsert('الحجوزات', rec);
    return { ok: true };
  });
}

function newBookings(since) {
  return readTab('الحجوزات')
    .map(a => Object.assign({}, a, { created: Number(a.created) || 0 }))
    .filter(a => a.created > since)
    .sort((a, b) => a.created - b.created)
    .slice(0, 50);
}

function notifyAdmin(rec) {
  const to = getProp('ADMIN_EMAIL');
  if (!to) return;
  try {
    MailApp.sendEmail(to, 'حجز جديد: ' + rec.client,
      'العميلة: ' + rec.client + '\n' +
      'الخدمة: ' + rec.service + '\n' +
      'الموعد: ' + rec.date + ' ' + rec.time + '\n' +
      'الموظفة: ' + rec.staff + '\n' +
      'واتساب: ' + rec.wa);
  } catch (e) {
    // الإشعار بالإيميل مش هيوقف الحجز
  }
}
