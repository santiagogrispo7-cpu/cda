// Test available routes in local Supabase GoTrue
const SUPABASE_URL = 'http://127.0.0.1:54321';
const API_KEY = 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';

const routes = [
  '/auth/v1/health',
  '/auth/admin/health', 
  '/auth/admin/users',
  '/admin/users',
  '/auth/health',
  '/health'
];

async function testRoute(route) {
  try {
    const url = new URL(route, SUPABASE_URL);
    const res = await fetch(url, {
      method: 'GET',
      headers: { 'apikey': API_KEY }
    });
    const data = await res.json();
    console.log(`${route}: ${res.status} ${JSON.stringify(data).substring(0, 100)}`);
  } catch(e) {
    console.log(`${route}: ERROR ${e.message.substring(0, 50)}`);
  }
}

async function main() {
  for (const route of routes) {
    await testRoute(route);
  }
}

main();