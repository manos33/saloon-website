'use strict';

const root = document.documentElement;
const header = document.querySelector('header');
const menuToggle = document.querySelector('#nav-toggle');
const language = document.querySelector('#language');
const theme = document.querySelector('#mode-toggle');

// Keep the site usable even if the browser blocks storage.
function preference(key, value) {
  try {
    if (value === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, value);
  } catch {
    return null;
  }
}

function setTheme(dark) {
  root.classList.toggle('dark', dark);
  theme.setAttribute('aria-pressed', String(dark));
}
setTheme(preference('saloon_theme') === 'dark');
theme.addEventListener('click', () => {
  const dark = !root.classList.contains('dark');
  setTheme(dark);
  preference('saloon_theme', dark ? 'dark' : 'light');
});

// Mobile navigation is a disclosure. It never locks page scrolling.
function setMenu(open) {
  header.classList.toggle('open', open);
  menuToggle.setAttribute('aria-expanded', String(open));
  if (open) document.querySelector('nav a').focus({ preventScroll: true });
}
menuToggle.addEventListener('click', () => setMenu(!header.classList.contains('open')));
document.addEventListener('click', event => {
  if (!header.contains(event.target) || event.target.closest('a')) setMenu(false);
});
header.addEventListener('focusout', event => {
  if (event.relatedTarget && !header.contains(event.relatedTarget)) setMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && header.classList.contains('open')) {
    setMenu(false);
    menuToggle.focus();
  }
});
matchMedia('(max-width: 1000px)').addEventListener('change', () => setMenu(false));

const sections = [...document.querySelectorAll('nav a[href^="#"]')].map(link => ({
  link, section: document.querySelector(link.hash)
}));
function updateHeader() {
  header.classList.toggle('scrolled', window.scrollY > 40);
  for (const { link, section } of sections) {
    const { top, bottom } = section.getBoundingClientRect();
    const atFooter = section.id === 'visit' && bottom <= innerHeight + 1;
    const active = (top <= 100 && bottom > 100) || atFooter;
    if (active) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
}
window.addEventListener('scroll', updateHeader, { passive: true });
window.addEventListener('resize', updateHeader);
updateHeader();

const translate = (english, greek) => root.lang === 'el' ? greek : english;
const scenes = [...document.querySelectorAll('.scenes img')];
let sceneIndex = 0;
async function moveScene(step) {
  sceneIndex = (sceneIndex + step + scenes.length) % scenes.length;
  const scene = scenes[sceneIndex];
  scene.loading = 'eager';
  try {
    await scene.decode();
  } catch {
    if (scene === scenes[sceneIndex]) sceneIndex = scenes.findIndex(image => image.classList.contains('current'));
    return;
  }
  // Keep the previous photo visible until the latest swipe has finished loading.
  if (scene !== scenes[sceneIndex]) return;
  for (const image of scenes) image.classList.toggle('current', image === scene);
  document.querySelector('#number').textContent = String(sceneIndex + 1).padStart(2, '0');
  document.querySelector('.track').style.setProperty('--progress', (sceneIndex + 1) / scenes.length * 100 + '%');
  document.querySelector('#scene-title').textContent = scenes[sceneIndex].alt;
}

const photos = [...document.querySelectorAll('.gallery-grid img')];
const viewer = document.querySelector('#viewer');
const enlarged = viewer.querySelector('img');
let photoIndex = 0;
function movePhoto(step) {
  photoIndex = (photoIndex + step + photos.length) % photos.length;
  const photo = photos[photoIndex];
  enlarged.src = photo.dataset.full || photo.src;
  enlarged.alt = photo.alt;
  viewer.querySelector('p').textContent = (photoIndex + 1) + ' / ' + photos.length + ' · ' + photo.alt;
}
photos.forEach((photo, index) => {
  photo.parentElement.addEventListener('click', () => {
    photoIndex = index;
    movePhoto(0);
    viewer.showModal();
  });
});
viewer.querySelector('.close').addEventListener('click', () => viewer.close());
viewer.addEventListener('click', event => {
  if (event.target === viewer) viewer.close();
});

function bindControls(container, move) {
  container.querySelector('.previous').addEventListener('click', () => move(-1));
  container.querySelector('.next').addEventListener('click', () => move(1));
  container.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft') move(-1);
    if (event.key === 'ArrowRight') move(1);
  });
  let start;
  container.addEventListener('touchstart', event => {
    start = event.touches.length === 1 ? event.touches[0] : null;
  }, { passive: true });
  container.addEventListener('touchend', event => {
    if (!start) return;
    const end = event.changedTouches[0];
    const distance = end.clientX - start.clientX;
    if (Math.abs(distance) > 55 && Math.abs(distance) > 2 * Math.abs(end.clientY - start.clientY)) {
      move(distance > 0 ? -1 : 1);
    }
    start = null;
  });
}
bindControls(document.querySelector('.hero'), moveScene);
bindControls(viewer, movePhoto);

