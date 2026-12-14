// Fake Supabase API for the iOS simulator tests ONLY (scripts/ios-sim).
// Answers the few endpoints step 1 uses, with made-up data. Never point a real build at it.
// Password "wrongpass1" is refused, any other password signs in. Listens on https://127.0.0.1:54321
// with the certificate made by setup.sh (run it from the folder that holds leaf.key / leaf.pem).
const https = require('https'); const fs = require('fs');
const UID = '11111111-2222-4333-8444-555555555555';
const st = { profile: null, priv: null, avatar: null, files: {}, email: 'max@example.com' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function session() {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const user = { id: UID, aud: 'authenticated', role: 'authenticated', email: st.email, email_confirmed_at: '2026-12-14T00:00:00Z',
    app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, created_at: '2026-12-14T00:00:00Z' };
  return { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: UID, exp, role: 'authenticated', aud: 'authenticated', email: st.email })}.sig`,
    token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'fake-refresh-' + Date.now(), user };
}
const underage = (d) => !d || d > '2008-12-14';
const log = (s) => { fs.appendFileSync('/tmp/mock.log', s + '\n'); };
https.createServer({ key: fs.readFileSync('leaf.key'), cert: fs.readFileSync('leaf.pem') }, (req, res) => {
  const chunks = []; req.on('data', (c) => chunks.push(c)); req.on('end', () => {
    const raw = Buffer.concat(chunks); const u = new URL(req.url, 'https://x'); const p = u.pathname; const m = req.method;
    let b = {}; try { b = JSON.parse(raw.toString() || '{}'); } catch {}
    const send = (code, obj, type = 'application/json') => { res.writeHead(code, { 'content-type': type }); res.end(obj === undefined ? '' : (Buffer.isBuffer(obj) ? obj : JSON.stringify(obj))); log(`${m} ${p}${u.search} ${raw.length && type === 'application/json' ? raw.toString().slice(0, 240) : ''} -> ${code}`); };
    if (p === '/auth/v1/signup') { st.email = b.email || st.email; st.profile = null; st.priv = null; return send(200, session()); }
    if (p === '/auth/v1/token') {
      if (u.searchParams.get('grant_type') === 'password') { if (b.password === 'wrongpass1') return send(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }); st.email = b.email || st.email; }
      return send(200, session()); }
    if (p === '/auth/v1/user') return send(200, session().user);
    if (p === '/auth/v1/logout') return send(204);
    if (p === '/auth/v1/recover' || p === '/auth/v1/resend' || p === '/auth/v1/otp') return send(200, {});
    if (p === '/auth/v1/verify') return send(200, session());
    if (p === '/rest/v1/profiles') return send(200, st.profile ? [st.profile] : []);
    if (p === '/rest/v1/profile_private') return send(200, st.priv ? [st.priv] : []);
    if (p === '/rest/v1/rpc/check_my_age') return send(200, underage(b.p_birth_date) ? 'underage' : 'adult');
    if (p === '/rest/v1/rpc/complete_onboarding') {
      if (st.profile) return send(200, 'already_completed');
      if (underage(b.p_birth_date)) { st.profile = null; return send(200, 'underage'); }
      st.profile = { id: UID, pseudo: String(b.p_pseudo).trim().replace(/\s+/g, ' '), avatar_path: null };
      st.priv = { gender: b.p_gender, locale: b.p_locale }; return send(200, 'ok'); }
    if (p === '/rest/v1/rpc/update_my_profile') {
      if (st.profile && b.p_pseudo) st.profile.pseudo = b.p_pseudo; if (st.priv && b.p_gender) st.priv.gender = b.p_gender; if (st.priv && b.p_locale) st.priv.locale = b.p_locale; return send(204); }
    if (p === '/rest/v1/rpc/set_my_avatar') { const prev = st.profile ? st.profile.avatar_path : null; if (st.profile) st.profile.avatar_path = b.p_path; return send(200, prev); }
    if (p === '/rest/v1/rpc/clear_my_avatar') { const prev = st.profile ? st.profile.avatar_path : null; if (st.profile) st.profile.avatar_path = null; return send(200, prev); }
    if (p.startsWith('/storage/v1/object/sign/avatars/')) {
      const path = decodeURIComponent(p.slice('/storage/v1/object/sign/avatars/'.length));
      if (m === 'POST') return send(200, { signedURL: `/object/sign/avatars/${path}?token=t` });
      return st.files[path] ? send(200, st.files[path], 'image/jpeg') : send(404, { error: 'not_found' }); }
    if (p.startsWith('/storage/v1/object/avatars/') && (m === 'POST' || m === 'PUT')) {
      const path = decodeURIComponent(p.slice('/storage/v1/object/avatars/'.length)); st.files[path] = raw; log(`  stored ${path} (${raw.length} bytes)`);
      return send(200, { Key: `avatars/${path}`, Id: 'f1' }); }
    if (p === '/storage/v1/object/avatars' && m === 'DELETE') { (b.prefixes || []).forEach((k) => delete st.files[k]); return send(200, []); }
    if (p === '/functions/v1/delete-account') { st.profile = null; st.priv = null; st.files = {}; return send(200, { ok: true }); }
    send(404, { error: 'mock: not handled' });
  });
}).listen(54321, '127.0.0.1', () => log('mock listening on 54321'));
