(function () {
  var body = document.body;
  var root = document.documentElement;

  /* ---------- Language (EN / ZH) ---------- */
  var btnEn = document.getElementById("lang-en");
  var btnZh = document.getElementById("lang-zh");

  function swapLangImages(lang) {
    document.querySelectorAll("img[data-src-en][data-src-zh]").forEach(function (img) {
      var target = lang === "zh" ? img.getAttribute("data-src-zh") : img.getAttribute("data-src-en");
      if (target && img.getAttribute("src") !== target) {
        img.setAttribute("src", target);
      }
    });
  }

  function setLang(lang, updateUrl) {
    lang = lang === "zh" ? "zh" : "en";
    body.setAttribute("data-lang", lang);
    root.lang = lang === "zh" ? "zh-CN" : "en";
    if (btnEn) btnEn.setAttribute("aria-pressed", String(lang === "en"));
    if (btnZh) btnZh.setAttribute("aria-pressed", String(lang === "zh"));
    swapLangImages(lang);
    try { localStorage.setItem("hfss-ai-lang", lang); } catch (e) {}
    if (updateUrl && window.history && window.history.replaceState) {
      try {
        var u = new URL(window.location.href);
        if (u.searchParams.has("lang")) {
          u.searchParams.set("lang", lang);
          window.history.replaceState(null, "", u.toString());
        }
      } catch (e) {}
    }
  }

  if (btnEn) btnEn.addEventListener("click", function () { setLang("en", true); });
  if (btnZh) btnZh.addEventListener("click", function () { setLang("zh", true); });

  var qLang = null;
  try { qLang = new URLSearchParams(location.search).get("lang"); } catch (e) {}
  var savedLang = null;
  try { savedLang = localStorage.getItem("hfss-ai-lang"); } catch (e) {}
  var initialLang = qLang || savedLang || ((navigator.language || "").toLowerCase().indexOf("zh") === 0 ? "zh" : "en");
  setLang(initialLang, false);

  /* ---------- Theme (Light / Dark) ---------- */
  var themeBtn = document.getElementById("theme-toggle");
  function setTheme(theme) {
    root.setAttribute("data-theme", theme);
    if (themeBtn) themeBtn.setAttribute("aria-pressed", String(theme === "dark"));
    try { localStorage.setItem("hfss-ai-theme", theme); } catch (e) {}
  }
  var savedTheme = null;
  try { savedTheme = localStorage.getItem("hfss-ai-theme"); } catch (e) {}
  if (savedTheme) {
    setTheme(savedTheme);
  } else if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) {
    setTheme("dark");
  } else {
    setTheme("light");
  }
  if (themeBtn) {
    themeBtn.addEventListener("click", function () {
      var cur = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
      setTheme(cur);
    });
  }

  /* ---------- Mobile Drawer ---------- */
  var mobBtn = document.getElementById("mobile-menu-btn");
  var mobDrawer = document.getElementById("mobile-drawer");
  if (mobBtn && mobDrawer) {
    mobBtn.addEventListener("click", function () {
      var open = mobDrawer.classList.toggle("open");
      mobBtn.setAttribute("aria-expanded", String(open));
    });
    mobDrawer.querySelectorAll("a").forEach(function (a) {
      a.addEventListener("click", function () {
        mobDrawer.classList.remove("open");
        mobBtn.setAttribute("aria-expanded", "false");
      });
    });
  }

  /* ---------- Generic Tab Switchers (Hero Viewport + Console Tabs) ---------- */
  function bindTabs(tabSelector, paneSelector) {
    var tabs = document.querySelectorAll(tabSelector);
    var panes = document.querySelectorAll(paneSelector);
    if (!tabs.length) return;
    tabs.forEach(function (tab) {
      tab.addEventListener("click", function () {
        var target = tab.getAttribute("data-pane");
        tabs.forEach(function (t) { t.classList.remove("active"); });
        panes.forEach(function (p) { p.classList.remove("active"); });
        tab.classList.add("active");
        var pane = document.getElementById(target);
        if (pane) pane.classList.add("active");
      });
    });
  }
  bindTabs(".vp-tab", ".vp-pane");
  bindTabs(".console-tab", ".console-pane");

  /* ---------- Copy Buttons ---------- */
  document.querySelectorAll("[data-copy-target]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var id = btn.getAttribute("data-copy-target");
      var el = document.getElementById(id);
      if (!el) return;
      var isZh = body.getAttribute("data-lang") === "zh";
      var langChild = el.querySelector(isZh ? ".zh" : ".en");
      var text = (langChild ? langChild.innerText : (el.innerText || el.textContent || "")).trim();
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text);
      } else {
        var ta = document.createElement("textarea");
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand("copy"); } catch (e) {}
        document.body.removeChild(ta);
      }
      var prev = btn.innerHTML;
      btn.textContent = isZh ? "已复制 ✓" : "Copied ✓";
      setTimeout(function () { btn.innerHTML = prev; }, 1600);
    });
  });

  /* ---------- Image Lightbox ---------- */
  var lb = document.getElementById("lightbox");
  var lbImg = document.getElementById("lightbox-img");
  var lbCap = document.getElementById("lightbox-cap");
  var lbClose = document.getElementById("lightbox-close");

  function openLightbox(src, caption) {
    if (!lb || !lbImg) return;
    lbImg.src = src;
    if (lbCap) lbCap.textContent = caption || "";
    lb.classList.add("open");
    document.body.style.overflow = "hidden";
  }

  function closeLightbox() {
    if (!lb) return;
    lb.classList.remove("open");
    document.body.style.overflow = "";
  }

  document.querySelectorAll(".fig-stage, .vp-canvas").forEach(function (el) {
    el.addEventListener("click", function () {
      var img = el.querySelector("img");
      if (!img) return;
      var card = el.closest(".fig-card");
      var capText = "";
      if (card) {
        var isZh = body.getAttribute("data-lang") === "zh";
        var capSpan = card.querySelector(".fig-cap ." + (isZh ? "zh" : "en"));
        capText = capSpan ? capSpan.textContent.trim() : (card.querySelector(".fig-cap") || {}).textContent || "";
      } else {
        capText = img.alt || "";
      }
      openLightbox(img.src, capText);
    });
  });

  if (lbClose) lbClose.addEventListener("click", closeLightbox);
  if (lb) {
    lb.addEventListener("click", function (e) {
      if (e.target === lb) closeLightbox();
    });
  }
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeLightbox();
  });

  /* ---------- Back to Top + Guide Scroll Spy & Progress ---------- */
  var backTop = document.getElementById("back-top");
  var tocFill = document.getElementById("toc-bar-fill");
  var tocPct = document.getElementById("toc-pct");
  var chapters = Array.prototype.slice.call(document.querySelectorAll(".chapter[id]"));
  var sideLinks = Array.prototype.slice.call(document.querySelectorAll(".sidebar-links a, .toc-list a, .legal-nav ul a"));

  function onScroll() {
    var y = window.scrollY || document.documentElement.scrollTop || 0;
    if (backTop) backTop.classList.toggle("visible", y > 420);

    if (tocFill && tocPct) {
      var docH = document.documentElement.scrollHeight - window.innerHeight;
      var pct = docH > 0 ? Math.min(100, Math.max(0, Math.round((y / docH) * 100))) : 0;
      tocFill.style.width = pct + "%";
      tocPct.textContent = pct + "%";
    }

    if (chapters.length && sideLinks.length) {
      var currentId = chapters[0].id;
      for (var i = 0; i < chapters.length; i++) {
        if (chapters[i].getBoundingClientRect().top <= 150) {
          currentId = chapters[i].id;
        }
      }
      sideLinks.forEach(function (a) {
        a.classList.toggle("active", a.getAttribute("href") === "#" + currentId);
      });
    }
  }

  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  if (backTop) {
    backTop.addEventListener("click", function () {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }
})();
