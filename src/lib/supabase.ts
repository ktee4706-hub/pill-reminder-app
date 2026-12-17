import 'react-native-url-polyfill/auto';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';
import { supabaseSessionStorage } from './supabaseStorage';

const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, unknown>;

const supabaseUrl =
  process.env.EXPO_PUBLIC_SUPABASE_URL ||
  (typeof extra.supabaseUrl === 'string' ? extra.supabaseUrl : '') ||
  '';

const supabaseAnonOrPublishableKey =
  process.env.EXPO_PUBLIC_SUPABASE_KEY ||
  (typeof extra.supabaseKey === 'string' ? extra.supabaseKey : '') ||
  '';

export function getSupabaseConfigDiagnostics(): {
  configured: boolean;
  missingVars: string[];
  hasUrl: boolean;
  hasKey: boolean;
} {
  const missingVars: string[] = [];
  if (!supabaseUrl) missingVars.push('EXPO_PUBLIC_SUPABASE_URL');
  if (!supabaseAnonOrPublishableKey) missingVars.push('EXPO_PUBLIC_SUPABASE_KEY');
  return {
    configured: missingVars.length === 0,
    missingVars,
    hasUrl: Boolean(supabaseUrl),
    hasKey: Boolean(supabaseAnonOrPublishableKey),
  };
}

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonOrPublishableKey);

if (!isSupabaseConfigured) {
  const { missingVars } = getSupabaseConfigDiagnostics();
  console.warn(
    `[Supabase] Cloud sync disabled — missing environment variable(s): ${missingVars.join(', ')}. ` +
      'For EAS builds, configure them via EAS Environment Variables or .env.'
  );
}

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonOrPublishableKey, {
      auth: {
        storage: supabaseSessionStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    })
  : null;
