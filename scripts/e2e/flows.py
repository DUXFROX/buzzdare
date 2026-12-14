"""End-to-end checks of the navigation logic with a mocked Supabase backend."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shots import fake_session, REF, UID, BASE  # noqa: reuse helpers (shots.py guards its main block below)
from playwright.sync_api import sync_playwright

results = []
def check(name, ok, detail=''):
    results.append((name, ok, detail)); print(('PASS ' if ok else 'FAIL ') + name + (f' — {detail}' if detail else ''))

def tid(page, t): return page.locator(f'[data-testid="{t}"]')

def make(browser, state):
    """state: dict with 'profile' ('missing'|'ready') and 'rpc' result; mutated by handlers."""
    ctx = browser.new_context(viewport={'width': 390, 'height': 844})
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
            body = [] if state['profile'] == 'missing' else [{'gender': 'male', 'locale': 'en'}]
            route.fulfill(status=200, content_type='application/json', body=json.dumps(body))
        elif '/rest/v1/rpc/' in url and 'game' in state:
            game_rpc(route, url, state)
        else:
            route.fulfill(status=404, body='{}')
    page.route(f'https://{REF}.supabase.co/**', handle)
    page.goto(BASE + '/legal/terms')
    page.evaluate("() => localStorage.setItem('buzzdare.disclaimerAccepted.v1', '1')")
    return ctx, page, errors

def lobby_json(g):
    return {'me': g['me'], 'game': {'id': g['id'], 'code': g['code'], 'admin_id': g['admin_id'], 'status': g['status'],
            'mode': 'chill', 'intensity': 1, 'duration': '1h', 'frequency': '0_30', 'admin_role': 'plays',
            'max_players': 4, 'created_at': '2026-12-14T15:00:00Z', 'started_at': None,
            'ends_at': '2026-12-14T16:00:00Z' if g['status'] == 'running' else None},
            'players': [{'user_id': uid, 'pseudo': name, 'avatar_path': None, 'is_admin': uid == g['admin_id'],
                         'is_playing': True, 'joined_at': '2026-12-14T15:00:00Z'} for uid, name in g['players']]}

def game_rpc(route, url, state):
    """Fake game RPCs (milestone 2). state['game'] holds the one game of the test."""
    g = state['game']; name = url.split('/rpc/')[1].split('?')[0]
    body = json.loads(route.request.post_data or '{}'); state['calls'].append((name, body))
    def ok(value): route.fulfill(status=200, content_type='application/json', body=json.dumps(value))
    if name == 'get_my_plan': ok({'tier': 'free', 'max_players': 4})
    elif name == 'get_my_active_game': ok({'game_id': g['id'], 'status': g['status'], 'is_admin': g['admin_id'] == g['me']} if g['active'] else None)
    elif name == 'create_game': g['active'] = True; ok(g['id'])
    elif name == 'get_lobby': ok(lobby_json(g))
    elif name == 'start_game': g['status'] = 'running'; ok('2026-12-14T16:00:00Z')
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
    page.screenshot(path='/tmp/e2e-create.png')
    tid(page, 'create-submit').click(); page.wait_for_timeout(2000)
    create = next((b for n, b in state['calls'] if n == 'create_game'), {})
    check('create_game gets the free options', create == {'p_mode': 'chill', 'p_intensity': 1, 'p_duration': '1h', 'p_frequency': '0_30', 'p_admin_role': 'plays'}, json.dumps(create))
    check('lobby shows the code', page.url.endswith('/game/g1') and '0420' in tid(page, 'lobby-code').inner_text(), page.url)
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

    browser.close()

failed = [r for r in results if not r[1]]
print(f"\n{len(results) - len(failed)}/{len(results)} checks passed")
sys.exit(1 if failed else 0)
