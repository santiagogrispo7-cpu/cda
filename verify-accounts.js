// Quick verification: check if we can create accounts via signup
const fetch = require ? new Function('') : fetch; // use built-in

// Actually Node 26 has built-in fetch, let's just test
(async () => {
  try {
    const url = 'http://127.0.0.1:54321/auth/v1/signup';
    const body = JSON.stringify({email: 'verify@cda.local', password: 'Test123!'});
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'apikey': 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH',
        'Content-Type': 'application/json'
      },
      body: body
    });
    const data = await res.json();
    console.log('Signup result:', res.status, data.user ? 'user=' + data.user.email : 'no user');
  } catch(e) {
    console.error('Error:', e.message);
  }
})();