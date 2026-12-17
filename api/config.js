// Vercel Serverless Function: expose only the Supabase project URL and
// browser-safe publishable/anon key. Never put service_role/secret keys here.
export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');

  const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '';

  if (!supabaseUrl || !supabaseAnonKey) {
    return res.status(503).json({
      error: 'Supabase belum dikonfigurasi. Atur SUPABASE_URL dan SUPABASE_ANON_KEY di Vercel.'
    });
  }

  return res.status(200).json({
    supabaseUrl,
    supabaseAnonKey,
    source: 'vercel-env'
  });
}
