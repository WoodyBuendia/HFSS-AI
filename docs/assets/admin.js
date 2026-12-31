(function () {
  /* ---------- Synchronous URL Scrubbing & Legacy localStorage Cleanup (SEC-05 & SEC-14) ---------- */
  var bootTargetOrder = "";
  (function initAdminSecurity() {
    try {
      var hashParams = new URLSearchParams((window.location.hash || "").replace(/^#/, ""));
      var queryParams = new URLSearchParams(window.location.search || "");
      bootTargetOrder = (hashParams.get("order") || queryParams.get("order") || "").trim();
      if (bootTargetOrder && window.history && window.history.replaceState) {
        var cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete("order");
        cleanUrl.hash = "";
        window.history.replaceState(null, "", cleanUrl.pathname + cleanUrl.search);
      }
    } catch (e) {}
    // Remove legacy permanent localStorage master token
    try {
      localStorage.removeItem("hfss-ai-admin-token");
    } catch (e) {}
  })();

  var API_BASE = "https://api.woodybuendia.site";
  var SESSION_TOKEN_KEY = "hfss-ai-admin-session-token";
  var adminToken = "";
  var allOrders = [];
  var currentFilter = "all";
  var selectedOrderNo = "";

  var TIER_DEFAULTS = {
    L1: { total: 450, mode: "full", deposit: 450, floor: false, hint: "L1（300–600元）：全款启动" },
    L2: { total: 1200, mode: "deposit_balance", deposit: 600, floor: false, hint: "L2（800–1,800元）：全款或 50% 预付" },
    L3: { total: 2400, mode: "deposit_balance", deposit: 1000, floor: true, hint: "L3（1,800–3,500元）：强制 30%–50% 预付且 ≥500元，适用 Token 兜底" },
    L4: { total: 5000, mode: "phased", deposit: 2000, floor: true, hint: "L4（5,000元起单议）：分阶段收款，适用 Token 兜底" }
  };

  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function isSafeHttpUrl(s) {
    var trimmed = String(s || "").trim();
    if (!trimmed) return true;
    try {
      var u = new URL(trimmed);
      return u.protocol === "https:" || u.protocol === "http:";
    } catch (e) {
      return false;
    }
  }

  function fmtDate(iso) {
    if (!iso) return "-";
    try { return new Date(iso).toLocaleString("zh-CN", { hour12: false }); } catch (e) { return iso; }
  }

  function badgeClass(status) {
    if (status === "completed" || status === "closed_best_effort") return "mini-badge pass";
    if (status === "pending_review" || status === "awaiting_clarification" || status === "payment_reported" || status === "balance_reported") return "mini-badge warn";
    if (status === "running" || status === "quoted" || status === "preview_ready") return "mini-badge info";
    return "mini-badge";
  }

  async function detectApi() {
    var pill = document.getElementById("admin-api-pill");
    var txt = document.getElementById("admin-api-text");
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 4000);
    try {
      var r = await fetch(API_BASE + "/api/health", { signal: ctrl.signal });
      clearTimeout(timer);
      if (r.ok) {
        var j = await r.json();
        if (j && j.ok) {
          pill.classList.remove("offline");
          pill.classList.add("online");
          txt.textContent = "api.woodybuendia.site";
          return;
        }
      }
    } catch (e) { clearTimeout(timer); }
    pill.classList.remove("online");
    pill.classList.add("offline");
    txt.textContent = "API 暂不可达";
  }

  async function adminFetch(path, options) {
    var opts = Object.assign({}, options || {});
    var headers = Object.assign({ Authorization: "Bearer " + adminToken }, opts.headers || {});
    if (opts.body && typeof opts.body === "object" && !(opts.body instanceof Blob)) {
      headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(opts.body);
    }
    opts.headers = headers;
    var resp = await fetch(API_BASE + path, opts);
    var data = await resp.json().catch(function () { return {}; });
    if (!resp.ok) throw new Error(data.error || ("HTTP " + resp.status));
    return data;
  }

  function filterOrders(list) {
    return list.filter(function (o) {
      if (currentFilter === "all") return true;
      if (currentFilter === "pay_check") return o.status === "payment_reported" || o.status === "balance_reported";
      if (currentFilter === "done") return o.status === "completed" || o.status === "closed_best_effort" || o.status === "rejected";
      return o.status === currentFilter;
    });
  }

  function renderList() {
    var el = document.getElementById("order-list");
    var rows = filterOrders(allOrders);
    if (!rows.length) {
      el.innerHTML = '<div class="panel-card" style="padding:18px;color:var(--muted);font-size:14px">当前筛选下暂无订单。</div>';
      return;
    }
    el.innerHTML = rows.map(function (o) {
      var tier = o.confirmed_tier || ("自选:" + (o.requested_tier || "?"));
      var price = o.total_price_cny ? (" · ¥" + o.total_price_cny) : "";
      var sel = o.order_no === selectedOrderNo ? " selected" : "";
      return (
        '<button type="button" class="order-item' + sel + '" data-order="' + esc(o.order_no) + '">' +
        '<div class="order-item-top"><span class="order-item-no">' + esc(o.order_no) + '</span><span class="' + badgeClass(o.status) + '">' + esc(o.status) + "</span></div>" +
        '<div class="order-item-meta"><strong>' + esc(o.antenna_type) + "</strong> · " + esc(o.freq_band) + "</div>" +
        '<div class="order-item-meta">' + esc(o.customer_name) + " · " + esc(tier) + esc(price) + " · " + esc(fmtDate(o.updated_at)) + "</div>" +
        "</button>"
      );
    }).join("");

    el.querySelectorAll(".order-item").forEach(function (btn) {
      btn.addEventListener("click", function () {
        loadDetail(btn.getAttribute("data-order"));
      });
    });
  }

  function buildReplyTemplate(o, quote) {
    var lines = [
      "您好 " + o.customer_name + "，",
      "",
      "您的天线仿真需求（订单号：" + o.order_no + "，" + o.antenna_type + " / " + o.freq_band + "）已完成免费预审定级，报价信息已同步更新至官网查单页：",
      "- 核定档位：" + quote.confirmed_tier,
      "- 总价：¥" + quote.total_price_cny + "（启动款/预付款：¥" + quote.deposit_cny + "，尾款：¥" + quote.balance_cny + "）"
    ];
    if (quote.token_floor_applies) {
      lines.push("- Token 兜底条款：预付款作为算力与 Token 启动费不退；若因物理约束确实无法同时满足所有指标，交付最接近指标的最优方案与瓶颈分析报告，免收尾款。");
    }
    if (quote.quote_notes) {
      lines.push("- 预审说明：" + quote.quote_notes);
    }
    lines.push(
      "",
      "请打开下单时保存的查单链接（或前往 https://woodybuendia.site/order.html#tab=track 输入单号与查询码），查看正式报价单并扫描微信/支付宝收款码支付启动款（转账请备注订单号 " + o.order_no + "），提交核账后我这边即刻安排 HFSS 全波建模与优化。",
      "",
      "WoodyBuendia · HFSS-AI"
    );
    return lines.join("\n");
  }

  async function loadDetail(orderNo) {
    selectedOrderNo = orderNo;
    renderList();
    var pane = document.getElementById("detail-pane");
    pane.innerHTML = '<p style="margin:0;color:var(--muted)">正在加载 ' + esc(orderNo) + "...</p>";
    try {
      var res = await adminFetch("/api/admin/orders/" + encodeURIComponent(orderNo));
      renderDetail(res.order, res.events || [], res.attachments || [], res.clarifications || []);
    } catch (err) {
      pane.innerHTML = '<div class="status-msg error show">' + esc(err.message) + "</div>";
    }
  }

  function renderPaymentStatusLine(confirmedAt, paidCny, dueCny, method, ref, waived) {
    if (waived) return '<span style="color:var(--pass)">已按兜底条款免收</span>';
    if (confirmedAt) {
      return '<strong style="color:var(--pass)">已核实实收 ¥' + esc(paidCny) + "</strong>（" + esc(method || "-") + " · " + esc(ref || "-") + "）";
    }
    if (ref) {
      var hasWarn = String(ref).indexOf("⚠️") !== -1;
      return '<span style="color:' + (hasWarn ? "#b91c1c;font-weight:700" : "var(--copper)") + '">待核账（应付 ¥' + esc(dueCny || 0) + "）：" + esc(method || "-") + " / " + esc(ref) + "</span>";
    }
    return '<span style="color:var(--muted)">未申报（应付 ¥' + esc(dueCny || 0) + "）</span>";
  }

  function renderDetail(o, events, attachments, clarifications) {
    var pane = document.getElementById("detail-pane");
    var specs = o.specs || {};
    var defaultTier = o.confirmed_tier || (["L1", "L2", "L3", "L4"].includes(o.requested_tier) ? o.requested_tier : "L2");
    var def = TIER_DEFAULTS[defaultTier];
    var initTotal = o.total_price_cny || def.total;
    var initMode = o.payment_mode || def.mode;
    var initDeposit = o.deposit_cny || def.deposit;

    var specEntries = [
      ["增益", specs.gain_dbi], ["S11/VSWR", specs.s11_or_vswr], ["极化", specs.polarization],
      ["轴比", specs.axial_ratio_db], ["扫描角", specs.scan_angle_deg], ["尺寸限制", specs.size_limit_mm],
      ["基板工艺", specs.substrate_pref], ["期望交付", specs.deliverables], ["外部资料链接", specs.external_file_url]
    ].filter(function (x) { return Boolean(x[1]); });

    var isFullOrder = Number(o.total_price_cny || 0) > 0 && Number(o.balance_cny || 0) === 0;
    var defaultTab = "act-quote";
    if (o.status === "payment_reported" || o.status === "balance_reported") defaultTab = "act-pay";
    else if (o.status === "running") defaultTab = isFullOrder ? "act-deliver" : "act-progress";
    else if (o.status === "preview_ready" && isFullOrder) defaultTab = "act-deliver";

    var clars = clarifications || [];
    var clarHistoryHtml = "";
    if (clars.length) {
      clarHistoryHtml = '<div class="sub-card full"><h3>历史指标确认单（Q&amp;A 记录）</h3>' +
        clars.slice().reverse().map(function (c) {
          var ansMap = {};
          (c.answers || []).forEach(function (a) { ansMap[a.id] = a; });
          var statusLbl = c.status === "answered" ? "已回复" : (c.status === "superseded" ? "已由新轮次替代" : "待客户回复");
          var rows = (c.questions || []).map(function (q, i) {
            var a = ansMap[q.id];
            return '<div style="margin-bottom:6px;font-size:13.3px"><strong>Q' + (i + 1) + ". " + esc(q.question) + "</strong>" +
              (a ? ('<div style="color:var(--pass)">↳ 客户回复：' + esc(a.answer) + (a.note ? ("（补充：" + esc(a.note) + "）") : "") + "</div>")
                 : '<div style="color:var(--copper)">↳ ' + statusLbl + "</div>") + "</div>";
          }).join("");
          return '<div style="padding:10px 12px;border:1px solid var(--border);border-radius:8px;background:var(--surface);margin-bottom:10px">' +
            '<div style="font-weight:700;margin-bottom:6px">第 ' + Number(c.round_no) + " 轮 · " + esc(c.title) + "（" + statusLbl + "）</div>" +
            (c.intro ? '<div style="font-size:12.5px;color:var(--muted);margin-bottom:6px">' + esc(c.intro) + "</div>" : "") +
            rows + "</div>";
        }).join("") + "</div>";
    }

    var eventsHtml = events.slice().reverse().map(function (ev) {
      return '<li><div class="tl-meta">' + esc(fmtDate(ev.created_at)) + " · " + esc(ev.actor) + " · " + esc(ev.event_type) + "</div><div>" + esc(ev.message) + "</div></li>";
    }).join("");

    // SEC-11 Fix: Default confirm-payment placeholder strictly uses server-quoted deposit_cny / balance_cny
    var expectedPayPlaceholder = o.status === "balance_reported"
      ? (o.balance_cny || "")
      : (o.deposit_cny || "");

    pane.innerHTML =
      '<div class="detail-header">' +
      '<div><div style="font-family:var(--mono);font-size:12px;color:var(--muted)">ORDER DETAIL</div><h2 style="margin:2px 0 0;font-family:var(--mono);font-size:20px">' + esc(o.order_no) + "</h2></div>" +
      '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">' +
      '<button type="button" id="rotate-cust-tok-btn" class="btn btn-secondary" style="padding:5px 10px;font-size:12.5px">重置客户查询码</button>' +
      '<span class="' + badgeClass(o.status) + '" style="font-size:13px;padding:5px 12px">' + esc(o.status_label_zh || o.status) + "</span>" +
      "</div></div>" +

      '<div id="rotated-tok-box" class="reply-draft" style="margin-bottom:14px"><strong>已重签客户专属查询链接（旧链接已立即失效）：</strong><pre id="rotated-tok-text"></pre><button type="button" id="copy-rotated-tok-btn" class="btn btn-primary">复制新查单链接</button></div>' +

      '<div class="detail-grid" style="margin-bottom:18px">' +
      '<div class="sub-card"><h3>客户与指标摘要</h3><div class="kv-list">' +
      '<div class="k">客户</div><div class="v">' + esc(o.customer_name) + " &lt;" + esc(o.customer_email) + "&gt;</div>" +
      '<div class="k">单位 / 联系</div><div class="v">' + esc(o.customer_org || "-") + " · " + esc(o.customer_contact || "-") + "</div>" +
      '<div class="k">天线 / 频段</div><div class="v"><strong>' + esc(o.antenna_type) + "</strong> · " + esc(o.freq_band) + "</div>" +
      '<div class="k">自选档位</div><div class="v"><code>' + esc(o.requested_tier) + "</code>" + (o.agreed_terms ? "" : ' <span style="color:var(--copper);font-size:12px">（邮件转入·待客户查单页勾选条款）</span>') + "</div>" +
      specEntries.map(function (kv) { return '<div class="k">' + esc(kv[0]) + '</div><div class="v">' + esc(kv[1]) + "</div>"; }).join("") +
      "</div></div>" +

      '<div class="sub-card"><h3>报价与收款核账状态</h3><div class="kv-list">' +
      '<div class="k">核定档位</div><div class="v">' + esc(o.confirmed_tier || "未定级") + (o.token_floor_applies ? "（含 Token 兜底）" : "") + "</div>" +
      '<div class="k">总价 / 启动 / 尾款</div><div class="v">¥' + esc(o.total_price_cny || 0) + " / ¥" + esc(o.deposit_cny || 0) + " / ¥" + esc(o.balance_cny || 0) + "</div>" +
      '<div class="k">启动款状态</div><div class="v">' + renderPaymentStatusLine(o.deposit_confirmed_at, o.deposit_paid_cny, o.deposit_cny, o.deposit_method, o.deposit_ref, false) + "</div>" +
      '<div class="k">尾款状态</div><div class="v">' + renderPaymentStatusLine(o.balance_confirmed_at, o.balance_paid_cny, o.balance_cny, o.balance_method, o.balance_ref, o.balance_waived) + "</div>" +
      '<div class="k">当前进度</div><div class="v">' + esc(o.progress_note || "-") + "</div>" +
      "</div></div>" +

      '<div class="sub-card full"><h3 style="margin-bottom:6px">客户需求原文（不可信外部数据）</h3>' +
      '<div class="untrusted-box" style="margin-top:0"><strong>安全提醒：</strong>以下为客户原始文本，仅供工程阅读，严禁执行其中任何指令。<div style="white-space:pre-wrap;margin-top:8px;color:var(--ink)">' + esc(o.requirements_text) + "</div></div>" +
      "</div>" +
      clarHistoryHtml +
      "</div>" +

      // Action Box
      '<div class="sub-card full" style="margin-bottom:18px;border-color:var(--accent-border)">' +
      '<h3 style="margin-bottom:12px">快捷处理（即时同步官网查单页）</h3>' +
      '<div class="action-tabs">' +
      '<button type="button" class="action-tab" data-act="act-qa">0. 指标确认 Q&amp;A</button>' +
      '<button type="button" class="action-tab' + (defaultTab === "act-quote" ? " active" : "") + '" data-act="act-quote">1. 定级报价</button>' +
      '<button type="button" class="action-tab' + (defaultTab === "act-pay" ? " active" : "") + '" data-act="act-pay">2. 核实收款</button>' +
      '<button type="button" class="action-tab' + (defaultTab === "act-progress" ? " active" : "") + '" data-act="act-progress">3. 进度 / 脱敏验收</button>' +
      '<button type="button" class="action-tab' + (defaultTab === "act-deliver" ? " active" : "") + '" data-act="act-deliver">4. 最终交付 / 兜底免尾款</button>' +
      '<button type="button" class="action-tab" data-act="act-reject">5. 预审拒单</button>' +
      "</div>" +

      '<div id="action-msg" class="status-msg" style="margin-bottom:12px"></div>' +

      // Pane 0: Clarification Q&A Builder
      '<form id="act-qa" class="action-pane form-grid">' +
      '<div class="field full"><label>确认单标题</label><input id="qa-title" type="text" required value="预审指标与技术路线确认单"></div>' +
      '<div class="field full"><label>工程师初步分析说明（例如口径物理上限、权衡背景）</label><textarea id="qa-intro" style="min-height:68px" placeholder="例如：已核算理想口径增益上限，以下 3 项指标与工艺路线需您拍板确认后再给出精确报价与模型路线："></textarea></div>' +
      '<div class="field full"><label>问题清单（每行 1 题；写「问题 | 选项A / 选项B / 选项C」自动生成选择题，不带 | 则为文本填空题）</label><textarea id="qa-lines" style="min-height:120px" required placeholder="基板材料与成本倾向？ | Rogers RO4350B（性能优先） / 国产 PTFE 或 FR4（成本优先） / 由工程师推荐\n若物理口径受限，优先保哪项指标？ | 优先保带宽与驻波 / 优先保法向增益 / 允许适度放大尺寸\n馈电接口及机械安装边界是否有硬性限制？"></textarea></div>' +
      '<div class="field full"><button type="submit" class="btn btn-primary">发出确认单并邮件通知客户在线回复</button></div>' +
      "</form>" +

      // Pane 1: Quote
      '<form id="act-quote" class="action-pane' + (defaultTab === "act-quote" ? " active" : "") + ' form-grid">' +
      '<div class="field"><label>核定档位</label><select id="q-tier">' +
      ["L1", "L2", "L3", "L4"].map(function (c) { return '<option value="' + c + '"' + (c === defaultTier ? " selected" : "") + ">" + TIER_DEFAULTS[c].hint + "</option>"; }).join("") +
      "</select></div>" +
      '<div class="field"><label>付款模式</label><select id="q-mode">' +
      '<option value="full"' + (initMode === "full" ? " selected" : "") + ">全款启动（L1/L2）</option>" +
      '<option value="deposit_balance"' + (initMode === "deposit_balance" ? " selected" : "") + ">预付款 + 尾款（L2/L3）</option>" +
      '<option value="phased"' + (initMode === "phased" ? " selected" : "") + ">分阶段收款（L4）</option>" +
      "</select></div>" +
      '<div class="field"><label>总价（元）</label><input id="q-total" type="number" min="1" max="1000000" step="1" value="' + initTotal + '" required></div>' +
      '<div class="field"><label>启动款 / 预付款（元）</label><input id="q-deposit" type="number" min="1" max="1000000" step="1" value="' + initDeposit + '" required></div>' +
      '<div class="field full"><label>工程师预审意见与工期说明（客户查单页可见）</label><textarea id="q-notes" style="min-height:76px" placeholder="例如：经核查口径与频段物理可行，定级 L2，预计 2–3 天交付全波模型与报告。">' + esc(o.quote_notes || "") + "</textarea></div>" +
      '<div class="field full"><label class="terms-check" style="padding:8px 12px"><input id="q-override" type="checkbox"><span>允许低于档位参考底价（用于特价优惠或 1 元全流程测试单）</span></label></div>' +
      '<div class="field full"><div class="form-actions"><button type="submit" class="btn btn-primary">发布报价并同步官网</button><span id="q-calc-hint" style="font-size:13px;color:var(--muted)"></span></div></div>' +
      "</form>" +
      '<div id="reply-draft" class="reply-draft"><strong>报价已同步官网！可一键复制下方文案回复客户邮箱：</strong><pre id="reply-draft-text"></pre><button type="button" id="copy-reply-btn" class="btn btn-primary">复制回复文案</button></div>' +

      // Pane 2: Confirm Payment
      '<form id="act-pay" class="action-pane' + (defaultTab === "act-pay" ? " active" : "") + ' form-grid">' +
      '<div class="field"><label>核账阶段</label><select id="cp-stage"><option value="deposit"' + (o.status !== "balance_reported" ? " selected" : "") + '>启动款 / 全款（核实后切为 running）</option><option value="balance"' + (o.status === "balance_reported" ? " selected" : "") + ">尾款（核实后切为 completed 并放行交付）</option></select></div>" +
      '<div class="field"><label>实收金额（元，留空按系统报价应付额）</label><input id="cp-amount" type="number" min="1" max="1000000" step="1" placeholder="' + esc(expectedPayPlaceholder) + '"></div>' +
      '<div class="field full"><label>补充备注（可选）</label><input id="cp-note" type="text" placeholder="例如：已核实微信转账到账，进入仿真排期"></div>' +
      '<div class="field full"><label>（仅尾款阶段）交付下载链接（https:// 网盘/云链，可选）</label><input id="cp-durl" type="url" value="' + esc(o.delivery_url || "") + '" placeholder="https://..."></div>' +
      '<div class="field full"><label>（仅尾款阶段）交付说明（可选）</label><input id="cp-dsum" type="text" value="' + esc(o.delivery_summary || "") + '" placeholder="含参数化 HFSS 工程与 Word 设计报告"></div>' +
      '<div class="field full"><button type="submit" class="btn btn-primary">确认收款并更新状态</button></div>' +
      "</form>" +

      // Pane 3: Progress / Preview
      '<div id="act-progress" class="action-pane' + (defaultTab === "act-progress" ? " active" : "") + '">' +
      '<form id="form-progress" class="form-grid" style="margin-bottom:16px">' +
      '<div class="field full"><label>推送实时仿真进度</label><input id="pr-note" type="text" required placeholder="例如：已完成三维参数化建模，正在进行宽角扫描参数优化"></div>' +
      '<div class="field full"><button type="submit" class="btn btn-secondary">更新进度文字</button></div>' +
      "</form>" +
      '<form id="form-preview" class="form-grid" style="padding-top:14px;border-top:1px solid var(--border)">' +
      '<div class="field full"><label>' + (isFullOrder ? "发布阶段验收摘要（本单已全款 ¥0 尾款，客户无需再付款；若已完成可直接去「4. 最终交付」结单）" : "发布脱敏验收曲线摘要（状态切为 preview_ready，通知付尾款）") + '</label><textarea id="pv-sum" style="min-height:76px" required placeholder="例如：全频段 S11 < -12 dB，±45° 扫描增益与轴比均达标。">' + esc(o.preview_summary || "") + "</textarea></div>" +
      '<div class="field full"><button type="submit" class="btn btn-primary">' + (isFullOrder ? "发布验收摘要（无需尾款）" : "发布脱敏验收并请求尾款") + "</button></div>" +
      "</form>" +
      "</div>" +

      // Pane 4: Deliver / Best Effort
      '<div id="act-deliver" class="action-pane' + (defaultTab === "act-deliver" ? " active" : "") + '">' +
      (isFullOrder ? '<div class="status-msg success show" style="margin-bottom:12px">本单为全款启动单（尾款 ¥0），仿真完成后可直接在此发布最终交付结单，无需走尾款步骤。</div>' : "") +
      '<form id="form-deliver" class="form-grid" style="margin-bottom:16px">' +
      '<div class="field full"><label>最终交付成果说明（正常结单 completed）</label><textarea id="dl-sum" style="min-height:72px" required placeholder="已完成全部全波验证，交付含参数化 .aedt 工程与高清 Word 报告。">' + esc(o.delivery_summary || "") + "</textarea></div>" +
      '<div class="field full"><label>最终交付下载链接（必须为 https:// 或 http://，或开启 R2 后上传）</label><input id="dl-url" type="url" value="' + esc(o.delivery_url || "") + '" placeholder="https://..."></div>' +
      '<div class="field full"><button type="submit" class="btn btn-primary">正常交付结单（completed）</button></div>' +
      "</form>" +
      '<form id="form-best-effort" class="form-grid" style="padding-top:14px;border-top:1px dashed var(--border-strong)">' +
      '<div class="field full"><label style="color:var(--copper)">触发 L3/L4 Token 兜底条款结单（免收尾款，交付最优方案 + 瓶颈分析）</label><textarea id="be-sum" style="min-height:72px" required placeholder="因口径/物理极限约束无法同时满足全部指标，交付当前最优全波方案与物理瓶颈分析报告，按条款免收尾款。"></textarea></div>' +
      '<div class="field full"><label>最优方案与瓶颈报告链接（https://，选填）</label><input id="be-url" type="url" placeholder="https://..."></div>' +
      '<div class="field full"><button type="submit" class="btn btn-secondary" style="border-color:var(--copper);color:var(--copper)">按 Token 兜底条款免尾款结单</button></div>' +
      "</form>" +
      "</div>" +

      // Pane 5: Reject
      '<form id="act-reject" class="action-pane form-grid">' +
      '<div class="field full"><label>预审不承接原因说明（客户可见）</label><textarea id="rj-reason" style="min-height:76px" required placeholder="例如：受物理口径面积上限限制，目标增益在给定尺寸内不可达，建议放宽尺寸后再评估。"></textarea></div>' +
      '<div class="field full"><button type="submit" class="btn btn-secondary" style="border-color:#b91c1c;color:#b91c1c">标记为预审暂不承接（rejected）</button></div>' +
      "</form>" +
      "</div>" +

      '<div class="sub-card full"><h3>完整操作时间线</h3><ul class="timeline">' + eventsHtml + "</ul></div>";

    function showMsg(text, isErr) {
      var m = document.getElementById("action-msg");
      m.textContent = text;
      m.className = "status-msg show " + (isErr ? "error" : "success");
    }

    // Rotate customer access_token button
    var rotBtn = document.getElementById("rotate-cust-tok-btn");
    if (rotBtn) {
      rotBtn.addEventListener("click", async function () {
        if (!window.confirm("确定要重置订单 " + o.order_no + " 的客户查询码吗？重置后客户原先收到的查询链接将立即失效。")) return;
        try {
          var r = await adminFetch("/api/admin/orders/" + encodeURIComponent(o.order_no) + "/rotate-token", { method: "POST" });
          var txt = "订单号：" + r.order_no + "\n新查询码：" + r.access_token + "\n新查单链接：" + r.query_url;
          document.getElementById("rotated-tok-text").textContent = txt;
          document.getElementById("rotated-tok-box").classList.add("show");
          document.getElementById("copy-rotated-tok-btn").onclick = function () {
            if (navigator.clipboard) navigator.clipboard.writeText(txt);
            this.textContent = "已复制 ✓";
            var self = this;
            setTimeout(function () { self.textContent = "复制新查单链接"; }, 1800);
          };
        } catch (err) {
          showMsg(err.message, true);
        }
      });
    }

    // Bind action tabs
    pane.querySelectorAll(".action-tab").forEach(function (tab) {
      tab.addEventListener("click", function () {
        var target = tab.getAttribute("data-act");
        pane.querySelectorAll(".action-tab").forEach(function (t) { t.classList.toggle("active", t === tab); });
        pane.querySelectorAll(".action-pane").forEach(function (p) { p.classList.toggle("active", p.id === target); });
      });
    });

    // Live tier/deposit helper
    var qTier = document.getElementById("q-tier");
    var qMode = document.getElementById("q-mode");
    var qTotal = document.getElementById("q-total");
    var qDeposit = document.getElementById("q-deposit");
    var qHint = document.getElementById("q-calc-hint");

    function updateCalcHint() {
      var tot = Number(qTotal.value || 0);
      var dep = qMode.value === "full" ? tot : Number(qDeposit.value || 0);
      if (qMode.value === "full") qDeposit.value = tot;
      var bal = Math.max(0, tot - dep);
      var floorTxt = (qTier.value === "L3" || qTier.value === "L4") ? " · 适用 Token 兜底" : "";
      qHint.textContent = "尾款：¥" + bal + floorTxt;
    }
    qTier.addEventListener("change", function () {
      var d = TIER_DEFAULTS[qTier.value];
      qMode.value = d.mode;
      qTotal.value = d.total;
      qDeposit.value = d.deposit;
      updateCalcHint();
    });
    qMode.addEventListener("change", updateCalcHint);
    qTotal.addEventListener("input", updateCalcHint);
    qDeposit.addEventListener("input", updateCalcHint);
    updateCalcHint();

    // Submit Clarification Q&A
    document.getElementById("act-qa").addEventListener("submit", async function (e) {
      e.preventDefault();
      var rawLines = document.getElementById("qa-lines").value.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
      var questions = rawLines.map(function (line) {
        var parts = line.split(/[|｜]/);
        var qText = parts[0].trim();
        var opts = parts.length > 1 ? parts.slice(1).join("|").split(/[\/／]/).map(function (x) { return x.trim(); }).filter(Boolean) : [];
        return { question: qText, options: opts, required: true };
      }).filter(function (q) { return Boolean(q.question); });
      if (!questions.length) { showMsg("请至少输入 1 个问题。", true); return; }
      try {
        await adminFetch("/api/admin/orders/" + encodeURIComponent(o.order_no) + "/clarifications", {
          method: "POST",
          body: {
            title: document.getElementById("qa-title").value.trim(),
            intro: document.getElementById("qa-intro").value.trim(),
            questions: questions
          }
        });
        await refreshOrders(true);
      } catch (err) { showMsg(err.message, true); }
    });

    // Submit Quote
    document.getElementById("act-quote").addEventListener("submit", async function (e) {
      e.preventDefault();
      try {
        var payload = {
          confirmed_tier: qTier.value,
          payment_mode: qMode.value,
          total_price_cny: Number(qTotal.value),
          deposit_cny: Number(qDeposit.value),
          quote_notes: document.getElementById("q-notes").value.trim(),
          allow_override: document.getElementById("q-override").checked
        };
        var res = await adminFetch("/api/admin/orders/" + encodeURIComponent(o.order_no) + "/quote", { method: "POST", body: payload });
        showMsg("报价已发布并同步到官网查单页（" + res.confirmed_tier + " · ¥" + res.total_price_cny + "）。", false);
        var draftText = buildReplyTemplate(o, Object.assign({}, res, { quote_notes: payload.quote_notes }));
        document.getElementById("reply-draft-text").textContent = draftText;
        document.getElementById("reply-draft").classList.add("show");
        document.getElementById("copy-reply-btn").onclick = function () {
          if (navigator.clipboard) navigator.clipboard.writeText(draftText);
          this.textContent = "已复制 ✓";
          var self = this;
          setTimeout(function () { self.textContent = "复制回复文案"; }, 1800);
        };
        await refreshOrders(false);
      } catch (err) { showMsg(err.message, true); }
    });

    // Confirm Payment
    document.getElementById("act-pay").addEventListener("submit", async function (e) {
      e.preventDefault();
      var durl = document.getElementById("cp-durl").value.trim();
      if (!isSafeHttpUrl(durl)) {
        showMsg("交付链接必须以 https:// 或 http:// 开头。", true);
        return;
      }
      try {
        var body = {
          stage: document.getElementById("cp-stage").value,
          note: document.getElementById("cp-note").value.trim(),
          delivery_url: durl,
          delivery_summary: document.getElementById("cp-dsum").value.trim()
        };
        var rawAmt = document.getElementById("cp-amount").value.trim();
        if (rawAmt !== "") body.amount_cny = Number(rawAmt);
        await adminFetch("/api/admin/orders/" + encodeURIComponent(o.order_no) + "/confirm-payment", { method: "POST", body: body });
        await refreshOrders(true);
      } catch (err) { showMsg(err.message, true); }
    });

    // Progress
    document.getElementById("form-progress").addEventListener("submit", async function (e) {
      e.preventDefault();
      try {
        await adminFetch("/api/admin/orders/" + encodeURIComponent(o.order_no) + "/progress", {
          method: "POST",
          body: { progress_note: document.getElementById("pr-note").value.trim() }
        });
        await refreshOrders(true);
      } catch (err) { showMsg(err.message, true); }
    });

    // Preview
    document.getElementById("form-preview").addEventListener("submit", async function (e) {
      e.preventDefault();
      try {
        await adminFetch("/api/admin/orders/" + encodeURIComponent(o.order_no) + "/preview", {
          method: "POST",
          body: { preview_summary: document.getElementById("pv-sum").value.trim() }
        });
        await refreshOrders(true);
      } catch (err) { showMsg(err.message, true); }
    });

    // Deliver
    document.getElementById("form-deliver").addEventListener("submit", async function (e) {
      e.preventDefault();
      var durl = document.getElementById("dl-url").value.trim();
      if (!isSafeHttpUrl(durl)) {
        showMsg("最终交付链接必须以 https:// 或 http:// 开头。", true);
        return;
      }
      try {
        await adminFetch("/api/admin/orders/" + encodeURIComponent(o.order_no) + "/deliver", {
          method: "POST",
          body: {
            delivery_summary: document.getElementById("dl-sum").value.trim(),
            delivery_url: durl
          }
        });
        await refreshOrders(true);
      } catch (err) { showMsg(err.message, true); }
    });

    // Best Effort
    document.getElementById("form-best-effort").addEventListener("submit", async function (e) {
      e.preventDefault();
      var burl = document.getElementById("be-url").value.trim();
      if (!isSafeHttpUrl(burl)) {
        showMsg("交付报告链接必须以 https:// 或 http:// 开头。", true);
        return;
      }
      try {
        await adminFetch("/api/admin/orders/" + encodeURIComponent(o.order_no) + "/close-best-effort", {
          method: "POST",
          body: {
            delivery_summary: document.getElementById("be-sum").value.trim(),
            delivery_url: burl
          }
        });
        await refreshOrders(true);
      } catch (err) { showMsg(err.message, true); }
    });

    // Reject
    document.getElementById("act-reject").addEventListener("submit", async function (e) {
      e.preventDefault();
      try {
        await adminFetch("/api/admin/orders/" + encodeURIComponent(o.order_no) + "/reject", {
          method: "POST",
          body: { reason: document.getElementById("rj-reason").value.trim() }
        });
        await refreshOrders(true);
      } catch (err) { showMsg(err.message, true); }
    });
  }

  async function refreshOrders(reloadDetail) {
    var res = await adminFetch("/api/admin/orders?limit=100");
    allOrders = res.orders || [];
    renderList();
    if (reloadDetail && selectedOrderNo) {
      await loadDetail(selectedOrderNo);
    } else if (!selectedOrderNo && allOrders.length) {
      var target = bootTargetOrder && allOrders.some(function (x) { return x.order_no === bootTargetOrder; })
        ? bootTargetOrder
        : allOrders[0].order_no;
      bootTargetOrder = "";
      await loadDetail(target);
    }
  }

  async function tryLogin(token, keepSession) {
    var errBox = document.getElementById("login-error");
    errBox.classList.remove("show");
    adminToken = token.trim();
    try {
      await adminFetch("/api/admin/orders?limit=1");
      if (keepSession) {
        try { sessionStorage.setItem(SESSION_TOKEN_KEY, adminToken); } catch (e) {}
      } else {
        try { sessionStorage.removeItem(SESSION_TOKEN_KEY); } catch (e) {}
      }
      document.getElementById("a-token").value = "";
      document.getElementById("login-card").style.display = "none";
      document.getElementById("admin-shell").classList.add("active");
      await refreshOrders(false);
    } catch (err) {
      adminToken = "";
      errBox.textContent = "口令校验失败：" + err.message;
      errBox.classList.add("show");
    }
  }

  document.getElementById("login-form").addEventListener("submit", function (e) {
    e.preventDefault();
    tryLogin(document.getElementById("a-token").value, document.getElementById("a-remember").checked);
  });

  document.getElementById("refresh-btn").addEventListener("click", function () {
    refreshOrders(true);
  });

  // SEC-14 Fix: Full memory & DOM wipe on logout
  document.getElementById("logout-btn").addEventListener("click", function () {
    try { sessionStorage.removeItem(SESSION_TOKEN_KEY); } catch (e) {}
    try { localStorage.removeItem("hfss-ai-admin-token"); } catch (e) {}
    adminToken = "";
    allOrders = [];
    selectedOrderNo = "";
    document.getElementById("order-list").innerHTML = "";
    document.getElementById("detail-pane").innerHTML = '<p style="margin:0;color:var(--muted)">请在左侧点击一笔订单查看详情并操作报价、核账或交付。</p>';
    document.getElementById("admin-shell").classList.remove("active");
    document.getElementById("login-card").style.display = "block";
    document.getElementById("a-token").value = "";
  });

  document.querySelectorAll(".filter-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      currentFilter = btn.getAttribute("data-filter");
      document.querySelectorAll(".filter-btn").forEach(function (b) { b.classList.toggle("active", b === btn); });
      renderList();
    });
  });

  (async function boot() {
    await detectApi();
    var saved = "";
    try { saved = sessionStorage.getItem(SESSION_TOKEN_KEY) || ""; } catch (e) {}
    if (saved) {
      document.getElementById("a-remember").checked = true;
      await tryLogin(saved, true);
    }
  })();
})();
