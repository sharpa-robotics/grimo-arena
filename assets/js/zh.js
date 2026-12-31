/* Chinese text of the public edition. The pages and scripts stay in English; this file replaces the text in the
   document with the entries of zh-text.js and does the same for everything the other scripts write later.

   A key is the text of one element. Elements inside it are numbered in order: "Open the <1>tasks</1>" for
   Open the <a href="#tasks">tasks</a>, and <2/> for an element without text. A translation can move them; <1/> keeps
   the element as it is, and an element that is left out disappears. Text without an entry stays in English. */
(() => {
  'use strict';
  const { lookup: LOOKUP } = window.GRIMO_ZH;
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA']);
  const ATTRS = ['aria-label', 'title', 'alt', 'placeholder', 'aria-valuetext', 'data-label'];
  const LETTER = /[A-Za-z]/, HAN = /[\u4e00-\u9fff]/;
  const flat = (s) => s.replace(/\s+/g, ' ');
  const missing = new Set();

  function lookup(key) {
    if (!LETTER.test(key)) return null;
    const to = LOOKUP(key);
    if (to !== null) return to;
    if (!HAN.test(key)) missing.add(key);
    return null;
  }

  const hasOwnText = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && LETTER.test(n.data));
  // Commands and code keep their text; only the comments in them (.c) are translated.
  const isCode = (el) => el.tagName === 'PRE' || el.closest('pre') !== null;

  function template(el) {
    let out = '', n = 0;
    for (const node of el.childNodes) {
      if (node.nodeType === 3) out += node.data;
      else if (node.nodeType === 1) {
        n += 1;
        const inner = SKIP.has(node.tagName) || node.tagName.toLowerCase() === 'svg' ? '' : template(node).trim();
        out += inner ? `<${n}>${inner}</${n}>` : `<${n}/>`;
      }
    }
    return flat(out);
  }

  // Rebuild the child nodes of an element from a translation, reusing its child elements.
  function fill(el, translation) {
    const kids = [...el.children];
    const nodes = [];
    const re = /<(\d+)\/>|<(\d+)>/g;
    let at = 0, m;
    while ((m = re.exec(translation))) {
      if (m.index > at) nodes.push(document.createTextNode(translation.slice(at, m.index)));
      const id = m[1] || m[2], kid = kids[id - 1];
      if (m[2]) {
        const close = `</${id}>`;
        // The same number can appear again inside; count the levels.
        let depth = 1, i = re.lastIndex;
        while (depth) {
          const open = translation.indexOf(`<${id}>`, i), end = translation.indexOf(close, i);
          if (end < 0) throw Error('Unbalanced translation: ' + translation);
          if (open >= 0 && open < end) { depth += 1; i = open + id.length + 2; }
          else { depth -= 1; i = end + close.length; }
        }
        if (kid) fill(kid, translation.slice(re.lastIndex, i - close.length));
        re.lastIndex = i;
      }
      at = re.lastIndex;
      if (kid) nodes.push(kid);
    }
    if (at < translation.length) nodes.push(document.createTextNode(translation.slice(at)));
    el.replaceChildren(...nodes);
  }

  function attributes(el) {
    for (const name of ATTRS) {
      const value = el.getAttribute(name);
      if (!value) continue;
      const to = lookup(flat(value).trim());
      if (to !== null && to !== value) el.setAttribute(name, to);
    }
  }

  function translate(el) {
    if (SKIP.has(el.tagName) || el.closest('[data-lang-switch], [lang=en], script, style')) return;
    attributes(el);
    if (hasOwnText(el) && !(isCode(el) && !el.classList.contains('c'))) {
      const raw = template(el), key = raw.trim();
      const to = lookup(key);
      if (to !== null) {
        const lead = /^\s/.test(raw) ? ' ' : '', tail = /\s$/.test(raw) ? ' ' : '';
        fill(el, HAN.test(to[0] || '') ? to : lead + to + tail);
      }
      // Attributes of the elements inside, and elements the entry left as they are.
      for (const kid of el.children) translate(kid);
      return;
    }
    for (const kid of el.children) translate(kid);
  }

  const watch = { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ATTRS };
  const observer = new MutationObserver((records) => {
    const parts = new Set();
    for (const r of records) {
      if (r.type === 'attributes') { attributes(r.target); continue; }
      const el = r.target.nodeType === 1 ? r.target : r.target.parentElement;
      if (el?.isConnected) parts.add(el);
    }
    for (const el of parts) {
      let up = el.parentElement;
      while (up && !parts.has(up)) up = up.parentElement;
      if (!up) translate(el);
    }
    observer.takeRecords();
  });

  // The rollouts page also sets its title later.
  const title = () => {
    const to = lookup(flat(document.title).trim());
    if (to && to !== document.title) document.title = to;
  };
  title();
  new MutationObserver(title).observe(document.querySelector('title'), { childList: true, characterData: true, subtree: true });
  translate(document.body);
  observer.observe(document.body, watch);
  document.documentElement.classList.remove('zh-loading');
  // For tools/check_zh.mjs: the texts that had no entry so far.
  window.GRIMO_ZH.missing = missing;
})();