// A service day runs from 08:00 through the midnight slot after 23:00.
const form = document.querySelector('#reservationForm');
const dateField = form.elements.date;
const timeField = form.elements.time;
const phone = form.elements.phone;
const submit = form.querySelector('button[type="submit"]');
const response = document.querySelector('#response');
const kosTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Athens', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', hourCycle: 'h23'
});

function kosNow() {
  return Object.fromEntries(kosTime.formatToParts(new Date()).map(part => [part.type, part.value]));
}

// Solar coordinates from https://aa.usno.navy.mil/faq/sun_approx
// Use Saloon's map pin and a standard sea-level sunset altitude of -0.833°.
function sunsetAtSaloon({ year, month, day }) {
  const rad = Math.PI / 180;
  const latitude = 36.8497477 * rad;
  const longitude = 27.0753703;
  const midnight = Date.UTC(year, month - 1, day);
  const j2000 = Date.UTC(2000, 0, 1, 12);
  let minutesUTC = 720;

  // Estimate at noon, then refine using the Sun's position at the estimated sunset.
  for (let pass = 0; pass < 2; pass++) {
    const days = (midnight + minutesUTC * 60000 - j2000) / 86400000;
    const anomaly = (357.529 + 0.98560028 * days) * rad;
    const mean = (280.459 + 0.98564736 * days) % 360;
    const ecliptic = (mean + 1.915 * Math.sin(anomaly) + 0.020 * Math.sin(2 * anomaly)) * rad;
    const tilt = (23.439 - 0.00000036 * days) * rad;
    const declination = Math.asin(Math.sin(tilt) * Math.sin(ecliptic));
    const rightAscension = Math.atan2(Math.cos(tilt) * Math.sin(ecliptic), Math.cos(ecliptic)) / rad;
    const equationOfTime = 4 * ((mean - rightAscension + 540) % 360 - 180);
    const hourAngle = Math.acos(
      (Math.sin(-0.833 * rad) - Math.sin(latitude) * Math.sin(declination)) /
      (Math.cos(latitude) * Math.cos(declination))
    ) / rad;
    minutesUTC = 720 + 4 * (hourAngle - longitude) - equationOfTime;
  }
  return new Date(midnight + Math.round(minutesUTC) * 60000);
}

const sunsetTime = document.querySelector('#sunset-time');
const sunsetFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Athens', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});
function updateSunset() {
  const now = kosNow();
  const today = [now.year, now.month, now.day].join('-');
  if (sunsetTime.dateTime.startsWith(today)) return;
  const sunset = sunsetAtSaloon(now);
  sunsetTime.dateTime = sunset.toISOString();
  sunsetTime.textContent = sunsetFormat.format(sunset);
  sunsetTime.parentElement.hidden = false;
}
updateSunset();
setInterval(updateSunset, 60000);
document.addEventListener('visibilitychange', updateSunset);
window.addEventListener('pageshow', updateSunset);

