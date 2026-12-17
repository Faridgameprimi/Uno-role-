import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import JSZip from 'npm:jszip';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const safeId = (v: unknown) => String(v ?? '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, msg: 'Method not allowed' }, 405);
  const url = Deno.env.get('SUPABASE_URL')!, anon = Deno.env.get('SUPABASE_ANON_KEY')!, service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const authHeader = req.headers.get('Authorization') || '';
  const userClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
  const { data: { user }, error: userErr } = await userClient.auth.getUser();
  if (userErr || !user) return json({ ok: false, msg: 'Sesi login tidak valid.' }, 401);
  if (user.app_metadata?.role !== 'admin') return json({ ok: false, msg: 'Akses ditolak. Admin diperlukan.' }, 403);
  const admin = createClient(url, service, { auth: { persistSession: false } });
  try {
    const body = await req.json();
    switch (body.action) {
      case 'overview': {
        const [{ count: users }, { count: roles }, { data: modes }] = await Promise.all([
          admin.from('profiles').select('*', { count: 'exact', head: true }),
          admin.from('role_catalog').select('*', { count: 'exact', head: true }),
          admin.from('game_mode_settings').select('*')
        ]);
        return json({ ok: true, users: users || 0, roles: roles || 0, modes: modes || [] });
      }
      case 'list-users': {
        const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: Math.min(100, Math.max(1, Number(body.limit) || 50)) });
        if (error) throw error;
        const ids = (data.users || []).map(x => x.id);
        const { data: profiles } = ids.length ? await admin.from('profiles').select('id,username,display_name,elo,level').in('id', ids) : { data: [] };
        const pm = new Map((profiles || []).map(x => [x.id, x]));
        return json({ ok: true, users: (data.users || []).map(u => ({ id: u.id, email: u.email, created_at: u.created_at, banned_until: u.banned_until, role: u.app_metadata?.role || 'player', profile: pm.get(u.id) || null })) });
      }
      case 'set-user-role': {
        const id = String(body.userId || ''); if (!id) return json({ ok: false, msg: 'userId wajib.' }, 400);
        const role = body.role === 'admin' ? 'admin' : 'player';
        const { data: target, error: getErr } = await admin.auth.admin.getUserById(id); if (getErr || !target.user) throw getErr || new Error('Akun tidak ditemukan.');
        const { error } = await admin.auth.admin.updateUserById(id, { app_metadata: { ...(target.user.app_metadata || {}), role } }); if (error) throw error;
        return json({ ok: true, msg: `Role akun diperbarui: ${role}.` });
      }
      case 'ban-user': {
        const id = String(body.userId || ''); if (!id || id === user.id) return json({ ok: false, msg: 'Target tidak valid.' }, 400);
        const duration = body.banned ? `${Math.max(1, Math.min(8760, Number(body.hours) || 24))}h` : 'none';
        const { error } = await admin.auth.admin.updateUserById(id, { ban_duration: duration }); if (error) throw error;
        return json({ ok: true, msg: body.banned ? `Akun dibatasi selama ${duration}.` : 'Pembatasan akun dicabut.' });
      }
      case 'update-mode': {
        const mode = body.mode === 'ranked' ? 'ranked' : 'classic';
        const cards = Math.max(3, Math.min(20, Number(body.startingCards) || 7));
        const seconds = Math.max(5, Math.min(120, Number(body.turnSeconds) || 20));
        const { error } = await admin.from('game_mode_settings').upsert({ mode, starting_cards: cards, turn_seconds: seconds, updated_at: new Date().toISOString() });
        if (error) throw error;
        return json({ ok: true, msg: `Pengaturan ${mode} disimpan.` });
      }
      case 'create-role': {
        const role = body.role || {}; const id = safeId(role.id);
        if (!/^[a-z0-9_-]{3,32}$/.test(id) || !String(role.name || '').trim() || !String(role.description || '').trim()) return json({ ok: false, msg: 'ID, nama dan deskripsi role wajib.' }, 400);
        const allowed = ['draw_one','skip_next','reverse','shield_once','none'];
        const effect = allowed.includes(role.effect) ? role.effect : 'none';
        const { error } = await admin.from('role_catalog').upsert({ id, name: String(role.name).slice(0,40), description: String(role.description).slice(0,400), short: String(role.short || '').slice(0,100), effect, image_url: role.imageUrl || null, is_custom: true, created_by: user.id });
        if (error) throw error;
        return json({ ok: true, msg: 'Role baru ditambahkan ke katalog.' });
      }
      case 'import-role-zip': {
        const encoded = String(body.base64 || '');
        if (!encoded || encoded.length > 8_000_000) return json({ ok: false, msg: 'ZIP kosong atau melebihi 6 MB.' }, 400);
        const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
        const zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
        const manifestFile = zip.file('role.json') || zip.file('manifest.json');
        if (!manifestFile) return json({ ok: false, msg: 'ZIP harus berisi role.json atau manifest.json.' }, 400);
        const manifest = JSON.parse(await manifestFile.async('string'));
        const id = safeId(manifest.id);
        if (!/^[a-z0-9_-]{3,32}$/.test(id) || !manifest.name || !manifest.description) return json({ ok: false, msg: 'Manifest memerlukan id, name dan description.' }, 400);
        const imageName = String(manifest.image || 'role.png').replace(/^\/+/, '');
        const imageFile = zip.file(imageName);
        let imageUrl: string | null = null;
        if (imageFile) {
          const imageBytes = await imageFile.async('uint8array');
          if (imageBytes.length > 2_000_000) return json({ ok: false, msg: 'Gambar role maksimal 2 MB.' }, 400);
          const ext = imageName.toLowerCase().endsWith('.webp') ? 'webp' : imageName.toLowerCase().endsWith('.jpg') || imageName.toLowerCase().endsWith('.jpeg') ? 'jpg' : 'png';
          const path = `${id}.${ext}`;
          const { error: uploadErr } = await admin.storage.from('role-assets').upload(path, imageBytes, { upsert: true, contentType: `image/${ext === 'jpg' ? 'jpeg' : ext}` });
          if (uploadErr) throw uploadErr;
          imageUrl = admin.storage.from('role-assets').getPublicUrl(path).data.publicUrl;
        }
        const effects = ['draw_one','skip_next','reverse','shield_once','none'];
        const effect = effects.includes(manifest.effect) ? manifest.effect : 'none';
        const { error } = await admin.from('role_catalog').upsert({ id, name: String(manifest.name).slice(0,40), description: String(manifest.description).slice(0,400), short: String(manifest.short || '').slice(0,100), effect, image_url: imageUrl, is_custom: true, created_by: user.id });
        if (error) throw error;
        return json({ ok: true, msg: `Role ${manifest.name} berhasil diimpor ke katalog.`, roleId: id, imageUrl });
      }
      default: return json({ ok: false, msg: 'Aksi admin tidak dikenal.' }, 400);
    }
  } catch (e) { return json({ ok: false, msg: e?.message || 'Terjadi kesalahan server.' }, 500); }
});
