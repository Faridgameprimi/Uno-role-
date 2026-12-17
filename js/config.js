/* =====================================================================
 * Runtime Supabase Configuration Loader
 * Urutan prioritas:
 * 1) Override tersimpan di browser (tombol DB di navbar)
 * 2) Vercel / Netlify Serverless Function: /api/config
 * 3) Fallback inline di bawah (opsional untuk GitHub Pages statis)
 * ===================================================================== */
window.UNO_CONFIG_FALLBACK = {
  supabaseUrl: '',
  supabaseAnonKey: ''
};

window.UnoConfig = (function () {
  const OVERRIDE_KEY = 'uno_role_supabase_override_v1';
  let cached = null;

  function clean(s) { return String(s || '').trim(); }

  function getOverride() {
    try {
      const raw = localStorage.getItem(OVERRIDE_KEY);
      if (!raw) return null;
      const o = JSON.parse(raw);
      if (o && clean(o.supabaseUrl) && clean(o.supabaseAnonKey)) {
        return { supabaseUrl: clean(o.supabaseUrl), supabaseAnonKey: clean(o.supabaseAnonKey), source: 'local-override' };
      }
    } catch (_) {}
    return null;
  }

  function setOverride(url, anonKey) {
    if (!clean(url) || !clean(anonKey)) {
      localStorage.removeItem(OVERRIDE_KEY);
      cached = null;
      return;
    }
    localStorage.setItem(OVERRIDE_KEY, JSON.stringify({
      supabaseUrl: clean(url).replace(/\/+$/, '').replace(/\/rest\/v1$/i, ''),
      supabaseAnonKey: clean(anonKey)
    }));
    cached = null;
  }

  async function resolve() {
    if (cached) return cached;
    const ov = getOverride();
    if (ov) { cached = ov; return cached; }

    if (location.protocol.startsWith('http')) {
      try {
        const res = await fetch('/api/config', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (clean(data.supabaseUrl) && clean(data.supabaseAnonKey)) {
            cached = {
              supabaseUrl: clean(data.supabaseUrl).replace(/\/+$/, '').replace(/\/rest\/v1$/i, ''),
              supabaseAnonKey: clean(data.supabaseAnonKey),
              source: data.source || 'server-env'
            };
            return cached;
          }
        }
      } catch (_) {}
    }

    const fb = window.UNO_CONFIG_FALLBACK || {};
    if (clean(fb.supabaseUrl) && clean(fb.supabaseAnonKey)) {
      cached = {
        supabaseUrl: clean(fb.supabaseUrl).replace(/\/+$/, '').replace(/\/rest\/v1$/i, ''),
        supabaseAnonKey: clean(fb.supabaseAnonKey),
        source: 'inline-fallback'
      };
      return cached;
    }

    cached = { supabaseUrl: '', supabaseAnonKey: '', source: 'unconfigured' };
    return cached;
  }

  return { resolve, getOverride, setOverride, OVERRIDE_KEY };
})();
