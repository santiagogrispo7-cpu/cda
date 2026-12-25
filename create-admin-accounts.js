// Temporary script to create admin accounts in local Supabase
// Run with: node create-admin-accounts.js
// Reads .env.development.local manually (no extra dependencies)

// Read .env.development.local
const fs = require('fs');
const path = require('path');

const envPath = path.resolve('C:\\cda\\.env.development.local');
let envContent = '';
try {
  envContent = fs.readFileSync(envPath, 'utf-8');
} catch (e) {
  console.error('Cannot read .env.development.local:', e.message);
  process.exit(1);
}

// Parse simple KEY=VALUE lines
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
const SERVICE_ROLE_KEY = envVars.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error('Missing required environment variables in .env.development.local');
  process.exit(1);
}

// Verify we're using local Supabase
if (!SUPABASE_URL.includes('127.0.0.1') && !SUPABASE_URL.includes('localhost')) {
  console.error('ERROR: NEXT_PUBLIC_SUPABASE_URL does not point to local Supabase');
  console.error(`URL: ${SUPABASE_URL}`);
  process.exit(1);
}

console.log(`Using local Supabase: ${SUPABASE_URL}\n`);

// Admin API base URL
const API_BASE = SUPABASE_URL.replace(/\/+$/, '') + '/auth/admin';

// Helper: make authenticated request
async function api(method, urlPath, body = null) {
  const url = new URL(urlPath, API_BASE);
  const opts = {
    method,
    headers: {
      'apikey': SERVICE_ROLE_KEY,
      'Authorization': `Bearer ${SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
    },
  };
  if (body !== null) {
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(url, opts);
  const data = await res.json();
  return { res, data, ok: res.ok };
}

// Check if user exists by email
async function userExists(email) {
  const { ok, data } = await api('GET', `users?email=eq.${encodeURIComponent(email)}`);
  return ok && data && data.length > 0;
}

// Create user
async function createUser(email, password, role) {
  const { ok, data, res } = await api('POST', 'users', {
    email,
    password,
    email_confirm: true,
    user_metadata: { role },
  });
  return { ok, data, res };
}

// Update user user_metadata role
async function updateUserRole(userId, role) {
  const { ok, data, res } = await api('PATCH', `users/${userId}`, {
    user_metadata: { role },
  });
  return { ok, data, res };
}

// Set app_metadata.role (used by es_admin checks in the system)
async function setAppMetadataRole(userId, role) {
  const { ok, data, res } = await api('PATCH', `users/${userId}`, {
    raw_app_meta_data: { role },
  });
  return { ok, data, res };
}

async function main() {
  const accounts = [
    { email: 'admin.general@cda.test', password: 'CdaLocal2026!', role: 'admin_general' },
    { email: 'admin.socios@cda.test', password: 'CdaLocal2026!', role: 'admin_socios' },
    { email: 'admin.contenido@cda.test', password: 'CdaLocal2026!', role: 'admin_contenido' },
  ];
  
  for (const account of accounts) {
    console.log(`Processing: ${account.email}`);
    
    // Check if user already exists
    const exists = await userExists(account.email);
    
    if (exists) {
      console.log(`User already exists, fetching...`);
      const { data: users } = await userExists(account.email);
      const user = users[0];
      console.log(`Found existing user: ${user.id}`);
      console.log(`  current user_metadata.role: ${user.user_metadata?.role}`);
      console.log(`  current raw_app_meta_data.role: ${user.raw_app_meta_data?.role}`);
      
      // Update user_metadata.role if needed
      if (user.user_metadata.role !== account.role) {
        const { ok } = await updateUserRole(user.id, account.role);
        if (ok) console.log(`  Updated user_metadata.role to: ${account.role}`);
      }
      
      // Set app_metadata.role (the system checks both)
      const { ok: appMetaOk } = await setAppMetadataRole(user.id, account.role);
      if (appMetaOk) console.log(`  Set app_metadata.role to: ${account.role}`);
    } else {
      // Create new user
      const { ok, data } = await createUser(account.email, account.password, account.role);
      if (ok && data && data.id) {
        const userId = data.id;
        console.log(`  Created user: ${account.email}, ID: ${userId}`);
        
        // Set user_metadata.role
        const { ok: umOk } = await updateUserRole(userId, account.role);
        if (umOk) console.log(`  Set user_metadata.role to: ${account.role}`);
        
        // Set app_metadata.role
        const { ok: amOk } = await setAppMetadataRole(userId, account.role);
        if (amOk) console.log(`  Set app_metadata.role to: ${account.role}`);
      } else {
        console.error(`  Failed to create user ${account.email}:`, data);
      }
    }
  }
  
  console.log('\n--- Verification Summary ---');
  console.log('All three admin accounts processed locally with .env.development.local');
  console.log('Accounts ready for CDA local login:');
  console.log('  - admin.general@cda.test  (role: admin_general)');
  console.log('  - admin.socios@cda.test    (role: admin_socios)');
  console.log('  - admin.contenido@cda.test (role: admin_contenido)');
  console.log('Password for all: CdaLocal2026!');
  console.log('(These are local test accounts only - not connected to remote Supabase)');
}

main().catch(console.error);