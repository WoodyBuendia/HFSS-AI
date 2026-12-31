(function () {
  /* ---------- Synchronous URL Credential Scrubbing (SEC-04 & SEC-17) ---------- */
  /* Runs immediately before any async call or deferred module telemetry script */
  var bootOrderNo = "";
  var bootToken = "";
  var bootTab = "";
  (function captureAndScrubUrl() {
    try {
      var hashRaw = (window.location.hash || "").replace(/^#/, "");
      var hashParams = new URLSearchParams(hashRaw);
      var queryParams = new URLSearchParams(window.location.search || "");

      bootOrderNo = (hashParams.get("order") || queryParams.get("order") || "").trim();
      bootToken = (hashParams.get("token") || queryParams.get("token") || "").trim();
      bootTab = (hashParams.get("tab") || queryParams.get("tab") || "").trim();

      var shouldScrub = Boolean(bootOrderNo || bootToken || bootTab);
      if (shouldScrub && window.history && window.history.replaceState) {
        var cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete("order");
        cleanUrl.searchParams.delete("token");
        cleanUrl.searchParams.delete("tab");
        cleanUrl.hash = "";
        window.history.replaceState(null, "", cleanUrl.pathname + cleanUrl.search);
      }
    } catch (e) {}
    // Purge legacy permanent localStorage plaintext tokens from older versions (SEC-10)
    try {
      localStorage.removeItem("hfss-ai-recent-orders");
    } catch (e) {}
  })();

  var API_BASE = "https://api.woodybuendia.site";
  var TURNSTILE_SITEKEY = "0x4AAAAAAHI9JZGdjxx2Oauo";
  var PAYMENT_QR = {
    wechat: "img/pay-wechat.png",
    alipay: "img/pay-alipay.jpg"
  };

  var apiInfo = { ok: false, r2_enabled: false };
  var currentOrder = null;
  var currentToken = "";
  var turnstileToken = "";
  var turnstileWidgetId = null;
  var recentTokenMap = Object.create(null);

  function isZh() {
    return document.body.getAttribute("data-lang") === "zh";
  }

  function t(zhText, enText) {
    return isZh() ? zhText : enText;
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeHttpUrl(raw) {
    var s = String(raw || "").trim();
    if (!/^https?:\/\//i.test(s)) return "";
    try {
      var u = new URL(s);
      return (u.protocol === "https:" || u.protocol === "http:") ? u.toString() : "";
    } catch (e) {
      return "";
    }
  }

  function fmtDate(iso) {
    if (!iso) return "-";
    try {
      var d = new Date(iso);
      return d.toLocaleString(isZh() ? "zh-CN" : "en-US", { hour12: false });
    } catch (e) {
      return iso;
    }
  }

  /* ---------- API Health Check ---------- */
  async function detectApi() {
    var pill = document.getElementById("api-status-pill");
    var label = document.getElementById("api-status-text");
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 4000);
    try {
      var res = await fetch(API_BASE + "/api/health", { signal: ctrl.signal });
      clearTimeout(timer);
      if (res.ok) {
        var data = await res.json();
        if (data && data.ok) {
          apiInfo = data;
          if (pill) {
            pill.classList.remove("offline");
            pill.classList.add("online");
          }
          if (label) {
            label.textContent = "Cloudflare API · api.woodybuendia.site";
          }
          return;
        }
      }
    } catch (e) {
      clearTimeout(timer);
    }
    if (pill) {
      pill.classList.remove("online");
      pill.classList.add("offline");
    }
    if (label) {
      label.textContent = t("云端接口暂未连通（请检查网络）", "Cloud API unreachable (check network)");
    }
  }

  async function apiFetch(path, options, orderToken) {
    var opts = Object.assign({}, options || {});
    var headers = Object.assign({}, opts.headers || {});
    if (orderToken) {
      headers["X-Order-Token"] = orderToken;
    }
    opts.headers = headers;
    var resp = await fetch(API_BASE + path, opts);
    var data = await resp.json().catch(function () { return {}; });
    if (!resp.ok) {
      throw new Error(data.error || ("HTTP " + resp.status));
    }
    return data;
  }

  function parseFilenameFromDisposition(disp, fallbackName) {
    if (!disp) return fallbackName;
    var star = disp.match(/filename\*\s*=\s*UTF-8''([^;\s]+)/i);
    if (star && star[1]) {
      try { return decodeURIComponent(star[1]); } catch (e) {}
    }
    var plain = disp.match(/filename\s*=\s*"([^"]+)"/i) || disp.match(/filename\s*=\s*([^;\s]+)/i);
    if (plain && plain[1]) return plain[1];
    return fallbackName;
  }

  async function downloadProtectedFile(orderNo, role, btnEl) {
    if (!currentToken) return;
    var origText = btnEl ? btnEl.textContent : "";
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.textContent = t("下载中...", "Downloading...");
    }
    try {
      var resp = await fetch(
        API_BASE + "/api/orders/" + encodeURIComponent(orderNo) + "/files/" + encodeURIComponent(role),
        { headers: { "X-Order-Token": currentToken } }
      );
      if (!resp.ok) {
        var errJson = await resp.json().catch(function () { return {}; });
        throw new Error(errJson.error || ("HTTP " + resp.status));
      }
      var blob = await resp.blob();
      var fname = parseFilenameFromDisposition(
        resp.headers.get("Content-Disposition"),
        orderNo + "_" + role + ".zip"
      );
      var blobUrl = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = blobUrl;
      a.download = fname;
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(blobUrl); }, 5000);
    } catch (err) {
      var errBox = document.getElementById("track-error");
      if (errBox) {
        errBox.textContent = err.message || t("文件下载失败。", "Download failed.");
        errBox.classList.add("show");
      }
    } finally {
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.textContent = origText;
      }
    }
  }

  /* ---------- Portal Tab Switcher ---------- */
  function switchPortalTab(tabId) {
    document.querySelectorAll(".portal-tab").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-portal-tab") === tabId);
    });
    document.querySelectorAll(".portal-pane").forEach(function (p) {
      p.classList.toggle("active", p.id === tabId);
    });
  }

  document.querySelectorAll(".portal-tab").forEach(function (btn) {
    btn.addEventListener("click", function () {
      switchPortalTab(btn.getAttribute("data-portal-tab"));
    });
  });

  /* ---------- Interactive Tier Cards ---------- */
  var tierSelect = document.getElementById("f-tier");
  function syncTierCards(val) {
    document.querySelectorAll(".tier-card").forEach(function (card) {
      card.classList.toggle("selected", card.getAttribute("data-tier") === val);
    });
  }
  document.querySelectorAll(".tier-card").forEach(function (card) {
    card.addEventListener("click", function () {
      var code = card.getAttribute("data-tier");
      if (tierSelect) tierSelect.value = code;
      syncTierCards(code);
      var formEl = document.getElementById("order-form-card");
      if (formEl) formEl.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
  if (tierSelect) {
    tierSelect.addEventListener("change", function () { syncTierCards(tierSelect.value); });
  }

  /* ---------- Turnstile Initialization ---------- */
  window.onHfssTurnstileLoad = function () {
    var container = document.getElementById("turnstile-container");
    if (!container || !window.turnstile) return;
    var theme = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    turnstileWidgetId = window.turnstile.render(container, {
      sitekey: TURNSTILE_SITEKEY,
      theme: theme,
      callback: function (tok) { turnstileToken = tok; },
      "expired-callback": function () { turnstileToken = ""; },
      "error-callback": function () { turnstileToken = ""; }
    });
  };

  /* ---------- Session-Scoped Recent Orders (SEC-10: sessionStorage + clear button + no DOM data-tok) ---------- */
  var SESSION_STORAGE_KEY = "hfss-ai-session-orders";
  function loadRecentOrders() {
    try {
      return JSON.parse(sessionStorage.getItem(SESSION_STORAGE_KEY) || "[]");
    } catch (e) {
      return [];
    }
  }
  function saveRecentOrder(orderNo, token) {
    try {
      var arr = loadRecentOrders().filter(function (x) { return x.order_no !== orderNo; });
      arr.unshift({ order_no: orderNo, token: token, saved_at: new Date().toISOString() });
      sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(arr.slice(0, 6)));
      renderRecentChips();
    } catch (e) {}
  }
  function clearRecentOrders() {
    recentTokenMap = Object.create(null);
    try { sessionStorage.removeItem(SESSION_STORAGE_KEY); } catch (e) {}
    try { localStorage.removeItem("hfss-ai-recent-orders"); } catch (e) {}
    renderRecentChips();
  }
  function renderRecentChips() {
    var wrap = document.getElementById("recent-orders-wrap");
    if (!wrap) return;
    var arr = loadRecentOrders();
    recentTokenMap = Object.create(null);
    if (!arr.length) {
      wrap.innerHTML = "";
      return;
    }
    var html = '<span style="font-size:12.5px;color:var(--muted)">' + t("当前会话已查订单：", "Current tab session:") + "</span>";
    arr.forEach(function (item) {
      if (item && item.order_no && item.token) {
        recentTokenMap[item.order_no] = item.token;
        html += '<button type="button" class="recent-chip" data-no="' + escapeHtml(item.order_no) + '">' + escapeHtml(item.order_no) + "</button>";
      }
    });
    html += '<button type="button" id="clear-recent-btn" class="recent-chip" style="border-style:dashed;color:var(--muted)">' + t("清除记录", "Clear") + "</button>";
    wrap.innerHTML = html;

    wrap.querySelectorAll(".recent-chip[data-no]").forEach(function (chip) {
      chip.addEventListener("click", function () {
        var no = chip.getAttribute("data-no");
        var tok = recentTokenMap[no] || "";
        if (!no || !tok) return;
        document.getElementById("q-order-no").value = no;
        document.getElementById("q-token").value = tok;
        fetchAndRenderOrder(no, tok);
      });
    });
    var clrBtn = document.getElementById("clear-recent-btn");
    if (clrBtn) {
      clrBtn.addEventListener("click", function () {
        clearRecentOrders();
      });
    }
  }

  /* ---------- Submit New Order ---------- */
  var orderForm = document.getElementById("order-form");
  if (orderForm) {
    orderForm.addEventListener("submit", async function (e) {
      e.preventDefault();
      var errBox = document.getElementById("form-error");
      var submitBtn = document.getElementById("submit-order-btn");
      errBox.classList.remove("show");

      var agreed = document.getElementById("f-agree").checked;
      if (!agreed) {
        errBox.textContent = t(
          "请先勾选确认 L1–L4 阶梯报价规则与 L3/L4 Token 兜底条款。",
          "Please acknowledge the L1–L4 pricing tiers and L3/L4 Token floor clause before submitting."
        );
        errBox.classList.add("show");
        return;
      }

      if (!turnstileToken) {
        errBox.textContent = t(
          "请等待上方人机验证（Cloudflare Turnstile）完成勾选后再提交。",
          "Please complete the Cloudflare Turnstile verification check before submitting."
        );
        errBox.classList.add("show");
        return;
      }

      var rawUrlField = document.getElementById("f-url").value.trim();
      if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/i.test(rawUrlField) && !/^https?:\/\//i.test(rawUrlField) && !/^doi:\s*10\./i.test(rawUrlField)) {
        errBox.textContent = t(
          "参考链接仅支持 https:// 或 http:// 网址（或直接粘贴论文 DOI 编号）。",
          "Reference links must start with https:// or http:// (or paste a plain DOI)."
        );
        errBox.classList.add("show");
        return;
      }

      var payload = {
        customer_name: document.getElementById("f-name").value.trim(),
        customer_email: document.getElementById("f-email").value.trim(),
        customer_org: document.getElementById("f-org").value.trim(),
        customer_contact: document.getElementById("f-contact").value.trim(),
        requested_tier: document.getElementById("f-tier").value,
        antenna_type: document.getElementById("f-antenna").value.trim(),
        freq_band: document.getElementById("f-band").value.trim(),
        requirements_text: document.getElementById("f-reqs").value.trim(),
        agreed_terms: true,
        turnstile_token: turnstileToken,
        specs: {
          gain_dbi: document.getElementById("f-gain").value.trim(),
          s11_or_vswr: document.getElementById("f-vswr").value.trim(),
          polarization: document.getElementById("f-pol").value.trim(),
          axial_ratio_db: document.getElementById("f-ar").value.trim(),
          scan_angle_deg: document.getElementById("f-scan").value.trim(),
          size_limit_mm: document.getElementById("f-size").value.trim(),
          substrate_pref: document.getElementById("f-sub").value.trim(),
          deliverables: document.getElementById("f-deliv").value.trim(),
          external_file_url: rawUrlField
        }
      };

      submitBtn.disabled = true;
      var origLabel = submitBtn.innerHTML;
      submitBtn.textContent = t("提交中...", "Submitting...");

      try {
        var data = await apiFetch("/api/orders", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });

        saveRecentOrder(data.order_no, data.access_token);
        var localFragmentUrl = window.location.origin + window.location.pathname +
          "#order=" + encodeURIComponent(data.order_no) +
          "&token=" + encodeURIComponent(data.access_token);
        var displayUrl = data.query_url || localFragmentUrl;

        document.getElementById("r-order-no").textContent = data.order_no;
        document.getElementById("r-token").textContent = data.access_token;
        document.getElementById("r-url").textContent = displayUrl;

        var openBtn = document.getElementById("r-open-tracker");
        openBtn.onclick = function () {
          document.getElementById("q-order-no").value = data.order_no;
          document.getElementById("q-token").value = data.access_token;
          switchPortalTab("pane-track");
          fetchAndRenderOrder(data.order_no, data.access_token);
        };

        var copyBtn = document.getElementById("r-copy-link");
        copyBtn.onclick = function () {
          var txt = "Order: " + data.order_no + "\nToken: " + data.access_token + "\nLink: " + displayUrl;
          if (navigator.clipboard) navigator.clipboard.writeText(txt);
          copyBtn.textContent = t("已复制 ✓", "Copied ✓");
          setTimeout(function () { copyBtn.textContent = t("复制单号与专属链接", "Copy Order & Link"); }, 1800);
        };

        var receipt = document.getElementById("receipt-card");
        receipt.classList.add("show");
        receipt.scrollIntoView({ behavior: "smooth", block: "start" });
        orderForm.reset();
        syncTierCards("UNSURE");
        if (window.turnstile && turnstileWidgetId !== null) {
          window.turnstile.reset(turnstileWidgetId);
          turnstileToken = "";
        }
      } catch (err) {
        errBox.textContent = err.message || t("提交失败，请检查表单内容。", "Submission failed.");
        errBox.classList.add("show");
        if (window.turnstile && turnstileWidgetId !== null) {
          window.turnstile.reset(turnstileWidgetId);
          turnstileToken = "";
        }
      } finally {
        submitBtn.disabled = false;
        submitBtn.innerHTML = origLabel;
      }
    });
  }

  /* ---------- Track Order & Payment Reporting ---------- */
  function statusStepIndex(status) {
    var map = {
      pending_review: 0,
      awaiting_clarification: 0,
      quoted: 1,
      payment_reported: 1,
      running: 2,
      preview_ready: 3,
      balance_reported: 3,
      completed: 4,
      closed_best_effort: 4,
      rejected: 0,
      cancelled: 0
    };
    return map[status] !== undefined ? map[status] : 0;
  }

  function renderOrderDetail(o) {
    currentOrder = o;
    var container = document.getElementById("order-detail");
    var badgeClass = "status-badge";
    if (o.status === "completed" || o.status === "closed_best_effort") badgeClass += " pass";
    else if (o.status === "awaiting_clarification" || o.status === "quoted" || o.status === "preview_ready" || o.status === "rejected") badgeClass += " warn";

    var stepIdx = statusStepIndex(o.status);
    var isFullPaid = Boolean(o.quote && Number(o.quote.balance_cny || 0) === 0);
    var stepLabels = isZh()
      ? ["1. 免费预审定级", isFullPaid ? "2. 报价与全款启动" : "2. 报价与启动款", "3. HFSS-AI 仿真中", isFullPaid ? "4. 指标验收确认" : "4. 脱敏验收与尾款", "5. 最终交付结单"]
      : ["1. Free Pre-Review", isFullPaid ? "2. Quote & Full Pay" : "2. Quote & Deposit", "3. HFSS-AI Simulation", isFullPaid ? "4. Curve Verification" : "4. Preview & Balance", "5. Final Delivery"];

    var stepsHtml = stepLabels.map(function (lbl, idx) {
      var cls = "prog-step";
      if (o.status !== "rejected" && o.status !== "cancelled") {
        if (idx < stepIdx || o.status === "completed" || o.status === "closed_best_effort") cls += " done";
        else if (idx === stepIdx) cls += " current";
      }
      return '<div class="' + cls + '">' + lbl + "</div>";
    }).join("");

    // Quote section
    var quoteHtml = "";
    if (o.quote) {
      var q = o.quote;
      var modeMap = { full: t("全款启动", "Full upfront"), deposit_balance: t("预付款 + 尾款", "Deposit + Balance"), phased: t("分阶段收款", "Phased billing") };
      quoteHtml =
        '<div class="sub-card">' +
        "<h3>" + t("预审定级与报价方案", "Pre-Review Grade & Quotation") + "</h3>" +
        '<div class="kv-list">' +
        '<div class="k">' + t("核定档位", "Confirmed Tier") + '</div><div class="v"><code>' + escapeHtml(q.confirmed_tier) + "</code> " + escapeHtml(q.tier_info ? (isZh() ? q.tier_info.name_zh : q.tier_info.name_en) : "") + "</div>" +
        '<div class="k">' + t("付款模式", "Payment Mode") + '</div><div class="v">' + escapeHtml(modeMap[q.payment_mode] || q.payment_mode) + "</div>" +
        '<div class="k">' + t("总价", "Total") + '</div><div class="v"><strong>¥' + escapeHtml(q.total_price_cny) + "</strong></div>" +
        '<div class="k">' + t("启动款 / 预付", "Upfront Deposit") + '</div><div class="v"><strong>¥' + escapeHtml(q.deposit_cny) + "</strong>" + (o.payment.deposit_confirmed_at ? " (" + t("已核实", "Verified") + ")" : "") + "</div>" +
        '<div class="k">' + t("尾款", "Balance") + '</div><div class="v">' + (o.payment.balance_waived ? t("¥0（已按 Token 兜底条款免收）", "¥0 (Waived under Token floor)") : ("¥" + escapeHtml(q.balance_cny) + (o.payment.balance_confirmed_at ? " (" + t("已核实", "Verified") + ")" : ""))) + "</div>" +
        '<div class="k">' + t("工程师预审说明", "Pre-Review Notes") + '</div><div class="v">' + escapeHtml(q.quote_notes || "-") + "</div>" +
        "</div>" +
        (q.token_floor_applies ? '<div class="clause-box" style="margin:14px 0 0"><span class="clause-badge">L3/L4</span><div>' + escapeHtml(q.token_floor_clause_zh) + "</div></div>" : "") +
        "</div>";
    } else {
      quoteHtml =
        '<div class="sub-card">' +
        "<h3>" + t("免费预审进度", "Free Pre-Review") + "</h3>" +
        '<p style="margin:0;color:var(--muted);font-size:14px">' + t("工程师将核查您的指标物理可行性并给出 L1–L4 确切档位与一口价，请稍后刷新本页查看。", "Your specs are in queue for free engineering pre-review and L1–L4 grading. Refresh this page later for the confirmed quote.") + "</p>" +
        "</div>";
    }

    // Payment action box
    var payActionHtml = "";
    var dueAmount = o.status === "quoted"
      ? Number((o.quote && o.quote.deposit_cny) || 0)
      : Number((o.quote && o.quote.balance_cny) || 0);

    if (o.status === "preview_ready" && (dueAmount <= 0 || o.payment.balance_waived)) {
      payActionHtml =
        '<div class="sub-card full" style="background:var(--pass-soft);border-color:rgba(15,118,110,0.35)">' +
        "<h3>" + t("无需支付尾款（本单已全款启动，应付尾款 ¥0）", "No Balance Due (Paid in Full · ¥0 Remaining)") + "</h3>" +
        '<p style="margin:0;font-size:14px;color:var(--ink-2)">' + t("本单已全额支付启动款，无需再次扫码付款。请核对上方验收指标，工程师将很快为您直接开放最终交付包。", "This order was paid in full upfront. No further payment is required—please review the verification summary above while final deliverables are released.") + "</p>" +
        "</div>";
    } else if ((o.status === "quoted" || o.status === "preview_ready") && dueAmount > 0) {
      var stageLabel = o.status === "quoted"
        ? (isFullPaid ? t("全款启动费", "Full Upfront Payment") : t("启动款 / 预付款", "Upfront Deposit"))
        : t("验收尾款", "Remaining Balance");
      var qrHtml = "";
      if (PAYMENT_QR.wechat || PAYMENT_QR.alipay) {
        qrHtml = '<div class="qr-row">';
        if (PAYMENT_QR.wechat) qrHtml += '<div class="qr-box"><img src="' + PAYMENT_QR.wechat + '" alt="WeChat Pay">' + t("微信扫码付款", "WeChat Pay") + "</div>";
        if (PAYMENT_QR.alipay) qrHtml += '<div class="qr-box"><img src="' + PAYMENT_QR.alipay + '" alt="Alipay">' + t("支付宝扫码付款", "Alipay") + "</div>";
        qrHtml += "</div>";
      }
      var termsConsentHtml = "";
      if (o.agreed_terms === false) {
        termsConsentHtml =
          '<div class="field full">' +
          '<label class="terms-check" style="padding:10px 12px">' +
          '<input id="pay-agree-terms" type="checkbox" required>' +
          "<span>" + t(
            "我已阅读并同意 L1–L4 阶梯报价规则与 L3/L4 Token 兜底条款（预付款作为算力与 Token 启动费不退；若物理受限无法同时满足全部指标，交付最优方案与瓶颈分析报告并免收尾款）。",
            "I agree to the L1–L4 pricing rules and L3/L4 Token floor clause (upfront deposit is non-refundable; remaining balance is waived with best-effort design & bottleneck analysis if physical limits prevent hitting every target simultaneously)."
          ) + "</span></label></div>";
      }
      payActionHtml =
        '<div class="sub-card full" style="border-color:var(--accent-border)">' +
        "<h3>" + t("支付" + stageLabel + "（应付 ¥" + dueAmount + "）", "Pay " + stageLabel + " (Due: ¥" + dueAmount + ")") + "</h3>" +
        '<p style="margin:0 0 12px;font-size:14px;color:var(--ink-2)">' + escapeHtml((o.quote && o.quote.payment_instructions_zh) || t("请扫码转账并务必备注订单号，随后在下方提交核账信息。", "Please transfer and include your Order No in the transfer memo, then submit verification below.")) + "</p>" +
        '<p style="margin:0 0 12px;font-size:13.5px">' + t("转账备注请填写：", "Transfer memo:") + " <code>" + escapeHtml(o.order_no) + "</code></p>" +
        qrHtml +
        '<form id="report-pay-form" class="form-grid" style="margin-top:12px">' +
        '<div class="field"><label>' + t("付款渠道", "Method") + '</label><select id="pay-method"><option value="wechat">' + t("微信支付", "WeChat Pay") + '</option><option value="alipay">' + t("支付宝", "Alipay") + '</option><option value="bank">' + t("银行转账", "Bank Transfer") + '</option><option value="other">' + t("其他", "Other") + "</option></select></div>" +
        '<div class="field"><label>' + t("实付金额（元）", "Amount Paid (CNY)") + '</label><input id="pay-amount" type="number" min="1" max="1000000" step="1" value="' + dueAmount + '" required></div>' +
        '<div class="field full"><label>' + t("核账信息（转账备注 / 付款人昵称 / 流水后四位）", "Transfer Reference (Memo / Payer Name / Last 4 Digits)") + '</label><input id="pay-ref" type="text" maxlength="100" required placeholder="' + escapeHtml(o.order_no) + '"></div>' +
        termsConsentHtml +
        '<div class="field full"><div class="form-actions"><button type="submit" class="btn btn-primary" id="pay-submit-btn">' + t("我已支付，提交核账", "Submit Payment Notification") + '</button><span id="pay-msg" style="font-size:13.5px"></span></div></div>' +
        "</form>" +
        "</div>";
    }

    // Preview card (Header-authenticated Blob download, zero ?token= in URL)
    var previewHtml = "";
    if (o.preview) {
      previewHtml =
        '<div class="sub-card full">' +
        "<h3>" + t("脱敏验收指标与曲线", "Desensitized Verification Preview") + "</h3>" +
        '<p style="margin:0 0 10px;white-space:pre-wrap;font-size:14px">' + escapeHtml(o.preview.summary) + "</p>" +
        (o.preview.has_r2_file
          ? '<button type="button" class="btn btn-secondary r2-dl-btn" data-dl-role="preview">' + t("下载脱敏验收曲线包", "Download Preview Package") + "</button>"
          : "") +
        "</div>";
    }

    // Final Delivery card (strictly validated http(s) URL + noreferrer + Header-authenticated R2 Blob download)
    var deliveryHtml = "";
    if (o.delivery) {
      var validDelivUrl = safeHttpUrl(o.delivery.delivery_url);
      deliveryHtml =
        '<div class="sub-card full" style="background:var(--pass-soft);border-color:rgba(15,118,110,0.35)">' +
        "<h3>" + (o.delivery.best_effort_waived_balance ? t("最终交付包（Token 兜底条款结单 · 已免收尾款）", "Final Delivery (Best-Effort Token Floor · Balance Waived)") : t("最终交付包（已开放下载）", "Final Delivery Package (Unlocked)")) + "</h3>" +
        '<p style="margin:0 0 12px;white-space:pre-wrap;font-size:14px">' + escapeHtml(o.delivery.summary) + "</p>" +
        '<div class="form-actions">' +
        (validDelivUrl ? '<a class="btn btn-primary" href="' + escapeHtml(validDelivUrl) + '" target="_blank" rel="noopener noreferrer">' + t("打开交付下载链接 ↗", "Open Delivery Link ↗") + "</a>" : "") +
        (o.delivery.has_r2_file ? '<button type="button" class="btn btn-primary r2-dl-btn" data-dl-role="deliverable">' + t("下载云端交付包", "Download Deliverable File") + "</button>" : "") +
        "</div>" +
        "</div>";
    }

    // Optional R2 uploader
    var uploadHtml = "";
    if (apiInfo.r2_enabled && !["rejected", "cancelled", "completed", "closed_best_effort"].includes(o.status)) {
      uploadHtml =
        '<div class="sub-card full">' +
        "<h3>" + t("上传补充资料 / 付款凭证（单文件 ≤ 10 MB，最多 3 个文件）", "Upload Reference File / Payment Proof (<= 10 MB, max 3 files)") + "</h3>" +
        '<div class="form-actions">' +
        '<input type="file" id="r2-file-input">' +
        '<select id="r2-file-role" style="padding:8px 10px;border-radius:8px;border:1px solid var(--border-strong);background:var(--surface);color:var(--ink)"><option value="customer_input">' + t("参考资料 (PDF/STEP/图片)", "Reference Material") + '</option><option value="payment_proof">' + t("付款截图", "Payment Screenshot") + "</option></select>" +
        '<button type="button" class="btn btn-secondary" id="r2-upload-btn">' + t("上传附件", "Upload File") + "</button>" +
        '<span id="r2-upload-msg" style="font-size:13px"></span>' +
        "</div></div>";
    }

    // Request summary card
    var reqHtml =
      '<div class="sub-card">' +
      "<h3>" + t("已提交指标摘要", "Submitted Requirements") + "</h3>" +
      '<div class="kv-list">' +
      '<div class="k">' + t("天线类型", "Antenna Type") + '</div><div class="v">' + escapeHtml(o.request.antenna_type) + "</div>" +
      '<div class="k">' + t("工作频段", "Frequency Band") + '</div><div class="v">' + escapeHtml(o.request.freq_band) + "</div>" +
      '<div class="k">' + t("自选档位", "Selected Tier") + '</div><div class="v"><code>' + escapeHtml(o.request.requested_tier) + "</code></div>" +
      '<div class="k">' + t("当前进度说明", "Current Progress") + '</div><div class="v">' + escapeHtml(o.progress_note || t("等待工程师处理", "Pending review")) + "</div>" +
      '<div class="k">' + t("提交时间", "Submitted") + '</div><div class="v">' + escapeHtml(fmtDate(o.created_at)) + "</div>" +
      "</div>" +
      "</div>";

    // Engineering Clarification Q&A Rounds
    var clarHtml = "";
    var clars = o.clarifications || [];
    if (clars.length) {
      clarHtml = clars.slice().reverse().map(function (c) {
        if (c.status === "superseded" && !c.answers) return "";
        var qs = c.questions || [];
        if (c.status === "awaiting_customer" && o.status === "awaiting_clarification") {
          var qFields = qs.map(function (q, idx) {
            var safeQid = String(q.id || "").replace(/[^a-zA-Z0-9_-]/g, "");
            var inputHtml = "";
            if (q.options && q.options.length) {
              inputHtml = '<div style="display:flex;flex-direction:column;gap:8px;margin-top:6px">' +
                q.options.map(function (opt, oIdx) {
                  return '<label style="display:flex;align-items:center;gap:8px;padding:8px 10px;border:1px solid var(--border-strong);border-radius:8px;background:var(--surface);cursor:pointer;font-size:13.8px">' +
                    '<input type="radio" name="clar-' + Number(c.id) + "-" + escapeHtml(safeQid) + '" value="' + escapeHtml(opt) + '"' + (oIdx === 0 ? " required" : "") + ' style="width:16px;height:16px;accent-color:var(--accent)">' +
                    "<span>" + escapeHtml(opt) + "</span></label>";
                }).join("") +
                '<input type="text" class="clar-note" data-qid="' + escapeHtml(safeQid) + '" maxlength="600" placeholder="' + t("可选补充说明（如具体数值或工艺要求）", "Optional note or specific value") + '" style="margin-top:2px">' +
                "</div>";
            } else {
              inputHtml = '<textarea class="clar-text" data-qid="' + escapeHtml(safeQid) + '" maxlength="1000" required style="min-height:64px;margin-top:6px" placeholder="' + t("请填写您的确认意见或具体指标要求...", "Enter your confirmation or target specification...") + '"></textarea>';
            }
            return '<div class="field full" style="padding:12px 14px;border:1px solid var(--border);border-radius:10px;background:var(--surface)">' +
              '<label style="font-size:14px;color:var(--ink)">' + (idx + 1) + ". " + escapeHtml(q.question) + '<span class="req-star">*</span></label>' +
              inputHtml + "</div>";
          }).join("");

          return (
            '<div class="sub-card full" style="border:1.5px solid var(--copper);background:var(--copper-soft)">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px">' +
            '<h3 style="margin:0;color:var(--copper)">' + t("待您确认：", "Action Required: ") + escapeHtml(c.title) + "（" + t("第 " + c.round_no + " 轮", "Round " + c.round_no) + "）</h3>" +
            '<span class="status-badge warn">' + t("等待您的回复", "Awaiting Your Reply") + "</span></div>" +
            (c.intro ? '<p style="margin:0 0 12px;font-size:13.8px;white-space:pre-wrap;color:var(--ink-2)">' + escapeHtml(c.intro) + "</p>" : "") +
            '<form class="clar-answer-form form-grid" data-clar-id="' + Number(c.id) + '">' +
            qFields +
            '<div class="field full"><div class="form-actions">' +
            '<button type="submit" class="btn btn-primary">' + t("提交确认回复", "Submit Confirmation") + "</button>" +
            '<span class="clar-msg" style="font-size:13.5px"></span></div></div>' +
            "</form></div>"
          );
        } else {
          var ansMap = {};
          (c.answers || []).forEach(function (a) { ansMap[a.id] = a; });
          var qaRows = qs.map(function (q, idx) {
            var a = ansMap[q.id] || {};
            return '<div style="padding:8px 10px;border-radius:8px;background:var(--surface);border:1px solid var(--border);margin-bottom:8px">' +
              '<div style="font-size:13.5px;font-weight:600">' + (idx + 1) + ". " + escapeHtml(q.question) + "</div>" +
              '<div style="font-size:13.5px;color:var(--pass);margin-top:3px"><strong>' + t("已确认：", "Confirmed: ") + "</strong>" + escapeHtml(a.answer || "-") + (a.note ? ("（" + escapeHtml(a.note) + "）") : "") + "</div>" +
              "</div>";
          }).join("");
          return (
            '<div class="sub-card full">' +
            '<h3 style="margin-bottom:8px">' + escapeHtml(c.title) + "（" + t("第 " + c.round_no + " 轮 · 已确认于 ", "Round " + c.round_no + " · Answered ") + escapeHtml(fmtDate(c.answered_at)) + "）</h3>" +
            (c.intro ? '<p style="margin:0 0 10px;font-size:13.2px;color:var(--muted);white-space:pre-wrap">' + escapeHtml(c.intro) + "</p>" : "") +
            qaRows + "</div>"
          );
        }
      }).join("");
    }

    // Events timeline
    var eventsHtml = (o.events || []).slice().reverse().map(function (ev) {
      return '<li><div class="tl-meta">' + escapeHtml(fmtDate(ev.created_at)) + " · " + escapeHtml(ev.actor) + "</div><div>" + escapeHtml(ev.message) + "</div></li>";
    }).join("");

    container.innerHTML =
      '<div class="panel-card">' +
      '<div class="detail-header">' +
      '<div><div style="font-family:var(--mono);font-size:13px;color:var(--muted)">' + t("订单号", "ORDER NO") + '</div><h2 style="margin:2px 0 0;font-family:var(--mono);font-size:22px">' + escapeHtml(o.order_no) + "</h2></div>" +
      '<span class="' + badgeClass + '">' + escapeHtml(o.status_label_zh) + "</span>" +
      "</div>" +
      '<div class="progress-track">' + stepsHtml + "</div>" +
      '<div class="detail-grid">' +
      clarHtml +
      reqHtml +
      quoteHtml +
      payActionHtml +
      previewHtml +
      deliveryHtml +
      uploadHtml +
      '<div class="sub-card full"><h3>' + t("订单动态记录", "Order Timeline") + '</h3><ul class="timeline">' + eventsHtml + "</ul></div>" +
      "</div>" +
      "</div>";

    container.classList.add("show");

    // Bind Header-authenticated R2 file download buttons
    container.querySelectorAll(".r2-dl-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        downloadProtectedFile(o.order_no, btn.getAttribute("data-dl-role"), btn);
      });
    });

    // Bind clarification Q&A forms
    container.querySelectorAll(".clar-answer-form").forEach(function (cForm) {
      cForm.addEventListener("submit", async function (ev) {
        ev.preventDefault();
        var clarId = Number(cForm.getAttribute("data-clar-id"));
        var targetClar = (o.clarifications || []).find(function (x) { return x.id === clarId; });
        var btn = cForm.querySelector('button[type="submit"]');
        var msg = cForm.querySelector(".clar-msg");
        if (!targetClar) return;

        var answers = (targetClar.questions || []).map(function (q) {
          var safeQid = String(q.id || "").replace(/[^a-zA-Z0-9_-]/g, "");
          if (q.options && q.options.length) {
            var checked = cForm.querySelector('input[name="clar-' + clarId + "-" + safeQid + '"]:checked');
            var noteEl = cForm.querySelector('.clar-note[data-qid="' + safeQid + '"]');
            return { id: q.id, answer: checked ? checked.value : "", note: noteEl ? noteEl.value.trim() : "" };
          }
          var ta = cForm.querySelector('.clar-text[data-qid="' + safeQid + '"]');
          return { id: q.id, answer: ta ? ta.value.trim() : "", note: "" };
        });

        btn.disabled = true;
        msg.textContent = t("正在提交确认回复...", "Submitting...");
        try {
          await apiFetch(
            "/api/orders/" + encodeURIComponent(o.order_no) + "/clarifications/" + clarId + "/answer",
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ answers: answers })
            },
            currentToken
          );
          await fetchAndRenderOrder(o.order_no, currentToken);
        } catch (err) {
          msg.textContent = err.message;
          btn.disabled = false;
        }
      });
    });

    // Bind report payment form
    var payForm = document.getElementById("report-pay-form");
    if (payForm) {
      payForm.addEventListener("submit", async function (ev) {
        ev.preventDefault();
        var btn = document.getElementById("pay-submit-btn");
        var msg = document.getElementById("pay-msg");
        var agreeBox = document.getElementById("pay-agree-terms");
        if (agreeBox && !agreeBox.checked) {
          msg.textContent = t("请先勾选确认报价规则与 Token 兜底条款。", "Please accept the pricing and Token floor terms first.");
          return;
        }
        btn.disabled = true;
        msg.textContent = t("正在提交核账信息...", "Submitting...");
        try {
          await apiFetch(
            "/api/orders/" + encodeURIComponent(o.order_no) + "/report-payment",
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                method: document.getElementById("pay-method").value,
                amount_cny: Number(document.getElementById("pay-amount").value),
                transfer_ref: document.getElementById("pay-ref").value.trim(),
                agreed_terms: true
              })
            },
            currentToken
          );
          await fetchAndRenderOrder(o.order_no, currentToken);
        } catch (err) {
          msg.textContent = err.message;
          btn.disabled = false;
        }
      });
    }

    // Bind R2 file uploader if present (SEC-06 & SEC-19: <= 10MB check + URL-encoded X-Filename + X-Order-Token)
    var upBtn = document.getElementById("r2-upload-btn");
    if (upBtn) {
      upBtn.addEventListener("click", async function () {
        var input = document.getElementById("r2-file-input");
        var role = document.getElementById("r2-file-role").value;
        var msg = document.getElementById("r2-upload-msg");
        if (!input.files || !input.files[0]) {
          msg.textContent = t("请先选择文件。", "Please choose a file first.");
          return;
        }
        var file = input.files[0];
        if (file.size > 10 * 1024 * 1024) {
          msg.textContent = t("单文件不能超过 10 MB。", "File size must not exceed 10 MB.");
          return;
        }
        upBtn.disabled = true;
        msg.textContent = t("上传中...", "Uploading...");
        try {
          await apiFetch(
            "/api/orders/" + encodeURIComponent(o.order_no) + "/attachments?role=" + encodeURIComponent(role),
            {
              method: "POST",
              headers: {
                "Content-Type": "application/octet-stream",
                "X-Filename": encodeURIComponent(file.name)
              },
              body: file
            },
            currentToken
          );
          await fetchAndRenderOrder(o.order_no, currentToken);
        } catch (err) {
          msg.textContent = err.message;
          upBtn.disabled = false;
        }
      });
    }
  }

  async function fetchAndRenderOrder(orderNo, token) {
    var errBox = document.getElementById("track-error");
    var detail = document.getElementById("order-detail");
    errBox.classList.remove("show");
    if (!orderNo || !token) {
      errBox.textContent = t("请输入完整的订单号与查询码。", "Please enter both Order No and Access Token.");
      errBox.classList.add("show");
      return;
    }
    currentToken = token.trim();
    try {
      var data = await apiFetch(
        "/api/orders/" + encodeURIComponent(orderNo.trim()),
        { method: "GET" },
        currentToken
      );
      saveRecentOrder(data.order_no, currentToken);
      renderOrderDetail(data);
    } catch (err) {
      detail.classList.remove("show");
      errBox.textContent = err.message || t("未找到该订单或查询码错误。", "Order not found or invalid token.");
      errBox.classList.add("show");
    }
  }

  var lookupForm = document.getElementById("lookup-form");
  if (lookupForm) {
    lookupForm.addEventListener("submit", function (e) {
      e.preventDefault();
      fetchAndRenderOrder(
        document.getElementById("q-order-no").value,
        document.getElementById("q-token").value
      );
    });
  }

  /* ---------- Bilingual Placeholders & Select Options ---------- */
  function syncFormI18n() {
    var zh = isZh();
    var phMap = {
      "f-name": [ "例如：张工 / Alex", "e.g. Alex Chen" ],
      "f-email": [ "name@company.com", "name@company.com" ],
      "f-org": [ "例如：XX 通信研究所 / XX 大学", "e.g. RF Lab / University" ],
      "f-contact": [ "便于复杂项目沟通技术细节", "Optional for technical follow-up" ],
      "f-band": [ "例如：10.7–12.75 GHz / 24–24.25 GHz", "e.g. 10.7–12.75 GHz / 24–24.25 GHz" ],
      "f-antenna": [ "例如：Ku 波段双极化宽角扫描叠层贴片单元 / 单层微带梳状阵", "e.g. Ku-band dual-pol wide-scan stacked patch unit cell" ],
      "f-gain": [ "例如：≥ 6 dBi / 8×8 ≥ 22 dBic", "e.g. >= 6 dBi / 8x8 >= 22 dBic" ],
      "f-vswr": [ "例如：S11 ≤ -10 dB / Active VSWR ≤ 2.0", "e.g. S11 <= -10 dB / Active VSWR <= 2.0" ],
      "f-pol": [ "例如：单线极化 / 双线极化 / RHCP", "e.g. Linear / Dual-Linear / RHCP" ],
      "f-ar": [ "例如：法向 ≤ 1.5 dB，±45° ≤ 3 dB", "e.g. <= 1.5 dB broadside, <= 3 dB at +-45 deg" ],
      "f-scan": [ "例如：±60° E/H 面", "e.g. +-60 deg E/H planes" ],
      "f-size": [ "例如：总厚度 ≤ 4 mm，间距 ≤ 0.5λ", "e.g. Profile <= 4 mm, pitch <= 0.5 lambda" ],
      "f-sub": [ "例如：Rogers RO4350B / FR4 / 全金属 CNC", "e.g. Rogers RO4350B / FR4 / CNC Aluminum" ],
      "f-deliv": [ "例如：参数化 .aedt 工程 + Word 全波仿真报告", "e.g. Parametric .aedt project + Word report" ],
      "f-url": [ "可粘贴公开论文 DOI 或自有草图网盘链接（仅作理论参考，不接专利或产品 1:1 复刻）", "Paste public paper DOI or own sketch link (background reference only; no 1:1 patent cloning)" ],
      "f-reqs": [ "请说明核心验收指标、不可更改的结构边界、工期要求或自有结构说明（至少 10 字；仅承接原创仿真设计，不提供专利文献 1:1 复刻）。", "Describe key RF targets, hard mechanical bounds, timeline, or own structure notes (min 10 chars; original engineering only, no 1:1 patent replication)." ],
      "q-order-no": [ "HFSS-20261231-XXXXXXXX", "HFSS-20261231-XXXXXXXX" ],
      "q-token": [ "下单时生成的 48 位查询码", "48-char access token from submission" ]
    };
    Object.keys(phMap).forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.placeholder = zh ? phMap[id][0] : phMap[id][1];
    });
    var tierOptMap = {
      UNSURE: [ "暂不确定，交由免费预审定级", "Unsure — Grade during Free Pre-Review" ],
      L1: [ "L1 · 标准单层/常规单元（300–600 元）", "L1 · Standard Single-Layer / Basic Element (¥300–600)" ],
      L2: [ "L2 · 宽带/圆极化/多层单元（800–1,800 元）", "L2 · Wideband / CP / Multi-Layer Element (¥800–1,800)" ],
      L3: [ "L3 · 宽角相控阵周期单元/定制工程改型（1,800–3,500 元）", "L3 · Wide-Scan Phased-Array Unit / Custom Adaptation (¥1,800–3,500)" ],
      L4: [ "L4 · 有限大阵列/复杂外壳或馈网（5,000 元起单议）", "L4 · Finite Array / Feed Network / Radome (¥5,000+)" ]
    };
    if (tierSelect) {
      Array.prototype.forEach.call(tierSelect.options, function (opt) {
        if (tierOptMap[opt.value]) {
          opt.textContent = zh ? tierOptMap[opt.value][0] : tierOptMap[opt.value][1];
        }
      });
    }
  }

  ["lang-en", "lang-zh"].forEach(function (id) {
    var btn = document.getElementById(id);
    if (btn) {
      btn.addEventListener("click", function () {
        setTimeout(function () {
          syncFormI18n();
          renderRecentChips();
          if (currentOrder) renderOrderDetail(currentOrder);
        }, 20);
      });
    }
  });

  /* ---------- Boot ---------- */
  (async function boot() {
    syncFormI18n();
    renderRecentChips();
    await detectApi();
    try {
      if (bootOrderNo && bootToken) {
        document.getElementById("q-order-no").value = bootOrderNo;
        document.getElementById("q-token").value = bootToken;
        switchPortalTab("pane-track");
        await fetchAndRenderOrder(bootOrderNo, bootToken);
      } else if (bootTab === "track") {
        switchPortalTab("pane-track");
      }
    } catch (e) {}
  })();
})();
