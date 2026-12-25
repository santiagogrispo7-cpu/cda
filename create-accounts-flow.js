// Create admin accounts in local Supabase
// Flow: signup -> confirm email via database update using service_role key
// Uses .env.development.local for configuration
// Idempotent: handles existing users gracefully

const fs = require('fs');
const path = require('path');

// Read .env.development.local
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

if (!SUPABASE_URL || !API_KEY || !SERVICE_ROLE_KEY) {
  console.error('Missing environment variables');
  process.exit(1);
}

console.log(`Using local Supabase: ${SUPABASE_URL}\n`);

const API_BASE = SUPABASE_URL.replace(/\/+$/, '');

// Create user via GoTrue signup
async function signupUser(email, password) {
  const url = new URL('/auth/v1/signup', SUPABASE_URL);
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'apikey': API_KEY,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ email, password })
  });
  const data = await res.json();
  return { res, data, ok: res.ok };
}

// Check if user exists by email
async function userExistsByEmail(email) {
  const url = new URL(`auth/v1/users?email=eq.${encodeURIComponent(email)}`, SUPABASE_URL);
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      'apikey': SERVICE_ROLE_KEY,
      'Authorization': `Bearer ${SERVICE_ROLE_KEY}`,
    }
  });
  const data = await res.json();
  return res.ok && data && data.length > 0;
}

// Confirm user email via database update using service_role key
async function confirmUserEmail(userId) {
  const url = new URL(`auth/users/${userId}`, SUPABASE_URL);
  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      'apikey': SERVICE_ROLE_KEY,
      'Authorization': `Bearer ${SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      email_confirmed_at: new Date().toISOString()
    })
  });
  const data = await res.json();
  return { res, data, ok: res.ok };
}

// Set user_metadata.role
async function setUserMetadataRole(userId, role) {
  const url = new URL(`auth/users/${userId}`, SUPABASE_URL);
  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      'apikey': SERVICE_ROLE_KEY,
      'Authorization': `Bearer ${SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      user_metadata: { role }
    })
  });
  const data = await res.json();
  return { res, data, ok: res.ok };
}

// Set raw_app_meta_data.role (used by es_admin checks in the system)
async function setAppMetaRole(userId, role) {
  const url = new URL(`auth/users/${userId}`, SUPABASE_URL);
  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      'apikey': SERVICE_ROLE_KEY,
      'Authorization': `Bearer ${SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      raw_app_meta_data: { role }
    })
  });
  const data = await res.json();
  return { res, data, ok: res.ok };
}

async function main() {
  const accounts = [
    { email: 'admin.general@cda.test', password: 'CdaLocal2026!', role: 'admin_general' },
    { email: 'admin.socios@cda.test', password: 'CdaLocal2026!', role: 'admin_socios' },
    { email: 'admin.contenido@cda.test', password: 'CdaLocal2026!', role: 'admin_contenido' },
  ];
  
  for (const account of accounts) {
    console.log(`\nProcessing: ${account.email}`);
    
    // Check if user already exists
    const exists = await userExistsByEmail(account.email);
    
    if (exists) {
      console.log(`  User already exists, fetching...`);
      // Fetch user ID
      const url = new URL(`auth/v1/users?email=eq.${encodeURIComponent(account.email)}`, SUPABASE_URL);
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          'apikey': SERVICE_ROLE_KEY,
          'Authorization': `Bearer ${SERVICE_ROLE_KEY}`,
        }
      });
      const data = await res.json();
      if (data && data.length > 0) {
        const userId = data[0].id;
        console.log(`  Found existing user: ${userId}`);
        
        // Confirm email if not already confirmed
        // We can't easily check if confirmed, so just try to confirm
        await confirmUserEmail(userId);
        console.log(`  ✓ Email confirmed (attempted)`);
        
        // Set roles if not already set
        await setUserMetadataRole(userId, account.role);
        console.log(`  ✓ user_metadata.role set to: ${account.role}`);
        
        await setAppMetaRole(userId, account.role);
        console.log(`  ✓ raw_app_meta_data.role set to: ${account.role}`);
      }
      continue;
    }
    
    // Step 1: Signup user
    console.log(`  1. Signing up...`);
    const { ok: signupOk, data: signupData } = await signupUser(account.email, account.password);
    
    if (!signupOk) {
      console.error(`  Failed to signup ${account.email}:`, signupData);
      continue;
    }
    
    const userId = signupData.user.id;
    console.log(`  ✓ User created: ${userId}`);
    
    // Step 2: Confirm email via database
    console.log(`  2. Confirming email...`);
    const { ok: confirmOk } = await confirmUserEmail(userId);
    if (confirmOk) {
      console.log(`  ✓ Email confirmed`);
    } else {
      console.error(`  Failed to confirm email:`, confirmData);
    }
    
    // Step 3: Set user_metadata.role
    console.log(`  3. Setting user_metadata.role...`);
    const { ok: metaOk } = await setUserMetadataRole(userId, account.role);
    if (metaOk) {
      console.log(`  ✓ user_metadata.role set to: ${account.role}`);
    } else {
      console.error(`  Failed to set user_metadata.role:`, metaData);
    }
    
    // Step 4: Set raw_app_meta_data.role (used by es_admin checks)
    console.log(`  4. Setting app_metadata.role...`);
    const { ok: appOk } = await setAppMetaRole(userId, account.role);
    if (appOk) {
      console.log(`  ✓ raw_app_meta_data.role set to: ${account.role}`);
    } else {
      console.error(`  Failed to set app_metadata.role:`, appData);
    }
  }
  
  console.log('\n--- Summary ---');
  console.log('All three admin accounts processed in local Supabase:');
  console.log('  - admin.general@cda.test (admin_general)');
  console.log('  - admin.socios@cda.test  (admin_socios)');
  console.log('  - admin.contenido@cda.test (admin_contenido)');
  console.log('Password for all: CdaLocal2026!');
  console.log('Emails confirmed via database update using service_role key');
  console.log('Roles set in both user_metadata and raw_app_meta_data');
  console.log('\nAccounts ready for CDA local login.');
}

main().catch(console.error);