# DINO-011b — Chạy từ gốc repo: python tests/coach/e2e_theme.py
import subprocess,time,os,sys,datetime
from playwright.sync_api import sync_playwright
import _classic  # noqa: F401 — giao diện Cổ điển
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE,'..','..'))
FAKE=os.environ.get('DCOACH_FAKE') or os.path.join(HERE,'fake_supabase.js')
srv=subprocess.Popen([sys.executable,'-m','http.server','8776','-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);time.sleep(1)
fake=open(FAKE,encoding='utf-8').read();R=[]
def ok(n,c):R.append(('PASS' if c else 'FAIL')+' '+n)
T=datetime.date.today();D=lambda n:(T+datetime.timedelta(days=n)).isoformat();MON=T-datetime.timedelta(days=T.weekday())
A='a1'
def S(i,date,title): return {"id":i,"client_id":A,"phase_id":"ph1","week_no":1,"day_no":datetime.date.fromisoformat(date).weekday()+1,"scheduled_on":date,"title":title,"session_type":"strength"}
sess=[S("today",D(0),"Buổi nay"),S("next",D(2),"Buổi tới")]
missed = T.weekday()>0
if missed: sess.append(S("miss",D(-1),"Buổi lỡ"))
db={"profiles":[{"id":"c1","role":"coach","full_name":"Ngô Đức Anh","coach_id":None,"status":"active","created_at":"2026-11-01"},{"id":A,"role":"client","full_name":"Khách A","coach_id":"c1","status":"active","created_at":"2026-11-20"}],
 "health_intakes":[{"id":"h1","client_id":A,"updated_at":"2026-11-25","parq":{},"lifestyle":{},"diet":{}}],"exercises":[{"id":"sq","name_vi":"Squat","category":"strength","tags":[],"image_urls":[]}],
 "programs":[{"id":"pr1","client_id":A,"name":"P","model":"linear","status":"published","start_date":MON.isoformat()}],
 "phases":[{"id":"ph1","client_id":A,"program_id":"pr1","order_no":1,"name":"G1","weeks":4,"start_date":MON.isoformat(),"end_date":D(30),"status":"published"}],
 "sessions":sess,"session_blocks":[{"id":"b1","client_id":A,"session_id":"today","order_no":1,"block_type":"straight"}],
 "block_items":[{"id":"i1","client_id":A,"block_id":"b1","exercise_id":"sq","order_no":1,"sets":3,"reps_min":8,"reps_max":10,"progression_rule":{"type":"none"}}],
 "measurements":[{"id":"m1","client_id":A,"measured_on":D(-8),"weight_kg":70},{"id":"m2","client_id":A,"measured_on":D(-1),"weight_kg":69.5}],
 "messages":[{"id":"mm","client_id":A,"context_type":"session","context_id":"today","author_id":"c1","body":"Nhớ khởi động kỹ","created_at":D(0)+"T01:00:00Z"}]}
B='http://localhost:8776/coach/'
def login(pg,uid,hash):
    if not pg.url.startswith('http'): pg.goto(B+'#/login')
    pg.evaluate("u=>{document.getElementById('introSplash')?.remove();sessionStorage.clear();sessionStorage.setItem('dcoach_intro_shown','1');localStorage.setItem('dcoach_onboarded_v1','1');localStorage.setItem('dcoach_seen_version','v83');sessionStorage.setItem('fake_tab_auth',JSON.stringify({user:{id:u}}))}",uid); pg.goto(B+hash)
H=lambda pg: pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--h').trim()")
try:
 with sync_playwright() as p:
  mode = 'chromium'
  if '--browser' in sys.argv:
    mode = sys.argv[sys.argv.index('--browser') + 1]
  targets = ['chromium', 'webkit'] if mode == 'all' else [mode]
  for tname in targets:
   b=p.webkit.launch() if tname=='webkit' else p.chromium.launch()
   ctx=b.new_context(**p.devices['iPhone 13']) if tname=='webkit' else b.new_context(viewport={'width':390,'height':844})
   errs=[]
   ctx.route('**/cdn.jsdelivr.net/**',lambda r:r.fulfill(status=200,content_type='application/javascript',body=fake))
   ctx.route('**/fonts.googleapis.com/**',lambda r:r.fulfill(status=200,content_type='text/css',body=''))
   pg=ctx.new_page();pg.on('pageerror',lambda e:errs.append(str(e)))
   pg.goto(B);pg.evaluate("d=>{localStorage.clear();localStorage.setItem('fakedb',JSON.stringify(d))}",db)
   pg.goto(B+'#/login');pg.wait_for_selector('img[src="/coach/icons/logo-full.png"][alt="DINOMET"]')
   ok(f'0 [{tname}] trang login: có logo DINOMET logo-full.png', pg.locator('img[src="/coach/icons/logo-full.png"][alt="DINOMET"]').count()==1)
   mf=pg.evaluate("fetch('/coach/manifest.json').then(r=>r.json())")
   ok(f'0b [{tname}] manifest có tên DINOMET và 3 icons', mf.get('name')=='DINOMET' and len(mf.get('icons',[]))==3)
   login(pg,A,'#/client');pg.wait_for_selector('main .card--hi')
   t=pg.inner_text('main .card--hi')
   ok(f'1 [{tname}] Hôm nay: Buổi hôm nay "Buổi nay" + nút Bắt đầu tập', ('Buổi hôm nay' in t or 'BUỔI HÔM NAY' in t) and 'Buổi nay' in t and 'Bắt đầu tập' in t)
   ok(f'2 [{tname}] nhắc tập bù buổi lỡ trong tuần' if missed else f'2 [{tname}] (thứ Hai: không có buổi lỡ)', ('Tập bù "Buổi lỡ"' in t) if missed else ('Tập bù' not in t))
   m=pg.inner_text('main')
   ok(f'3 [{tname}] cân TB tuần 69,5 ↓ 0,5 kg + tin coach', '69,5' in m and '↓ 0,5 kg' in m and 'Nhớ khởi động kỹ' in m)
   wv=pg.evaluate("[...document.querySelectorAll('.tabbar .tab-label')].map(e=>[e.closest('a').hasAttribute('aria-current'), e.getBoundingClientRect().width, e.textContent])")
   ok(f'4 [{tname}] thanh tab: 5 biểu tượng, tab đang chọn là Hôm nay', pg.locator('.tabbar a svg').count()==5 and [x[2] for x in wv if x[0]]==['Hôm nay'])
   ok(f'5 [{tname}] màu mặc định --h = 355', H(pg)=='355')
   ok(f'5b [{tname}] logo-mark hiện ở đầu trang Hôm nay khách', pg.locator('img[src="/coach/icons/logo-mark.png"]').count()>=1)
   pg.evaluate("()=>{const d=JSON.parse(localStorage.getItem('fakedb'));d.session_feedback=[{id:'f1',client_id:'a1',session_id:'today',completed:true}];localStorage.setItem('fakedb',JSON.stringify(d))}")
   pg.reload();pg.wait_for_selector('main .card--hi')
   t=pg.inner_text('main .card--hi')
   ok(f'6 [{tname}] xong buổi hôm nay → ' + ('Tập bù "Buổi lỡ"' if missed else 'Buổi kế tiếp "Buổi tới"'), (('Tập bù' in t or 'TẬP BÙ' in t) and 'Buổi lỡ' in t and 'đã xong' in t) if missed else (('Buổi kế tiếp' in t or 'BUỔI KẾ TIẾP' in t) and 'Buổi tới' in t and 'Xem trước' in t))
   pg.click('.tabbar a[href="#/client/profile"]');pg.wait_for_selector('#themePick')
   swatch_order=pg.evaluate("[...document.querySelectorAll('#themePick .swatch')].map(b=>b.dataset.mono||b.dataset.hue)")
   ok(f'6b [{tname}] 8 chấm chọn nhanh đúng thứ tự DINOMET, Trắng, Đen + 5 màu Neon', swatch_order==['355','white','black','38','135','175','275','315'])
   pg.click('#themePick [data-hue="175"]')
   ok(f'7 [{tname}] bấm màu Xanh ngọc neon → --h 175, lưu dcoach_hue, nút được đánh dấu', H(pg)=='175' and pg.evaluate("localStorage.getItem('dcoach_hue')")=='175' and pg.get_attribute('#themePick [data-hue="175"]','aria-pressed')=='true')
   pg.fill('#themePick .hue-range','300');pg.dispatch_event('#themePick .hue-range','change')
   ok(f'8 [{tname}] kéo thanh màu → --h 300', H(pg)=='300' and pg.evaluate("localStorage.getItem('dcoach_hue')")=='300')
   pg.reload();pg.wait_for_selector('#themePick')
   ok(f'9 [{tname}] tải lại vẫn giữ màu 300 (áp trước khi vẽ)', H(pg)=='300')
   a1=pg.evaluate("getComputedStyle(document.querySelector('.tabbar a[aria-current]')).backgroundImage")
   ok(f'10 [{tname}] tab đang chọn dùng gradient theo màu mới (không có nền đặc)', a1.count('gradient')>=2 and 'hsl(300' in a1.replace(' ','') or 'rgb' in a1)
   # 13. Kéo thanh màu về Trắng (-30) & điểm trung gian (-15) là nội suy HSL mượt (không khối)
   pg.fill('#themePick .hue-range','-15');pg.dispatch_event('#themePick .hue-range','change')
   mid_w=pg.evaluate("({acc:document.documentElement.getAttribute('data-accent'),s:getComputedStyle(document.documentElement).getPropertyValue('--s').trim(),l:getComputedStyle(document.documentElement).getPropertyValue('--l').trim()})")
   pg.fill('#themePick .hue-range','-30');pg.dispatch_event('#themePick .hue-range','change')
   w_attr=pg.evaluate("document.documentElement.getAttribute('data-accent')")
   pg.reload();pg.wait_for_selector('#themePick')
   ok(f'13 [{tname}] chọn Trắng (-30) giữ sau reload & -15 nội suy HSL mượt (không khối)', mid_w['acc'] is None and mid_w['s']!='0%' and w_attr=='white' and pg.evaluate("document.documentElement.getAttribute('data-accent')")=='white' and pg.evaluate("localStorage.getItem('dcoach_accent_mono')")=='white')
   # 14. Kéo thanh màu về Đen (389) & điểm trung gian (374) là nội suy HSL mượt
   pg.fill('#themePick .hue-range','374');pg.dispatch_event('#themePick .hue-range','change')
   mid_b=pg.evaluate("({acc:document.documentElement.getAttribute('data-accent'),s:getComputedStyle(document.documentElement).getPropertyValue('--s').trim(),l:getComputedStyle(document.documentElement).getPropertyValue('--l').trim()})")
   pg.fill('#themePick .hue-range','389');pg.dispatch_event('#themePick .hue-range','change')
   b_attr=pg.evaluate("document.documentElement.getAttribute('data-accent')")
   pg.reload();pg.wait_for_selector('#themePick')
   ok(f'14 [{tname}] chọn Đen (389) giữ sau reload & 374 nội suy HSL mượt', mid_b['acc'] is None and mid_b['s']!='0%' and b_attr=='black' and pg.evaluate("document.documentElement.getAttribute('data-accent')")=='black' and pg.evaluate("localStorage.getItem('dcoach_accent_mono')")=='black')
   # 15. Bấm swatch Trắng & Đen rồi khôi phục hue 300 cho bước 11
   pg.click('#themePick [data-mono="white"]')
   ok(f'15 [{tname}] bấm preset Trắng đánh dấu aria-pressed', pg.get_attribute('#themePick [data-mono="white"]','aria-pressed')=='true')
   pg.fill('#themePick .hue-range','300');pg.dispatch_event('#themePick .hue-range','change')
   co=ctx.new_page();co.on('pageerror',lambda e:errs.append('coach '+str(e)));login(co,'c1','#/coach');co.wait_for_selector('#btnAvatar')
   co.click('#btnAvatar');co.wait_for_selector('#themePick')
   ok(f'11 [{tname}] menu tài khoản coach có khối chọn màu, dùng chung màu trên máy, 8 swatch', H(co)=='300' and co.locator('#themePick .swatch').count()==8)
   ok(f'11b [{tname}] logo-mark hiện ở đầu trang chủ coach', co.locator('img[src="/coach/icons/logo-mark.png"]').count()>=1)
   ok(f'12 [{tname}] không lỗi JS', not errs)
   if errs: print(errs[:3])
   b.close()
except Exception as e:
  print('EXC',str(e)[:400])
  sys.exit(1)
finally:
  srv.terminate()
print('\n'.join(R));print(f"{sum(r.startswith('PASS') for r in R)}/{len(R)} PASS")
if any(r.startswith('FAIL') for r in R): sys.exit(1)
