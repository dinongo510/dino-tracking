# DINO-024 — Test AI Coach (bật/tắt từ coach, ẩn/hiện Home, chat, quota, chống XSS, theme sáng)
# Chạy từ gốc repo: python tests/coach/e2e_ai.py
import subprocess, time, os, sys, json
from playwright.sync_api import sync_playwright
import _classic  # noqa: F401 — giao diện Cổ điển

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')

srv = subprocess.Popen(
    [sys.executable, '-m', 'http.server', '8789', '-d', ROOT],
    stdout=subprocess.DEVNULL,
    stderr=subprocess.DEVNULL,
)
time.sleep(1)

fake = open(FAKE, encoding='utf-8').read()
R = []
def ok(name, cond):
    R.append(('PASS ' if cond else 'FAIL ') + name)

A, C = 'a1', 'c1'
db = {
    'profiles': [
        {'id': C, 'role': 'coach', 'full_name': 'Dino', 'coach_id': None, 'status': 'active', 'created_at': '2026-11-01'},
        {'id': A, 'role': 'client', 'full_name': 'Khách A', 'coach_id': C, 'status': 'active', 'created_at': '2026-11-20'},
    ],
    'health_intakes': [{'id': 'h1', 'client_id': A, 'updated_at': '2026-11-25', 'goal': 'fat_loss', 'parq': {}, 'lifestyle': {}, 'diet': {}}],
    'ai_settings': [],
    'ai_messages': [],
    'ai_usage': [],
}

B = 'http://localhost:8789/coach/'
DB = lambda pg: pg.evaluate("JSON.parse(localStorage.getItem('fakedb'))")

def login(pg, uid, route_hash):
    if not pg.url.startswith('http'):
        pg.goto(B + '#/login')
    pg.evaluate("u => { document.getElementById('introSplash')?.remove(); sessionStorage.clear(); sessionStorage.setItem('dcoach_intro_shown', '1'); sessionStorage.setItem('fake_tab_auth', JSON.stringify({user:{id:u}})); }", uid)
    pg.goto(B + route_hash)

