import { ack, fetchIncidents } from './api.js';

const list = document.querySelector('[data-testid="incident-list"]');
const loader = document.querySelector('[data-testid="loader"]');
const empty = document.querySelector('[data-testid="empty"]');
const error = document.querySelector('#error');
const acknowledgements = new Map();
const locale = new Intl.Locale(navigator.language).maximize();
const european = new Set('AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE'.split(' '));
const clock = new Intl.DateTimeFormat(european.has(locale.region) ? 'en-GB' : navigator.language, {
  day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
});
document.querySelector('#zone').textContent = clock.resolvedOptions().timeZone;

function field(tag, className, value) {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = value;
  return node;
}

function action(id) {
  const state = acknowledgements.get(id);
  if (state === 'acked') {
    const mark = field('span', 'acked', '✓ Acked');
    mark.dataset.testid = 'acked';
    return mark;
  }
  const button = field('button', '', state === 'pending' ? 'Saving…' : state === 'failed' ? 'Retry Ack' : 'Ack');
  button.dataset.testid = 'ack';
  button.disabled = state === 'pending';
  button.addEventListener('click', async () => {
    acknowledgements.set(id, 'pending');
    button.disabled = true;
    button.textContent = 'Saving…';
    try {
      const result = await ack(id);
      acknowledgements.set(id, result.id === id ? 'acked' : 'failed');
    } catch {
      acknowledgements.set(id, 'failed');
    }
    button.replaceWith(action(id));
  });
  return button;
}

function render(incidents) {
  const rows = new Map(Array.from(list.children, row => [row.dataset.id, row]));
  let next = list.firstElementChild;
  for (const { id, severity, service, region, summary, openedAt } of incidents) {
    let row = rows.get(id);
    if (!row) {
      row = document.createElement('li');
      row.dataset.testid = 'incident-row';
      row.dataset.id = id;
      row.append(field('span', 'id', id), field('span', 'sev', ''),
        field('span', 'what', ''), document.createElement('time'), action(id));
    }
    rows.delete(id);
    row.className = 'row ' + severity;
    row.querySelector('.sev').textContent = severity;
    row.querySelector('.what').textContent = [service, region, summary].join(' · ');
    const time = row.querySelector('time');
    time.dateTime = openedAt;
    time.textContent = clock.format(new Date(openedAt));
    if (row !== next) list.insertBefore(row, next);
    next = row.nextElementSibling;
  }
  for (const row of rows.values()) row.remove();
  empty.hidden = incidents.length !== 0;
  loader.remove();
}

const newBar = document.querySelector('[data-testid="new-bar"]');
let visibleIds;
let latest = [];

function showLatest() {
  render(latest);
  visibleIds = new Set(latest.map(incident => incident.id));
  newBar.hidden = true;
}

newBar.addEventListener('click', showLatest);

let refreshing = false;
async function refresh() {
  if (refreshing) return;
  refreshing = true;
  try {
    const page = await fetchIncidents();
    latest = page.incidents;
    if (!visibleIds) {
      showLatest();
    } else {
      const count = latest.filter(incident => !visibleIds.has(incident.id)).length;
      newBar.textContent = count + ' new';
      newBar.hidden = count === 0;
    }
    error.hidden = true;
  } catch {
    error.textContent = 'Could not refresh incidents. Retrying…';
    error.hidden = false;
  } finally {
    refreshing = false;
  }
}

refresh();
setInterval(refresh, 2000);
