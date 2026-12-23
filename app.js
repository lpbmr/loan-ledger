/* =========================================================
   贷款账本 · 单页应用逻辑
   ========================================================= */
(function () {
  'use strict';

  /* ---------------- 基础工具 ---------------- */
  const pad2 = n => String(n).padStart(2, '0');
  const round2 = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = id => document.getElementById(id);

  function today0() { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); }
  function ymOf(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1); }
  function parseYM(ym) { const p = String(ym).split('-').map(Number); return { y: p[0], m: p[1] }; }
  function addMonthsYM(ym, k) {
    const p = parseYM(ym); const total = p.y * 12 + (p.m - 1) + k;
    return Math.floor(total / 12) + '-' + pad2((total % 12) + 1);
  }
  function monthDiff(ymA, ymB) { const a = parseYM(ymA), b = parseYM(ymB); return (b.y * 12 + b.m) - (a.y * 12 + a.m); }
  function daysInMonth(y, m) { return new Date(y, m, 0).getDate(); }
  function dueDateFor(ym, payDay) {
    const p = parseYM(ym); const dim = daysInMonth(p.y, p.m);
    const d = Number(payDay) === 0 ? dim : Math.min(Math.max(1, Number(payDay) || 1), dim);
    return new Date(p.y, p.m - 1, d);
  }
  function isoDate(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function parseISO(s) { const p = String(s).split('-').map(Number); return new Date(p[0], (p[1] || 1) - 1, p[2] || 1); }
  function fmtDate(d) { return (d.getMonth() + 1) + '月' + d.getDate() + '日'; }
  function fmtDateFull(d) { return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日'; }
  function daysBetween(a, b) { return Math.round((a - b) / 86400000); }
  function weekCN(d) { return '周' + '日一二三四五六'[d.getDay()]; }

  function fmt(n) {
    n = Number(n) || 0;
    return n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function fmtSign(n) { return (Number(n) < 0 ? '-' : '') + '¥' + fmt(Math.abs(Number(n) || 0)); }
  function fmtShort(n) {
    n = Number(n) || 0;
    if (Math.abs(n) >= 100000000) return '¥' + (n / 100000000).toFixed(2).replace(/\.?0+$/, '') + '亿';
    if (Math.abs(n) >= 10000) return '¥' + (n / 10000).toFixed(1).replace(/\.0$/, '') + '万';
    return '¥' + Math.round(n).toLocaleString('zh-CN');
  }
  function fmtAxis(v) {
    if (v >= 10000) return (v / 10000).toFixed(v % 10000 === 0 ? 0 : 1).replace(/\.0$/, '') + '万';
    return String(Math.round(v));
  }
  function fmtInt(n) { return Math.round(Number(n) || 0).toLocaleString('zh-CN'); }

  /* ---------------- 银行与颜色 ---------------- */
  const BANKS = [
    { n: '招商银行', c: '#D7262E' }, { n: '工商银行', c: '#C8161D' }, { n: '建设银行', c: '#1D5FBF' },
    { n: '农业银行', c: '#0E9F6E' }, { n: '中国银行', c: '#B4232A' }, { n: '交通银行', c: '#1B4FA0' },
    { n: '邮储银行', c: '#0F8A5F' }, { n: '平安银行', c: '#F36F21' }, { n: '中信银行', c: '#E0442B' },
    { n: '浦发银行', c: '#1C5FA8' }, { n: '兴业银行', c: '#2B5BAE' }, { n: '民生银行', c: '#0B7A3E' },
    { n: '光大银行', c: '#6A3FA0' }, { n: '华夏银行', c: '#C8102E' }, { n: '广发银行', c: '#D71920' },
    { n: '网商银行', c: '#1677FF' }, { n: '微众银行', c: '#2F6BFF' }, { n: '花呗', c: '#1677FF' },
    { n: '借呗', c: '#00A0E9' }, { n: '京东金条', c: '#E1251B' }, { n: '其他', c: '#667085' }
  ];
  const EXTRA_COLORS = ['#7A5AF8', '#12B76A', '#F79009', '#0BA5EC', '#EE46BC', '#667085'];
  function bankMeta(name) {
    const hit = BANKS.find(b => b.n === name);
    if (hit) return hit;
    let h = 0; for (let i = 0; i < String(name).length; i++) h = (h * 31 + String(name).charCodeAt(i)) >>> 0;
    const color = EXTRA_COLORS[h % EXTRA_COLORS.length];
    return { n: name || '其他', c: color };
  }
  function bankChar(name) { return String(name || '其').replace(/银行|股份|有限|公司/g, '').slice(0, 1) || '其'; }
  const TYPES = { equal_pi: '等额本息', equal_p: '等额本金', interest_first: '先息后本', free: '自由还款' };
  const TYPE_SHORT = { equal_pi: '等额本息', equal_p: '等额本金', interest_first: '先息后本', free: '自由还款' };

  /* ---------------- 数据存储 ---------------- */
  const STORE_KEY = 'loanLedger.v1';
  let state = { version: 3, demo: false, loans: [], payments: {}, autoPaid: true, lastBackupAt: 0, memo: '' };
  // 图案锁单独存（避免和账本数据混淆），pattern 为 3x3 点位序号数组
  const LOCK_KEY = 'loanLedger.lock';
  let lockCfg = { enabled: false, pattern: null, backupCode: '' };
  // 银行分组折叠状态单独存：{ 银行名: true 表示收起 }
  const FOLD_KEY = 'loanLedger.fold';
  let foldCfg = {};
  // 头像与昵称单独存（头像为压缩后的 dataURL，不进业务备份）
  const AVATAR_KEY = 'loanLedger.avatar';
  const NICK_KEY = 'loanLedger.nickname';
  let SCHED = new Map();

  function loadState() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const d = JSON.parse(raw);
        if (d && Array.isArray(d.loans)) {
          state = {
            version: 3, demo: !!d.demo, loans: d.loans, payments: d.payments || {},
            autoPaid: d.autoPaid !== false, lastBackupAt: d.lastBackupAt || 0, memo: d.memo || ''
          };
          return true;
        }
      }
    } catch (e) { /* ignore */ }
    return false;
  }
  function saveState() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { toast('保存失败：存储空间不足'); }
  }
  function loadLock() {
    try {
      const d = JSON.parse(localStorage.getItem(LOCK_KEY));
      if (d && typeof d === 'object') lockCfg = { enabled: !!d.enabled, pattern: Array.isArray(d.pattern) ? d.pattern : null, backupCode: d.backupCode || '' };
    } catch (e) { /* ignore */ }
  }
  function saveLock() {
    try { localStorage.setItem(LOCK_KEY, JSON.stringify(lockCfg)); } catch (e) {}
  }
  function loadFold() {
    try {
      const d = JSON.parse(localStorage.getItem(FOLD_KEY));
      if (d && typeof d === 'object') foldCfg = d;
    } catch (e) { foldCfg = {}; }
  }
  function saveFold() {
    try { localStorage.setItem(FOLD_KEY, JSON.stringify(foldCfg)); } catch (e) {}
  }
  function uid() { return 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function bbDismissed() {
    try {
      const d = localStorage.getItem('loanLedger.backupDismiss');
      return d === isoDate(today0());
    } catch (e) { return false; }
  }
  // 用"期次 key"存还款记录：普通期 key=ym（兼容历史数据），同月多期（如先息后本最后还本）key=ym#序号
  function recKey(p) { return p.key || p.ym; }
  function getRec(loanId, p) { const m = state.payments[loanId]; if (!m) return null; return m[recKey(p)] || null; }
  function setRec(loanId, p, rec) {
    if (!state.payments[loanId]) state.payments[loanId] = {};
    if (rec === null) delete state.payments[loanId][recKey(p)];
    else state.payments[loanId][recKey(p)] = rec;
  }
  function hasDemoLoans() { return state.loans.some(l => l.demo); }
  function clearDemoLoans() {
    state.loans = state.loans.filter(l => !l.demo).map(l => { const c = { ...l }; delete c.demo; return c; });
    // 清掉已不存在贷款的还款记录
    Object.keys(state.payments).forEach(id => { if (!state.loans.some(l => l.id === id)) delete state.payments[id]; });
    state.demo = false;
  }

  // 历史账单默认已还：把「今天之前、还没记录」的到期账单一次性补记为已还。
  // 写成真实记录而非临时状态，保证统计、图表、导出备份都一致；用户仍可点开单期改成实际金额或取消。
  function autoMarkPastPaid() {
    if (state.autoPaid === false) return 0;
    const t = today0();
    let n = 0;
    state.loans.forEach(loan => {
      schedOf(loan).forEach(p => {
        if (p.due < t && !getRec(loan.id, p)) {
          setRec(loan.id, p, { amount: p.amount, date: isoDate(p.due), note: '', auto: true });
          n++;
        }
      });
    });
    if (n) saveState();
    return n;
  }

  /* ---------------- 还款计划引擎 ---------------- */
  function buildSchedule(loan) {
    const n = Math.max(1, Math.min(600, Math.round(Number(loan.termMonths) || 1)));
    const P = Math.max(0, Number(loan.principal) || 0);
    const annual = Math.max(0, Number(loan.annualRate) || 0);
    const r = annual / 100 / 12;
    const dailyR = annual / 100 / 365;
    const out = [];
    let bal = P;
    const usedYM = new Set();
    const push = (i, principalPart, interest, amount, opts) => {
      opts = opts || {};
      const ym = opts.ym || addMonthsYM(loan.firstMonth, i);
      let key = ym;
      if (usedYM.has(key)) key = ym + '#' + (i + 1);
      usedYM.add(key);
      out.push({
        i: i + 1, ym, key,
        due: opts.due || dueDateFor(ym, loan.payDay),
        amount: round2(amount), interest: round2(interest), principal: round2(principalPart),
        balance: Math.max(0, round2(bal)), balloon: !!opts.balloon
      });
    };

    if (loan.type === 'equal_pi') {
      let A;
      if (r === 0) A = P / n; else A = P * r * Math.pow(1 + r, n) / (Math.pow(1 + r, n) - 1);
      A = round2(A);
      for (let i = 0; i < n; i++) {
        const interest = round2(bal * r);
        if (i === n - 1) { const pp = round2(bal); bal = 0; push(i, pp, interest, pp + interest); }
        else {
          let pp = round2(A - interest);
          if (pp > bal) pp = round2(bal);
          if (pp < 0) pp = 0;
          bal = round2(bal - pp);
          push(i, pp, interest, pp + interest);
        }
      }
    } else if (loan.type === 'equal_p') {
      const baseP = round2(P / n);
      for (let i = 0; i < n; i++) {
        const interest = round2(bal * r);
        const pp = (i === n - 1) ? round2(bal) : Math.min(baseP, bal);
        bal = round2(bal - pp);
        push(i, pp, interest, pp + interest);
      }
    } else if (loan.type === 'interest_first') {
      // 先息后本：平时每月只还利息，到期一次性还本金。
      // 支持两个真实场景：① 中途提前还一部分本金（prepays）；② 最后还本日用独立日期（balloonDay），
      // 且还本金所在月与最后一期月供同月 → 该月产生两笔账单（各用独立 key，互不覆盖）。
      const prepays = (Array.isArray(loan.prepays) ? loan.prepays : [])
        .map(x => ({ ym: String(x.ym || ''), amount: Math.max(0, Number(x.amount) || 0) }))
        .filter(x => /^\d{4}-\d{2}$/.test(x.ym) && x.amount > 0);
      const hasBDay = loan.balloonDay !== '' && loan.balloonDay != null && !isNaN(Number(loan.balloonDay));
      const balloonDay = hasBDay ? Number(loan.balloonDay) : null;
      // 还本月：指定了还本日时，与最后一期月供同月；否则顺延一个月
      const balloonYM = balloonDay != null
        ? addMonthsYM(loan.firstMonth, Math.max(0, n - 2))
        : addMonthsYM(loan.firstMonth, n - 1);
      for (let i = 0; i < n; i++) {
        const isBalloon = (i === n - 1);
        const ym = isBalloon ? balloonYM : addMonthsYM(loan.firstMonth, i);
        const interest = round2(bal * r);
        if (isBalloon) {
          let due = dueDateFor(ym, loan.payDay);
          let int = interest;
          if (balloonDay != null) {
            due = dueDateFor(ym, balloonDay);
            const prevDue = dueDateFor(ym, loan.payDay);
            const days = Math.max(1, daysBetween(due, prevDue));
            int = round2(bal * dailyR * days);
          }
          const pp = round2(bal); bal = 0;
          push(i, pp, int, pp + int, { ym, due, balloon: true });
        } else {
          const pre = prepays.find(x => x.ym === ym);
          const preAmt = pre ? Math.min(round2(pre.amount), bal) : 0;
          if (preAmt > 0) {
            bal = round2(bal - preAmt);
            push(i, preAmt, interest, preAmt + interest, { ym });
          } else push(i, 0, interest, interest, { ym });
        }
      }
    } else { // free
      const pay = Math.max(0, Number(loan.monthlyPayment) || 0);
      for (let i = 0; i < n; i++) {
        if (bal <= 0.004) break;
        const interest = round2(bal * r);
        if (i === n - 1) { const pp = round2(bal); bal = 0; push(i, pp, interest, pp + interest); break; }
        let pp = round2(pay - interest);
        if (pp <= 0) { push(i, 0, interest, interest); continue; }
        if (pp >= bal) { const p2 = round2(bal); bal = 0; push(i, p2, interest, p2 + interest); break; }
        bal = round2(bal - pp);
        push(i, pp, interest, pp + interest);
      }
    }
    return out;
  }

  function rebuildCache() {
    SCHED = new Map();
    state.loans.forEach(l => SCHED.set(l.id, buildSchedule(l)));
  }
  function schedOf(loan) { return SCHED.get(loan.id) || buildSchedule(loan); }

  function billState(loan, p) {
    const rec = getRec(loan.id, p);
    if (rec) {
      if (Number(rec.amount) >= p.amount - 0.01) return 'paid';
      if (Number(rec.amount) > 0.004) return 'partial';
    }
    const t = today0();
    if (p.due < t) return 'overdue';
    if (+p.due === +t) return 'today';
    return 'pending';
  }
  const TAG_TEXT = { paid: '已还', pending: '待还', overdue: '已逾期', today: '今天还', partial: '还了部分' };

  function loanStats(loan, sched) {
    const t = today0();
    let paidCount = 0, paidTotal = 0, interestPaid = 0, next = null, matured = -1, remainPeriods = 0;
    sched.forEach((p, idx) => {
      if (p.due <= t) matured = idx;
      const rec = getRec(loan.id, p);
      const st = billState(loan, p);
      if (st === 'paid') paidCount++;
      if (st !== 'paid') { remainPeriods++; if (!next) next = { p, st }; }
      if (rec && Number(rec.amount) > 0) {
        const amt = Number(rec.amount);
        paidTotal += amt;
        interestPaid += Math.min(p.interest, amt);
      }
    });
    let remaining = loan.principal;
    if (paidCount === sched.length) remaining = 0;
    else if (matured >= 0) remaining = sched[matured].balance;
    // 如果本期已提前还清，剩余本金按最后一期已还的余额修正
    return {
      paidCount, total: sched.length, paidTotal: round2(paidTotal), interestPaid: round2(interestPaid),
      remaining: round2(remaining), next, remainPeriods, done: paidCount === sched.length,
      pct: sched.length ? paidCount / sched.length : 0
    };
  }

  function monthBills(ym) {
    const list = [];
    state.loans.forEach(loan => {
      schedOf(loan).forEach(p => { if (p.ym === ym) list.push({ loan, p, st: billState(loan, p), rec: getRec(loan.id, p) }); });
    });
    list.sort((a, b) => a.p.due - b.p.due);
    let due = 0, paid = 0;
    list.forEach(b => { due += b.p.amount; if (b.rec) paid += Number(b.rec.amount) || 0; });
    return { list, due: round2(due), paid: round2(paid), remain: round2(Math.max(0, due - paid)) };
  }

  function yearAgg(year) {
    const months = Array.from({ length: 12 }, (_, i) => ({ m: i + 1, ym: year + '-' + pad2(i + 1), due: 0, paid: 0, principal: 0, interest: 0, count: 0 }));
    const bankMap = new Map();
    let dueTotal = 0, paidTotal = 0, prinTotal = 0, intTotal = 0, cnt = 0;
    state.loans.forEach(loan => {
      schedOf(loan).forEach(p => {
        if (p.ym.slice(0, 4) !== String(year)) return;
        const mIdx = Number(p.ym.slice(5, 7)) - 1;
        months[mIdx].due += p.amount; dueTotal += p.amount;
        const rec = getRec(loan.id, p);
        if (rec && Number(rec.amount) > 0) {
          const amt = Number(rec.amount);
          const it = Math.min(p.interest, amt);
          const pr = round2(amt - it);
          months[mIdx].paid += amt; months[mIdx].principal += pr; months[mIdx].interest += it; months[mIdx].count++;
          paidTotal += amt; prinTotal += pr; intTotal += it; cnt++;
          const bk = bankMeta(loan.bank);
          if (!bankMap.has(loan.bank)) bankMap.set(loan.bank, { bank: loan.bank, color: bk.c, paid: 0, principal: 0, interest: 0, count: 0 });
          const b = bankMap.get(loan.bank);
          b.paid += amt; b.principal += pr; b.interest += it; b.count++;
        }
      });
    });
    months.forEach(m => { m.due = round2(m.due); m.paid = round2(m.paid); m.principal = round2(m.principal); m.interest = round2(m.interest); });
    const banks = Array.from(bankMap.values()).map(b => ({ ...b, paid: round2(b.paid), principal: round2(b.principal), interest: round2(b.interest) })).sort((a, b) => b.paid - a.paid);
    return { months, banks, due: round2(dueTotal), paid: round2(paidTotal), principal: round2(prinTotal), interest: round2(intTotal), count: cnt };
  }

  function globalStats() {
    const year = new Date().getFullYear();
    const ya = yearAgg(year);
    let remaining = 0, interestPaid = 0;
    state.loans.forEach(loan => {
      const s = loanStats(loan, schedOf(loan));
      remaining += s.remaining;
      interestPaid += s.interestPaid;
    });
    return { yearPaid: ya.paid, remaining: round2(remaining), interestPaid: round2(interestPaid) };
  }

  /* ---------------- Toast / Confirm / Sheet ---------------- */
  let toastTimer = null;
  function toast(msg) {
    const el = $('toast'); if (!el) return;
    el.textContent = msg; el.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 1900);
  }

  function confirmDialog(opts) {
    const root = $('confirmRoot');
    root.innerHTML = `<div class="cmask" id="cmask"><div class="cbox">
      <h3>${esc(opts.title || '确认操作')}</h3><p>${opts.html || esc(opts.text || '')}</p>
      <div class="btns"><button class="no" id="cNo">${esc(opts.no || '取消')}</button><button class="yes ${opts.danger ? 'danger' : ''}" id="cYes">${esc(opts.yes || '确定')}</button></div>
    </div></div>`;
    const mask = $('cmask');
    requestAnimationFrame(() => mask.classList.add('show'));
    const close = () => { mask.classList.remove('show'); setTimeout(() => { root.innerHTML = ''; }, 180); };
    $('cNo').onclick = close;
    mask.onclick = e => { if (e.target === mask) close(); };
    $('cYes').onclick = () => { close(); opts.onYes && opts.onYes(); };
  }

  let sheetOpen = false;
  function openSheet(title, bodyHTML, onMount, headExtra) {
    const root = $('sheetRoot');
    root.innerHTML = `<div class="mask" id="smask"><div class="sheet" id="sheet">
      <div class="sheet-head"><div class="sheet-title">${esc(title)}</div>
        <div style="display:flex;align-items:center;gap:8px">${headExtra || ''}<button class="sheet-x" id="sheetX" aria-label="关闭"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
      </div>
      <div class="sheet-body" id="sheetBody">${bodyHTML}</div>
    </div></div>`;
    const mask = $('smask');
    sheetOpen = true;
    requestAnimationFrame(() => mask.classList.add('show'));
    $('sheetX').onclick = closeSheet;
    mask.addEventListener('click', e => { if (e.target === mask) closeSheet(); });
    if (onMount) onMount($('sheetBody'));
  }
  function closeSheet() {
    if (!sheetOpen) return;
    sheetOpen = false;
    const root = $('sheetRoot');
    const mask = $('smask'); if (!mask) return;
    mask.classList.remove('show');
    setTimeout(() => { if (!sheetOpen) root.innerHTML = ''; }, 300);
  }

  /* ---------------- 通用 UI 片段 ---------------- */
  function bankAvatar(bank, cls) {
    const m = bankMeta(bank);
    return `<div class="bk ${cls || ''}" style="background:${m.c}">${esc(bankChar(bank))}</div>`;
  }
  function billRowHTML(b) {
    const { loan, p, st, rec } = b;
    const total = schedOf(loan).length;
    const t = today0();
    let detail = '', tag = TAG_TEXT[st];
    if (st === 'paid') {
      const pd = rec.date ? parseISO(rec.date) : p.due;
      tag = `${pd.getMonth() + 1}/${pd.getDate()} 已还`;
    } else if (st === 'partial') {
      detail = `还差 ¥${fmt(Math.max(0, p.amount - Number(rec.amount)))}`;
      tag = '还了部分';
    } else if (st === 'overdue') {
      detail = `已逾期 ${daysBetween(t, p.due)} 天`;
      tag = '已逾期';
    } else if (st === 'today') {
      detail = '今天到期';
    } else {
      detail = `${daysBetween(p.due, t)} 天后`;
    }
    const dim = st === 'paid' ? ' dim' : '';
    const bankDot = bankMeta(loan.bank).c;
    const sub = `<i class="bank-dot" style="background:${bankDot}"></i>${esc(loan.bank)}<i class="dot"></i>第${p.i}/${total}期` + (detail ? `<i class="dot"></i><span>${detail}</span>` : '');
    const preTag = p.balloon ? '<span class="bill-flag balloon">还本金</span>' : (p.principal > 0 && loan.type === 'interest_first' ? '<span class="bill-flag prepay">提前还本</span>' : '');
    return `<div class="bill ${st}${dim}" data-loan="${loan.id}" data-ym="${p.ym}" data-key="${esc(recKey(p))}">
      <div class="date-tile" style="border-left:3px solid ${bankDot}"><b>${p.due.getDate()}</b><span>${p.due.getMonth() + 1}月 ${weekCN(p.due)}</span></div>
      <div class="bill-main">
        <div class="bill-name">${esc(loan.name)}${preTag}</div>
        <div class="bill-sub"><span>${sub}</span></div>
      </div>
      <div class="bill-right"><div class="bill-amt">¥${fmt(p.amount)}</div><span class="tag ${st}">${tag}</span></div>
    </div>`;
  }

  // 账单按银行分组（首页本月账单用），组头显示该银行本月合计，复用 foldCfg 折叠状态
  function groupBillsHTML(list) {
    const groups = new Map();
    list.forEach(b => {
      const bank = (b.loan && b.loan.bank) || '其他';
      if (!groups.has(bank)) groups.set(bank, []);
      groups.get(bank).push(b);
    });
    return Array.from(groups.entries()).map(([bank, items]) => {
      if (items.length < 2) return items.map(billRowHTML).join(''); // 单笔照旧
      const collapsed = !!foldCfg[bank];
      // 按还款日合并：同一天多笔金额相加
      const dayMap = new Map();
      items.forEach(b => {
        const d = b.p.due.getDate();
        dayMap.set(d, (dayMap.get(d) || 0) + (Number(b.p.amount) || 0));
      });
      const dueParts = Array.from(dayMap.entries()).sort((a, b) => a[0] - b[0])
        .map(([d, amt]) => `${d}号应还：${fmtInt(amt)}`);
      const rows = items.map(billRowHTML).join('');
      return `<div class="bank-group ${collapsed ? 'collapsed' : ''}" data-bank="${esc(bank)}">
        <div class="bank-group-head" data-group-bank="${esc(bank)}">
          ${bankAvatar(bank)}
          <div class="bank-group-tx">
            <b>${esc(bank)} · ${items.length}笔</b>
            <span>${dueParts.join(' · ')}</span>
          </div>
          <svg class="bank-group-chev" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>
        </div>
        <div class="bank-group-items">${rows}</div>
      </div>`;
    }).join('');
  }

  // 最快结清的贷款：在未结清的贷款里，找剩余期数最少（并列则看预计结清日最早）
  function renderFastest() {
    const host = $('fastestCard'); if (!host) return;
    const cands = state.loans.map(loan => {
      const sched = schedOf(loan);
      const s = loanStats(loan, sched);
      const last = sched.length ? sched[sched.length - 1].due : null;
      return { loan, s, last };
    }).filter(x => !x.s.done);
    if (!cands.length) { host.style.display = 'none'; return; }
    cands.sort((a, b) => a.s.remainPeriods - b.s.remainPeriods || (a.last - b.last));
    const f = cands[0];
    const m = bankMeta(f.loan.bank);
    host.style.display = 'block';
    host.innerHTML = `<div class="fast-top"><span class="fast-ico">🏁</span><span class="fast-title">最快结清</span><span class="fast-tag">还剩 ${f.s.remainPeriods} 期</span></div>
      <div class="fast-body">${bankAvatar(f.loan.bank, 'fast-bk')}
        <div class="fast-info"><b>${esc(f.loan.name)}</b><span>${esc(f.loan.bank)} · 预计 ${fmtDate(f.last)} 结清 · 剩余本金 ¥${fmtShort(f.s.remaining).slice(1)}</span></div>
      </div>`;
    host.onclick = () => openLoanDetail(f.loan.id);
  }

  // 统计明细弹层：kind = paid | remaining | interest
  function openStatDetail(kind) {
    const year = new Date().getFullYear();
    const titleMap = { paid: `${year}年已还明细`, remaining: '剩余本金明细', interest: '已付利息明细（按贷款）' };
    const rows = [];
    let total = 0;
    state.loans.forEach(loan => {
      const sched = schedOf(loan);
      const s = loanStats(loan, sched);
      let val = 0, sub = '';
      if (kind === 'paid') {
        let prin = 0, int = 0;
        sched.forEach(p => {
          if (p.ym.slice(0, 4) !== String(year)) return;
          const rec = getRec(loan.id, p);
          if (rec && Number(rec.amount) > 0) {
            const it = Math.min(p.interest, Number(rec.amount));
            int += it; prin += round2(Number(rec.amount) - it);
          }
        });
        val = round2(prin + int);
        sub = `本金 ¥${fmt(prin)} · 利息 ¥${fmt(int)}`;
      } else if (kind === 'remaining') {
        val = s.remaining;
        sub = `已还 ${s.paidCount}/${s.total} 期 · 剩余 ${s.remainPeriods} 期`;
      } else {
        val = s.interestPaid;
        sub = `已还 ${s.paidCount}/${s.total} 期 · 本金 ¥${fmt(loan.principal)}`;
      }
      total += val;
      rows.push({ loan, val, sub, bank: loan.bank });
    });
    rows.sort((a, b) => b.val - a.val);
    const badge = kind === 'interest' ? '累计利息' : (kind === 'remaining' ? '待还本金' : '今年累计');
    const head = `<div class="sd-sum"><span>${badge}</span><b>¥${fmt(total)}</b><span class="sd-sum-note">共 ${rows.length} 笔贷款</span></div>`;
    const list = rows.map(r => {
      const pct = total > 0 ? (r.val / total * 100) : 0;
      return `<div class="sd-row">
        ${bankAvatar(r.bank, 'sd-bk')}
        <div class="sd-main">
          <div class="sd-line"><b>${esc(r.loan.name)}</b><span>¥${fmt(r.val)}</span></div>
          <div class="sd-sub">${esc(r.bank)} · ${r.sub}</div>
          <div class="sd-bar"><i style="width:${pct.toFixed(1)}%"></i></div>
        </div>
      </div>`;
    }).join('');
    const note = kind === 'interest' ? '<div class="sd-note">利息按每笔贷款实际已还记录逐期累计，点击某笔贷款可查看完整账单。</div>' : '';
    openSheet(titleMap[kind], head + list + note, () => {
      document.querySelectorAll('#sheetBody .sd-row').forEach((el, i) => {
        el.onclick = () => { const r = rows[i]; closeSheet(); openLoanDetail(r.loan.id); };
      });
    });
  }

  /* =========================================================
     首页
     ========================================================= */
  // 头像渲染：有自定义图片显示图片，否则显示昵称/默认首字
  function renderAvatar() {
    const btn = $('btnAvatar'); if (!btn) return;
    let img = btn.querySelector('img');
    let initial = $('avatarInitial');
    let dataUrl = '';
    try { dataUrl = localStorage.getItem(AVATAR_KEY) || ''; } catch (e) {}
    if (dataUrl) {
      if (!img) { img = document.createElement('img'); img.alt = '头像'; btn.insertBefore(img, btn.firstChild); }
      img.src = dataUrl;
      if (initial) initial.style.display = 'none';
    } else {
      if (img) img.remove();
      if (initial) {
        initial.style.display = '';
        let nick = ''; try { nick = localStorage.getItem(NICK_KEY) || ''; } catch (e) {}
        initial.textContent = nick ? nick.slice(0, 1) : '财';
      }
    }
  }

  // 天气：默认隐藏，联网拿到才显示；失败静默隐藏，不影响记账
  function loadWeather(force) {
    const el = $('heroWeather'); if (!el) return;
    // 用户可关闭天气
    let off = false; try { off = localStorage.getItem('loanLedger.weatherOff') === '1'; } catch (e) {}
    if (off) { el.style.display = 'none'; return; }
    const WMO = { 0:['晴','☀️'],1:['多云','🌤️'],2:['多云','⛅'],3:['阴','☁️'],45:['雾','🌫️'],48:['雾','🌫️'],51:['小雨','🌦️'],53:['小雨','🌦️'],55:['中雨','🌧️'],61:['小雨','🌧️'],63:['中雨','🌧️'],65:['大雨','🌧️'],80:['阵雨','🌦️'],81:['阵雨','🌧️'],82:['暴雨','⛈️'],95:['雷阵雨','⛈️'] };
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=39.9042&longitude=116.4074&current=temperature_2m,weather_code&timezone=Asia%2FShanghai' + (force ? '&_t=' + Date.now() : '');
    fetch(url)
      .then(r => r.ok ? r.json() : Promise.reject())
      .then(d => {
        const c = d && d.current; if (!c) throw 0;
        const m = WMO[c.weather_code] || ['天气','🌤️'];
        el.innerHTML = `<span class="wt-emoji">${m[1]}</span><span>北京 ${m[0]} ${Math.round(c.temperature_2m)}°</span>`;
        el.style.display = 'inline-flex';
      })
      .catch(() => { el.style.display = 'none'; });
  }

  function renderHome() {
    const now = new Date(); const curYM = ymOf(now); const curYear = now.getFullYear();
    // 头部：问候语 + 日期
    const hh = now.getHours();
    const greeting = hh < 6 ? '夜深了' : hh < 11 ? '早上好' : hh < 13 ? '中午好' : hh < 18 ? '下午好' : '晚上好';
    const nick = (() => { try { return localStorage.getItem(NICK_KEY) || ''; } catch (e) { return ''; } })();
    $('heroGreet').textContent = nick ? `${greeting}，${nick}` : greeting;
    $('heroDate').textContent = `${curYear}年${now.getMonth() + 1}月 · ${fmtDateFull(now)} ${weekCN(now)}`;
    renderAvatar();

    const mb = monthBills(curYM);
    const pct = mb.due > 0 ? Math.min(100, mb.paid / mb.due * 100) : 0;
    const paidStr = fmt(mb.paid);
    const parts = paidStr.split('.');
    $('heroPaid').innerHTML = `<span class="cur">¥</span><span class="int">${parts[0]}</span><span class="dec">.${parts[1] || '00'}</span>`;
    if (mb.due <= 0) $('heroSub').textContent = state.loans.length ? '本月没有需要还的款' : '还没有贷款，去「贷款」页添加第一笔';
    else if (mb.remain <= 0.004) $('heroSub').textContent = `本月应还 ¥${fmt(mb.due)} · 已全部还清`;
    else $('heroSub').textContent = `本月应还 ¥${fmt(mb.due)} · 还差 ¥${fmt(mb.remain)}`;
    $('heroBar').style.width = pct.toFixed(1) + '%';

    // hero chips
    const chips = [];
    let nearest = null; let unpaidCnt = 0;
    state.loans.forEach(loan => {
      schedOf(loan).forEach(p => {
        const st = billState(loan, p);
        if (st !== 'paid') {
          unpaidCnt++;
          if (!nearest || p.due < nearest.p.due) nearest = { loan, p, st };
        }
      });
    });
    if (nearest) {
      const d = daysBetween(nearest.p.due, today0());
      let txt;
      if (d === 0) txt = `今天要还：${nearest.loan.name} ¥${fmt(nearest.p.amount)}`;
      else if (d < 0) txt = `已逾期 ${-d} 天：${nearest.loan.name}`;
      else txt = `最近还款：${nearest.loan.name} ${fmtDate(nearest.p.due)}（${d} 天后）`;
      chips.push(`<span class="glass-chip ${d <= 3 ? 'warn' : ''}">${esc(txt)}</span>`);
    } else if (state.loans.length) {
      chips.push(`<span class="glass-chip">所有账单都已还清</span>`);
    }
    if (state.loans.length) chips.push(`<span class="glass-chip">在还 ${state.loans.length} 笔 · 待还 ${unpaidCnt} 期</span>`);
    $('heroFoot').innerHTML = chips.join('');

    // demo banner
    $('demoBanner').style.display = hasDemoLoans() ? 'flex' : 'none';

    // 备份提醒：只提醒有自己真实数据、且从未备份或超过 14 天的用户
    const bb = $('backupBanner');
    if (bb) {
      const realData = state.loans.some(l => !l.demo);
      const last = state.lastBackupAt || 0;
      const days = last ? Math.floor((Date.now() - last) / 86400000) : null;
      const need = realData && (!last || days > 14) && !bbDismissed();
      bb.style.display = need ? 'flex' : 'none';
      if (need) {
        $('backupBannerTitle').textContent = last ? `距上次备份已 ${days} 天` : '还没备份过，建议导出一次';
        $('backupBannerSub').textContent = '数据只在这台手机，导出后换机、卸载都能完整恢复';
      }
    }

    // stats
    const gs = globalStats();
    $('homeStats').innerHTML = `
      <div class="st clickable" data-stat="paid"><div class="k">${curYear}年已还 <span class="st-q">›</span></div><div class="v green" title="¥${fmt(gs.yearPaid)}"><small>¥</small>${fmtShort(gs.yearPaid).slice(1)}</div></div>
      <div class="st clickable" data-stat="remaining"><div class="k">剩余本金 <span class="st-q">›</span></div><div class="v blue" title="¥${fmt(gs.remaining)}"><small>¥</small>${fmtShort(gs.remaining).slice(1)}</div></div>
      <div class="st clickable" data-stat="interest"><div class="k">累计已付利息 <span class="st-q">›</span></div><div class="v amber" title="¥${fmt(gs.interestPaid)}"><small>¥</small>${fmtShort(gs.interestPaid).slice(1)}</div></div>`;

    // 最快结清的贷款
    renderFastest();

    // 备忘录
    const memoBody = $('memoBody');
    if (memoBody) {
      const memo = (state.memo || '').trim();
      memoBody.innerHTML = memo
        ? `<div class="memo-text">${esc(memo).replace(/\n/g, '<br>')}</div>`
        : `<div class="memo-empty">点右上角「编辑」写下提醒、银行电话、还款计划……随便记，自动保存</div>`;
    }

    // bills of this month
    $('homeMonthNote').textContent = mb.list.length ? `${mb.list.filter(b => b.st === 'paid').length}/${mb.list.length} 期已还` : '';
    const box = $('homeBills');
    if (!state.loans.length) {
      box.innerHTML = `<div class="empty"><b>还没有贷款记录</b>点击下方「贷款」页，把每一笔贷款加进来<br>之后每个月的还款都会自动排好</div>`;
    } else if (!mb.list.length) {
      box.innerHTML = `<div class="empty">这个月没有需要还的账单</div>`;
    } else {
      box.innerHTML = groupBillsHTML(mb.list);
    }

    // year mini chart
    const ya = yearAgg(curYear);
    const hasYearData = ya.months.some(m => m.paid > 0);
    $('homeYearCard').innerHTML = hasYearData
      ? `<div style="padding:14px 14px 8px">${stackedBarsSVG(ya.months.map(m => ({ m: m.m, principal: m.principal, interest: m.interest, total: m.paid })), { height: 104, compact: true, selected: now.getMonth() + 1 })}</div>
         <div style="display:flex;justify-content:space-between;padding:0 16px 14px;font-size:12.5px;color:var(--ink2)"><span>已还 <b style="color:var(--ink)">${ya.count}</b> 笔 · 月均 <b style="color:var(--ink)">¥${fmtInt(ya.paid / 12)}</b></span><span>全年应还 ¥${fmtInt(ya.due)}</span></div>`
      : `<div class="empty" style="box-shadow:none;padding:22px 16px">${curYear}年还没有还款记录</div>`;
  }

  /* =========================================================
     账单页
     ========================================================= */
  let billsYM = ymOf(new Date());
  function renderBills() {
    const curYM = ymOf(new Date());
    const p = parseYM(billsYM);
    $('billsMonthTitle').textContent = `${p.y}年${p.m}月`;
    $('btnBackCur').style.display = billsYM === curYM ? 'none' : 'inline-block';
    const mb = monthBills(billsYM);
    $('billsSummary').innerHTML = `
      <div class="st"><div class="k">应还</div><div class="v">¥${fmt(mb.due)}</div></div>
      <div class="st"><div class="k">实还</div><div class="v green">¥${fmt(mb.paid)}</div></div>
      <div class="st"><div class="k">待还</div><div class="v amber">¥${fmt(mb.remain)}</div></div>`;
    const list = $('billsList');
    if (!mb.list.length) {
      list.innerHTML = `<div class="empty"><b>${p.y}年${p.m}月没有账单</b>${state.loans.length ? '换个月份看看，或检查贷款的「首期还款月份」' : '还没有添加贷款'}</div>`;
      return;
    }
    list.innerHTML = mb.list.map(billRowHTML).join('');
  }

  /* =========================================================
     贷款页
     ========================================================= */
  function renderLoans() {
    const list = $('loansList');
    let totalRemain = 0, active = 0;
    state.loans.forEach(l => { const s = loanStats(l, schedOf(l)); totalRemain += s.remaining; if (!s.done) active++; });
    $('loansSub').textContent = state.loans.length
      ? `共 ${state.loans.length} 笔（${active} 笔在还）· 剩余本金 ¥${fmtShort(totalRemain).slice(1)}`
      : '把每一笔贷款都加进来';
    if (!state.loans.length) {
      list.innerHTML = `<div class="empty"><b>还没有贷款</b>点右上角「+ 添加贷款」，填上银行、金额、利率和每月还款日<br>系统会自动帮你算好每一期该还多少</div>`;
      return;
    }
    // 按银行分组（保持各银行首次出现顺序），同一银行的贷款折叠到一起
    const groups = new Map();
    state.loans.forEach(loan => {
      const b = loan.bank || '其他';
      if (!groups.has(b)) groups.set(b, []);
      groups.get(b).push(loan);
    });
    list.innerHTML = Array.from(groups.entries()).map(([bank, loans]) => {
      if (loans.length < 2) return loans.map(loanCardHTML).join(''); // 单笔照旧，不套折叠
      const collapsed = !!foldCfg[bank];
      let gRemain = 0, gActive = 0;
      loans.forEach(l => { const s = loanStats(l, schedOf(l)); gRemain += s.remaining; if (!s.done) gActive++; });
      const cards = loans.map(loanCardHTML).join('');
      return `<div class="bank-group ${collapsed ? 'collapsed' : ''}" data-bank="${esc(bank)}">
        <div class="bank-group-head" data-group-bank="${esc(bank)}">
          ${bankAvatar(bank)}
          <div class="bank-group-tx">
            <b>${esc(bank)}</b>
            <span>${loans.length} 笔${gActive ? ' · ' + gActive + ' 笔在还' : ' · 已结清'} · 剩余本金 ¥${fmtShort(gRemain).slice(1)}</span>
          </div>
          <svg class="bank-group-chev" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>
        </div>
        <div class="bank-group-items">${cards}</div>
      </div>`;
    }).join('');
  }

  // 单张贷款卡片 HTML（分组与单笔共用）
  function loanCardHTML(loan) {
    const sched = schedOf(loan);
    const s = loanStats(loan, sched);
    const pct = Math.round(s.pct * 100);
    let strip;
    if (s.done) strip = `<span>已全部还清 · 共 ${s.total} 期</span><span class="ok">已结清</span>`;
    else if (s.next) {
      const d = daysBetween(s.next.p.due, today0());
      let rtxt = d > 0 ? `还有 ${d} 天` : (d === 0 ? '就是今天' : `逾期 ${-d} 天`);
      const cls = d <= 3 ? 'urgent' : 'ok';
      strip = `<span>下次还款 <b>${fmtDate(s.next.p.due)}</b> · ¥${fmt(s.next.p.amount)}</span><span class="${cls}">${rtxt}</span>`;
    } else strip = '';
    const monthly = (s.next ? s.next.p.amount : sched[0].amount);
    return `<div class="loan-card card" data-loan="${loan.id}">
      <div class="loan-top">
        ${bankAvatar(loan.bank)}
        <div class="loan-name-wrap">
          <div class="loan-name">${esc(loan.name)}</div>
          <div class="loan-bank"><span>${esc(loan.bank)}</span><i class="dot" style="width:3px;height:3px;border-radius:50%;background:var(--ink3);display:inline-block"></i><span>${TYPES[loan.type] || ''} · 年利率 ${loan.annualRate}%</span></div>
        </div>
        <svg class="loan-chev" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>
      </div>
      <div class="loan-prog">
        <div class="lbl"><span>已还 ${s.paidCount} / ${s.total} 期</span><span>${pct}%</span></div>
        <div class="bar ${s.done ? 'green' : ''}"><i style="width:${pct}%"></i></div>
      </div>
      <div class="loan-next-strip">${strip}</div>
      <div class="loan-metrics">
        <div class="m"><div class="k">${s.done ? '最后一期' : '下期应还'}</div><div class="v">¥${fmt(monthly)}</div></div>
        <div class="m"><div class="k">剩余本金</div><div class="v">¥${fmtShort(s.remaining).slice(1)}</div></div>
        <div class="m"><div class="k">借款总额</div><div class="v">¥${fmtShort(loan.principal).slice(1)}</div></div>
      </div>
    </div>`;
  }

  /* =========================================================
     图表（纯 SVG）
     ========================================================= */
  function niceMax(v) {
    if (!(v > 0)) return 100;
    const exp = Math.pow(10, Math.floor(Math.log10(v)));
    const f = v / exp;
    let nf;
    if (f <= 1) nf = 1; else if (f <= 1.5) nf = 1.5; else if (f <= 2) nf = 2; else if (f <= 2.5) nf = 2.5;
    else if (f <= 3) nf = 3; else if (f <= 4) nf = 4; else if (f <= 5) nf = 5; else if (f <= 6) nf = 6;
    else if (f <= 8) nf = 8; else nf = 10;
    return nf * exp;
  }

  function stackedBarsSVG(data, opts) {
    opts = opts || {};
    const H = opts.height || 190, compact = !!opts.compact, selected = opts.selected || null;
    const W = 340, padL = compact ? 4 : 42, padR = 6, padT = compact ? 16 : 18, padB = compact ? 18 : 22;
    const plotW = W - padL - padR, baseY = H - padB, plotH = baseY - padT;
    const maxV = niceMax(Math.max.apply(null, data.map(d => d.total).concat([1])));
    const groupW = plotW / 12, barW = Math.min(compact ? 14 : 18, groupW * 0.5);
    let s = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet">`;
    if (!compact) {
      [0, 0.5, 1].forEach(f => {
        const y = baseY - f * plotH;
        s += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#EDF0F5" stroke-width="1"/>`;
        s += `<text x="${padL - 6}" y="${y}" text-anchor="end" dominant-baseline="middle" font-size="9.5" fill="#98A2B3">${f === 0 ? '0' : fmtAxis(maxV * f)}</text>`;
      });
    } else {
      s += `<line x1="${padL}" y1="${baseY}" x2="${W - padR}" y2="${baseY}" stroke="#EDF0F5" stroke-width="1"/>`;
    }
    data.forEach((d, i) => {
      const cx = padL + groupW * (i + 0.5);
      const dimmed = selected !== null && selected !== d.m;
      const hP = d.principal > 0 ? Math.max(1.5, d.principal / maxV * plotH) : 0;
      const hI = d.interest > 0 ? Math.max(1.5, d.interest / maxV * plotH) : 0;
      const x = cx - barW / 2;
      const op = dimmed ? 0.28 : 1;
      if (hP > 0) s += `<rect x="${x}" y="${baseY - hP}" width="${barW}" height="${hP}" rx="3" fill="#2F6BFF" opacity="${op}"/>`;
      if (hI > 0) s += `<rect x="${x}" y="${baseY - hP - hI}" width="${barW}" height="${hI}" rx="3" fill="#FFB020" opacity="${op}"/>`;
      if (hP === 0 && hI === 0 && !compact) s += `<rect x="${x}" y="${baseY - 1.5}" width="${barW}" height="1.5" rx="0.75" fill="#E4E7EC"/>`;
      const isSel = selected === d.m;
      s += `<text x="${cx}" y="${H - 6}" text-anchor="middle" font-size="${compact ? 8.5 : 9.5}" font-weight="${isSel ? 700 : 400}" fill="${isSel ? '#2F6BFF' : '#98A2B3'}">${d.m}${compact ? '' : '月'}</text>`;
      if (isSel && d.total > 0) s += `<text x="${cx}" y="${baseY - hP - hI - 5}" text-anchor="middle" font-size="10" font-weight="700" fill="#101828">${fmtAxis(d.total)}</text>`;
      if (opts.interactive) s += `<rect x="${padL + groupW * i}" y="${padT - 10}" width="${groupW}" height="${plotH + 14}" fill="transparent" data-m="${d.m}" style="cursor:pointer"/>`;
    });
    s += '</svg>';
    return s;
  }

  function donutSVG(entries, total) {
    const R = 46, C = 2 * Math.PI * R;
    let s = `<svg viewBox="0 0 128 128" xmlns="http://www.w3.org/2000/svg"><g transform="rotate(-90 64 64)">`;
    if (entries.length === 1) {
      s += `<circle cx="64" cy="64" r="${R}" fill="none" stroke="${entries[0].color}" stroke-width="20"/>`;
    } else {
      let offset = 0;
      entries.forEach(e => {
        const frac = total > 0 ? e.value / total : 0;
        const len = Math.max(frac * C - 2, 0.5);
        s += `<circle cx="64" cy="64" r="${R}" fill="none" stroke="${e.color}" stroke-width="20" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}"/>`;
        offset += frac * C;
      });
    }
    s += '</g></svg>';
    return s;
  }

  function remainingLineSVG(series, curIdx) {
    const H = 156, W = 340, padL = 42, padR = 14, padT = 16, padB = 20;
    const plotW = W - padL - padR, baseY = H - padB, plotH = baseY - padT;
    const N = series.length;
    const maxV = niceMax(Math.max.apply(null, series.concat([1])));
    const X = i => padL + (N <= 1 ? plotW / 2 : i / (N - 1) * plotW);
    const Y = v => baseY - v / maxV * plotH;
    let s = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet">
      <defs><linearGradient id="lineGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2F6BFF" stop-opacity=".22"/><stop offset="1" stop-color="#2F6BFF" stop-opacity="0"/></linearGradient></defs>`;
    [0, 0.5, 1].forEach(f => {
      const y = baseY - f * plotH;
      s += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#EDF0F5" stroke-width="1"/>`;
      s += `<text x="${padL - 6}" y="${y}" text-anchor="end" dominant-baseline="middle" font-size="9.5" fill="#98A2B3">${f === 0 ? '0' : fmtAxis(maxV * f)}</text>`;
    });
    const ci = Math.max(0, Math.min(N - 1, curIdx));
    const toPath = (arr, start) => arr.map((v, k) => `${k === 0 ? 'M' : 'L'}${X(start + k).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
    // area under actual
    if (curIdx >= 0) {
      const act = series.slice(0, ci + 1);
      if (act.length >= 2) {
        s += `<path d="${toPath(act, 0)} L${X(ci).toFixed(1)},${baseY} L${X(0).toFixed(1)},${baseY} Z" fill="url(#lineGrad)"/>`;
        s += `<path d="${toPath(act, 0)}" fill="none" stroke="#2F6BFF" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`;
      }
      // projection
      const proj = series.slice(ci);
      if (proj.length >= 2) s += `<path d="${toPath(proj, ci)}" fill="none" stroke="#98A2B3" stroke-width="2" stroke-dasharray="4 4" stroke-linecap="round"/>`;
      s += `<circle cx="${X(ci).toFixed(1)}" cy="${Y(series[ci]).toFixed(1)}" r="4" fill="#2F6BFF" stroke="#fff" stroke-width="2"/>`;
    } else {
      s += `<path d="${toPath(series, 0)}" fill="none" stroke="#98A2B3" stroke-width="2" stroke-dasharray="4 4" stroke-linecap="round"/>`;
    }
    // x labels: start, now, end
    const labels = [];
    if (curIdx > 0 && curIdx < N - 1) labels.push({ i: ci, t: '现在', bold: true });
    if (!(curIdx > 0 && curIdx < N * 0.22)) labels.push({ i: 0, t: '开始' });
    if (N > 1) labels.push({ i: N - 1, t: '结清' });
    labels.forEach(l => {
      const anchor = l.i === 0 ? 'start' : (l.i === N - 1 ? 'end' : 'middle');
      s += `<text x="${X(l.i).toFixed(1)}" y="${H - 5}" text-anchor="${anchor}" font-size="9.5" font-weight="${l.bold ? 700 : 400}" fill="${l.bold ? '#2F6BFF' : '#98A2B3'}">${l.t}</text>`;
    });
    s += '</svg>';
    return s;
  }

  /* =========================================================
     统计页
     ========================================================= */
  let statsYear = new Date().getFullYear();
  let statSelMonth = null;
  let statsBound = false;

  function renderStats() {
    const now = new Date(); const curYear = now.getFullYear();
    if (statsYear > curYear) statsYear = curYear;
    $('statsYearTitle').textContent = statsYear + '年';
    $('btnNextYear').disabled = statsYear >= curYear;
    const ya = yearAgg(statsYear);
    const body = $('statsBody');

    if (!state.loans.length) {
      body.innerHTML = `<div class="empty"><b>还没有数据</b>先到「贷款」页添加贷款，统计图表就会自动生成</div>`;
      statsBound = false;
      return;
    }

    const barData = ya.months.map(m => ({ m: m.m, principal: m.principal, interest: m.interest, total: m.paid }));
    const curMonthInYear = statsYear === curYear ? now.getMonth() + 1 : null;
    if (statSelMonth === null || statSelMonth === undefined) statSelMonth = curMonthInYear;

    // 银行合并（前 5 + 其他）
    let donutEntries = ya.banks.slice(0, 5).map(b => ({ label: b.bank, value: b.paid, color: b.color }));
    if (ya.banks.length > 5) {
      const rest = ya.banks.slice(5).reduce((a, b) => a + b.paid, 0);
      donutEntries.push({ label: '其他', value: round2(rest), color: '#98A2B3' });
    }
    if (donutEntries.length > 1) {
      // 避免颜色重复
      const seen = new Set();
      donutEntries.forEach(e => { if (seen.has(e.color)) e.color = EXTRA_COLORS.find(c => !seen.has(c)) || '#98A2B3'; seen.add(e.color); });
    }

    // 剩余本金走势
    let lineHTML = '';
    const allSched = state.loans.map(l => ({ loan: l, sched: schedOf(l) }));
    if (allSched.length) {
      let minYM = null, maxYM = null, totP = 0;
      allSched.forEach(({ loan, sched }) => {
        if (!sched.length) return;
        totP += loan.principal;
        if (!minYM || loan.firstMonth < minYM) minYM = loan.firstMonth;
        const lastYM = sched[sched.length - 1].ym;
        if (!maxYM || lastYM > maxYM) maxYM = lastYM;
      });
      if (minYM && maxYM) {
        const N = Math.min(600, monthDiff(minYM, maxYM) + 1);
        const series = [];
        const t0 = today0(); const curYM = ymOf(now);
        for (let i = 0; i < N; i++) {
          const t = addMonthsYM(minYM, i);
          let sum = 0;
          allSched.forEach(({ loan, sched }) => {
            const d = monthDiff(loan.firstMonth, t);
            if (d < 0) sum += loan.principal;
            else if (d < sched.length) {
              let bal = sched[d].balance;
              // 本月账单还没到期：剩余本金按本期还款前算，和首页保持一致
              if (t === curYM && sched[d].due > t0) bal = d > 0 ? sched[d - 1].balance : loan.principal;
              sum += bal;
            }
          });
          series.push(round2(sum));
        }
        const curIdx = monthDiff(minYM, curYM);
        const endP = parseYM(maxYM);
        const validCur = curIdx >= 0 && curIdx < N ? curIdx : N - 1;
        const curRemain = series[Math.max(0, Math.min(N - 1, curIdx))];
        lineHTML = `<div class="chart-card card">
          <div class="chart-head"><h3>剩余本金走势</h3><span class="legend"><span><i style="background:#2F6BFF"></i>已发生</span><span><i style="background:#98A2B3"></i>按计划推算</span></span></div>
          <div class="chart-wrap">${remainingLineSVG(series, curIdx)}</div>
          <div class="chart-caption">当前剩余本金 <b>¥${fmt(curRemain)}</b> · 预计 <b>${endP.y}年${endP.m}月</b> 全部还清</div>
        </div>`;
      }
    }

    body.innerHTML = `
      <div class="card stats-hero">
        <div class="k">${statsYear}年 已还总额</div>
        <div class="big"><small>¥</small>${fmt(ya.paid)}</div>
        <div class="split">
          <span><i style="background:#2F6BFF"></i>本金 ¥${fmt(ya.principal)}</span>
          <span><i style="background:#FFB020"></i>利息 ¥${fmt(ya.interest)}</span>
        </div>
        <div class="strip">
          <div><div class="k">已还笔数</div><div class="v">${ya.count} 笔</div></div>
          <div><div class="k">月均还款</div><div class="v">¥${fmtInt(ya.paid / 12)}</div></div>
          <div><div class="k">全年应还</div><div class="v">¥${fmtShort(ya.due).slice(1)}</div></div>
        </div>
      </div>

      <div class="chart-card card">
        <div class="chart-head"><h3>每月还款</h3><span class="legend"><span><i style="background:#2F6BFF"></i>本金</span><span><i style="background:#FFB020"></i>利息</span></span></div>
        ${ya.paid > 0 ? `<div class="chart-wrap" id="barChart">${stackedBarsSVG(barData, { height: 196, selected: statSelMonth, interactive: true })}</div>
        <div class="chart-caption" id="barCaption"></div>`
        : `<div class="empty" style="box-shadow:none;padding:26px 10px">${statsYear}年还没有还款记录</div>`}
      </div>

      ${ya.paid > 0 ? `<div class="chart-card card">
        <div class="chart-head"><h3>各银行占比</h3><span class="legend">按实还金额</span></div>
        <div class="donut-row">
          <div class="donut-box">${donutSVG(donutEntries, ya.paid)}<div class="donut-center"><span class="k">全年已还</span><span class="v">${fmtShort(ya.paid).slice(1)}</span></div></div>
          <div class="donut-legend">${donutEntries.map(e => `<div class="dl-item"><i style="background:${e.color}"></i><span class="nm">${esc(e.label)}</span><span class="pc">${(e.value / ya.paid * 100).toFixed(1)}%</span></div>`).join('')}</div>
        </div>
      </div>` : ''}

      ${lineHTML}

      ${ya.banks.length ? `<div class="card tbl">
        <h3>${statsYear}年 银行明细</h3>
        ${ya.banks.map(b => `<div class="tbl-row">
          ${bankAvatar(b.bank)}
          <div class="nm"><b>${esc(b.bank)}</b><span>${b.count} 笔 · 本金 ¥${fmtInt(b.principal)} · 利息 ¥${fmtInt(b.interest)}</span></div>
          <div class="amt"><b>¥${fmt(b.paid)}</b><span>${(b.paid / ya.paid * 100).toFixed(1)}%</span></div>
        </div>`).join('')}
        <div class="tbl-total"><span>合计</span><span>¥${fmt(ya.paid)}</span></div>
      </div>` : ''}
    `;

    // 柱状图交互
    const caption = $('barCaption');
    const updateCaption = m => {
      if (!caption) return;
      const d = ya.months[m - 1];
      if (!d || d.paid <= 0) { caption.innerHTML = `<b>${m}月</b> 没有还款记录`; return; }
      caption.innerHTML = `<b>${m}月</b> 共还 <b>¥${fmt(d.paid)}</b>（本金 ¥${fmt(d.principal)} · 利息 ¥${fmt(d.interest)}）`;
    };
    if (caption) {
      updateCaption(statSelMonth || (curMonthInYear || 1));
      const chart = $('barChart');
      if (chart) {
        chart.addEventListener('click', e => {
          const t = e.target.closest('[data-m]');
          if (!t) return;
          statSelMonth = Number(t.getAttribute('data-m'));
          chart.innerHTML = stackedBarsSVG(barData, { height: 196, selected: statSelMonth, interactive: true });
          updateCaption(statSelMonth);
        });
      }
    }
  }

  function renderAll() {
    rebuildCache();
    renderHome();
    renderBills();
    renderLoans();
    renderStats();
    if (!sheetOpen) { /* sheets are managed separately */ }
  }

  /* =========================================================
     备忘录
     ========================================================= */
  function openMemo() {
    const html = `
      <div class="memo-edit-tip">随便写点什么，比如银行客服电话、提前还款计划、每年对账提醒。内容只存在这台手机里。</div>
      <textarea class="memo-textarea" id="memoInput" placeholder="例如：\n· 招行房贷提前还款要提前30天预约\n· 装修贷客服 95588\n· 每年12月核对一次所有贷款">${esc(state.memo || '')}</textarea>
      <div class="memo-count"><span id="memoCount">${(state.memo || '').length}</span> 字 · 自动保存</div>
      <button class="btn" type="button" id="memoDone">完成</button>`;
    openSheet('我的备注', html, () => {
      const inp = $('memoInput'); const cnt = $('memoCount');
      inp.oninput = () => { cnt.textContent = inp.value.length; };
      // 自动保存：输入即存，避免用户忘记点完成
      inp.addEventListener('input', () => { state.memo = inp.value; saveState(); });
      $('memoDone').onclick = () => { state.memo = inp.value; saveState(); closeSheet(); renderHome(); toast('备注已保存'); };
      setTimeout(() => inp.focus(), 120);
    });
  }

  /* =========================================================
     记账面板（单期）
     ========================================================= */
  function openRecordSheet(loanId, key) {
    const loan = state.loans.find(l => l.id === loanId);
    if (!loan) return;
    const sched = schedOf(loan);
    // 兼容旧的按 ym 调用：优先按 key 精确匹配，找不到再按 ym 找
    let p = sched.find(x => recKey(x) === key);
    if (!p) p = sched.find(x => x.ym === key);
    if (!p) return;
    const rec = getRec(loanId, p);
    key = recKey(p);
    const st = billState(loan, p);
    const total = sched.length;
    const t = today0();
    const d = daysBetween(p.due, t);
    let metaTxt;
    if (st === 'overdue') metaTxt = `应还日期 ${fmtDateFull(p.due)} · 已逾期 ${-d} 天`;
    else if (st === 'today') metaTxt = `应还日期 ${fmtDateFull(p.due)} · 今天到期`;
    else if (st === 'paid') metaTxt = `应还日期 ${fmtDateFull(p.due)} · ${p.due <= t ? '按时' : '提前'}结清`;
    else if (st === 'partial') metaTxt = `应还日期 ${fmtDateFull(p.due)} · 还差 ¥${fmt(p.amount - rec.amount)}`;
    else metaTxt = `应还日期 ${fmtDateFull(p.due)} · 还有 ${d} 天`;

    const html = `
      <div class="rec-head">
        <div class="nm">${esc(loan.bank)} · ${esc(loan.name)} · 第 ${p.i}/${total} 期</div>
        <div class="due"><small>¥</small>${fmt(p.amount)}</div>
        <div class="meta">${metaTxt}</div>
      </div>
      <div class="rec-break">
        <div class="st"><div class="k">本期本金</div><div class="v">¥${fmt(p.principal)}</div></div>
        <div class="st"><div class="k">本期利息</div><div class="v">¥${fmt(p.interest)}</div></div>
        <div class="st"><div class="k">还后剩余本金</div><div class="v">¥${fmt(p.balance)}</div></div>
      </div>
      <form id="recForm" novalidate>
        <div class="field">
          <label>实际还款金额</label>
          <div class="input-wrap"><input class="input" id="recAmount" type="number" inputmode="decimal" step="0.01" min="0" value="${rec ? Number(rec.amount) : p.amount}" style="padding-right:34px"><span class="unit">元</span></div>
          <div class="amount-chips">
            <button type="button" class="chip" data-amt="${p.amount}">按应还全额 ¥${fmt(p.amount)}</button>
            ${p.interest > 0 && p.interest < p.amount ? `<button type="button" class="chip" data-amt="${p.interest}">只还利息 ¥${fmt(p.interest)}</button>` : ''}
          </div>
        </div>
        <div class="field"><label>还款日期</label><input class="input" type="date" id="recDate" value="${rec ? esc(rec.date) : isoDate(t)}"></div>
        <div class="field"><label>本期备注（可不填）</label><textarea class="input rec-note" id="recNote" maxlength="200" rows="2" placeholder="写点说明，如：提前还款 / 柜台办理 / 逾期已补">${rec ? esc(rec.note || '') : ''}</textarea></div>
        <button class="btn" type="submit" id="recSave">${rec ? '保存修改' : '确认已还，记一笔'}</button>
        ${rec ? `<div class="btn-row"><button type="button" class="btn ghost" id="recUnmark">取消已还标记</button></div>` : ''}
      </form>`;

    openSheet('记一笔还款', html, () => {
      document.querySelectorAll('.amount-chips .chip').forEach(c => {
        c.onclick = () => { $('recAmount').value = c.getAttribute('data-amt'); };
      });
      $('recForm').onsubmit = ev => {
        ev.preventDefault();
        const amt = round2(parseFloat($('recAmount').value));
        if (!(amt > 0)) { toast('请输入大于 0 的还款金额'); return; }
        const dateStr = $('recDate').value || isoDate(today0());
        setRec(loanId, p, { amount: amt, date: dateStr, note: $('recNote').value.trim() });
        saveState(); closeSheet(); renderAll();
        toast(st === 'paid' ? '已更新这条还款记录' : `已记一笔 ¥${fmt(amt)}`);
      };
      const un = $('recUnmark');
      if (un) un.onclick = () => {
        // 写入「显式未还」占位（金额 0）：既让它恢复逾期状态，又防止下次自动补记又把它标成已还
        setRec(loanId, p, { amount: 0, date: '', note: '', cancelled: true });
        saveState(); closeSheet(); renderAll(); toast('已取消，这期会保持未还状态');
      };
    });
  }

  /* =========================================================
     添加 / 编辑贷款
     ========================================================= */
  function openLoanForm(loanId) {
    const editing = loanId ? state.loans.find(l => l.id === loanId) : null;
    const now = new Date();
    const curYear = now.getFullYear();
    const curYM = ymOf(now);
    const form = editing ? JSON.parse(JSON.stringify(editing)) : {
      id: null, name: '', bank: '', type: 'equal_pi', principal: '', annualRate: '', termMonths: '',
      firstMonth: curYM, payDay: 15, monthlyPayment: '', balloonDay: '', prepays: []
    };
    if (!Array.isArray(form.prepays)) form.prepays = [];
    if (form.balloonDay == null) form.balloonDay = '';
    const years = [];
    for (let y = curYear + 1; y >= curYear - 20; y--) years.push(y);
    const fp = parseYM(form.firstMonth || curYM);

    const bankChips = BANKS.map(b => `<button type="button" class="chip ${form.bank === b.n ? 'on' : ''}" data-bank="${b.n}">${b.n}</button>`).join('');
    const dayOpts = [];
    for (let d = 1; d <= 31; d++) dayOpts.push(`<option value="${d}" ${Number(form.payDay) === d ? 'selected' : ''}>${d} 日</option>`);
    dayOpts.push(`<option value="0" ${Number(form.payDay) === 0 ? 'selected' : ''}>月末（每月最后一天）</option>`);

    const balloonOpts = [`<option value="" ${!form.balloonDay && form.balloonDay !== 0 ? 'selected' : ''}>跟每月还款日相同</option>`]
      .concat(Array.from({ length: 31 }, (_, i) => i + 1).map(d => `<option value="${d}" ${Number(form.balloonDay) === d ? 'selected' : ''}>${d} 日</option>`));
    const prepayRowsHTML = () => form.prepays.map((pr, idx) => `
      <div class="prepay-row" data-idx="${idx}">
        <select class="input prepay-y">${years.map(y => `<option value="${y}" ${Number(pr.ym.split('-')[0]) === y ? 'selected' : ''}>${y}</option>`).join('')}</select>
        <select class="input prepay-m">${Array.from({ length: 12 }, (_, i) => i + 1).map(m => `<option value="${pad2(m)}" ${pr.ym.split('-')[1] === pad2(m) ? 'selected' : ''}>${m}月</option>`).join('')}</select>
        <input class="input prepay-a" type="number" inputmode="decimal" step="0.01" placeholder="还本金额" value="${Number(pr.amount) || ''}">
        <button type="button" class="prepay-del" title="删除">×</button>
      </div>`).join('');

    const html = `
      <form id="loanForm" novalidate>
        <div class="field"><label>贷款名称</label><input class="input" id="lfName" type="text" maxlength="20" placeholder="例如：招行房贷、工行装修贷" value="${esc(form.name)}"></div>
        <div class="field"><label>哪家银行 / 平台</label>
          <input class="input" id="lfBank" type="text" maxlength="12" placeholder="点下面选择，或直接输入" value="${esc(form.bank)}">
          <div class="bank-chips" id="bankChips">${bankChips}</div>
        </div>
        <div class="field"><label>还款方式</label>
          <div class="seg" id="lfType">
            ${Object.keys(TYPES).map(k => `<button type="button" data-type="${k}" class="${form.type === k ? 'on' : ''}">${TYPES[k]}</button>`).join('')}
          </div>
        </div>
        <div class="row2">
          <div class="field"><label>借款总额</label><div class="input-wrap"><input class="input" id="lfPrincipal" type="number" inputmode="decimal" step="0.01" placeholder="0.00" value="${form.principal === '' ? '' : Number(form.principal)}" style="padding-right:34px"><span class="unit">元</span></div></div>
          <div class="field"><label>年利率</label><div class="input-wrap"><input class="input" id="lfRate" type="number" inputmode="decimal" step="0.01" placeholder="如 3.45" value="${form.annualRate === '' ? '' : Number(form.annualRate)}" style="padding-right:30px"><span class="unit">%</span></div></div>
        </div>
        <div class="row2">
          <div class="field"><label>期数</label><div class="input-wrap"><input class="input" id="lfTerm" type="number" inputmode="numeric" step="1" placeholder="如 60" value="${form.termMonths === '' ? '' : Number(form.termMonths)}" style="padding-right:34px"><span class="unit">期/月</span></div></div>
          <div class="field"><label>每月还款日</label><select class="input" id="lfDay">${dayOpts.join('')}</select></div>
        </div>
        <div class="field"><label>首期还款月份</label>
          <div style="display:grid;grid-template-columns:1.2fr 1fr;gap:10px">
            <select class="input" id="lfFirstY">${years.map(y => `<option value="${y}" ${y === fp.y ? 'selected' : ''}>${y} 年</option>`).join('')}</select>
            <select class="input" id="lfFirstM">${Array.from({ length: 12 }, (_, i) => i + 1).map(m => `<option value="${m}" ${m === fp.m ? 'selected' : ''}>${m} 月</option>`).join('')}</select>
          </div>
        </div>
        <div class="field" id="freeWrap" style="display:${form.type === 'free' ? 'block' : 'none'}">
          <label>每月计划还款额（自由还款填这个）</label>
          <div class="input-wrap"><input class="input" id="lfMonthly" type="number" inputmode="decimal" step="0.01" placeholder="每月打算还多少" value="${form.monthlyPayment === '' ? '' : Number(form.monthlyPayment)}" style="padding-right:34px"><span class="unit">元</span></div>
        </div>
        <div id="ifWrap" style="display:${form.type === 'interest_first' ? 'block' : 'none'}">
          <div class="field"><label>最后还本金日（可与每月还款日不同）</label>
            <select class="input" id="lfBalloonDay">${balloonOpts.join('')}</select>
          </div>
          <div class="field">
            <label>中途提前还本金（可不填，最多可加多笔）</label>
            <div id="prepayList">${prepayRowsHTML()}</div>
            <button type="button" class="prepay-add" id="prepayAdd">＋ 添加一次提前还本</button>
            <div class="hint" style="margin-top:6px">例：某月除了利息，还额外还了 2 万本金，就加一行填那个月和金额。最后还本那期不用填，系统自动算。</div>
          </div>
        </div>
        <div class="preview-card">
          <div><div class="k" id="pvLabel">每月应还</div><div class="v" id="pvMonth">—</div></div>
          <div><div class="k">总利息（预计）</div><div class="v" id="pvInterest">—</div></div>
          <div><div class="k">还款总额（预计）</div><div class="v" id="pvTotal">—</div></div>
        </div>
        <div class="hint">每月还款日遇到小月会自动顺延到当月最后一天；首期还款月份就是第一次还月供的那个月。</div>
        <div class="form-err" id="lfErr"></div>
        <button class="btn" type="submit">${editing ? '保存修改' : '添加这笔贷款'}</button>
        ${editing ? `<div class="btn-row"><button type="button" class="btn danger" id="lfDelete">删除这笔贷款</button></div>` : ''}
      </form>`;

    openSheet(editing ? '编辑贷款' : '添加贷款', html, () => {
      const syncPrepays = () => {
        const list = $('prepayList');
        if (!list) return;
        form.prepays = Array.from(list.querySelectorAll('.prepay-row')).map(r => ({
          ym: r.querySelector('.prepay-y').value + '-' + r.querySelector('.prepay-m').value,
          amount: parseFloat(r.querySelector('.prepay-a').value) || 0
        })).filter(x => x.amount > 0);
      };
      const readForm = () => ({
        id: form.id, name: $('lfName').value.trim(), bank: $('lfBank').value.trim() || '其他', type: form.type,
        principal: parseFloat($('lfPrincipal').value), annualRate: parseFloat($('lfRate').value),
        termMonths: parseInt($('lfTerm').value, 10), payDay: Number($('lfDay').value),
        firstMonth: $('lfFirstY').value + '-' + pad2($('lfFirstM').value),
        monthlyPayment: parseFloat($('lfMonthly').value),
        balloonDay: $('lfBalloonDay') ? $('lfBalloonDay').value : '',
        prepays: JSON.parse(JSON.stringify(form.prepays)),
        createdAt: form.createdAt || Date.now()
      });
      const preview = () => {
        const d = readForm();
        const lbl = { equal_pi: '每月应还', equal_p: '首月月供', interest_first: '每月利息', free: '每月还款' }[d.type];
        $('pvLabel').textContent = lbl;
        const ok = d.principal > 0 && d.termMonths > 0 && (d.type !== 'free' || d.monthlyPayment > 0) && d.firstMonth;
        if (!ok) { $('pvMonth').textContent = '—'; $('pvInterest').textContent = '—'; $('pvTotal').textContent = '—'; return; }
        const sched = buildSchedule({ ...d, annualRate: isNaN(d.annualRate) ? 0 : d.annualRate });
        if (!sched.length) return;
        let ti = 0, tp = 0; sched.forEach(p => { ti += p.interest; tp += p.amount; });
        $('pvMonth').textContent = '¥' + fmt(sched[0].amount);
        $('pvInterest').textContent = '¥' + fmtShort(ti).slice(1);
        $('pvTotal').textContent = '¥' + fmtShort(tp).slice(1);
      };
      const bind = id => { const el = $(id); if (el) el.addEventListener('input', preview); };
      ['lfPrincipal', 'lfRate', 'lfTerm', 'lfMonthly'].forEach(bind);
      ['lfDay', 'lfFirstY', 'lfFirstM', 'lfBalloonDay'].forEach(id => { const el = $(id); if (el) el.addEventListener('change', preview); });

      // 提前还本行的增删与联动预览
      const prepayList = $('prepayList');
      const bindPrepayRows = () => {
        if (!prepayList) return;
        prepayList.querySelectorAll('.prepay-row').forEach(r => {
          r.querySelector('.prepay-a').addEventListener('input', () => { syncPrepays(); preview(); });
          r.querySelector('.prepay-y').addEventListener('change', () => { syncPrepays(); preview(); });
          r.querySelector('.prepay-m').addEventListener('change', () => { syncPrepays(); preview(); });
          r.querySelector('.prepay-del').onclick = () => { syncPrepays(); form.prepays.splice(Number(r.getAttribute('data-idx')), 1); renderPrepayRows(); preview(); };
        });
      };
      const renderPrepayRows = () => {
        if (!prepayList) return;
        prepayList.innerHTML = prepayRowsHTML();
        bindPrepayRows();
      };
      const addPrepay = $('prepayAdd');
      if (addPrepay) addPrepay.onclick = () => {
        syncPrepays();
        form.prepays.push({ ym: addMonthsYM(form.firstMonth || curYM, Math.max(1, (parseInt($('lfTerm').value, 10) || 2) - 1)), amount: '' });
        renderPrepayRows(); preview();
      };
      $('lfBank').addEventListener('input', () => {
        const v = $('lfBank').value.trim();
        document.querySelectorAll('#bankChips .chip').forEach(c => c.classList.toggle('on', c.getAttribute('data-bank') === v));
      });
      document.querySelectorAll('#bankChips .chip').forEach(c => {
        c.onclick = () => {
          $('lfBank').value = c.getAttribute('data-bank');
          document.querySelectorAll('#bankChips .chip').forEach(x => x.classList.toggle('on', x === c));
          if (!$('lfName').value.trim()) $('lfName').placeholder = '例如：' + c.getAttribute('data-bank').replace('银行', '') + '房贷';
        };
      });
      document.querySelectorAll('#lfType button').forEach(b => {
        b.onclick = () => {
          form.type = b.getAttribute('data-type');
          document.querySelectorAll('#lfType button').forEach(x => x.classList.toggle('on', x === b));
          $('freeWrap').style.display = form.type === 'free' ? 'block' : 'none';
          const iw = $('ifWrap'); if (iw) iw.style.display = form.type === 'interest_first' ? 'block' : 'none';
          preview();
        };
      });
      bindPrepayRows();
      preview();

      $('loanForm').onsubmit = ev => {
        ev.preventDefault();
        syncPrepays();
        const d = readForm();
        const err = $('lfErr');
        const fail = msg => { err.textContent = msg; err.classList.add('show'); };
        if (!d.name) return fail('给这笔贷款起个名字吧，比如「招行房贷」');
        if (!(d.principal > 0)) return fail('请填写借款总额');
        if (isNaN(d.annualRate) || d.annualRate < 0) return fail('请填写年利率（没有利息就填 0）');
        if (!(d.termMonths >= 1 && d.termMonths <= 600)) return fail('期数请填 1 到 600 之间的整数');
        if (d.type === 'free' && !(d.monthlyPayment > 0)) return fail('自由还款请填写每月计划还款额');
        err.classList.remove('show');
        if (editing) {
          Object.assign(editing, d);
          toast('已保存修改');
        } else {
          d.id = uid();
          state.loans.push(d);
          toast('已添加「' + d.name + '」');
        }
        // 新贷款若起始日在过去，历史账单同样按默认已还补记
        rebuildCache();
        autoMarkPastPaid();
        saveState(); closeSheet(); renderAll();
      };
      const del = $('lfDelete');
      if (del) del.onclick = () => {
        confirmDialog({
          title: '删除这笔贷款？', text: `「${editing.name}」以及它所有已记录的还款都会一起删掉，不能恢复。`, yes: '删除', danger: true,
          onYes: () => {
            state.loans = state.loans.filter(l => l.id !== editing.id);
            delete state.payments[editing.id];
            saveState(); closeSheet(); renderAll(); toast('已删除');
          }
        });
      };
    });
  }

  /* =========================================================
     贷款详情
     ========================================================= */
  function openLoanDetail(loanId) {
    const loan = state.loans.find(l => l.id === loanId);
    if (!loan) return;
    const sched = schedOf(loan);
    const s = loanStats(loan, sched);
    const bk = bankMeta(loan.bank);
    const pct = Math.round(s.pct * 100);
    const totalInterest = sched.reduce((a, p) => a + p.interest, 0);
    const nextTxt = s.done ? '已结清' : (s.next ? fmtDateFull(s.next.p.due) : '—');

    const rows = sched.map(p => {
      const st = billState(loan, p);
      const isNext = s.next && s.next.p === p;
      return `<div class="sched-row ${st === 'paid' ? 'is-paid' : ''} ${isNext ? 'is-next' : ''} ${st === 'overdue' ? 'is-overdue' : ''}" data-ym="${p.ym}" data-key="${esc(recKey(p))}">
        <div class="no">${p.i}期</div>
        <div class="dt">${fmtDate(p.due)} ${p.balloon ? '<span class="bill-flag balloon">还本金</span>' : (p.principal > 0 && loan.type === 'interest_first' ? '<span class="bill-flag prepay">提前还本</span>' : '')}<span class="tag ${st}" style="margin-left:4px">${TAG_TEXT[st]}</span><small>本金 ¥${fmt(p.principal)} · 利息 ¥${fmt(p.interest)}</small></div>
        <div class="am">¥${fmt(p.amount)}<small>余 ¥${fmt(p.balance)}</small></div>
      </div>`;
    }).join('');

    const html = `
      <div class="ld-head">
        ${bankAvatar(loan.bank)}
        <div class="nm"><b>${esc(loan.name)}</b><span>${esc(loan.bank)} · ${TYPES[loan.type]} · 年利率 ${loan.annualRate}% · 共 ${sched.length} 期</span></div>
      </div>
      <div class="ld-grid">
        <div class="ld-cell"><div class="k">剩余本金</div><div class="v blue">¥${fmt(s.remaining)}</div></div>
        <div class="ld-cell"><div class="k">${s.done ? '状态' : '下次还款'}</div><div class="v ${s.done ? 'green' : ''}" style="${s.done ? '' : 'font-size:15px;line-height:1.5;padding-top:2px'}">${s.done ? '已全部还清' : nextTxt}</div></div>
        <div class="ld-cell"><div class="k">累计已还</div><div class="v green">¥${fmt(s.paidTotal)}</div></div>
        <div class="ld-cell"><div class="k">累计已付利息</div><div class="v">¥${fmt(s.interestPaid)}</div></div>
      </div>
      <div class="ld-prog-card">
        <div class="top"><span>已还 ${s.paidCount} / ${s.total} 期</span><span>${pct}%</span></div>
        <div class="bar ${s.done ? 'green' : ''}"><i style="width:${pct}%"></i></div>
        <div class="top" style="margin:10px 0 0"><span>借款总额 ¥${fmt(loan.principal)}</span><span>预计总利息 ¥${fmt(totalInterest)}</span></div>
      </div>
      <div class="sched-wrap">
        <div class="sched-head"><b>还款计划</b><span>点任意一期可记一笔 / 修改</span></div>
        <div class="sched-scroll" id="schedScroll">${rows}</div>
      </div>
      <div class="btn-row" style="margin-top:14px">
        <button class="btn ghost" id="ldEdit">编辑贷款</button>
        <button class="btn" id="ldAddPay" style="flex:1.3">记一笔还款</button>
      </div>`;

    openSheet('贷款详情', html, body => {
      $('ldEdit').onclick = () => { closeSheet(); setTimeout(() => openLoanForm(loanId), 60); };
      $('ldAddPay').onclick = () => {
        const target = s.next ? s.next.p : sched[sched.length - 1];
        closeSheet(); setTimeout(() => openRecordSheet(loanId, recKey(target)), 60);
      };
      body.querySelectorAll('.sched-row').forEach(r => {
        r.onclick = () => { const key = r.getAttribute('data-key'); closeSheet(); setTimeout(() => openRecordSheet(loanId, key), 60); };
      });
      // 滚动到当前期
      const sc = $('schedScroll');
      const cur = sc.querySelector('.is-next') || sc.querySelector('.is-overdue');
      if (cur) sc.scrollTop = Math.max(0, cur.offsetTop - 70);
    });
  }

  /* =========================================================
     设置 / 备份
     ========================================================= */
  function openSettings() {
    const hasData = state.loans.length > 0;
    const lastBk = state.lastBackupAt ? new Date(state.lastBackupAt) : null;
    const bkDays = lastBk ? Math.max(0, Math.floor((Date.now() - state.lastBackupAt) / 86400000)) : null;
    const bkTip = !hasData ? '还没有数据'
      : !lastBk ? '从未备份过 · 建议现在导出一次'
      : bkDays === 0 ? '今天刚备份过' : `上次备份在 ${bkDays} 天前`;
    const html = `
      <div class="data-card">
        <div class="dc-top">
          <span class="dc-ic"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v5c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg></span>
          <div><b>你的数据只存在这台手机里</b><span>不会上传、不注册账号，只有你能看到。</span></div>
        </div>
        <p class="desc">但要注意：<b>删除 App 图标、清理浏览器数据或换手机，数据都会消失</b>。唯一的保险是定期导出备份文件——把它发到微信收藏、邮箱或存进「文件」App，卸载或换机后再导入就能完整恢复。</p>
        <div class="bk-status ${(!lastBk || bkDays > 14) && hasData ? 'warn' : ''}">
          <span>${esc(bkTip)}</span>
        </div>
      </div>
      <div class="set-group">
        <button class="set-row" id="setAutoPaid">
          <span class="ico" style="background:var(--brand-soft);color:var(--brand-deep)"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></span>
          <span class="tx"><b>历史账单自动算已还</b><span>今天以前没记录的，自动记为已还，不用逐期点</span></span>
          <span class="switch ${state.autoPaid !== false ? 'on' : ''}"><i></i></span>
        </button>
        <button class="set-row" id="setMarkPast">
          <span class="ico" style="background:var(--green-soft);color:var(--green-deep)"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg></span>
          <span class="tx"><b>立即补记历史账单</b><span>把今天前所有没记录的账单一次性设为已还</span></span>
        </button>
      </div>
      ${lockSettingsHTML()}
      <div class="set-group">
        <button class="set-row" id="setExport">
          <span class="ico" style="background:var(--brand-soft);color:var(--brand-deep)"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M4 20h16"/></svg></span>
          <span class="tx"><b>导出备份文件</b><span>把全部数据存成一个文件，换手机也不丢</span></span>
        </button>
        <button class="set-row" id="setImport">
          <span class="ico" style="background:var(--green-soft);color:var(--green-deep)"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3M7 8l5-5 5 5M4 20h16"/></svg></span>
          <span class="tx"><b>导入备份文件</b><span>从之前导出的文件恢复数据</span></span>
        </button>
        <input type="file" id="setFile" accept=".json,application/json" style="display:none">
      </div>
      ${hasDemoLoans() ? `<div class="set-group"><button class="set-row" id="setClearDemo">
          <span class="ico" style="background:var(--amber-soft);color:#B45309"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></span>
          <span class="tx"><b>清空示例数据</b><span>删掉演示用的 5 笔示例贷款，自己录的会保留</span></span>
        </button></div>` : ''}
      <div class="set-group"><button class="set-row danger" id="setClearAll">
          <span class="ico" style="background:var(--red-soft);color:#C4272C"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg></span>
          <span class="tx"><b>清空全部数据</b><span>删除所有贷款和还款记录</span></span>
        </button></div>
      <div class="set-note">所有数据只保存在这台手机里，不会上传到任何服务器，也不需要注册登录。换手机或清理浏览器前，记得先「导出备份文件」。</div>
      <div class="set-note" style="text-align:center;padding-top:10px">贷款账本 v1.0 · 在 iPhone Safari 中点「分享 → 添加到主屏幕」即可像 App 一样使用</div>`;

    openSheet('设置', html, () => {
      loadLock(); bindLockSettings();
      const ap = $('setAutoPaid');
      if (ap) ap.onclick = () => {
        state.autoPaid = state.autoPaid === false ? true : false;
        saveState(); closeSheet(); openSettings();
        toast(state.autoPaid ? '已开启：历史账单自动算已还' : '已关闭：历史未记录的账单会显示逾期');
      };
      const mp = $('setMarkPast');
      if (mp) mp.onclick = () => {
        const n = autoMarkPastPaid();
        closeSheet(); renderAll();
        toast(n ? `已补记 ${n} 期历史账单为已还` : '没有需要补记的历史账单');
      };
      $('setExport').onclick = () => {
        state.lastBackupAt = Date.now();
        saveState();
        const data = JSON.stringify({ app: 'loan-ledger', version: 2, exportedAt: new Date().toISOString(), state });
        const blob = new Blob([data], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `贷款账本备份-${isoDate(new Date()).replace(/-/g, '')}.json`;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        toast('备份文件已生成，请存到「文件」App 里');
        closeSheet(); renderHome();
      };
      $('setImport').onclick = () => $('setFile').click();
      $('setFile').onchange = e => {
        const f = e.target.files[0]; if (!f) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const d = JSON.parse(reader.result);
            const st = d.state || d;
            if (!st || !Array.isArray(st.loans)) throw new Error('bad');
            confirmDialog({
              title: '导入备份？', text: `将用备份里的 ${st.loans.length} 笔贷款覆盖当前数据。`, yes: '导入', onYes: () => {
                state = {
                  version: 3, demo: !!st.demo, loans: st.loans, payments: st.payments || {},
                  autoPaid: st.autoPaid !== false, lastBackupAt: st.lastBackupAt || 0, memo: st.memo || ''
                };
                saveState(); closeSheet(); renderAll(); toast('导入成功');
              }
            });
          } catch (err) { toast('文件格式不对，导入失败'); }
        };
        reader.readAsText(f);
        e.target.value = '';
      };
      const cd = $('setClearDemo');
      if (cd) cd.onclick = () => {
        confirmDialog({
          title: '清空示例数据？', text: '会删掉演示用的示例贷款和示例还款记录；如果你已经录入了自己的贷款，它们会保留。', yes: '清空示例', danger: true, onYes: () => {
            clearDemoLoans();
            saveState(); closeSheet(); renderAll();
            const left = state.loans.length;
            toast(left ? `示例已清空，保留了你的 ${left} 笔贷款` : '示例已清空，去添加自己的贷款吧');
            if (!left) switchTab('loans');
          }
        });
      };
      $('setClearAll').onclick = () => {
        confirmDialog({
          title: '清空全部数据？', text: '所有贷款和还款记录都会被删除，且无法恢复。建议先导出备份。', yes: '全部清空', danger: true, onYes: () => {
            state = { version: 3, demo: false, loans: [], payments: {}, autoPaid: true, lastBackupAt: 0, memo: '' };
            saveState(); closeSheet(); renderAll(); toast('已清空');
          }
        });
      };
    });
  }

  /* =========================================================
     演示数据
     ========================================================= */
  function seedDemo() {
    const now = new Date(); const curYM = ymOf(now); const t = today0();
    const defs = [
      { name: '招行房贷', bank: '招商银行', type: 'equal_pi', principal: 860000, annualRate: 3.1, termMonths: 300, firstMonth: addMonthsYM(curYM, -33), payDay: 15 },
      { name: '工行装修贷', bank: '工商银行', type: 'equal_p', principal: 120000, annualRate: 3.45, termMonths: 60, firstMonth: addMonthsYM(curYM, -20), payDay: 8 },
      { name: '建行车贷', bank: '建设银行', type: 'equal_pi', principal: 98000, annualRate: 3.9, termMonths: 60, firstMonth: addMonthsYM(curYM, -14), payDay: 20 },
      { name: '招行先息后本', bank: '招商银行', type: 'interest_first', principal: 180000, annualRate: 3.15, termMonths: 17, firstMonth: '2027-01', payDay: 5, balloonDay: 22, prepays: [{ ym: '2027-05', amount: 20000 }] },
      { name: '平安信用卡分期', bank: '平安银行', type: 'equal_pi', principal: 24000, annualRate: 7.2, termMonths: 24, firstMonth: addMonthsYM(curYM, -3), payDay: 5 }
    ];
    state = { version: 3, demo: true, loans: [], payments: {}, autoPaid: true, lastBackupAt: 0, memo: '' };
    defs.forEach(d => {
      const loan = { ...d, id: uid(), demo: true, createdAt: Date.now() };
      state.loans.push(loan);
      const sched = buildSchedule(loan);
      sched.forEach(p => {
        if (p.due <= t) setRec(loan.id, p, { amount: p.amount, date: isoDate(p.due), note: '' });
      });
    });
  }

  /* =========================================================
     九宫格图案锁
     ========================================================= */
  const POINTS = [
    { x: 60, y: 60 }, { x: 150, y: 60 }, { x: 240, y: 60 },
    { x: 60, y: 150 }, { x: 150, y: 150 }, { x: 240, y: 150 },
    { x: 60, y: 240 }, { x: 150, y: 240 }, { x: 240, y: 240 }
  ];
  function patternEqual(a, b) { return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]); }

  // mode: 'verify' | 'setup'
  // cb(result, enteredPattern) — setup 模式 result 为确认好的图案数组
  function showPatternLock(mode, cb) {
    const root = $('lockRoot');
    let entered = [];
    let first = null;       // setup 第一次的图案
    let drawing = false;
    let errs = 0;

    const title = mode === 'setup' ? (lockCfg.enabled ? '修改解锁图案' : '设置解锁图案') : '解锁贷款账本';
    const subtitle = mode === 'setup' ? '画出图案，至少连接 4 个点' : '画出你的图案，至少 4 个点';

    root.innerHTML = `
      <div class="lock-mask" id="lockMask">
        <div class="lock-panel">
          <div class="lock-logo"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/><circle cx="12" cy="15.5" r="1"/></svg></div>
          <div class="lock-title" id="lockTitle">${title}</div>
          <div class="lock-sub" id="lockSub">${subtitle}</div>
          <div class="lock-grid" id="lockGrid">
            <svg class="lock-svg" id="lockSvg" viewBox="0 0 300 300" width="300" height="300">
              <polyline id="lockLine" points="" fill="none" stroke="#2563eb" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity="0.85"/>
            </svg>
            ${POINTS.map((pt, i) => `<div class="lock-dot" data-i="${i}" style="left:${pt.x}px;top:${pt.y}px"><i></i></div>`).join('')}
          </div>
          <div class="lock-msg" id="lockMsg">&nbsp;</div>
          <div class="lock-actions" id="lockActions"></div>
        </div>
      </div>`;
    const mask = $('lockMask');
    requestAnimationFrame(() => mask.classList.add('show'));

    const dots = () => Array.from(root.querySelectorAll('.lock-dot'));
    const line = $('lockLine');
    const msg = $('lockMsg');
    function setMsg(t, bad) { msg.textContent = t; msg.style.color = bad ? '#c0392b' : 'var(--ink2)'; }

    function ptFromEvent(e) {
      const grid = $('lockGrid'); const r = grid.getBoundingClientRect();
      // grid 内部 SVG 是 300x300，按实际渲染尺寸缩放
      const scale = r.width / 300;
      let cx = (e.touches ? e.touches[0].clientX : e.clientX) - r.left;
      let cy = (e.touches ? e.touches[0].clientY : e.clientY) - r.top;
      return { x: cx / scale, y: cy / scale };
    }
    function hitPoint(pos) {
      for (let i = 0; i < POINTS.length; i++) {
        const dx = pos.x - POINTS[i].x, dy = pos.y - POINTS[i].y;
        if (dx * dx + dy * dy <= 34 * 34) return i;
      }
      return -1;
    }
    // 九宫格常见规则：两点之间若跳过中间点，中间点自动加入
    function addWithMidpoint(idx) {
      if (entered.indexOf(idx) >= 0) return;
      const last = entered[entered.length - 1];
      if (last != null) {
        const pairs = [[0,4,8],[2,4,6],[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8]];
        for (const [a, m, b] of pairs) {
          if ((last === a && idx === b) || (last === b && idx === a)) {
            if (entered.indexOf(m) < 0) { entered.push(m); dots()[m].classList.add('on'); }
            break;
          }
        }
      }
      entered.push(idx);
      dots()[idx].classList.add('on');
    }
    function redrawLine(pos) {
      const pts = entered.map(i => `${POINTS[i].x},${POINTS[i].y}`);
      if (pos) pts.push(`${pos.x},${pos.y}`);
      line.setAttribute('points', pts.join(' '));
    }
    function resetDots() { dots().forEach(d => d.classList.remove('on', 'err')); entered = []; line.setAttribute('points', ''); }

    function finish() {
      drawing = false;
      if (entered.length < 4) { setMsg('至少连接 4 个点，再画一次', true); setTimeout(resetDots, 500); return; }

      if (mode === 'setup') {
        if (!first) {
          first = entered.slice();
          setMsg('很好，再画一次同样的图案确认');
          setTimeout(resetDots, 350);
        } else {
          if (patternEqual(first, entered)) {
            const result = entered.slice();
            setMsg('设置成功');
            dots().forEach(d => d.classList.add('done'));
            setTimeout(() => { cleanup(); cb(true, result); }, 550);
          } else {
            setMsg('两次不一样，重新设置', true);
            first = null;
            setTimeout(resetDots, 600);
          }
        }
      } else {
        if (patternEqual(lockCfg.pattern, entered)) {
          setMsg('解锁成功');
          dots().forEach(d => d.classList.add('done'));
          setTimeout(() => { cleanup(); cb(true); }, 450);
        } else {
          errs++;
          dots().forEach(d => d.classList.add('err'));
          setMsg(`图案不对，再试一次（${errs}/5）`, true);
          if (errs >= 5) showForgot();
          else setTimeout(() => { resetDots(); dots().forEach(d => d.classList.remove('err')); }, 600);
        }
      }
    }

    function onStart(e) {
      e.preventDefault(); drawing = true; resetDots();
      const idx = hitPoint(ptFromEvent(e));
      if (idx >= 0) { addWithMidpoint(idx); redrawLine(); }
    }
    function onMove(e) {
      if (!drawing) return;
      e.preventDefault();
      const pos = ptFromEvent(e);
      const idx = hitPoint(pos);
      if (idx >= 0 && entered.indexOf(idx) < 0) { addWithMidpoint(idx); }
      redrawLine(pos);
    }
    function onEnd(e) { if (!drawing) return; e.preventDefault(); redrawLine(); finish(); }

    const grid = $('lockGrid');
    grid.addEventListener('mousedown', onStart);
    grid.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onEnd);
    grid.addEventListener('touchstart', onStart, { passive: false });
    grid.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onEnd, { passive: false });

    function showForgot() {
      $('lockActions').innerHTML = `<button class="lock-link" id="lockForgot">忘记图案？用备用码解锁</button>`;
      $('lockForgot').onclick = askBackup;
    }
    function askBackup() {
      // 在锁面板内直接渲染，避免被锁遮罩盖住
      const panel = root.querySelector('.lock-panel');
      panel.innerHTML = `
        <div class="lock-logo"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v5c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg></div>
        <div class="lock-title">备用码解锁</div>
        <div class="lock-sub">输入设置图案时记下的 4 位备用数字</div>
        <input class="input" id="backupInput" type="number" inputmode="numeric" maxlength="4" placeholder="4 位备用码" style="text-align:center;font-size:22px;letter-spacing:8px;margin-top:24px">
        <button class="btn" id="backupOk" style="margin-top:16px">解锁</button>
        <button class="lock-link" id="backupCancel" style="margin-top:14px">返回画图案</button>`;
      setTimeout(() => { const bi = $('backupInput'); if (bi) bi.focus(); }, 120);
      $('backupOk').onclick = () => {
        if ($('backupInput').value.trim() === lockCfg.backupCode && lockCfg.backupCode) {
          cleanup(); cb('backup');
        } else { toast('备用码不对'); }
      };
      $('backupCancel').onclick = () => {
        // 重新渲染整个锁界面
        cleanup(); showPatternLock(mode, cb);
      };
    }
    function cleanup() {
      window.removeEventListener('mouseup', onEnd);
      window.removeEventListener('touchend', onEnd);
      root.innerHTML = '';
    }
  }

  // 进入 App 时的解锁门禁
  function gateApp() {
    loadLock();
    if (!lockCfg.enabled || !Array.isArray(lockCfg.pattern) || !lockCfg.backupCode) return; // 未设置锁，直接进
    showPatternLock('verify', ok => { if (ok === 'backup') { // 备用码解锁后要求重设图案
        showPatternLock('setup', (ok2, pat) => { if (ok2) { lockCfg.pattern = pat; saveLock(); toast('图案已重置'); } });
      } });
  }

  function lockSettingsHTML() {
    return `
      <div class="set-group">
        <button class="set-row" id="setLockToggle">
          <span class="ico" style="background:var(--blue-soft,#E6F1FB);color:#185FA5"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg></span>
          <span class="tx"><b>打开图案锁</b><span>进入 App 要先画图案，防别人随手翻</span></span>
          <span class="switch ${lockCfg.enabled ? 'on' : ''}"><i></i></span>
        </button>
        ${lockCfg.enabled ? `<button class="set-row" id="setLockChange">
          <span class="ico" style="background:var(--amber-soft);color:#B45309"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></span>
          <span class="tx"><b>修改解锁图案</b><span>重新画一个图案和备用码</span></span>
        </button>` : ''}
      </div>`;
  }

  function bindLockSettings() {
    const t = $('setLockToggle');
    if (t) t.onclick = () => {
      if (lockCfg.enabled) {
        showPatternLock('verify', ok => {
          if (ok === 'backup' || ok === true) { lockCfg.enabled = false; lockCfg.pattern = null; lockCfg.backupCode = ''; saveLock(); closeSheet(); renderAll(); toast('图案锁已关闭'); }
        });
      } else {
        closeSheet();
        setTimeout(() => setupLockFlow(), 200);
      }
    };
    const c = $('setLockChange');
    if (c) c.onclick = () => {
      showPatternLock('verify', ok => {
        if (ok === 'backup' || ok === true) setTimeout(() => setupLockFlow(true), 150);
      });
    };
  }

  // 完整设置流程：画图案 → 设备用码 → 存
  function setupLockFlow(isChange) {
    showPatternLock('setup', (ok, pat) => {
      if (!ok) return;
      openSheet('设置备用码', `
        <div class="memo-edit-tip">记一个 4 位数字，万一忘了图案可以用它解锁。别用太简单的，比如 1234。</div>
        <input class="input" id="setupBackup" type="number" inputmode="numeric" placeholder="4 位数字" style="text-align:center;font-size:22px;letter-spacing:8px">
        <input class="input" id="setupBackup2" type="number" inputmode="numeric" placeholder="再输一次" style="text-align:center;font-size:22px;letter-spacing:8px;margin-top:10px">
        <button class="btn" id="setupBackupOk" style="margin-top:14px">完成设置</button>`, () => {
        setTimeout(() => $('setupBackup').focus(), 120);
        $('setupBackupOk').onclick = () => {
          const a = $('setupBackup').value.trim(), b = $('setupBackup2').value.trim();
          if (!/^\d{4}$/.test(a)) { toast('请输入 4 位数字'); return; }
          if (a !== b) { toast('两次备用码不一样'); return; }
          lockCfg.enabled = true; lockCfg.pattern = pat; lockCfg.backupCode = a; saveLock();
          closeSheet(); renderAll(); toast(isChange ? '图案和备用码已更新' : '图案锁已开启，下次进入要画图案');
        };
      });
    });
  }

  /* =========================================================
     导航 & 事件
     ========================================================= */
  function switchTab(tab) {
    document.querySelectorAll('.page').forEach(p => p.classList.toggle('active', p.id === 'page-' + tab));
    document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.getAttribute('data-tab') === tab));
    window.scrollTo({ top: 0 });
  }

  function bindEvents() {
    $('tabbar').addEventListener('click', e => {
      const b = e.target.closest('.tab'); if (!b) return;
      switchTab(b.getAttribute('data-tab'));
    });
    document.addEventListener('click', e => {
      const go = e.target.closest('[data-goto]');
      if (go) switchTab(go.getAttribute('data-goto'));
      const st = e.target.closest('[data-stat]');
      if (st) openStatDetail(st.getAttribute('data-stat'));
    });
    $('btnSettings').onclick = openSettings;
    // 头像：点圆形头像选照片，压缩到 256px 存本地
    if ($('btnAvatar')) $('btnAvatar').onclick = () => { const f = $('avatarInput'); if (f) f.click(); };
    if ($('avatarInput')) $('avatarInput').onchange = e => {
      const file = e.target.files && e.target.files[0]; if (!file) return;
      const reader = new FileReader();
      reader.onload = ev => {
        const img = new Image();
        img.onload = () => {
          try {
            const S = 256;
            const c = document.createElement('canvas'); c.width = S; c.height = S;
            const ctx = c.getContext('2d');
            const side = Math.min(img.width, img.height);
            const sx = (img.width - side) / 2, sy = (img.height - side) / 2;
            ctx.drawImage(img, sx, sy, side, side, 0, 0, S, S);
            const data = c.toDataURL('image/jpeg', 0.82);
            localStorage.setItem(AVATAR_KEY, data);
            renderAvatar();
            toast('头像已更新');
          } catch (err) { toast('这张图片处理失败，换一张试试'); }
        };
        img.onerror = () => toast('这张图片打不开，换一张试试');
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
      e.target.value = '';
    };
    // 点问候语改昵称
    if ($('heroGreet')) $('heroGreet').onclick = () => {
      const cur = (() => { try { return localStorage.getItem(NICK_KEY) || ''; } catch (e) { return ''; } })();
      openSheet('设置称呼', `<div class="field"><label>怎么称呼你</label><input class="input" id="nickInput" maxlength="12" placeholder="留空则不显示称呼" value="${esc(cur)}"></div>
        <div class="memo-edit-tip" style="margin-top:8px">设置后会把问候语改成「下午好，你的称呼」。留空则不显示称呼。</div>
        <button class="btn" type="button" id="nickSave" style="margin-top:14px">保存</button>`,
        () => {
          const save = () => {
            const v = $('nickInput').value.trim();
            try { if (v) localStorage.setItem(NICK_KEY, v); else localStorage.removeItem(NICK_KEY); } catch (e) {}
            closeSheet(); renderHome(); toast('称呼已更新');
          };
          if ($('nickSave')) $('nickSave').onclick = save;
          if ($('nickInput')) $('nickInput').onkeydown = e => { if (e.key === 'Enter') save(); };
        });
    };
    // 天气胶囊：点一下联网刷新，失败自动隐藏
    if ($('heroWeather')) {
      $('heroWeather').onclick = () => loadWeather(true);
      loadWeather(false);
    }
    if ($('btnMemoEdit')) $('btnMemoEdit').onclick = openMemo;
    if ($('memoCard')) $('memoCard').addEventListener('click', e => { if (!e.target.closest('#btnMemoEdit')) openMemo(); });
    if ($('btnBackupNow')) $('btnBackupNow').onclick = () => { try { localStorage.setItem('loanLedger.backupDismiss', isoDate(today0())); } catch (e) {} openSettings(); };
    $('btnAddLoan').onclick = () => openLoanForm(null);
    $('btnClearDemo').onclick = () => {
      confirmDialog({
        title: '清空示例数据？', text: '会删掉演示用的示例贷款和示例还款记录；如果你已经录入了自己的贷款，它们会保留。', yes: '清空示例', danger: true, onYes: () => {
          clearDemoLoans();
          saveState(); renderAll();
          const left = state.loans.length;
          toast(left ? `示例已清空，保留了你的 ${left} 笔贷款` : '示例已清空，去「贷款」页添加自己的贷款吧');
          if (!left) switchTab('loans');
        }
      });
    };

    // 账单点击 → 记一笔（首页 + 账单页共用）
    document.addEventListener('click', e => {
      const row = e.target.closest('.bill'); if (!row) return;
      openRecordSheet(row.getAttribute('data-loan'), row.getAttribute('data-key') || row.getAttribute('data-ym'));
    });
    // 银行分组头点击 → 折叠/展开（首页账单 + 贷款页共用，全 App 折叠状态统一）
    document.addEventListener('click', e => {
      const head = e.target.closest('.bank-group-head');
      if (!head) return;
      const bank = head.getAttribute('data-group-bank');
      const grp = head.closest('.bank-group');
      const nowCollapsed = !grp.classList.contains('collapsed');
      grp.classList.toggle('collapsed', nowCollapsed);
      foldCfg[bank] = nowCollapsed;
      saveFold();
      // 同步其它页面同一银行的分组显示状态
      document.querySelectorAll('.bank-group[data-bank="' + (window.CSS && CSS.escape ? CSS.escape(bank) : bank) + '"]').forEach(g => g.classList.toggle('collapsed', nowCollapsed));
    });
    // 贷款卡片点击 → 详情
    $('loansList').addEventListener('click', e => {
      const card = e.target.closest('.loan-card'); if (!card) return;
      openLoanDetail(card.getAttribute('data-loan'));
    });

    // 账单页月份切换
    $('btnPrevMonth').onclick = () => { billsYM = addMonthsYM(billsYM, -1); renderBills(); };
    $('btnNextMonth').onclick = () => { billsYM = addMonthsYM(billsYM, 1); renderBills(); };
    $('btnBackCur').onclick = () => { billsYM = ymOf(new Date()); renderBills(); };

    // 统计页年份切换
    $('btnPrevYear').onclick = () => { statsYear--; statSelMonth = null; renderStats(); };
    $('btnNextYear').onclick = () => { if (statsYear < new Date().getFullYear()) { statsYear++; statSelMonth = null; renderStats(); } };
  }

  /* =========================================================
     启动
     ========================================================= */
  function init() {
    if (!loadState()) seedDemo();
    loadFold();
    rebuildCache();
    autoMarkPastPaid(); // 启动即把今天前的历史账单补记为已还，不用逐期点
    saveState();
    bindEvents();
    renderHome();
    renderBills();
    renderLoans();
    renderStats();
    gateApp(); // 若开启图案锁，进入前先解锁

    // 添加到主屏幕提示（仅浏览器里打开时显示）
    const tip = $('installTip');
    const standalone = window.navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    let tipClosed = false; try { tipClosed = !!localStorage.getItem('loanLedger.tipClosed'); } catch (e) {}
    if (tip && !standalone && !tipClosed) tip.style.display = 'flex';
    if ($('tipClose')) $('tipClose').onclick = () => { tip.style.display = 'none'; try { localStorage.setItem('loanLedger.tipClosed', '1'); } catch (e) {} };

    // 申请持久化存储：iOS 主屏 App 会被授予，可避免系统在存储紧张时清理账本数据
    try {
      if (navigator.storage && navigator.storage.persist) {
        const standalone = window.navigator.standalone === true ||
          (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
        if (standalone) navigator.storage.persisted().then(ok => { if (!ok) navigator.storage.persist(); }).catch(() => {});
      }
    } catch (e) {}

    // PWA service worker（单文件离线版没有 sw.js，跳过；线上版通过 __SW_URL__ 指定）
    const swUrl = window.__SW_URL__ || 'sw.js';
    if (!window.__SINGLE_FILE__ && 'serviceWorker' in navigator && (window.__SW_URL__ || location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register(swUrl).then(reg => {
          // 有新版本 Service Worker 接管时，自动刷新一次页面，确保看到最新版（同一会话只刷一次，避免死循环）
          let done = false;
          navigator.serviceWorker.addEventListener('controllerchange', () => {
            if (done) return;
            let reloaded = false;
            try { reloaded = sessionStorage.getItem('llAutoReload') === '1'; sessionStorage.setItem('llAutoReload', '1'); } catch (e) {}
            done = true;
            if (!reloaded) location.reload();
          });
          if (reg.waiting) reg.waiting.postMessage('skipWaiting');
        }).catch(() => {});
      });
    }
    // 跨天回到前台时刷新
    document.addEventListener('visibilitychange', () => { if (!document.hidden && !sheetOpen) renderAll(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