try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width': 390, 'height': 844})
        ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
        pg = ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(B)
        pg.evaluate("d => { localStorage.clear(); localStorage.setItem('fakedb', JSON.stringify(d)); }", db)

        # 1. Khách chưa bật AI → Home không hiện card, vào #/client/ai thấy thông báo chưa bật
        login(pg, A, '#/client')
        pg.wait_for_selector('h1')
        ok('1 Khách chưa bật AI: Home không hiện card AI Coach', pg.locator('#aiCoachCard').count() == 0)

        pg.goto(B + '#/client/ai')
        pg.wait_for_selector('#aiDisabledCard')
        ok('2 Khách chưa bật AI: #/client/ai hiện thông báo chưa bật', 'chưa được bật' in pg.inner_text('#aiDisabledCard') and pg.locator('#aiInput').count() == 0)

        # 3. RLS: Khách tự ghi ai_settings bị chặn
        rls = pg.evaluate("""async () => {
            const { sb } = await import('/coach/js/supabaseClient.js');
            const d = await sb();
            const r = await d.from('ai_settings').upsert({ client_id: 'a1', enabled: true, daily_limit: 50 });
            return !!r.error;
        }""")
        ok('3 RLS: Khách tự bật ai_settings bị chặn', rls is True)

        # 4. Coach bật AI Coach cho Khách A với giới hạn 2 câu/ngày
        login(pg, C, f'#/coach/client/{A}?tab=profile')
        pg.wait_for_selector('#aiCfgForm')
        pg.check('#aiEnabled')
        pg.fill('#aiLimit', '2')
        pg.click('#aiSave')
        pg.wait_for_selector('text=Đã lưu cài đặt AI Coach.')
        st = DB(pg).get('ai_settings', [])
        ok('4 Coach bật AI Coach (limit 2) thành công', len(st) == 1 and st[0]['enabled'] is True and st[0]['daily_limit'] == 2)

        # 5. Khách thấy card AI Coach trên Home
        login(pg, A, '#/client')
        pg.wait_for_selector('#aiCoachCard')
        img_src = pg.get_attribute('#aiCoachCard img', 'src') or ''
        ok('5 Khách thấy card AI Coach trên Home với hình ai-coach', 'ai-coach' in img_src)

        # 6. Khách mở #/client/ai thấy quota, disclaimer và 4 chip gợi ý
        pg.click('#aiCoachCard')
        pg.wait_for_selector('#aiForm')
        ok('6 Vào #/client/ai thấy "Còn 2 lượt hôm nay", lời nhắc Coach Dino & 4 chip',
           'Còn 2 lượt hôm nay' in pg.inner_text('#aiQuota') and
           'Coach Dino' in pg.inner_text('#aiDisclaimer') and
           pg.locator('[data-ai-chip]').count() == 4)

        # 7. Bấm chip gợi ý → nhận reply, giảm quota còn 1
        pg.locator('[data-ai-chip]').first.click()
        pg.wait_for_selector('.ai-msg--bot')
        ok('7 Gửi chip gợi ý nhận được trả lời và giảm còn 1 lượt',
           'Còn 1 lượt hôm nay' in pg.inner_text('#aiQuota') and
           'Còn macro hôm nay, ăn gì?' in pg.inner_text('#aiMsgs'))

        # 8. Gửi thẻ HTML <img onerror> → hiển thị dạng chữ thuần, không tạo thẻ img XSS
        xss_text = 'Thử <img src=x onerror="window.__xss=1"> câu hỏi'
        pg.fill('#aiInput', xss_text)
        pg.click('#aiSend')
        pg.wait_for_function("document.querySelectorAll('#aiMsgs .ai-msg--user').length === 2")
        has_img_xss = pg.evaluate("() => document.querySelectorAll('#aiMsgs .ai-msg img').length > 0 || !!window.__xss")
        ok('8 Nội dung có <img onerror> hiển thị dạng chữ thuần, không thực thi XSS',
           not has_img_xss and '<img src=x onerror=' in pg.inner_text('#aiMsgs') and 'Còn 0 lượt hôm nay' in pg.inner_text('#aiQuota'))

        # 9. Hết quota → hiện đúng thông báo hết lượt
        pg.fill('#aiInput', 'Câu thứ 3')
        pg.click('#aiSend')
        pg.wait_for_selector('#aiStatus:has-text("đã dùng hết 2 câu hỏi")')
        ok('9 Hết quota hiện đúng câu "Hôm nay bạn đã dùng hết 2 câu hỏi, mai hỏi tiếp nhé."',
           'Hôm nay bạn đã dùng hết 2 câu hỏi, mai hỏi tiếp nhé.' in pg.inner_text('#aiStatus'))

        # 9b. Thiếu cấu hình provider (503 ai_not_configured) → hiện đúng câu
        pg.evaluate("() => { const d = JSON.parse(localStorage.getItem('fakedb')); d._ai_mock = 'not_configured'; localStorage.setItem('fakedb', JSON.stringify(d)); }")
        pg.fill('#aiInput', 'Thử khi chưa cấu hình')
        pg.click('#aiSend')
        pg.wait_for_selector('#aiStatus:has-text("chưa được cấu hình")')
        ok('9b Chưa cấu hình secret hiện "AI Coach chưa được cấu hình."',
           'AI Coach chưa được cấu hình.' in pg.inner_text('#aiStatus'))

        # 9c. Provider trả 429 → 503 ai_busy → hiện đúng câu bận
        pg.evaluate("() => { const d = JSON.parse(localStorage.getItem('fakedb')); d._ai_mock = 'busy'; localStorage.setItem('fakedb', JSON.stringify(d)); }")
        pg.fill('#aiInput', 'Thử khi bận')
        pg.click('#aiSend')
        pg.wait_for_selector('#aiStatus:has-text("đang bận")')
        ok('9c Provider 429 (ai_busy) hiện "AI Coach đang bận, bạn thử lại sau ít phút nhé."',
           'AI Coach đang bận, bạn thử lại sau ít phút nhé.' in pg.inner_text('#aiStatus'))
        pg.evaluate("() => { const d = JSON.parse(localStorage.getItem('fakedb')); delete d._ai_mock; localStorage.setItem('fakedb', JSON.stringify(d)); }")

        # 10. Theme sáng trên #/client/ai + không tràn ngang 390px
        pg.evaluate("document.documentElement.setAttribute('data-theme', 'light')")
        pg.wait_for_timeout(150)
        overflow = pg.evaluate("document.documentElement.scrollWidth > window.innerWidth")
        ok('10 Chế độ Sáng không tràn ngang 390px', overflow is False)
        pg.evaluate("document.documentElement.setAttribute('data-theme', 'dark')")

        # 11. Coach xem hội thoại AI & tắt AI Coach
        login(pg, C, f'#/coach/client/{A}?tab=profile')
        pg.wait_for_selector('#aiViewLogs')
        pg.click('#aiViewLogs')
        pg.wait_for_selector('#aiLogDlg[open] .ai-msg')
        dlg_text = pg.inner_text('#aiLogList')
        dlg_xss = pg.evaluate("() => document.querySelectorAll('#aiLogList .ai-msg img').length > 0 || !!window.__xss")
        ok('11 Coach xem được hội thoại AI read-only (chống XSS)',
           'Còn macro hôm nay, ăn gì?' in dlg_text and '<img src=x onerror=' in dlg_text and not dlg_xss)
        pg.click('#aiLogClose')

        # 12. Coach tắt AI Coach → Khách quay lại Home không còn thấy card
        pg.uncheck('#aiEnabled')
        pg.click('#aiSave')
        pg.wait_for_selector('text=Đã lưu cài đặt AI Coach.')
        login(pg, A, '#/client')
        pg.wait_for_selector('h1')
        ok('12 Coach tắt AI Coach → Khách không còn thấy card AI Coach trên Home', pg.locator('#aiCoachCard').count() == 0)

        ok('13 Không lỗi JS console', not errs)
        if errs:
            print('ERRS:', errs)
        b.close()
finally:
    srv.terminate()

print('\n'.join(R))
passed = sum(1 for r in R if r.startswith('PASS'))
print(f'{passed}/{len(R)} PASS')
if passed != len(R):
    sys.exit(1)
