import { createClient } from '@supabase/supabase-js';

const url = import.meta.env?.VITE_SUPABASE_URL || '';
const key = import.meta.env?.VITE_SUPABASE_ANON_KEY || '';

export const isSupabaseConfigured = Boolean(url && key);

export const supabase = isSupabaseConfigured
  ? createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    })
  : null;

export const supabaseUrl = url;

export function formatAuthError(err) {
  const msg = err?.message || String(err || 'Authentication error');
  if (/invalid login credentials/i.test(msg)) return 'Incorrect email or password. Please check and try again.';
  if (/email not confirmed/i.test(msg)) return 'Please verify your email address first using the link sent to your inbox.';
  if (/user already registered/i.test(msg)) return 'An account with this email already exists. Try logging in or resetting your password.';
  if (/rate limit/i.test(msg)) return 'Too many attempts. Please wait a minute before trying again.';
  return msg;
}
