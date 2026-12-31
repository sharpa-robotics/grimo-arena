/* Language switch of the public edition: English (as written in the pages) or Chinese.
   English unless the address has ?lang=zh. Nothing is remembered: links to other pages of the site carry the choice on.
   Loaded in <head> without defer, so the Chinese files are requested before the first paint. */
(() => {
  'use strict';
  const PLACE = 'grimo.lang.place';
  const root = document.documentElement;
  const version = new URL(document.currentScript.src).search;
  const zh = new URLSearchParams(location.search).get('lang') === 'zh';
  if (zh) {
    root.lang = 'zh-CN';
    // The text stays hidden until assets/js/zh.js has replaced it, at most four seconds.
    root.classList.add('zh', 'zh-loading');
    setTimeout(() => root.classList.remove('zh-loading'), 4000);
    document.write(`<script src="assets/js/zh-text.js${version}" defer><\/script><script src="assets/js/zh.js${version}" defer><\/script>`);
    // Before a link is followed, copied or opened in a new tab. Scripts that build addresses use site.langQuery() (main.js).
    const carry = (e) => {
      const link = e.target.closest?.('a[href]');
      if (!link || /^[#?]/.test(link.getAttribute('href')) || link.origin !== location.origin || !/(\/|\.html)$/.test(link.pathname)) return;
      const url = new URL(link.href);
      if (url.searchParams.get('lang') === 'zh') return;
      url.searchParams.set('lang', 'zh');
      link.href = url;
    };
    for (const type of ['pointerdown', 'focusin', 'click']) addEventListener(type, carry, true);
  }

  // Both languages share one layout but not one page height: return to the same section, not the same offset.
  const marks = () => [...document.querySelectorAll('main [id], main > section, header[id]')].filter((el) => el.id && el.offsetParent !== null);
  function change() {
    const line = innerHeight * .3;
    let mark = null;
    for (const el of marks()) if (el.getBoundingClientRect().top <= line) mark = el;
    try {
      if (mark && scrollY > 40) sessionStorage.setItem(PLACE, JSON.stringify([mark.id, mark.getBoundingClientRect().top]));
    } catch {}
    const url = new URL(location.href);
    if (zh) url.searchParams.delete('lang');
    else url.searchParams.set('lang', 'zh');
    url.hash = '';
    location.replace(url);
  }
  addEventListener('click', (e) => { if (e.target.closest?.('[data-lang-switch]')) change(); });
  document.addEventListener('DOMContentLoaded', () => {
    for (const b of document.querySelectorAll('[data-lang-switch]')) {
      b.textContent = zh ? 'EN' : '中文';
      b.lang = zh ? 'en' : 'zh-CN';
      b.setAttribute('aria-label', zh ? 'Switch to English' : '切换到中文');
    }
  });
  addEventListener('load', () => {
    let place = null;
    try { place = JSON.parse(sessionStorage.getItem(PLACE)); sessionStorage.removeItem(PLACE); } catch {}
    const el = place && document.getElementById(place[0]);
    if (el) scrollTo({ top: scrollY + el.getBoundingClientRect().top - place[1], behavior: 'instant' });
  });
})();
