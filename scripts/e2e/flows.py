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
        else:
            route.fulfill(status=404, body='{}')
    page.route(f'https://{REF}.supabase.co/**', handle)
    page.goto(BASE + '/legal/terms')
    page.evaluate("() => localStorage.setItem('buzzdare.disclaimerAccepted.v1', '1')")
    return ctx, page, errors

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

    browser.close()

failed = [r for r in results if not r[1]]
print(f"\n{len(results) - len(failed)}/{len(results)} checks passed")
sys.exit(1 if failed else 0)
