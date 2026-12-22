// Shared helpers used by every page.
import { cover, svg } from './cover.js';

export const $ = (id) => document.getElementById(id);

const TIMEOUT_MS = 15_000;
const OFFLINE = 'Could not reach the server. Check your connection and try again.';
export const SESSION_ENDED = 'Your session ended. Sign in again in a new tab, then save again here.';

// The editor and the exam keep unsaved work on the page when the session ends.
let leaveWhenSignedOut = true;
export const stayWhenSignedOut = () => {
  leaveWhenSignedOut = false;
};

// Calls the API and always returns { ok, status, data }. On failure data.error holds a
// message for the user, also when there is no connection or the reply is not JSON.
export async function api(method, url, body) {
  let response;
  try {
    response = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { ok: false, status: 0, data: { error: OFFLINE } };
  }
  const { ok, status } = response;
  if (status === 401 && url !== '/api/login') {
    // After signing in, the login page brings the visitor back here.
    if (leaveWhenSignedOut)
      location.replace(`/?next=${encodeURIComponent(location.pathname + location.search)}`);
    return { ok, status, data: { error: SESSION_ENDED } };
  }
  if (status === 204) return { ok, status, data: null };
  try {
    return { ok, status, data: await response.json() };
  } catch {
    const error = `The server sent an unexpected reply (${status}). Please try again.`;
    return { ok: false, status, data: { error } };
  }
}

// ---------- building the page ----------

// Creates an element. Text goes in as textContent, so user input is never run as HTML.
export function el(tag, { text, className, ...attributes } = {}, children = []) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

// An icon from icons.svg. Icons are decoration: the text beside them says the same.
export function icon(name) {
  const node = svg('svg', { class: 'icon', 'aria-hidden': 'true' });
  node.append(svg('use', { href: `/icons.svg#${name}` }));
  return node;
}

// A button that shows only an icon. The label is its name and its tooltip.
export function iconButton(name, label, onClick) {
  const button = el(
    'button',
    { type: 'button', className: 'icon-button', 'aria-label': label, title: label },
    [icon(name)]
  );
  button.addEventListener('click', onClick);
  return button;
}

export const withIcon = (name, text, className = 'fact') =>
  el('span', { className }, [icon(name), el('span', { text })]);

// Fills a table. "columns" are the headings. On a phone each row becomes a card, and the
// headings are shown beside the cells. The roles keep it a table for screen readers then.
export function fillTable(body, columns, rows) {
  body.replaceChildren(
    ...rows.map((cells) =>
      el(
        'tr',
        { role: 'row' },
        cells.map((cell, i) => el('td', { role: 'cell', 'data-label': columns[i] }, [cell]))
      )
    )
  );
}

export const outcome = ({ passed }) =>
  withIcon(passed ? 'check' : 'cross', passed ? 'Pass' : 'Fail', `outcome ${passed ? 'good' : 'bad'}`);

// A percentage with a small bar.
export function meter(percent, className = '') {
  const fill = el('span', { className });
  fill.style.width = `${percent}%`;
  return el('span', { className: 'meter', 'aria-hidden': 'true' }, [fill]);
}

export const score = (result) => `${result.score} / ${result.total} (${result.percent}%)`;

export const count = (number, word) => `${number} ${word}${number === 1 ? '' : 's'}`;

export const formatDate = (time) =>
  new Date(time).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

// ---------- downloading ----------

// One quoted cell. A leading = + - or @ would run as a formula in Excel, so it gets a ' in front.
function csvCell(value) {
  const text = String(value).replaceAll('"', '""');
  return `"${/^[=+\-@]/.test(text) ? "'" : ''}${text}"`;
}

// Saves a table as a file that Excel opens. "lines" is a list of rows, the headings first.
export function downloadCsv(fileName, lines) {
  const csv = lines.map((line) => line.map(csvCell).join(',')).join('\r\n');
  // The first character tells Excel that the file is UTF-8.
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv' }));
  // Some browsers change a space in a file name, so there is none.
  el('a', { href: url, download: fileName.replaceAll(' ', '-') }).click();
  URL.revokeObjectURL(url);
}

// ---------- messages and buttons ----------

export function showNotice(text) {
  $('notice').textContent = text;
  $('notice').hidden = false;
}

// Reads a word such as "?saved=1" from the address once, so a refresh does not repeat the message.
export function takeFromAddress(name) {
  const address = new URL(location.href);
  const value = address.searchParams.get(name);
  address.searchParams.delete(name);
  if (value !== null) history.replaceState(null, '', address);
  return value;
}

// Keeps a button off while its request is running, so a double click sends only one.
// When the action returns true the page is about to change, and the button stays off.
export async function whileDisabled(button, action) {
  button.disabled = true;
  const leaving = await action();
  if (!leaving) button.disabled = false;
}

export function setUpPasswordToggles() {
  for (const button of document.querySelectorAll('.password-toggle')) {
    const input = $(button.getAttribute('aria-controls'));
    button.addEventListener('click', () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      button.textContent = show ? 'Hide' : 'Show';
      button.setAttribute('aria-label', show ? 'Hide characters' : 'Show characters');
    });
  }
}

// ---------- header ----------

// A small round picture for a person, drawn like a quiz cover.
export const avatar = (name) => el('span', { className: 'avatar' }, [cover(name, 2, 2)]);

// Shows who is signed in and makes "Sign out" work. Returns the server's reply about the user.
export async function setUpHeader() {
  $('logout').addEventListener('click', async () => {
    const { ok, data } = await api('POST', '/api/logout');
    if (ok) location.assign('/');
    else $('error').textContent = data.error;
  });
  const me = await api('GET', '/api/me');
  if (me.ok) $('user').replaceChildren(avatar(me.data.name), el('span', { text: me.data.name }));
  return me;
}
