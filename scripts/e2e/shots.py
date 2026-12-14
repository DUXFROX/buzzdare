"""Walks through the Buzzdare web build and saves phone-sized screenshots."""
import base64, json, sys, time
from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:8765'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
REF = 'abcdefghijklmnopqrst'
UID = '11111111-2222-4333-8444-555555555555'

def b64(d): return base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip('=')

def fake_session():
    exp = int(time.time()) + 3600
    token = f"{b64({'alg':'HS256','typ':'JWT'})}.{b64({'sub':UID,'exp':exp,'role':'authenticated','aud':'authenticated','email':'max@example.com'})}.sig"
    return {'access_token': token, 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': exp,
            'refresh_token': 'fake-refresh',
            'user': {'id': UID, 'aud': 'authenticated', 'role': 'authenticated', 'email': 'max@example.com',
                     'app_metadata': {'provider': 'email'}, 'user_metadata': {}, 'created_at': '2026-12-14T00:00:00Z'}}

def new_page(browser, locale='en-US', storage=None, profile=None):
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, locale=locale,
                              is_mobile=True, has_touch=True)
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    if profile is not None:
        def handle(route):
            url = route.request.url
            if '/rest/v1/profiles' in url:
                body = [] if profile == 'missing' else [{'id': UID, 'pseudo': 'Max la Menace', 'avatar_path': None}]
            elif '/rest/v1/profile_private' in url:
                body = [] if profile == 'missing' else [{'gender': 'male', 'locale': 'en'}]
            else:
                body = {}
            route.fulfill(status=200, content_type='application/json', body=json.dumps(body))
        page.route(f'https://{REF}.supabase.co/**', handle)
    if storage:
        page.goto(BASE + '/legal/terms')  # any page, to get the origin
        for k, v in storage.items():
            page.evaluate('([k, v]) => localStorage.setItem(k, v)', [k, v])
    return ctx, page, errors

def shot(page, name, wait=900):
    page.wait_for_timeout(wait)
    page.screenshot(path=f'{OUT}/{name}.png')
    print('saved', name, page.url)

def tid(page, test_id): return page.locator(f'[data-testid="{test_id}"]')

if __name__ == '__main__':
  with sync_playwright() as p:
    browser = p.chromium.launch()
    all_errors = {}

    # 1. First launch: welcome → start → sign-in → age gate → sign-up
    ctx, page, errors = new_page(browser)
    page.goto(BASE + '/')
    shot(page, '01-welcome', 1800)
    tid(page, 'welcome-agree').click()
    shot(page, '02-start')
    tid(page, 'start-sign-in').click()
    shot(page, '03-sign-in')
    page.go_back(); page.wait_for_timeout(600)
    tid(page, 'start-create').click()
    page.wait_for_timeout(600)
    tid(page, 'birth-day').fill('15'); tid(page, 'birth-month').fill('06'); tid(page, 'birth-year').fill('1998')
    tid(page, 'age-confirm').click()
    shot(page, '04-age-gate')
    tid(page, 'age-continue').click()
    shot(page, '05-sign-up')
    all_errors['first-launch'] = errors
    ctx.close()

    # 2. Under 18 → blocked
    ctx, page, errors = new_page(browser, storage={'buzzdare.disclaimerAccepted.v1': '1'})
    page.goto(BASE + '/age-gate'); page.wait_for_timeout(1500)
    if 'age-gate' not in page.url:
        page.goto(BASE + '/'); page.wait_for_timeout(1200); tid(page, 'start-create').click(); page.wait_for_timeout(600)
    tid(page, 'birth-day').fill('01'); tid(page, 'birth-month').fill('01'); tid(page, 'birth-year').fill('2012')
    tid(page, 'age-confirm').click()
    tid(page, 'age-continue').click()
    shot(page, '06-blocked', 1500)
    all_errors['blocked'] = errors
    ctx.close()

    # 3. Signed in without profile → onboarding
    ctx, page, errors = new_page(browser, storage={'buzzdare.disclaimerAccepted.v1': '1',
                                                    f'sb-{REF}-auth-token': json.dumps(fake_session())}, profile='missing')
    page.goto(BASE + '/'); page.wait_for_timeout(1800)
    shot(page, '07-onboarding-age')
    tid(page, 'birth-day').fill('15'); tid(page, 'birth-month').fill('06'); tid(page, 'birth-year').fill('1998')
    tid(page, 'age-confirm').click(); tid(page, 'onboarding-age-continue').click(); page.wait_for_timeout(600)
    tid(page, 'pseudo-input').fill('Max la Menace')
    tid(page, 'gender-male').click()
    shot(page, '08-onboarding-profile')
    all_errors['onboarding'] = errors
    ctx.close()

    # 4. Signed in with profile → home, profile, settings
    ctx, page, errors = new_page(browser, storage={'buzzdare.disclaimerAccepted.v1': '1',
                                                    f'sb-{REF}-auth-token': json.dumps(fake_session())}, profile='ready')
    page.goto(BASE + '/'); page.wait_for_timeout(1800)
    shot(page, '09-home')
    tid(page, 'home-profile').click()
    shot(page, '10-profile')
    page.go_back(); page.wait_for_timeout(600)
    tid(page, 'home-settings').click()
    shot(page, '11-settings')
    tid(page, 'settings-delete-account').click()
    shot(page, '12-delete-confirm')
    all_errors['signed-in'] = errors
    ctx.close()

    # 5. French + legal page
    ctx, page, errors = new_page(browser, locale='fr-FR')
    page.goto(BASE + '/'); page.wait_for_timeout(1800)
    shot(page, '13-welcome-fr')
    page.goto(BASE + '/legal/privacy'); page.wait_for_timeout(1200)
    shot(page, '14-privacy-fr')
    all_errors['french'] = errors
    ctx.close()

    browser.close()
    print(json.dumps({k: v[:6] for k, v in all_errors.items()}, indent=1))
