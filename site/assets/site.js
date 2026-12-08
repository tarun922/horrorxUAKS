// Small progressive enhancements: copy buttons, tabs, mobile menu, search, table-of-contents highlighting.
(function () {
  "use strict";
  var root = (document.querySelector('meta[name="uaks-root"]') || {}).content || "./";

  // copy buttons
  document.addEventListener("click", function (e) {
    var btn = e.target.closest && e.target.closest(".copy");
    if (!btn) return;
    var code = btn.closest(".code").querySelector("pre");
    var text = code ? code.textContent.replace(/\n$/, "") : "";
    var done = function () {
      btn.textContent = "Copied";
      btn.classList.add("done");
      setTimeout(function () { btn.textContent = "Copy"; btn.classList.remove("done"); }, 1600);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback);
    else fallback();
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("aria-hidden", "true");
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); done(); } catch (err) { btn.textContent = "Press Ctrl+C"; }
      ta.remove();
    }
  });

  // tabs (landing)
  document.querySelectorAll(".tabs").forEach(function (list) {
    var tabs = Array.prototype.slice.call(list.querySelectorAll('[role="tab"]'));
    function select(tab, focus) {
      tabs.forEach(function (t) {
        var on = t === tab;
        t.setAttribute("aria-selected", String(on));
        t.tabIndex = on ? 0 : -1;
        var panel = document.getElementById(t.getAttribute("aria-controls"));
        if (panel) panel.hidden = !on;
      });
      if (focus) tab.focus();
    }
    tabs.forEach(function (t, i) {
      t.addEventListener("click", function () { select(t); });
      t.addEventListener("keydown", function (e) {
        var n = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : null;
        if (n === null) return;
        e.preventDefault();
        select(tabs[(n + tabs.length) % tabs.length], true);
      });
    });
  });

  // mobile menu
  var menu = document.getElementById("menu-open");
  var side = document.getElementById("side") || document.getElementById("top-links");
  if (menu && side) menu.setAttribute("aria-controls", side.id);
  if (menu && side) {
    menu.addEventListener("click", function () {
      var open = side.classList.toggle("open");
      menu.setAttribute("aria-expanded", String(open));
    });
    side.addEventListener("click", function (e) { if (e.target.closest("a")) { side.classList.remove("open"); menu.setAttribute("aria-expanded", "false"); } });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && side.classList.contains("open")) { side.classList.remove("open"); menu.setAttribute("aria-expanded", "false"); menu.focus(); } });
  }

  // search
  var dlg = document.getElementById("search");
  var input = document.getElementById("q");
  var list = document.getElementById("results");
  var openBtn = document.getElementById("search-open");
  var index = null;
  var loading = null;
  var sel = -1;

  function load() {
    if (index) return Promise.resolve(index);
    if (!loading) loading = fetch(root + "search-index.json").then(function (r) { return r.json(); }).then(function (j) { index = j; return j; }).catch(function () { index = []; return index; });
    return loading;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function search(q) {
    var words = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    var out = [];
    index.forEach(function (e) {
      var h = e.h.toLowerCase(), t = e.t.toLowerCase(), x = e.x.toLowerCase(), score = 0, ok = true;
      words.forEach(function (w) {
        var s = 0;
        if (h.indexOf(w) >= 0) s += h === w ? 12 : 6;
        if (t.indexOf(w) >= 0) s += 2;
        if (x.indexOf(w) >= 0) s += 1;
        if (!s) ok = false;
        score += s;
      });
      if (ok) out.push({ e: e, score: score });
    });
    out.sort(function (a, b) { return b.score - a.score; });
    return out.slice(0, 8).map(function (r) { return r.e; });
  }
  function snippet(e, words) {
    var x = e.x, low = x.toLowerCase(), at = -1;
    for (var i = 0; i < words.length && at < 0; i++) at = low.indexOf(words[i]);
    var from = Math.max(0, at - 40);
    return (from ? "..." : "") + x.slice(from, from + 110) + (x.length > from + 110 ? "..." : "");
  }
  function show(q) {
    var words = q.toLowerCase().split(/\s+/).filter(Boolean);
    var res = search(q);
    sel = res.length ? 0 : -1;
    list.innerHTML = res.length
      ? res.map(function (e, i) { return '<li><a href="' + root + e.u + '"' + (i === 0 ? ' class="sel"' : "") + '><b>' + esc(e.h) + "</b><small>" + esc(e.t) + (e.h !== e.t ? "" : "") + " - " + esc(snippet(e, words)) + "</small></a></li>"; }).join("")
      : q.trim() ? '<li class="muted" style="padding:10px 12px">No results for "' + esc(q) + '".</li>' : "";
  }
  function open() { if (!dlg) return; load(); dlg.showModal(); input.value = ""; list.innerHTML = ""; input.focus(); }
  if (dlg && input && list) {
    if (openBtn) openBtn.addEventListener("click", open);
    document.addEventListener("keydown", function (e) {
      var tag = (e.target.tagName || "").toLowerCase();
      if ((e.key === "/" && tag !== "input" && tag !== "textarea") || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k")) { e.preventDefault(); open(); }
    });
    input.addEventListener("input", function () { load().then(function () { show(input.value); }); });
    input.addEventListener("keydown", function (e) {
      var items = list.querySelectorAll("a");
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (!items.length) return;
        sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
        items.forEach(function (a, i) { a.classList.toggle("sel", i === sel); });
        items[sel].scrollIntoView({ block: "nearest" });
      } else if (e.key === "Enter") {
        e.preventDefault();
        var a = items[sel];
        if (a) location.href = a.href;
      }
    });
    dlg.addEventListener("click", function (e) { if (e.target === dlg) dlg.close(); });
  }

  // table of contents: highlight the section being read
  var toc = document.querySelectorAll(".toc a");
  if (toc.length && "IntersectionObserver" in window) {
    var map = {};
    toc.forEach(function (a) { map[a.getAttribute("href").slice(1)] = a; });
    var heads = Array.prototype.slice.call(document.querySelectorAll(".prose h2[id], .prose h3[id]"));
    var current = null;
    var obs = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          if (current) current.classList.remove("active");
          current = map[en.target.id];
          if (current) current.classList.add("active");
        }
      });
    }, { rootMargin: "-70px 0px -70% 0px" });
    heads.forEach(function (h) { obs.observe(h); });
  }
})();
