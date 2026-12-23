"""DINO-077 — Các bài e2e cũ kiểm tra giao diện Cổ điển: máy chưa chọn phong cách thì đặt sẵn 'neon'.
Nạp file này là đủ (import _classic). Bài kiểm giao diện Chrome nằm ở e2e_chrome.py và không nạp file này."""
from playwright.sync_api import Browser

_JS = """try{const k='dcoach_skin',set=()=>{if(!localStorage.getItem(k))localStorage.setItem(k,'neon')};set();
const c=Storage.prototype.clear;Storage.prototype.clear=function(){c.call(this);if(this===localStorage)set()}}catch(e){}"""
_ctx, _page = Browser.new_context, Browser.new_page


def _new_context(self, *a, **k):
    c = _ctx(self, *a, **k)
    c.add_init_script(_JS)
    return c


def _new_page(self, *a, **k):
    p = _page(self, *a, **k)
    p.add_init_script(_JS)
    return p


Browser.new_context, Browser.new_page = _new_context, _new_page
