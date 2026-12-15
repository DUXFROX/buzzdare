"""End-to-end checks of the navigation logic with a mocked Supabase backend."""
import json, os, sys
from datetime import datetime, timedelta, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shots import fake_session, REF, UID, BASE  # noqa: reuse helpers (shots.py guards its main block below)
from playwright.sync_api import sync_playwright

results = []
def check(name, ok, detail=''):
    results.append((name, ok, detail)); print(('PASS ' if ok else 'FAIL ') + name + (f' — {detail}' if detail else ''))

def tid(page, t): return page.locator(f'[data-testid="{t}"]')

def make(browser, state, locale='en-US'):
    """state: dict with 'profile' ('missing'|'ready') and 'rpc' result; mutated by handlers.
    locale: the phone's language (the browser's)."""
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, locale=locale)
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    def handle(route):
        url = route.request.url; method = route.request.method
        if '/auth/v1/token' in url:
            route.fulfill(status=200, content_type='application/json', body=json.dumps(fake_session()))
        elif '/auth/v1/logout' in url:
            route.fulfill(status=204, body='')
        elif '/rest/v1/rpc/complete_onboarding' in url:
            state['calls'].append(json.loads(route.request.post_data or '{}'))
            if state['rpc'] == 'ok': state['profile'] = 'ready'
            route.fulfill(status=200, content_type='application/json', body=json.dumps(state['rpc']))
        elif '/functions/v1/delete-account' in url:
            state['deleted'] = True
            route.fulfill(status=200, content_type='application/json', body=json.dumps({'ok': True}))
        elif '/rest/v1/profiles' in url:
            body = [] if state['profile'] == 'missing' else [{'id': UID, 'pseudo': 'Max', 'avatar_path': None}]
            route.fulfill(status=200, content_type='application/json', body=json.dumps(body))
        elif '/rest/v1/profile_private' in url:
            body = [] if state['profile'] == 'missing' else [{'gender': 'male', 'locale': state.get('locale', 'en')}]
            route.fulfill(status=200, content_type='application/json', body=json.dumps(body))
        elif '/rest/v1/rpc/update_my_profile' in url:
            body = json.loads(route.request.post_data or '{}')
            state['calls'].append(('update_my_profile', body))
            if body.get('p_locale'): state['locale'] = body['p_locale']
            route.fulfill(status=200, content_type='application/json', body='null')
        elif '/rest/v1/rpc/' in url and 'game' in state:
            game_rpc(route, url, state)
        else:
            route.fulfill(status=404, body='{}')
    page.route(f'https://{REF}.supabase.co/**', handle)
    page.goto(BASE + '/legal/terms')
    page.evaluate("() => localStorage.setItem('buzzdare.disclaimerAccepted.v1', '1')")
    return ctx, page, errors

def iso(seconds_from_now=0):
    return (datetime.now(timezone.utc) + timedelta(seconds=seconds_from_now)).isoformat()

def lobby_json(g):
    """What get_game_state answers (lobby, dares, scores). Dare texts only once opened, like the server."""
    dare = g.get('dare')
    mine = None
    if dare:
        mine = {'id': dare['id'], 'status': dare['status'], 'type': dare.get('type', 'self'),
                'requires_validation': dare.get('requires_validation', False),
                'sent_at': iso(-30), 'open_deadline': dare.get('open_deadline', iso(600)), 'opened_at': None,
                'answer_deadline': dare.get('answer_deadline'), 'target': dare.get('target'),
                'text': None if dare['status'] == 'sent' else dare['text'],
                'written': dare.get('written', False), 'from_admin': dare.get('from_admin', False),
                'duel': dare.get('duel')}
    scores = g.setdefault('scores', {})
    admin = g['me'] == g['admin_id']
    frequency = g.get('frequency', '0_30'); role = g.get('admin_role', 'plays'); duration = g.get('duration', '1h')
    return {'me': g['me'], 'server_time': iso(),
            'game': {'id': g['id'], 'code': g['code'], 'admin_id': g['admin_id'], 'status': g['status'],
            'mode': g.get('mode', 'chill'), 'intensity': 1, 'duration': duration, 'frequency': frequency, 'admin_role': role,
            'max_players': 4, 'created_at': '2026-12-14T15:00:00Z', 'started_at': None,
            'ends_at': '2026-12-14T16:00:00Z' if g['status'] == 'running' else None,
            'last_call_until': g.get('last_call_until'),
            # Milestone 6
            'admin_cooldown_minutes': g.get('cooldown', 10), 'can_pause': duration in ('full_day', 'weekend'),
            'admin_can_send': admin and (frequency == 'admin' or role in ('plays_and_sends', 'controls')),
            'admin_can_write': admin and (frequency == 'admin' or role == 'controls')},
            'players': [{'user_id': uid, 'pseudo': name, 'avatar_path': None, 'is_admin': uid == g['admin_id'],
                         'is_playing': True, 'joined_at': '2026-12-14T15:00:00Z', 'score': scores.get(uid, 0),
                         'joker_used': uid == g['me'] and g.get('joker_used', False),
                         'paused': uid in g.get('paused', set()),
                         'busy': (uid in g.get('busy', set())) if admin else None,
                         'available_at': None} for uid, name in g['players']],
            'my_challenge': mine, 'to_validate': g.get('to_validate', [])}

