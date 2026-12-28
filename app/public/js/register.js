import { $, api, setUpPasswordToggles, whileDisabled } from './common.js';
import { cover } from './cover.js';

const showPoster = () => $('poster').replaceChildren(cover($('name').value || 'New student', 8, 10));

// Ticks the two password rules while the student types.
function showPasswordChecks() {
  const password = $('password').value;
  $('password-hint').classList.toggle('done', password.length >= 8 && password.length <= 128);
  $('confirm-hint').classList.toggle('done', password !== '' && password === $('confirmPassword').value);
}

setUpPasswordToggles();
$('sign-in-link').search = location.search; // "?next=" is the page to open after signing in
showPoster();
$('name').addEventListener('input', showPoster);
$('password').addEventListener('input', showPasswordChecks);
$('confirmPassword').addEventListener('input', showPasswordChecks);

$('register-form').addEventListener('submit', (event) => {
  event.preventDefault();
  $('error').textContent = '';
  whileDisabled($('submit'), async () => {
    const { ok, data } = await api('POST', '/api/register', {
      name: $('name').value,
      email: $('email').value,
      password: $('password').value,
      confirmPassword: $('confirmPassword').value,
    });
    const address = new URLSearchParams(location.search);
    address.set('registered', '1');
    if (ok) location.assign(`/?${address}`);
    else $('error').textContent = data.error;
    return ok;
  });
});
