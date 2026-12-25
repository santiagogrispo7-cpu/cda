// Test signup endpoint
const SUPABASE_URL = 'http://127.0.0.1:54321';
const API_KEY = 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';

async function test() {
  const url = new URL('/auth/v1/signup', SUPABASE_URL);
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'apikey': API_KEY,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      email: 'test@test.com',
      password: 'Test123!'
    })
  });
  const data = await res.json();
  console.log(`Status: ${res.status}`);
  console.log(`Response: ${JSON.stringify(data).substring(0, 300)}`);
}

test();