function validateVisit() {
  const now = kosNow();
  const today = [now.year, now.month, now.day].join('-');
  const nextOpening = Number(now.year) + (Number(now.month) > 10 ? 1 : 0) + '-04-01';
  dateField.min = today < nextOpening ? nextOpening : today;
  const month = Number(dateField.value.slice(5, 7));
  const closed = dateField.value && (month < 4 || month > 10);
  const warning = closed ? translate('Choose a date from April to October.', 'Επιλέξτε ημερομηνία από Απρίλιο έως Οκτώβριο.') : '';
  dateField.setCustomValidity(warning);
  document.querySelector('#date-note').textContent = warning;

  for (const slot of timeField.options) {
    if (!slot.value) continue;
    const hour = Number(slot.value.slice(0, 2)) || 24;
    slot.disabled = today === dateField.value && hour <= Number(now.hour);
    if (slot.selected && slot.disabled) timeField.value = '';
  }
}

function validatePhone() {
  const digits = phone.value.replace(/\D/g, '').length;
  const valid = /^\+?[\d\s().-]+$/.test(phone.value.trim()) && digits >= 7 && digits <= 15;
  phone.setCustomValidity(phone.value && !valid
    ? translate('Enter a phone number with 7 to 15 digits.', 'Συμπληρώστε αριθμό με 7 έως 15 ψηφία.') : '');
}
dateField.addEventListener('input', validateVisit);
dateField.addEventListener('focus', validateVisit);
timeField.addEventListener('focus', validateVisit);
phone.addEventListener('input', validatePhone);
window.addEventListener('pageshow', validateVisit);

const messages = {
  idle: ['', ''],
  invalid: ['Check your name, email and arrival time, or call us for help.', 'Ελέγξτε το όνομα, το email και την ώρα άφιξης ή καλέστε μας.'],
  limited: ['Too many requests. Please call +30 22420 59450.', 'Πολλά αιτήματα. Καλέστε στο +30 22420 59450.'],
  sending: ['Sending…', 'Αποστολή…'],
  sent: ['Thank you! We received your request. Please wait for our confirmation email.', 'Ευχαριστούμε! Λάβαμε το αίτημά σας. Περιμένετε το email επιβεβαίωσης.'],
  failed: ['We couldn’t verify delivery. Please call +30 22420 59450 to check your request.', 'Δεν μπορέσαμε να επιβεβαιώσουμε την αποστολή. Καλέστε στο +30 22420 59450 για να ελέγξετε το αίτημά σας.']
};
let status = 'idle';
let requestId;
function showStatus(state) {
  status = state;
  submit.disabled = state === 'sending';
  response.textContent = translate(...messages[state]);
}
form.addEventListener('input', () => {
  requestId = null;
  if (status !== 'sending') showStatus('idle');
});
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (status === 'sending') return;
  validateVisit();
  validatePhone();
  if (!form.reportValidity()) return;

  const payload = Object.fromEntries(new FormData(form));
  requestId ??= crypto.randomUUID();
  payload.id = requestId;
  payload.lang = root.lang;
  showStatus('sending');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const result = await fetch(form.action, {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify(payload), signal:controller.signal
    });
    if (result.status === 400) return showStatus('invalid');
    if (result.status === 429) return showStatus('limited');
    if (!result.ok || (await result.json()).success !== true) throw new Error('Request not accepted');
    form.reset();
    requestId = null;
    validateVisit();
    showStatus('sent');
  } catch {
    showStatus('failed');
  } finally {
    clearTimeout(timeout);
    if (submit.getBoundingClientRect().top < innerHeight && submit.getBoundingClientRect().bottom > 0) {
      response.scrollIntoView({ block: 'nearest' });
    }
  }
});

// Keep the English fallback in HTML and translate only the marked text nodes.
const translations = [...document.querySelectorAll('[data-el], [data-alt], [data-label]')].map(node => {
  const property = node.dataset.alt ? 'alt' : node.dataset.label ? 'ariaLabel' : 'textContent';
  return { node, property, en: node[property], el: node.dataset.alt || node.dataset.label || node.dataset.el };
});

function setLanguage(lang) {
  root.lang = lang === 'el' ? 'el' : 'en';
  language.value = root.lang;
  for (const entry of translations) entry.node[entry.property] = entry[root.lang];
  document.querySelector('#scene-title').textContent = scenes[sceneIndex].alt;
  validateVisit();
  validatePhone();
  showStatus(status);
  updateHeader();
}
setLanguage(preference('saloon_lang'));
language.addEventListener('change', () => {
  setLanguage(language.value);
  preference('saloon_lang', root.lang);
});
