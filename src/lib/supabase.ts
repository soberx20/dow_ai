import { createClient } from '@supabase/supabase-js';

// Use valid placeholder URLs and keys to prevent build-time crashes of createClient.
// Runtime calls will be bypassed or failed gracefully by db.ts checks.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.dummy-payload.dummy-signature';

// Verify variables
if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.warn(
    'Supabase environment variables are missing! API routes will run in mock-database fallback mode.'
  );
}

// We use the admin client (service_role) because the Next.js API acts as the secure gatekeeper.
// The public client should not be used in this server-to-server middleware pattern.
export const supabase = createClient(supabaseUrl, supabaseServiceKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
  db: {
    schema: 'public',
  },
});

