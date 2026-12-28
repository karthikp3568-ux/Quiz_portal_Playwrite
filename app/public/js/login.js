import { $, api, setUpPasswordToggles, showNotice, takeFromAddress, whileDisabled } from './common.js';
import { cover } from './cover.js';

async function signIn(button, url, body) {
  $('error').textContent = '';
  await whileDisabled(button, async () => {
    const { ok, data } = await api('POST', url, body);
    // The server sends each role to its own home page, or back to the page in "?next=".
    if (ok) location.assign(`/${location.search}`);
    else $('error').textContent = data.error;
    return ok;
  });
}

$('poster').append(cover('Quiz Portal', 8, 10));
setUpPasswordToggles();
if (takeFromAddress('registered')) showNotice('Account created. Please sign in.');
$('register-link').search = location.search; // "?next=" is the page to open after signing in

$('login-form').addEventListener('submit', (event) => {
  event.preventDefault();
  signIn($('submit'), '/api/login', { email: $('email').value, password: $('password').value });
});

for (const button of document.querySelectorAll('[data-role]')) {
  button.addEventListener('click', () => signIn(button, '/api/demo-login', { role: button.dataset.role }));
}

const config = await api('GET', '/api/config');
$('demo').hidden = !(config.ok && config.data.demo);
