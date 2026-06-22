import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

// Fallback logic for when environment variables are not set
// We create a dummy client to prevent runtime crashes, but it won't actually work for requests.
const isConfigured = supabaseUrl !== '' && supabaseAnonKey !== '';

if (!isConfigured) {
  console.warn('Supabase URL or Anon Key is missing. Supabase is not configured properly.');
}

export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-key'
);

export const checkSupabaseConfigured = () => isConfigured;
