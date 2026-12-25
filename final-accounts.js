// Final attempt: create 3 admin accounts in local Supabase
// Using signup flow + direct database updates via service_role

const fs = require('fs');
const path = require('path');

const envPath = path.resolve('C:\\cda\\.env.development.local');
let envContent = fs.readFileSync(envPath, 'utf-8');
const envVars = {};
for (const line of envContent.split('\n')) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) continue;
  const eqIdx = trimmed.indexOf('=');
  if (eqIdx === -1) continue;
  const key = trimmed.substring(0, eqIdx).trim();
  const value = trimmed.substring(eqIdx + 1).trim();
  envVars[key] = value;
}

const SUPABASE_URL = envVars.NEXT_PUBLIC_SUPABASE_URL;
const API_KEY = envVars.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const SERVICE_ROLE_KEY = envVars.SUPABASE_SERVICE_ROLE_KEY;

console.log(`URL: ${SUPABASE_URL}\n`);

const BASE = SUPABASE_URL.replace(/\/+$/, '');

async function api(method, urlPath, body) {
  const url = new URL(urlPath, BASE);
  const opts = {
    method,
    headers: {
      'apikey': SERVICE_ROLE_KEY,
      'Authorization': `Bearer ${SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
    },
  };
  if (body !== null) opts.body = JSON.stringify(body);
  const res = await fetch(url, opts);
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { res, data, ok: res.ok, text };
}

// Try: create user via GoTrue signup
async function createUser(email, password) {
  const { ok, data } = await api('POST', '/auth/v1/signup', { email, password });
  if (ok && data && data.user) return { ok, userId: data.user.id, email: data.user.email };
  if (ok && data && data.id) return { ok, userId: data.id, email };
  return { ok, error: data };
}

// Try: update user metadata via auth.users API
async function updateUser(userId, fields) {
  const { ok, data } = await api('PATCH', `/auth/users/${userId}`, fields);
  return { ok, data };
}

async function main() {
  const accounts = [
    { email: 'admin.general@cda.test', password: 'CdaLocal2026!', role: 'admin_general' },
    { email: 'admin.socios@cda.test', password: 'CdaLocal2026!', role: 'admin_socios' },
    { email: 'admin.contenido@cda.test', password: 'CdaLocal2026!', role: 'admin_contenido' },
  ];

  for (const acct of accounts) {
    console.log(`\n--- ${acct.email} ---`);
    
    // Check if user already exists by trying signup (will get user_already_exists error)
    const { ok, userId, error } = await createUser(acct.email, acct.password);
    
    if (error && error.error_code === 'user_already_exists') {
      console.log(`  User already exists, getting ID...`);
      // Try to find user by email using the users endpoint
      const { ok: listOk, data: users } = await api('GET', '/auth/v1/users?email=' + encodeURIComponent(acct.email), null);
      if (listOk && users && users.length > 0) {
        userId = users[0].id;
        console.log(`  Found user ID: ${userId}`);
      } else {
        // Try direct database query
        const { ok: dbOk, data: dbData } = await api('GET', '/rest/v1/auth.users?email=eq.' + encodeURIComponent(acct.email), null);
        if (dbOk && dbData && dbData.length > 0) {
          userId = dbData[0].id;
          console.log(`  Found user via DB: ${userId}`);
        }
      }
    }
    
    if (!userId) {
      console.error(`  Could not get user ID for ${acct.email}`);
      continue;
    }
    
    console.log(`  User ID: ${userId}`);
    
    // Confirm email
    console.log(`  Confirming email...`);
    const { ok: confirmOk } = await updateUser(userId, { email_confirmed_at: new Date().toISOString() });
    if (confirmOk) {
      console.log(`  ✓ Email confirmed`);
    } else {
      console.error(`  Failed to confirm email`);
    }
    
    // Set raw_app_meta_data.role (this is what the system checks)
    console.log(`  Setting raw_app_meta_data.role = ${acct.role}...`);
    const { ok: metaOk } = await updateUser(userId, { raw_app_meta_data: { role: acct.role } });
    if (metaOk) {
      console.log(`  ✓ raw_app_meta_data.role set`);
    } else {
      console.error(`  Failed to set raw_app_meta_data.role`);
    }
    
    // Also set user_metadata.role (for good measure, even though system checks app_metadata)
    console.log(`  Setting user_metadata.role = ${acct.role}...`);
    const { ok: meta2Ok } = await updateUser(userId, { user_metadata: { role: acct.role } });
    if (meta2Ok) {
      console.log(`  ✓ user_metadata.role set`);
    } else {
      console.error(`  Failed to set user_metadata.role`);
    }
  }
  
  console.log('\n--- Done ---');
}

main().catch(console.error);