def game_rpc(route, url, state):
    """Fake game RPCs (milestones 2-3). state['game'] holds the one game of the test."""
    g = state['game']; name = url.split('/rpc/')[1].split('?')[0]
    body = json.loads(route.request.post_data or '{}'); state['calls'].append((name, body))
    def ok(value): route.fulfill(status=200, content_type='application/json', body=json.dumps(value))
    def fail(code): route.fulfill(status=400, content_type='application/json', body=json.dumps({'code': 'P0001', 'message': code, 'details': None, 'hint': None}))
    dare = g.get('dare'); scores = g.setdefault('scores', {})
    if name == 'get_my_plan': ok({'tier': g.get('tier', 'free'), 'max_players': 4 if g.get('tier', 'free') == 'free' else 10})
    elif name == 'get_my_active_game': ok({'game_id': g['id'], 'status': g['status'], 'is_admin': g['admin_id'] == g['me']} if g['active'] else None)
    elif name == 'create_game': g['active'] = True; ok(g['id'])
    elif name == 'get_game_state': ok(lobby_json(g))
    # Milestone 7: safety
    elif name in ('report_player', 'report_written_dare', 'block_player'):
        if name == 'report_written_dare': g['dare'] = None
        if name == 'block_player': g.setdefault('blocks', []).append(body.get('p_user'))
        ok(None)
    elif name == 'unblock_player': g['blocks'] = [u for u in g.get('blocks', []) if u != body.get('p_user')]; ok(None)
    elif name == 'get_my_blocks':
        names = dict(g['players'])
        ok([{'user_id': u, 'pseudo': names.get(u, '?'), 'avatar_path': None} for u in g.get('blocks', [])])
    elif name == 'start_game': g['status'] = 'running'; ok('2026-12-14T16:00:00Z')
    elif name == 'open_challenge':
        dare['status'] = 'opened'; dare['answer_deadline'] = iso(60); ok('opened')
    elif name == 'use_joker':
        if g.get('joker_used'): fail('JOKER_ALREADY_USED'); return
        g['joker_used'] = True
        g['dare'] = {'id': 'c2', 'status': 'opened', 'text': g['joker_text'], 'answer_deadline': iso(60)}; ok('c2')
    elif name == 'answer_challenge':
        if body.get('p_accept'): dare['status'] = 'accepted'
        else: g['dare'] = None
        ok(dare['status'] if body.get('p_accept') else 'declined')
    elif name == 'report_challenge' and dare and dare.get('duel'):
        # Duel: my answer waits for the opponent's.
        dare['status'] = 'awaiting_validation'; dare['duel']['my_claim'] = bool(body.get('p_done'))
        ok('awaiting_validation')
    elif name == 'set_paused':
        paused = g.setdefault('paused', set())
        (paused.add if body.get('p_paused') else paused.discard)(g['me'])
        ok('paused' if body.get('p_paused') else 'playing')
    elif name == 'admin_send_challenge':
        if 'bière' in (body.get('p_text') or ''): fail('DARE_TEXT_NOT_ALLOWED'); return
        g.setdefault('busy', set()).add(body.get('p_player')); ok('c9')
    elif name == 'report_challenge':
        scores[g['me']] = scores.get(g['me'], 0) + (1 if body.get('p_done') else 0.5)
        g['dare'] = None
        g.setdefault('after_report', lambda: None)()
        ok('success' if body.get('p_done') else 'failed')
    elif name == 'validate_challenge':
        item = next(v for v in g['to_validate'] if v['id'] == body.get('p_challenge_id'))
        g['to_validate'].remove(item)
        scores[item['performer_id']] = scores.get(item['performer_id'], 0) + (1 if body.get('p_success') else 0.5)
        ok('success')
    elif name == 'join_game':
        if body.get('p_code') == g['code']: g['active'] = True; g['players'].append((g['me'], 'Max')); ok({'status': 'joined', 'game_id': g['id']})
        else: ok({'status': 'not_found'})
    elif name == 'leave_game': g['active'] = False; ok('left')
    elif name == 'cancel_game': g['active'] = False; g['status'] = 'cancelled'; ok('cancelled')
    else: route.fulfill(status=404, body='{}')

