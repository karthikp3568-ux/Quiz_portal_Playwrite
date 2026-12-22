import { $, api, setUpHeader, showNotice, whileDisabled } from './common.js';

const FIELDS = ['currentPassword', 'newPassword', 'confirmPassword'];

$('password-form').addEventListener('submit', (event) => {
  event.preventDefault();
  $('password-error').textContent = '';
  whileDisabled($('save'), async () => {
    const body = Object.fromEntries(FIELDS.map((id) => [id, $(id).value]));
    const { ok, data } = await api('PUT', '/api/me/password', body);
    if (ok) {
      for (const id of FIELDS) $(id).value = '';
      showNotice('Password changed. You are signed out on every other device.');
    } else {
      $('password-error').textContent = data.error;
    }
  });
});

const me = await setUpHeader();
if (me.ok) {
  const { name, email, role, demo } = me.data;
  $('name').textContent = name;
  $('email').textContent = email;
  $('back').lastChild.textContent = role === 'teacher' ? ' Back to teacher panel' : ' Back to dashboard';
  $('demo-text').hidden = !demo;
  $('password-form').hidden = demo;
  $('password-section').hidden = false;
} else {
  $('error').textContent = me.data.error;
}