with sync_playwright() as p:
    browser = p.chromium.launch()

    # A. Email sign-in → profile exists → home; then sign out → start
    state = {'profile': 'ready', 'rpc': 'ok', 'calls': [], 'deleted': False}
    ctx, page, errors = make(browser, state)
    page.goto(BASE + '/sign-in'); page.wait_for_timeout(1500)
    tid(page, 'email-input').fill('max@example.com'); tid(page, 'password-input').fill('supersecret')
    tid(page, 'sign-in-submit').click(); page.wait_for_timeout(2500)
    check('sign-in leads to home', page.url.endswith('/home'), page.url)
    tid(page, 'home-settings').click(); page.wait_for_timeout(800)
    tid(page, 'settings-sign-out').click(); page.wait_for_timeout(2000)
    check('sign-out leads to start', page.url.endswith('/start'), page.url)
    check('no page errors (A)', not errors, '; '.join(errors[:3]))
    ctx.close()

    # B. Sign-up path: age gate → sign-up (session returned) → onboarding skips DOB → finish → home
    state = {'profile': 'missing', 'rpc': 'ok', 'calls': [], 'deleted': False}
    ctx, page, errors = make(browser, state)
    page.route(f'https://{REF}.supabase.co/auth/v1/signup*', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps(fake_session())))
    page.goto(BASE + '/start'); page.wait_for_timeout(1500)
    tid(page, 'start-create').click(); page.wait_for_timeout(600)
    tid(page, 'birth-day').fill('15'); tid(page, 'birth-month').fill('06'); tid(page, 'birth-year').fill('1998')
    tid(page, 'age-confirm').click(); tid(page, 'age-continue').click(); page.wait_for_timeout(800)
    tid(page, 'email-input').fill('new@example.com'); tid(page, 'password-input').fill('supersecret')
    tid(page, 'sign-up-submit').click(); page.wait_for_timeout(2500)
    check('after sign-up: onboarding profile step (DOB already given)', page.url.endswith('/profile-setup') and tid(page, 'pseudo-input').count() == 1, page.url)
    tid(page, 'pseudo-input').fill('  New   Player '); tid(page, 'gender-female').click(); tid(page, 'terms-accept').click()
    tid(page, 'onboarding-finish').click(); page.wait_for_timeout(2500)
    check('finishing onboarding leads to home', page.url.endswith('/home'), page.url)
    call = state['calls'][0] if state['calls'] else {}
    check('server receives birth date, consent, normalised pseudo', call.get('p_birth_date') == '1998-06-15' and call.get('p_adult_confirmed') is True and call.get('p_terms_accepted') is True and call.get('p_pseudo') == 'New Player' and call.get('p_gender') == 'female', json.dumps(call))
    check('no page errors (B)', not errors, '; '.join(errors[:3]))
    ctx.close()

    # C. Social sign-in without age gate → onboarding asks DOB; server says underage → blocked + account deleted
    state = {'profile': 'missing', 'rpc': 'underage', 'calls': [], 'deleted': False}
    ctx, page, errors = make(browser, state)
    page.evaluate(f"(v) => localStorage.setItem('sb-{REF}-auth-token', v)", json.dumps(fake_session()))
    page.goto(BASE + '/'); page.wait_for_timeout(2000)
    check('signed-in user without draft sees the DOB step', page.url.endswith('/profile-setup') and tid(page, 'birth-day').count() == 1, page.url)
    tid(page, 'birth-day').fill('01'); tid(page, 'birth-month').fill('01'); tid(page, 'birth-year').fill('2012')
    tid(page, 'age-confirm').click(); tid(page, 'onboarding-age-continue').click(); page.wait_for_timeout(2500)
    check('under 18 in onboarding → blocked', page.url.endswith('/blocked'), page.url)
    check('under 18 in onboarding → account deletion requested', state['deleted'])
    page.goto(BASE + '/start'); page.wait_for_timeout(1500)
    check('blocked phone cannot reach sign-up screens', page.url.endswith('/blocked'), page.url)
    ctx.close()

    # D. Delete account from settings → start
    state = {'profile': 'ready', 'rpc': 'ok', 'calls': [], 'deleted': False}
    ctx, page, errors = make(browser, state)
    page.evaluate(f"(v) => localStorage.setItem('sb-{REF}-auth-token', v)", json.dumps(fake_session()))
    page.goto(BASE + '/settings'); page.wait_for_timeout(2000)
    tid(page, 'settings-delete-account').click(); page.wait_for_timeout(500)
    tid(page, 'confirm-dialog-confirm').click(); page.wait_for_timeout(2500)
    check('delete account calls the server and returns to start', state['deleted'] and page.url.endswith('/start'), page.url)
    page.goto(BASE + '/home'); page.wait_for_timeout(1500)
    check('signed-out user cannot open home', not page.url.endswith('/home'), page.url)
    check('no page errors (D)', not errors, '; '.join(errors[:3]))
    ctx.close()

    # E. Admin: create a game (free plan) -> lobby with code -> a friend joins -> start
    game = {'id': 'g1', 'code': '0420', 'admin_id': UID, 'me': UID, 'status': 'lobby', 'active': False,
            'players': [(UID, 'Max')]}
    state = {'profile': 'ready', 'rpc': 'ok', 'calls': [], 'deleted': False, 'game': game}
    ctx, page, errors = make(browser, state)
    page.evaluate(f"(v) => localStorage.setItem('sb-{REF}-auth-token', v)", json.dumps(fake_session()))
    page.goto(BASE + '/home'); page.wait_for_timeout(2000)
    check('home offers to create or join', tid(page, 'home-create').count() == 1 and tid(page, 'home-join').count() == 1)
    tid(page, 'home-create').click(); page.wait_for_timeout(1200)
    tid(page, 'mode-party').click(); page.wait_for_timeout(300)
    check('free plan: Party is locked and explained', tid(page, 'create-info').count() == 1)
    check('the cooldown is hidden while the admin only plays', tid(page, 'cooldown-10').count() == 0)
    tid(page, 'role-plays_and_sends').click(); page.wait_for_timeout(400)
    check('plays and sends: the cooldown option shows, default free, others Standard',
          tid(page, 'cooldown-10').count() == 1 and 'Standard' in (tid(page, 'cooldown-0').get_attribute('aria-label') or '')
          and 'Standard' not in (tid(page, 'cooldown-10').get_attribute('aria-label') or ''))
    page.screenshot(path='/tmp/e2e-create-cooldown.png', full_page=True)
    tid(page, 'role-plays').click(); page.wait_for_timeout(400)
    page.screenshot(path='/tmp/e2e-create.png')
    tid(page, 'create-submit').click(); page.wait_for_timeout(2000)
    create = next((b for n, b in state['calls'] if n == 'create_game'), {})
    check('create_game gets the free options', create == {'p_mode': 'chill', 'p_intensity': 1, 'p_duration': '1h', 'p_frequency': '0_30', 'p_admin_role': 'plays', 'p_admin_cooldown': 0}, json.dumps(create))
    check('lobby shows the code', page.url.endswith('/game/g1') and '0420' in tid(page, 'lobby-code').inner_text().replace('\n', '').replace(' ', ''), page.url)
    check('start is disabled alone', tid(page, 'lobby-start').get_attribute('aria-disabled') == 'true')
    game['players'].append(('u-bob', 'Bob'))
    page.reload(); page.wait_for_timeout(2000)
    page.screenshot(path='/tmp/e2e-lobby.png')
    check('the friend appears in the lobby', tid(page, 'player-Bob').count() == 1)
    tid(page, 'lobby-start').click(); page.wait_for_timeout(1500)
    check('after start: the game is running', tid(page, 'game-running').count() == 1)
    page.goto(BASE + '/home'); page.wait_for_timeout(1500)
    check('home offers to go back to the game', tid(page, 'home-back-to-game').count() == 1)
    check('no page errors (E)', not errors, '; '.join(errors[:3]))
    ctx.close()

    # F. Player: wrong code -> message; right code -> lobby; leave -> home
    game = {'id': 'g2', 'code': '1234', 'admin_id': 'u-alice', 'me': UID, 'status': 'lobby', 'active': False,
            'players': [('u-alice', 'Alice')]}
    state = {'profile': 'ready', 'rpc': 'ok', 'calls': [], 'deleted': False, 'game': game}
    ctx, page, errors = make(browser, state)
    page.evaluate(f"(v) => localStorage.setItem('sb-{REF}-auth-token', v)", json.dumps(fake_session()))
    page.goto(BASE + '/join'); page.wait_for_timeout(2000)
    tid(page, 'join-code').fill('99a99'); page.wait_for_timeout(200)
    check('the code field keeps digits only', tid(page, 'join-code').input_value() == '9999', tid(page, 'join-code').input_value())
    tid(page, 'join-submit').click(); page.wait_for_timeout(1200)
    check('wrong code: clear message', tid(page, 'join-message').count() == 1)
    tid(page, 'join-code').fill('1234'); tid(page, 'join-submit').click(); page.wait_for_timeout(2000)
    check('right code: lobby, waiting for the admin', page.url.endswith('/game/g2') and tid(page, 'lobby-waiting').count() == 1, page.url)
    tid(page, 'lobby-leave').click(); page.wait_for_timeout(400)
    tid(page, 'confirm-dialog-confirm').click(); page.wait_for_timeout(1500)
    check('leaving goes back home', page.url.endswith('/home') and ('leave_game', {'p_game_id': 'g2'}) in state['calls'], page.url)
    check('no page errors (F)', not errors, '; '.join(errors[:3]))
    ctx.close()

    # G. The core loop for a player: buzzed -> reveal -> joker -> accept -> done -> score;
    #    confirm a friend's dare; the game ends -> last call -> results.
    game = {'id': 'g3', 'code': '5678', 'admin_id': 'u-alice', 'me': UID, 'status': 'running', 'active': True,
            'players': [('u-alice', 'Alice'), (UID, 'Max')],
            'dare': {'id': 'c1', 'status': 'sent', 'text': 'Do your best robot dance for 10 seconds.'},
            'joker_text': 'Tell everyone your most useless talent.', 'to_validate': []}
    def alice_reports():
        game['to_validate'] = [{'id': 'c9', 'performer': 'Alice', 'performer_id': 'u-alice',
                                'text': 'Give Max a sincere compliment.', 'is_target': True}]
    game['after_report'] = alice_reports
    state = {'profile': 'ready', 'rpc': 'ok', 'calls': [], 'deleted': False, 'game': game}
    ctx, page, errors = make(browser, state)
    page.evaluate(f"(v) => localStorage.setItem('sb-{REF}-auth-token', v)", json.dumps(fake_session()))
    page.goto(BASE + '/game/g3'); page.wait_for_timeout(2500)
    check('buzzed: the dare waits, its text is not on screen yet',
          tid(page, 'dare-buzzed').count() == 1 and 'robot dance' not in page.content())
    page.screenshot(path='/tmp/e2e-buzzed.png')
    tid(page, 'dare-open').click(); page.wait_for_timeout(1500)
    check('reveal: the dare and the 60 s timer show',
          'robot dance' in tid(page, 'dare-text').inner_text() and tid(page, 'dare-timer').count() == 1,
          tid(page, 'dare-timer').inner_text() if tid(page, 'dare-timer').count() else '')
    page.screenshot(path='/tmp/e2e-dare.png')
    tid(page, 'dare-joker').click(); page.wait_for_timeout(1500)
    check('joker: another dare, and the joker is gone',
          'useless talent' in tid(page, 'dare-text').inner_text() and tid(page, 'dare-joker').count() == 0)
    tid(page, 'dare-accept').click(); page.wait_for_timeout(1500)
    check('accepted: "Did you do it?"', tid(page, 'dare-accepted').count() == 1)
    tid(page, 'dare-done').click(); page.wait_for_timeout(1500)
    check('done: 1 point and waiting for the next buzz',
          tid(page, 'dare-waiting').count() == 1 and '1' in tid(page, 'score-Max').inner_text(), tid(page, 'score-Max').inner_text())
    check('the server got every action in order',
          [n for n, _ in state['calls'] if n in ('open_challenge', 'use_joker', 'answer_challenge', 'report_challenge')]
          == ['open_challenge', 'use_joker', 'answer_challenge', 'report_challenge']
          and ('answer_challenge', {'p_challenge_id': 'c2', 'p_accept': True}) in state['calls'])
    page.reload(); page.wait_for_timeout(2500)
    check('a friend\'s dare to confirm shows up', tid(page, 'validation-card').count() == 1)
    page.screenshot(path='/tmp/e2e-validate.png')
    tid(page, 'validate-yes').click(); page.wait_for_timeout(1500)
    check('confirmed: the card goes, the friend gets the point',
          tid(page, 'validation-card').count() == 0 and '1' in tid(page, 'score-Alice').inner_text()
          and ('validate_challenge', {'p_challenge_id': 'c9', 'p_success': True}) in state['calls'])
    # Time is up while Max has an accepted dare: last call on the results screen.
    game['status'] = 'finished'; game['last_call_until'] = iso(300)
    game['dare'] = {'id': 'c3', 'status': 'accepted', 'text': 'Speak like a news anchor for one minute.'}
    game['after_report'] = lambda: None
    page.reload(); page.wait_for_timeout(2500)
    check('game over: results with a last call for the accepted dare',
          tid(page, 'game-results').count() == 1 and tid(page, 'last-call').count() == 1 and tid(page, 'dare-done').count() == 1)
    page.screenshot(path='/tmp/e2e-lastcall.png')
    tid(page, 'dare-done').click(); page.wait_for_timeout(1500)
    check('last call done: final ranking, Max wins with 2 points',
          tid(page, 'last-call').count() == 0 and 'Max' in tid(page, 'game-results').inner_text()
          and '2' in tid(page, 'score-Max').inner_text(), tid(page, 'game-results').inner_text())
    page.screenshot(path='/tmp/e2e-results.png')
    tid(page, 'game-home').click(); page.wait_for_timeout(2000)
    check('home: create / join again, plus the results of the last game',
          tid(page, 'home-create').count() == 1 and tid(page, 'home-last-results').count() == 1,
          f"{page.url} create={tid(page, 'home-create').count()} results={tid(page, 'home-last-results').count()} home-btn={tid(page, 'game-home').count()}")
    page.screenshot(path='/tmp/e2e-home-after.png')
    check('no page errors (G)', not errors, '; '.join(errors[:3]))
    ctx.close()

    # H. Plans: from a locked option and from the settings (web: bought in the mobile app)
    game = {'id': 'g4', 'code': '1111', 'admin_id': UID, 'me': UID, 'status': 'lobby', 'active': False, 'players': [(UID, 'Max')]}
    state = {'profile': 'ready', 'rpc': 'ok', 'calls': [], 'deleted': False, 'game': game}
    ctx, page, errors = make(browser, state)
    page.evaluate(f"(v) => localStorage.setItem('sb-{REF}-auth-token', v)", json.dumps(fake_session()))
    page.goto(BASE + '/create-game'); page.wait_for_timeout(2000)
    tid(page, 'mode-party').click(); page.wait_for_timeout(400)
    check('locked option: a "See plans" button', tid(page, 'create-see-plans').count() == 1)
    check('free plan: tapping a locked mode does not select it (no "coming soon" note)', tid(page, 'create-soon-mode').count() == 0)
    tid(page, 'create-see-plans').click(); page.wait_for_timeout(2000)
    check('plans screen: the 3 plans and the current one',
          page.url.endswith('/plans') and all(tid(page, f'plan-{t}').count() == 1 for t in ('free', 'standard', 'premium'))
          and 'Free' in tid(page, 'plans-current').inner_text(), page.url)
    check('web: no buying here, a clear message instead',
          tid(page, 'plans-unavailable').count() == 1 and tid(page, 'plan-buy-standard').count() == 0)
    page.screenshot(path='/tmp/e2e-plans.png', full_page=True)
    page.goto(BASE + '/settings'); page.wait_for_timeout(1500)
    tid(page, 'settings-plans').click(); page.wait_for_timeout(1500)
    check('settings lead to the plans', page.url.endswith('/plans'), page.url)
    # Premium: every option can be chosen; options not ready yet say so.
    game['tier'] = 'premium'
    page.goto(BASE + '/create-game'); page.wait_for_timeout(2000)
    tid(page, 'mode-couple').click(); page.wait_for_timeout(300)
    tid(page, 'frequency-admin').click(); page.wait_for_timeout(300)
    tid(page, 'mode-duel').click(); page.wait_for_timeout(300)
    tid(page, 'role-controls').click(); page.wait_for_timeout(300)
    check('premium: Couple, Duel, "I decide", "I run the game": every option is ready (no "coming soon" note)',
          page.locator('[data-testid^="create-soon-"]').count() == 0 and tid(page, 'create-see-plans').count() == 0)
    page.screenshot(path='/tmp/e2e-soon.png')
    check('no page errors (H)', not errors, '; '.join(errors[:3]))
    ctx.close()

    # I. Milestone 6: the admin decides (weekend game): buzz players, written dare checked, pause, duel
    game = {'id': 'g5', 'code': '2222', 'admin_id': UID, 'me': UID, 'status': 'running', 'active': True, 'tier': 'premium',
            'mode': 'party', 'duration': 'weekend', 'frequency': 'admin', 'admin_role': 'plays',
            'players': [(UID, 'Max'), ('u2', 'Lea'), ('u3', 'Tom')]}
    state = {'profile': 'ready', 'rpc': 'ok', 'calls': [], 'deleted': False, 'game': game}
    ctx, page, errors = make(browser, state)
    page.evaluate(f"(v) => localStorage.setItem('sb-{REF}-auth-token', v)", json.dumps(fake_session()))
    page.goto(BASE + '/game/g5'); page.wait_for_timeout(2500)
    check('admin who decides: the admin panel and the pause button',
          tid(page, 'admin-panel').count() == 1 and tid(page, 'pause').count() == 1 and tid(page, 'admin-buzz-Lea').count() == 1)
    tid(page, 'admin-buzz-Lea').click(); page.wait_for_timeout(600)
    check('buzzing someone else: surprise or written dare', tid(page, 'sheet-surprise').count() == 1 and tid(page, 'sheet-write').count() == 1)
    tid(page, 'sheet-write').click(); page.wait_for_timeout(800)
    tid(page, 'admin-write-text').fill('Bois une bière cul sec'); tid(page, 'admin-write-send').click(); page.wait_for_timeout(1200)
    check('a refused text: clear message, the box stays open with the text',
          tid(page, 'admin-write-error').count() == 1 and tid(page, 'admin-write').count() == 1
          and tid(page, 'admin-write-text').input_value() == 'Bois une bière cul sec',
          tid(page, 'admin-write-error').inner_text() if tid(page, 'admin-write-error').count() else 'no error')
    page.screenshot(path='/tmp/e2e-admin-write.png')
    tid(page, 'admin-write-text').fill('Imite un pingouin pendant 20 secondes.'); tid(page, 'admin-write-send').click(); page.wait_for_timeout(1500)
    sends = [b for n, b in state['calls'] if n == 'admin_send_challenge']
    check('written dare sent to Lea, box closed, "sent" notice',
          sends and sends[-1] == {'p_game_id': 'g5', 'p_player': 'u2', 'p_text': 'Imite un pingouin pendant 20 secondes.'}
          and tid(page, 'admin-write').count() == 0 and tid(page, 'admin-sent').count() == 1, str(sends[-1:]))
    check('Lea now has a dare: her buzz button is off', tid(page, 'admin-buzz-Lea').is_disabled())
    tid(page, 'admin-buzz-Tom').click(); page.wait_for_timeout(600)
    tid(page, 'sheet-surprise').click(); page.wait_for_timeout(1500)
    sends = [b for n, b in state['calls'] if n == 'admin_send_challenge']
    check('surprise dare: no text sent', sends[-1] == {'p_game_id': 'g5', 'p_player': 'u3'}, str(sends[-1:]))
    check('no cooldown setting during the game', tid(page, 'admin-cooldown-0').count() == 0)
    page.screenshot(path='/tmp/e2e-admin-panel.png', full_page=True)
    tid(page, 'pause').click(); page.wait_for_timeout(1500)
    check('pause: the break card and its resume button', tid(page, 'paused-card').count() == 1 and tid(page, 'resume').count() == 1)
    page.screenshot(path='/tmp/e2e-paused.png')
    tid(page, 'resume').click(); page.wait_for_timeout(1500)
    check('back in the game', tid(page, 'paused-card').count() == 0 and tid(page, 'pause').count() == 1)
    # A duel accepted by both: who won?
    game['dare'] = {'id': 'd1', 'status': 'accepted', 'type': 'other_player', 'requires_validation': True,
                    'text': 'Duel Lea at rock-paper-scissors, best of 3. Win it!', 'target': {'user_id': 'u2', 'pseudo': 'Lea'},
                    'duel': {'opponent_status': 'accepted', 'my_claim': None, 'opponent_answered': False}}
    page.reload(); page.wait_for_timeout(2500)
    check('duel: "Duel against Lea" and the two answers',
          tid(page, 'dare-duel').count() == 1 and 'Lea' in tid(page, 'dare-partner').inner_text()
          and not tid(page, 'dare-duel-won').is_disabled())
    page.screenshot(path='/tmp/e2e-duel.png')
    tid(page, 'dare-duel-won').click(); page.wait_for_timeout(1500)
    check('"I won": waits for Lea\'s answer', tid(page, 'dare-awaiting').count() == 1
          and 'Lea' in tid(page, 'dare-awaiting').inner_text(), tid(page, 'dare-awaiting').inner_text() if tid(page, 'dare-awaiting').count() else '')
    check('no page errors (I)', not errors, '; '.join(errors[:3]))
    ctx.close()

    # J. Milestone 7: report and block a player, report a written dare, unblock in Settings
    game = {'id': 'g7', 'code': '7777', 'admin_id': 'u2', 'me': UID, 'status': 'running', 'active': True,
            'mode': 'party', 'players': [('u2', 'Lea'), (UID, 'Max'), ('u3', 'Tom')],
            'dare': {'id': 'w1', 'status': 'opened', 'written': True, 'from_admin': True,
                     'text': 'Raconte ta pire blague.', 'answer_deadline': iso(60)}}
    state = {'profile': 'ready', 'rpc': 'ok', 'calls': [], 'deleted': False, 'game': game}
    ctx, page, errors = make(browser, state)
    page.evaluate(f"(v) => localStorage.setItem('sb-{REF}-auth-token', v)", json.dumps(fake_session()))
    page.goto(BASE + '/game/g7'); page.wait_for_timeout(2500)
    check('a written dare can be reported', tid(page, 'dare-report-written').count() == 1)
    check('report or block: on every other player, not on me',
          tid(page, 'score-more-Lea').count() == 1 and tid(page, 'score-more-Tom').count() == 1 and tid(page, 'score-more-Max').count() == 0)
    tid(page, 'dare-report-written').click(); page.wait_for_timeout(700)
    page.screenshot(path='/tmp/e2e-report-reasons.png')
    tid(page, 'sheet-reason-inappropriate').click(); page.wait_for_timeout(1500)
    check('written dare reported with its reason', ('report_written_dare', {'p_challenge_id': 'w1', 'p_reason': 'inappropriate'}) in state['calls']
          and tid(page, 'dare-report-written').count() == 0 and tid(page, 'admin-sent').count() == 1)
    tid(page, 'score-more-Lea').click(); page.wait_for_timeout(700)
    page.screenshot(path='/tmp/e2e-report-menu.png')
    tid(page, 'sheet-report').click(); page.wait_for_timeout(900)
    tid(page, 'sheet-reason-harassment').click(); page.wait_for_timeout(1500)
    check('player reported with the game and the reason',
          ('report_player', {'p_game_id': 'g7', 'p_user': 'u2', 'p_reason': 'harassment'}) in state['calls'])
    tid(page, 'score-more-Tom').click(); page.wait_for_timeout(700)
    tid(page, 'sheet-block').click(); page.wait_for_timeout(900)
    page.screenshot(path='/tmp/e2e-block-confirm.png')
    tid(page, 'confirm-dialog-confirm').click(); page.wait_for_timeout(1500)
    check('block asks first, then blocks', ('block_player', {'p_user': 'u3'}) in state['calls'])
    page.goto(BASE + '/settings'); page.wait_for_timeout(1500)
    tid(page, 'settings-blocked').click(); page.wait_for_timeout(1500)
    check('Settings → Blocked players lists Tom', tid(page, 'blocked-Tom').count() == 1)
    page.screenshot(path='/tmp/e2e-blocked.png')
    tid(page, 'unblock-Tom').click(); page.wait_for_timeout(1500)
    check('unblock', ('unblock_player', {'p_user': 'u3'}) in state['calls'] and tid(page, 'blocked-empty').count() == 1)
    check('no page errors (J)', not errors, '; '.join(errors[:3]))
    ctx.close()

    # K. Home mode tiles open "Create a game" with that mode (locked ones explained)
    for tier, tile, expect_selected in (('free', 'party', False), ('premium', 'extreme', True)):
        game = {'id': 'g8', 'code': '8888', 'admin_id': UID, 'me': UID, 'status': 'lobby', 'active': False,
                'players': [(UID, 'Max')], 'tier': tier}
        state = {'profile': 'ready', 'rpc': 'ok', 'calls': [], 'deleted': False, 'game': game}
        ctx, page, errors = make(browser, state)
        page.evaluate(f"(v) => localStorage.setItem('sb-{REF}-auth-token', v)", json.dumps(fake_session()))
        page.goto(BASE + '/home'); page.wait_for_timeout(2000)
        check(f'home shows the 7 mode tiles ({tier})', all(tid(page, f'home-mode-{m}').count() == 1
              for m in ('chill', 'party', 'move', 'sneaky', 'duel', 'extreme', 'couple')))
        tid(page, f'home-mode-{tile}').click(); page.wait_for_timeout(1800)
        selected = tid(page, f'mode-{tile}').get_attribute('aria-checked') == 'true'
        if expect_selected:
            check('premium: the tapped mode is picked', '/create-game' in page.url and selected
                  and tid(page, 'create-info').count() == 0, page.url)
        else:
            check('free: a locked mode is explained, Chill stays picked', '/create-game' in page.url
                  and not selected and tid(page, 'create-info').count() == 1
                  and tid(page, 'mode-chill').get_attribute('aria-checked') == 'true', page.url)
        if tier == 'free':
            page.screenshot(path='/tmp/e2e-home-mode-locked.png')
        check(f'no page errors (K {tier})', not errors, '; '.join(errors[:3]))
        ctx.close()

    # L. Languages: a Dutch phone gets the app (and, through the profile, its dares and notifications)
    #    in Dutch; Settings list the 7 languages in their own words; picking Deutsch switches at once.
    state = {'profile': 'ready', 'rpc': 'ok', 'calls': [], 'deleted': False, 'locale': 'en'}
    ctx, page, errors = make(browser, state, locale='nl-BE')
    page.evaluate(f"(v) => localStorage.setItem('sb-{REF}-auth-token', v)", json.dumps(fake_session()))
    page.goto(BASE + '/home'); page.wait_for_timeout(2500)
    body = page.inner_text('body')
    check('a Dutch phone: the app speaks Dutch', 'Kies de vibe' in body and 'Spel maken' in body, body[:120])
    check('the server learns the language (dares, notifications)',
          ('update_my_profile', {'p_locale': 'nl'}) in state['calls'], str(state['calls']))
    tid(page, 'home-settings').click(); page.wait_for_timeout(1200)
    body = page.inner_text('body')
    codes = ('system', 'en', 'fr', 'de', 'es', 'it', 'nl', 'pt')
    names = ('English', 'Français', 'Deutsch', 'Español', 'Italiano', 'Nederlands', 'Português (Brasil)')
    check('Settings: the phone language + 7 languages, each in its own words',
          all(tid(page, f'language-{c}').count() == 1 for c in codes) and all(n in body for n in names))
    tid(page, 'language-de').click(); page.wait_for_timeout(1500)
    check('Deutsch: the screen switches to German at once', 'Einstellungen' in page.inner_text('body'))
    check('…and the server follows', ('update_my_profile', {'p_locale': 'de'}) in state['calls'], str(state['calls']))
    page.reload(); page.wait_for_timeout(2500)
    check('the choice is kept on this phone', 'Einstellungen' in page.inner_text('body')
          and tid(page, 'language-de').get_attribute('aria-checked') == 'true')
    check('no page errors (L)', not errors, '; '.join(errors[:3]))
    ctx.close()

    browser.close()

failed = [r for r in results if not r[1]]
print(f"\n{len(results) - len(failed)}/{len(results)} checks passed")
sys.exit(1 if failed else 0)
