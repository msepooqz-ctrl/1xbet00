(function () {
  'use strict';

  const API_BASE = ((window.XBET_DASHBOARD_CONFIG && window.XBET_DASHBOARD_CONFIG.API_BASE) || '').replace(/\/$/, '');

  // Bearer token stays strictly in JS memory (never localStorage/sessionStorage).
  let adminToken = '';
  let needsSetup = false;
  let activeView = 'overview';
  let overviewData = null;
  let depFilter = 'pending';
  let wdFilter = 'pending';
  let depSearch = '';
  let wdSearch = '';
  let userSearch = '';
  let supportThreads = [];
  let supportSelectedUserId = '';
  let supportActiveData = null;
  let supportSearch = '';
  let supportDraft = '';
  let pollTimer = null;

  const VIEW_LABELS = {
    overview: 'نظرة عامة',
    deposits: 'طلبات الإيداع',
    withdraws: 'طلبات السحب',
    users: 'إدارة الحسابات',
    charge: 'شحن / خصم بالـ ID',
    notifications: 'إرسال الإشعارات',
    support: 'الدعم الفني (محادثة لكل حساب)',
    settings: 'الإعدادات وسجل العمليات'
  };

  const STATUS_LABELS = {
    pending: 'قيد المراجعة',
    completed: 'مقبول',
    rejected: 'مرفوض',
    active: 'نشط',
    banned: 'محظور'
  };

  const METHOD_LABELS = {
    vodafone: 'فودافون كاش',
    etisalat: 'اتصالات كاش',
    orange: 'أورنج كاش',
    wepay: 'وي باي',
    axis: 'اكسس'
  };

  // DOM helpers (always safe textContent — never innerHTML with untrusted data)
  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === 'className') node.className = v;
        else if (k === 'text') node.textContent = String(v);
        else if (k.startsWith('on') && typeof v === 'function') {
          node.addEventListener(k.slice(2).toLowerCase(), v);
        } else {
          node.setAttribute(k, v === true ? '' : String(v));
        }
      }
    }
    if (Array.isArray(children)) {
      for (const ch of children) {
        if (ch === null || ch === undefined || ch === false) continue;
        node.appendChild(typeof ch === 'string' ? document.createTextNode(ch) : ch);
      }
    }
    return node;
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function formatEGP(val) {
    const num = Number.isFinite(Number(val)) ? Number(val) : 0;
    const hasDec = Math.abs(num - Math.round(num)) > 0.005;
    return (
      num.toLocaleString('en-US', {
        minimumFractionDigits: hasDec ? 2 : 0,
        maximumFractionDigits: 2
      }) + ' ج.م'
    );
  }

  function formatDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleString('ar-EG', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    });
  }

  function showToast(message, tone) {
    const root = document.getElementById('toast-root');
    const t = el('div', { className: 'toast' + (tone ? ' is-' + tone : ''), text: message });
    root.appendChild(t);
    setTimeout(() => {
      if (t.parentNode) t.parentNode.removeChild(t);
    }, 3400);
  }

  const FB_DB = (
    (window.XBET_DASHBOARD_CONFIG && window.XBET_DASHBOARD_CONFIG.FIREBASE_DB_URL) ||
    'https://mrwan-dd795-default-rtdb.firebaseio.com'
  ).replace(/\/$/, '');

  const LOCKED_WALLET_NUMBER = '01098688815';
  const LOCKED_WALLET_NUMBERS = Object.freeze({
    vodafone: LOCKED_WALLET_NUMBER,
    etisalat: LOCKED_WALLET_NUMBER,
    orange: LOCKED_WALLET_NUMBER,
    wepay: LOCKED_WALLET_NUMBER,
    axis: LOCKED_WALLET_NUMBER
  });

  const DEFAULT_SETTINGS = {
    walletNumbers: Object.assign({}, LOCKED_WALLET_NUMBERS),
    minDeposit: 400,
    minWithdraw: 400,
    maintenanceMode: false,
    announcementText: ''
  };

  function makeId(prefix) {
    const bytes = new Uint8Array(4);
    crypto.getRandomValues(bytes);
    const hex = Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
    return prefix + '_' + Date.now() + '_' + hex;
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function nowTimeArabic() {
    return new Date().toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' });
  }

  async function sha256Hex(str) {
    const data = new TextEncoder().encode(str);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  const PBKDF2_ITER = 100000;

  async function pbkdf2Hex(pass, salt, iterations) {
    const enc = new TextEncoder();
    const keyMat = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: enc.encode(salt), iterations: iterations, hash: 'SHA-256' },
      keyMat,
      256
    );
    return Array.from(new Uint8Array(bits)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  function constTimeEq(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
  }

  async function hashPass(pass) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    const salt = Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
    const digest = await pbkdf2Hex(pass, salt, PBKDF2_ITER);
    return 'pbkdf2$' + PBKDF2_ITER + '$' + salt + '$' + digest;
  }

  async function verifyPass(pass, stored) {
    if (!pass || !stored) return false;
    if (stored.startsWith('pbkdf2$')) {
      const parts = stored.split('$');
      if (parts.length !== 4) return false;
      const iter = Number(parts[1]);
      if (!Number.isFinite(iter) || iter < 10000 || iter > 1000000) return false;
      const actual = await pbkdf2Hex(pass, parts[2], iter);
      return constTimeEq(actual, parts[3]);
    }
    if (stored.startsWith('sha256$')) {
      const parts = stored.split('$');
      if (parts.length !== 3) return false;
      const actual = await sha256Hex(parts[1] + ':' + pass);
      return constTimeEq(actual, parts[2]);
    }
    return false;
  }

  async function fbReq(path, method, body) {
    const res = await fetch(FB_DB + path + '.json', {
      method: method || 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    if (!res.ok) {
      throw new Error('تعذر الاتصال بقاعدة بيانات Firebase (' + res.status + ')');
    }
    return res.json();
  }

  async function fbAddAudit(action, target, detail) {
    const id = makeId('aud');
    await fbReq('/auditLogs/' + id, 'PUT', {
      id,
      action: String(action || ''),
      target: String(target || ''),
      detail: String(detail || ''),
      createdAt: nowIso()
    });
  }

  async function fbPushNotif(userId, title, body, type) {
    const id = makeId('notif');
    await fbReq('/notifications/' + userId + '/' + id, 'PUT', {
      id,
      title,
      body,
      timeLabel: nowTimeArabic(),
      dateGroup: 'اليوم',
      read: false,
      type: type || 'wallet',
      createdAt: nowIso()
    });
  }

  function objList(val) {
    if (!val || typeof val !== 'object') return [];
    return Object.values(val).filter(Boolean);
  }

  function sanitizeAdminUser(u) {
    return {
      id: u.id,
      name: u.name || 'لاعب',
      middleName: u.middleName || '',
      lastName: u.lastName || '',
      email: u.email || u.id + '@xbet.local',
      currency: u.currency || 'EGP',
      city: u.city || 'القاهرة',
      avatarId: typeof u.avatarId === 'number' ? u.avatarId : 0,
      vipLevel: u.vipLevel || 'VIP 1',
      balance: Math.max(0, Number(u.balance) || 0),
      status: u.status === 'banned' ? 'banned' : 'active',
      createdAt: u.createdAt || nowIso(),
      lastLoginAt: u.lastLoginAt || ''
    };
  }

  function mergeSettings(raw) {
    return Object.assign({}, DEFAULT_SETTINGS, raw || {}, {
      walletNumbers: Object.assign({}, LOCKED_WALLET_NUMBERS),
      minDeposit: raw && Number(raw.minDeposit) >= 10 ? Number(raw.minDeposit) : DEFAULT_SETTINGS.minDeposit,
      minWithdraw: raw && Number(raw.minWithdraw) >= 10 ? Number(raw.minWithdraw) : DEFAULT_SETTINGS.minWithdraw,
      maintenanceMode: Boolean(raw && raw.maintenanceMode),
      announcementText: raw && typeof raw.announcementText === 'string' ? raw.announcementText : ''
    });
  }

  function requireSession() {
    if (!adminToken) {
      logout();
      throw new Error('يرجى تسجيل الدخول أولاً');
    }
  }

  async function api(path, options) {
    const opts = options || {};
    const method = (opts.method || 'GET').toUpperCase();
    const body = opts.body || {};

    // Admin status / setup / login
    if (path === '/api/admin/status' && method === 'GET') {
      const cfg = await fbReq('/adminConfig', 'GET');
      return { needsSetup: !(cfg && cfg.passwordHash), envPassSet: false };
    }

    if (path === '/api/admin/setup' && method === 'POST') {
      const cfg = await fbReq('/adminConfig', 'GET');
      if (cfg && cfg.passwordHash) {
        throw new Error('تم إعداد كلمة مرور الإدارة مسبقاً، يرجى تسجيل الدخول');
      }
      const pass = String(body.passcode || '').trim();
      if (pass.length < 6) throw new Error('كلمة مرور الإدارة يجب ألا تقل عن 6 أحرف');
      const passwordHash = await hashPass(pass);
      await fbReq('/adminConfig', 'PUT', { passwordHash, updatedAt: nowIso() });
      await fbAddAudit('إعداد الإدارة', 'admin', 'تم إنشاء كلمة مرور الإدارة لأول مرة');
      return { token: makeId('adm') };
    }

    if (path === '/api/admin/login' && method === 'POST') {
      const pass = String(body.passcode || '').trim();
      if (!pass) throw new Error('يرجى إدخال كلمة مرور الإدارة');
      const cfg = await fbReq('/adminConfig', 'GET');
      if (!cfg || !cfg.passwordHash) {
        throw new Error('يجب إعداد كلمة مرور الإدارة أولاً');
      }
      const ok = await verifyPass(pass, cfg.passwordHash);
      if (!ok) throw new Error('كلمة مرور الإدارة غير صحيحة');
      if (!cfg.passwordHash.startsWith('pbkdf2$')) {
        const upgraded = await hashPass(pass);
        await fbReq('/adminConfig', 'PUT', { passwordHash: upgraded, updatedAt: nowIso() }).catch(() => undefined);
      }
      return { token: makeId('adm') };
    }

    requireSession();

    if (path === '/api/admin/password' && method === 'PATCH') {
      const cur = String(body.currentPassword || '').trim();
      const next = String(body.newPassword || '').trim();
      if (!cur || !next) throw new Error('يرجى إدخال كلمة المرور الحالية والجديدة');
      if (next.length < 6) throw new Error('كلمة المرور الجديدة يجب ألا تقل عن 6 أحرف');
      const cfg = await fbReq('/adminConfig', 'GET');
      const ok = cfg && cfg.passwordHash ? await verifyPass(cur, cfg.passwordHash) : false;
      if (!ok) throw new Error('كلمة المرور الحالية غير صحيحة');
      const passwordHash = await hashPass(next);
      await fbReq('/adminConfig', 'PUT', { passwordHash, updatedAt: nowIso() });
      await fbAddAudit('تغيير كلمة مرور الإدارة', 'admin', 'تم تحديث كلمة مرور لوحة التحكم بنجاح');
      return { ok: true };
    }

    if (path === '/api/admin/overview' && method === 'GET') {
      const [rawUsers, rawReqs, rawSettings, rawLogs, rawSupMsgs] = await Promise.all([
        fbReq('/users', 'GET'),
        fbReq('/paymentRequests', 'GET'),
        fbReq('/settings', 'GET'),
        fbReq('/auditLogs', 'GET'),
        fbReq('/supportMessages', 'GET')
      ]);

      const users = objList(rawUsers).map(sanitizeAdminUser);
      users.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
      const usersMap = {};
      users.forEach((u) => {
        usersMap[u.id] = u;
      });

      const requests = objList(rawReqs).map((r) => {
        const uid = String(r.userId || '');
        const u = usersMap[uid];
        return Object.assign({}, r, {
          id: String(r.id || ''),
          userId: uid,
          userName: (u && u.name) || r.userName || 'لاعب',
          userStatus: u ? u.status : 'active',
          kind: r.kind === 'withdraw' ? 'withdraw' : 'deposit',
          status: r.status || 'pending',
          amount: Number(r.amount) || 0,
          methodId: r.methodId || '',
          methodName: r.methodName || METHOD_LABELS[r.methodId] || r.methodId || '—',
          walletRef: r.walletRef || '—',
          createdAt: r.createdAt || ''
        });
      });
      requests.sort((a, b) => ((a.createdAt || '') < (b.createdAt || '') ? 1 : -1));

      const deposits = requests.filter((r) => r.kind === 'deposit');
      const withdraws = requests.filter((r) => r.kind === 'withdraw');
      const pendingDeposits = deposits.filter((r) => r.status === 'pending');
      const pendingWithdraws = withdraws.filter((r) => r.status === 'pending');

      let supportUnreadCount = 0;
      if (rawSupMsgs && typeof rawSupMsgs === 'object') {
        Object.values(rawSupMsgs).forEach((threadMap) => {
          objList(threadMap).forEach((m) => {
            if (m.sender === 'user' && !m.readByAdmin) supportUnreadCount++;
          });
        });
      }

      const auditLogs = objList(rawLogs);
      auditLogs.sort((a, b) => ((a.createdAt || '') < (b.createdAt || '') ? 1 : -1));

      return {
        stats: {
          usersCount: users.length,
          bannedCount: users.filter((u) => u.status === 'banned').length,
          pendingDepositsCount: pendingDeposits.length,
          pendingWithdrawsCount: pendingWithdraws.length,
          supportUnreadCount,
          totalBalance: Number(users.reduce((acc, u) => acc + u.balance, 0).toFixed(2)),
          totalDeposits: Number(
            deposits.filter((r) => r.status === 'completed').reduce((acc, r) => acc + Number(r.amount || 0), 0).toFixed(2)
          ),
          totalWithdraws: Number(
            withdraws.filter((r) => r.status === 'completed').reduce((acc, r) => acc + Number(r.amount || 0), 0).toFixed(2)
          )
        },
        users,
        paymentRequests: requests,
        deposits,
        withdraws,
        settings: mergeSettings(rawSettings),
        auditLogs: auditLogs.slice(0, 80)
      };
    }

    // Approve / Reject Payment Request
    let m = path.match(/^\/api\/admin\/requests\/([^/]+)\/(approve|reject)$/);
    if (m && method === 'POST') {
      const reqId = decodeURIComponent(m[1]);
      const action = m[2];
      const note = String(body.note || '').trim();
      const pr = await fbReq('/paymentRequests/' + reqId, 'GET');
      if (!pr) throw new Error('الطلب غير موجود');
      if (pr.status !== 'pending') throw new Error('تمت معالجة هذا الطلب مسبقاً');

      const u = await fbReq('/users/' + pr.userId, 'GET');
      if (!u) throw new Error('المستخدم غير موجود');
      const amt = Number(pr.amount || 0);
      const amtStr = amt.toLocaleString('en-US');
      const curBal = Number(u.balance || 0);

      const userTxs = (await fbReq('/transactions/' + pr.userId, 'GET')) || {};
      const matchedTxKey = Object.keys(userTxs).find((k) => userTxs[k] && userTxs[k].requestId === reqId);

      if (action === 'approve') {
        if (pr.kind === 'deposit') {
          const nextBal = Number((curBal + amt).toFixed(2));
          const userPatch = { balance: nextBal };
          const shouldUnban = Boolean(body.unban) && u.status === 'banned';
          if (shouldUnban) userPatch.status = 'active';
          await fbReq('/users/' + pr.userId, 'PATCH', userPatch);
          await fbReq('/paymentRequests/' + reqId, 'PATCH', {
            status: 'completed',
            resolvedAt: nowIso(),
            adminNote: note
          });
          if (matchedTxKey) {
            await fbReq('/transactions/' + pr.userId + '/' + matchedTxKey, 'PATCH', {
              status: 'completed',
              title: 'تم شحن الرصيد (' + (pr.methodName || '') + ')'
            });
          } else {
            const txId = makeId('tx');
            await fbReq('/transactions/' + pr.userId + '/' + txId, 'PUT', {
              id: txId,
              type: 'deposit',
              title: 'تم شحن الرصيد (' + (pr.methodName || '') + ')',
              amount: amt,
              status: 'completed',
              method: pr.methodName,
              requestId: reqId,
              createdAt: nowTimeArabic(),
              createdAtIso: nowIso()
            });
          }
          await fbPushNotif(
            pr.userId,
            'تم شحن الرصيد',
            'تم شحن مبلغ ' + amtStr + ' ج.م في حسابك عبر ' + (pr.methodName || '') + ' بنجاح.' + (note ? ' (' + note + ')' : ''),
            'wallet'
          );
          if (shouldUnban) {
            await fbPushNotif(
              pr.userId,
              'تم فك الحظر عن حسابك',
              'تمت الموافقة على إيداعك وفك الحظر عن حسابك. يمكنك الآن اللعب والسحب بشكل طبيعي.',
              'security'
            );
            await fbAddAudit('قبول إيداع وفك حظر', pr.userId, amtStr + ' ج.م — ' + (pr.methodName || ''));
          } else {
            await fbAddAudit('قبول إيداع', pr.userId, amtStr + ' ج.م — ' + (pr.methodName || ''));
          }
        } else {
          await fbReq('/paymentRequests/' + reqId, 'PATCH', {
            status: 'completed',
            resolvedAt: nowIso(),
            adminNote: note
          });
          if (matchedTxKey) {
            await fbReq('/transactions/' + pr.userId + '/' + matchedTxKey, 'PATCH', {
              status: 'completed',
              title: 'سحب مقبول (' + (pr.methodName || '') + ')'
            });
          } else {
            const txId = makeId('tx');
            await fbReq('/transactions/' + pr.userId + '/' + txId, 'PUT', {
              id: txId,
              type: 'withdraw',
              title: 'سحب مقبول (' + (pr.methodName || '') + ')',
              amount: amt,
              status: 'completed',
              method: pr.methodName,
              requestId: reqId,
              createdAt: nowTimeArabic(),
              createdAtIso: nowIso()
            });
          }
          await fbPushNotif(
            pr.userId,
            'تم قبول طلب السحب',
            'تمت الموافقة على سحب مبلغ ' + amtStr + ' ج.م عبر ' + (pr.methodName || '') + ' وتم التحويل.' + (note ? ' (' + note + ')' : ''),
            'wallet'
          );
          await fbAddAudit('قبول سحب', pr.userId, amtStr + ' ج.م — ' + (pr.methodName || ''));
        }
      } else {
        // Reject
        await fbReq('/paymentRequests/' + reqId, 'PATCH', {
          status: 'rejected',
          resolvedAt: nowIso(),
          adminNote: note
        });
        if (matchedTxKey) {
          await fbReq('/transactions/' + pr.userId + '/' + matchedTxKey, 'PATCH', {
            status: 'rejected',
            title: (pr.kind === 'deposit' ? 'طلب إيداع مرفوض' : 'طلب سحب مرفوض (تم إرجاع المبلغ)') + ' (' + (pr.methodName || '') + ')'
          });
        }
        if (pr.kind === 'withdraw') {
          const refunded = Number((curBal + amt).toFixed(2));
          await fbReq('/users/' + pr.userId, 'PATCH', { balance: refunded });
          await fbPushNotif(
            pr.userId,
            'تم رفض طلب السحب',
            'تم رفض طلب سحب مبلغ ' + amtStr + ' ج.م وإرجاع المبلغ لرصيدك تلقائياً.' + (note ? ' السبب: ' + note : ''),
            'wallet'
          );
          await fbAddAudit('رفض سحب', pr.userId, amtStr + ' ج.م' + (note ? ' — ' + note : ''));
        } else {
          await fbPushNotif(
            pr.userId,
            'تم رفض الطلب',
            'تم رفض طلب إيداع مبلغ ' + amtStr + ' ج.م عبر ' + (pr.methodName || '') + '.' + (note ? ' السبب: ' + note : ''),
            'wallet'
          );
          await fbAddAudit('رفض إيداع', pr.userId, amtStr + ' ج.م' + (note ? ' — ' + note : ''));
        }
      }
      return { ok: true };
    }

    // Direct balance charge / deduct / set
    m = path.match(/^\/api\/admin\/users\/([^/]+)\/balance$/);
    if (m && method === 'POST') {
      const uid = decodeURIComponent(m[1]);
      const u = await fbReq('/users/' + uid, 'GET');
      if (!u) throw new Error('الحساب غير موجود');
      const curBal = Math.max(0, Number(u.balance) || 0);
      const reason = String(body.reason || '').trim();
      const mode = body.mode ? String(body.mode) : '';
      let nextBal;
      let delta;
      if (mode === 'set') {
        const amt = Number(body.amount);
        if (!Number.isFinite(amt) || amt < 0) throw new Error('أدخل مبلغاً صحيحاً');
        nextBal = Math.max(0, Number(amt.toFixed(2)));
        delta = Number((nextBal - curBal).toFixed(2));
      } else if (mode === 'add' || mode === 'subtract') {
        const amt = Number(body.amount);
        if (!Number.isFinite(amt) || amt <= 0) throw new Error('أدخل مبلغاً أكبر من صفر');
        delta = mode === 'add' ? amt : -amt;
        nextBal = Math.max(0, Number((curBal + delta).toFixed(2)));
      } else {
        delta = Number(body.delta);
        if (!Number.isFinite(delta) || delta === 0) throw new Error('أدخل مبلغاً صحيحاً');
        nextBal = Math.max(0, Number((curBal + delta).toFixed(2)));
      }

      const absAmt = Math.abs(delta);
      const absStr = absAmt.toLocaleString('en-US');

      await fbReq('/users/' + uid, 'PATCH', { balance: nextBal });
      const txId = makeId('tx');
      await fbReq('/transactions/' + uid + '/' + txId, 'PUT', {
        id: txId,
        type: 'admin',
        title:
          mode === 'set'
            ? 'تعديل الرصيد إلى ' + nextBal.toLocaleString('en-US') + ' ج.م' + (reason ? ' — ' + reason : '')
            : delta >= 0
              ? 'تم شحن الرصيد' + (reason ? ' — ' + reason : '')
              : 'خصم إداري' + (reason ? ' — ' + reason : ''),
        amount: mode === 'set' ? nextBal : absAmt,
        status: 'completed',
        isCredit: delta >= 0,
        createdAt: nowTimeArabic(),
        createdAtIso: nowIso()
      });
      await fbPushNotif(
        uid,
        delta > 0 ? 'تم شحن الرصيد' : 'تعديل رصيد الحساب',
        mode === 'set'
          ? 'تم ضبط رصيد حسابك إلى ' + nextBal.toLocaleString('en-US') + ' ج.م.' + (reason ? ' (' + reason + ')' : '')
          : delta > 0
            ? 'تم شحن مبلغ ' + absStr + ' ج.م في حسابك بنجاح.' + (reason ? ' (' + reason + ')' : '')
            : 'تم خصم مبلغ ' + absStr + ' ج.م من حسابك.' + (reason ? ' (' + reason + ')' : ''),
        'wallet'
      );
      await fbAddAudit(
        mode === 'set' ? 'تعيين رصيد' : delta >= 0 ? 'شحن رصيد' : 'خصم رصيد',
        uid,
        (mode === 'set' ? '= ' + nextBal.toLocaleString('en-US') : (delta >= 0 ? '+' : '-') + absStr) + ' ج.م' + (reason ? ' — ' + reason : '')
      );
      return { ok: true, balance: nextBal, user: sanitizeAdminUser(Object.assign({}, u, { balance: nextBal })) };
    }

    // Update user / ban / unban / balance / password reset
    m = path.match(/^\/api\/admin\/users\/([^/]+)$/);
    if (m && method === 'PATCH') {
      const uid = decodeURIComponent(m[1]);
      const u = await fbReq('/users/' + uid, 'GET');
      if (!u) throw new Error('الحساب غير موجود');
      const patch = {};
      if (typeof body.name === 'string' && body.name.trim()) patch.name = body.name.trim();
      if (typeof body.middleName === 'string') patch.middleName = body.middleName.trim();
      if (typeof body.lastName === 'string') patch.lastName = body.lastName.trim();
      if (typeof body.email === 'string' && body.email.trim()) patch.email = body.email.trim().toLowerCase();
      if (typeof body.city === 'string' && body.city.trim()) patch.city = body.city.trim();
      if (typeof body.currency === 'string' && body.currency.trim()) patch.currency = body.currency.trim().toUpperCase();
      if (typeof body.vipLevel === 'string' && body.vipLevel.trim()) patch.vipLevel = body.vipLevel.trim();
      if (body.status === 'active' || body.status === 'banned') patch.status = body.status;
      if (body.balance !== undefined && Number.isFinite(Number(body.balance)) && Number(body.balance) >= 0) {
        patch.balance = Number(Number(body.balance).toFixed(2));
      }
      if (typeof body.newPassword === 'string' && body.newPassword.trim().length >= 4) {
        patch.passwordHash = await hashPass(body.newPassword.trim());
      }
      await fbReq('/users/' + uid, 'PATCH', patch);
      if (patch.status && patch.status !== u.status) {
        if (patch.status === 'banned') {
          await fbPushNotif(uid, 'تم حظر حسابك مؤقتاً', 'تم حظر حسابك من اللعب والسحب مؤقتاً. لاستكمال اللعب، قم بعمل طلب إيداع جديد وموافقة الإدارة.', 'security');
          await fbAddAudit('حظر حساب', uid, 'تم حظر الحساب');
        } else {
          await fbPushNotif(uid, 'تم فك الحظر عن حسابك', 'أصبح حسابك نشطاً الآن ويمكنك اللعب والسحب بشكل طبيعي.', 'security');
          await fbAddAudit('فك حظر', uid, 'تم إعادة تفعيل الحساب');
        }
      } else {
        await fbAddAudit('تعديل حساب', uid, Object.keys(patch).join(', '));
      }
      return { ok: true, user: sanitizeAdminUser(Object.assign({}, u, patch)) };
    }

    // Delete user
    if (m && method === 'DELETE') {
      const uid = decodeURIComponent(m[1]);
      await Promise.all([
        fbReq('/users/' + uid, 'DELETE'),
        fbReq('/transactions/' + uid, 'DELETE'),
        fbReq('/notifications/' + uid, 'DELETE'),
        fbReq('/supportThreads/' + uid, 'DELETE'),
        fbReq('/supportMessages/' + uid, 'DELETE')
      ]);
      await fbAddAudit('حذف حساب', uid, 'تم حذف الحساب وبياناته');
      return { ok: true };
    }

    // Support threads list
    if (path === '/api/admin/support/threads' && method === 'GET') {
      const [rawThreads, rawUsers, rawMsgs] = await Promise.all([
        fbReq('/supportThreads', 'GET'),
        fbReq('/users', 'GET'),
        fbReq('/supportMessages', 'GET')
      ]);
      const usersMap = rawUsers && typeof rawUsers === 'object' ? rawUsers : {};
      const msgsMap = rawMsgs && typeof rawMsgs === 'object' ? rawMsgs : {};

      const threads = objList(rawThreads).map((t) => {
        const u = usersMap[t.userId];
        const tMsgs = objList(msgsMap[t.userId]);
        const unreadAdmin = tMsgs.filter((msg) => msg.sender === 'user' && !msg.readByAdmin).length;
        return {
          userId: t.userId,
          aiPaused: Boolean(t.aiPaused),
          updatedAt: t.updatedAt || '',
          lastMessageText: t.lastMessageText || '',
          lastSender: t.lastSender || 'user',
          unreadAdmin,
          unreadCount: unreadAdmin,
          totalMessages: tMsgs.length,
          user: u ? sanitizeAdminUser(u) : { id: t.userId, name: 'لاعب', balance: 0, status: 'active' }
        };
      });
      threads.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
      return { threads };
    }

    // Single support thread
    m = path.match(/^\/api\/admin\/support\/threads\/([^/]+)$/);
    if (m && method === 'GET') {
      const uid = decodeURIComponent(m[1]);
      const [t, u, rawMsgs] = await Promise.all([
        fbReq('/supportThreads/' + uid, 'GET'),
        fbReq('/users/' + uid, 'GET'),
        fbReq('/supportMessages/' + uid, 'GET')
      ]);
      const messages = objList(rawMsgs).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
      // Mark user messages read by admin
      for (const msg of messages) {
        if (msg.sender === 'user' && !msg.readByAdmin) {
          await fbReq('/supportMessages/' + uid + '/' + msg.id, 'PATCH', { readByAdmin: true });
          msg.readByAdmin = true;
        }
      }
      const thread = t || {
        userId: uid,
        aiPaused: false,
        updatedAt: nowIso(),
        lastMessageText: '',
        lastSender: 'user'
      };
      return {
        thread,
        user: u ? sanitizeAdminUser(u) : { id: uid, name: 'لاعب', balance: 0, status: 'active' },
        messages
      };
    }

    // Admin reply to specific user thread (pauses AI automatically)
    m = path.match(/^\/api\/admin\/support\/threads\/([^/]+)\/reply$/);
    if (m && method === 'POST') {
      const uid = decodeURIComponent(m[1]);
      const text = String(body.text || '').trim().slice(0, 1500);
      if (!text) throw new Error('اكتب رسالة الرد أولاً');
      const msgId = makeId('sup');
      const msg = {
        id: msgId,
        userId: uid,
        sender: 'admin',
        text,
        createdAt: nowIso(),
        timeLabel: nowTimeArabic(),
        readByUser: false,
        readByAdmin: true
      };
      const thread = {
        userId: uid,
        aiPaused: true,
        updatedAt: msg.createdAt,
        lastMessageText: text.slice(0, 140),
        lastSender: 'admin'
      };
      await fbReq('/supportMessages/' + uid + '/' + msgId, 'PUT', msg);
      await fbReq('/supportThreads/' + uid, 'PUT', thread);
      await fbPushNotif(uid, 'رد جديد من الدعم الفني', text.slice(0, 140), 'security');
      await fbAddAudit('رد الدعم الفني', uid, text.slice(0, 60));
      const [u, rawMsgs] = await Promise.all([
        fbReq('/users/' + uid, 'GET'),
        fbReq('/supportMessages/' + uid, 'GET')
      ]);
      const messages = objList(rawMsgs).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
      return {
        ok: true,
        thread,
        user: u ? sanitizeAdminUser(u) : { id: uid, name: 'لاعب', balance: 0, status: 'active' },
        messages,
        message: msg
      };
    }

    // Toggle AI pause / resume on thread
    m = path.match(/^\/api\/admin\/support\/threads\/([^/]+)\/mode$/);
    if (m && method === 'PATCH') {
      const uid = decodeURIComponent(m[1]);
      const aiPaused = Boolean(body.aiPaused);
      const cur = (await fbReq('/supportThreads/' + uid, 'GET')) || {
        userId: uid,
        updatedAt: nowIso(),
        lastMessageText: '',
        lastSender: 'admin'
      };
      await fbReq('/supportThreads/' + uid, 'PUT', Object.assign({}, cur, { userId: uid, aiPaused }));
      await fbAddAudit(aiPaused ? 'إيقاف AI للدعم' : 'تفعيل AI للدعم', uid, '');
      return { ok: true, aiPaused };
    }

    // Broadcast notification to one user or ALL users
    if (path === '/api/admin/notifications' && method === 'POST') {
      const title = String(body.title || '').trim();
      const text = String(body.body || '').trim();
      const targetUserId = String(body.userId || '').trim();
      const notifType = body.type || 'wallet';
      if (!title || !text) throw new Error('يرجى إدخال عنوان ونص الإشعار');

      let recipients = [];
      if (targetUserId && targetUserId.toLowerCase() !== 'all') {
        const u = await fbReq('/users/' + targetUserId, 'GET');
        if (!u) throw new Error('لم يتم العثور على حساب بهذا الـ ID');
        recipients = [targetUserId];
      } else {
        const rawUsers = await fbReq('/users', 'GET');
        recipients = objList(rawUsers).map((u) => u.id);
      }
      await Promise.all(recipients.map((uid) => fbPushNotif(uid, title, text, notifType)));
      await fbAddAudit('إرسال إشعار', targetUserId || 'الجميع', title);
      return { ok: true, count: recipients.length };
    }

    // Update platform settings (limits, announcement, maintenance) — wallet numbers are permanently locked
    if (path === '/api/admin/settings' && method === 'PATCH') {
      const cur = mergeSettings(await fbReq('/settings', 'GET'));
      cur.walletNumbers = Object.assign({}, LOCKED_WALLET_NUMBERS);
      if (body.minDeposit !== undefined && Number(body.minDeposit) >= 10) {
        cur.minDeposit = Math.round(Number(body.minDeposit));
      }
      if (body.minWithdraw !== undefined && Number(body.minWithdraw) >= 10) {
        cur.minWithdraw = Math.round(Number(body.minWithdraw));
      }
      if (typeof body.maintenanceMode === 'boolean') cur.maintenanceMode = body.maintenanceMode;
      if (body.announcementText !== undefined) cur.announcementText = String(body.announcementText).trim().slice(0, 240);

      await fbReq('/settings', 'PUT', cur);
      await fbAddAudit('تحديث الإعدادات', 'platform', 'أقل إيداع: ' + cur.minDeposit + ' | صيانة: ' + (cur.maintenanceMode ? 'نعم' : 'لا'));
      return { settings: cur };
    }

    // Reset all user balances
    if (path === '/api/admin/reset-balances' && method === 'POST') {
      const rawUsers = await fbReq('/users', 'GET');
      const ids = objList(rawUsers).map((u) => u.id);
      await Promise.all(ids.map((uid) => fbReq('/users/' + uid, 'PATCH', { balance: 0 })));
      await fbAddAudit('تصفير جميع الأرصدة', 'الجميع', 'تم تصفير ' + ids.length + ' حساب');
      return { ok: true, count: ids.length };
    }

    throw new Error('عملية غير مدعومة: ' + path);
  }

  // Modal helpers
  function openModal(title, bodyNodes) {
    document.getElementById('modal-title').textContent = title;
    const body = document.getElementById('modal-body');
    clear(body);
    bodyNodes.forEach((n) => n && body.appendChild(n));
    document.getElementById('modal-root').classList.remove('hidden');
  }

  function closeModal() {
    document.getElementById('modal-root').classList.add('hidden');
  }

  function logout() {
    adminToken = '';
    overviewData = null;
    supportThreads = [];
    supportSelectedUserId = '';
    supportActiveData = null;
    supportDraft = '';
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    document.getElementById('app-shell').classList.add('hidden');
    document.getElementById('auth-screen').classList.remove('hidden');
    document.getElementById('auth-passcode').value = '';
    document.getElementById('auth-passcode-confirm').value = '';
    checkAdminStatus();
  }

  async function checkAdminStatus() {
    try {
      const status = await api('/api/admin/status');
      needsSetup = Boolean(status.needsSetup);
      const title = document.getElementById('auth-title');
      const sub = document.getElementById('auth-subtitle');
      const confirmWrap = document.getElementById('auth-confirm-wrap');
      const submitBtn = document.getElementById('auth-submit');
      if (needsSetup) {
        title.textContent = 'إعداد كلمة مرور الإدارة';
        sub.textContent = 'هذه أول مرة تُفتح فيها لوحة التحكم. اختر كلمة مرور قوية (6 أحرف على الأقل) لتأمينها.';
        confirmWrap.classList.remove('hidden');
        document.getElementById('auth-passcode-confirm').required = true;
        submitBtn.textContent = 'حفظ كلمة المرور والدخول';
      } else {
        title.textContent = 'تسجيل دخول الإدارة';
        sub.textContent = 'أدخل كلمة مرور الإدارة للمتابعة إلى لوحة التحكم.';
        confirmWrap.classList.add('hidden');
        document.getElementById('auth-passcode-confirm').required = false;
        submitBtn.textContent = 'دخول';
      }
      document.getElementById('auth-error').classList.add('hidden');
    } catch (err) {
      document.getElementById('auth-error').textContent = err.message;
      document.getElementById('auth-error').classList.remove('hidden');
    }
  }

  async function loadOverview(silent) {
    try {
      overviewData = await api('/api/admin/overview');
      updateNavCounters();
      if (activeView === 'support') {
        await loadSupportThreads(true);
        if (supportSelectedUserId) {
          await loadSupportThread(supportSelectedUserId, true);
        }
      } else if (silent && (activeView === 'settings' || activeView === 'notifications')) {
        // Preserve in-progress form edits (wallet numbers, password change, notification drafts) during background polling
      } else if (silent && document.activeElement && document.activeElement.closest && document.activeElement.closest('#content')) {
        // Do not wipe focus when typing inside a search box or input
      } else {
        renderView();
      }
    } catch (err) {
      if (!silent) showToast(err.message, 'error');
    }
  }

  function updateNavCounters() {
    if (!overviewData) return;
    const depEl = document.getElementById('nav-dep-count');
    const wdEl = document.getElementById('nav-wd-count');
    const supEl = document.getElementById('nav-sup-count');
    const dc = overviewData.stats.pendingDepositsCount;
    const wc = overviewData.stats.pendingWithdrawsCount;
    const sc = overviewData.stats.supportUnreadCount || 0;
    depEl.textContent = String(dc);
    depEl.classList.toggle('hidden', dc === 0);
    wdEl.textContent = String(wc);
    wdEl.classList.toggle('hidden', wc === 0);
    if (supEl) {
      supEl.textContent = String(sc);
      supEl.classList.toggle('hidden', sc === 0);
    }
  }

  async function loadSupportThreads(silent) {
    try {
      const data = await api('/api/admin/support/threads');
      supportThreads = Array.isArray(data.threads) ? data.threads : [];
      if (!supportSelectedUserId && supportThreads.length > 0) {
        supportSelectedUserId = supportThreads[0].userId;
        await loadSupportThread(supportSelectedUserId, true);
        return;
      }
      if (activeView === 'support') {
        renderSupportViewPreserveInput();
      }
    } catch (err) {
      if (!silent) showToast(err.message, 'error');
    }
  }

  async function loadSupportThread(userId, silent) {
    if (!userId) return;
    supportSelectedUserId = userId;
    try {
      const data = await api('/api/admin/support/threads/' + encodeURIComponent(userId));
      supportActiveData = data;
      // Reflect cleared unread locally
      supportThreads = supportThreads.map((t) =>
        t.userId === userId ? Object.assign({}, t, { unreadCount: 0, unreadAdmin: 0 }) : t
      );
      if (activeView === 'support') {
        renderSupportViewPreserveInput();
      }
    } catch (err) {
      if (!silent) showToast(err.message, 'error');
    }
  }

  function renderSupportViewPreserveInput() {
    const root = document.getElementById('content');
    const activeInput = root.querySelector('#sup-reply-input');
    const hadFocus = activeInput && document.activeElement === activeInput;
    if (activeInput) {
      supportDraft = activeInput.value;
    }
    const prevSearch = root.querySelector('#sup-search-input');
    const searchHadFocus = prevSearch && document.activeElement === prevSearch;
    clear(root);
    renderSupportView(root);
    if (hadFocus) {
      const nextInp = root.querySelector('#sup-reply-input');
      if (nextInp) {
        nextInp.focus();
        nextInp.setSelectionRange(nextInp.value.length, nextInp.value.length);
      }
    } else if (searchHadFocus) {
      const nextSearch = root.querySelector('#sup-search-input');
      if (nextSearch) {
        nextSearch.focus();
        nextSearch.setSelectionRange(nextSearch.value.length, nextSearch.value.length);
      }
    }
  }

  function startPolling() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(() => {
      if (!document.hidden && adminToken) {
        loadOverview(true);
      }
    }, 3000);
  }

  function setView(view) {
    activeView = view;
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.view === view);
    });
    document.getElementById('breadcrumb').textContent = 'لوحة التحكم / ' + (VIEW_LABELS[view] || view);
    document.getElementById('sidebar').classList.remove('is-open');
    document.getElementById('sidebar-backdrop').classList.add('hidden');
    if (view === 'support') {
      renderView();
      loadSupportThreads(false);
    } else {
      renderView();
    }
  }

  // Action Modals
  function openRejectModal(item) {
    const noteInput = el('textarea', { placeholder: 'اكتب سبب الرفض (اختياري)...' });
    const submitBtn = el('button', {
      type: 'button',
      className: 'btn btn-danger',
      text: item.kind === 'withdraw' ? 'رفض وإعادة الرصيد' : 'تأكيد الرفض',
      onClick: async () => {
        submitBtn.disabled = true;
        try {
          await api('/api/admin/requests/' + encodeURIComponent(item.id) + '/reject', {
            method: 'POST',
            body: { note: noteInput.value }
          });
          closeModal();
          showToast(
            item.kind === 'withdraw' ? 'تم رفض السحب وإعادة المبلغ لحساب المستخدم' : 'تم رفض طلب الإيداع',
            'success'
          );
          await loadOverview(true);
        } catch (err) {
          showToast(err.message, 'error');
          submitBtn.disabled = false;
        }
      }
    });

    openModal(item.kind === 'withdraw' ? 'رفض طلب سحب' : 'رفض طلب إيداع', [
      el('p', {
        className: 'section-note',
        text:
          item.kind === 'withdraw'
            ? 'عند رفض طلب السحب سيتم إرجاع ' + formatEGP(item.amount) + ' فوراً إلى حساب المستخدم (' + item.userId + ').'
            : 'عند رفض طلب الإيداع بقيمة ' + formatEGP(item.amount) + ' لن يُضاف أي رصيد لحساب المستخدم (' + item.userId + ').'
      }),
      el('div', { className: 'field' }, [el('label', { text: 'سبب الرفض' }), noteInput]),
      el('div', { className: 'modal-actions' }, [
        el('button', { type: 'button', className: 'btn btn-ghost', text: 'إلغاء', onClick: closeModal }),
        submitBtn
      ])
    ]);
  }

  async function approveRequest(item, btn, unban) {
    btn.disabled = true;
    try {
      await api('/api/admin/requests/' + encodeURIComponent(item.id) + '/approve', {
        method: 'POST',
        body: { unban: Boolean(unban) }
      });
      showToast(
        item.kind === 'deposit'
          ? unban
            ? 'تم قبول الإيداع وإضافة الرصيد وفك الحظر عن الحساب'
            : 'تم قبول الإيداع وإضافة الرصيد تلقائياً'
          : 'تم قبول السحب وتأكيد الخصم',
        'success'
      );
      await loadOverview(true);
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
    }
  }

  async function toggleUserBan(user, btn) {
    const nextStatus = user.status === 'banned' ? 'active' : 'banned';
    btn.disabled = true;
    try {
      await api('/api/admin/users/' + encodeURIComponent(user.id), {
        method: 'PATCH',
        body: { status: nextStatus }
      });
      showToast(
        nextStatus === 'banned'
          ? 'تم حظر الحساب وإرسال إشعار للمستخدم (منع اللعب والسحب حتى إيداع جديد)'
          : 'تم فك الحظر عن الحساب وإرسال إشعار للمستخدم',
        nextStatus === 'banned' ? 'info' : 'success'
      );
      await loadOverview(true);
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
    }
  }

  function openReceiptModal(dataUrl) {
    if (!dataUrl || !/^data:image\/(png|jpeg|jpg|webp|gif);base64,/.test(dataUrl)) {
      showToast('لا توجد صورة إيصال صالحة لهذا الطلب', 'error');
      return;
    }
    openModal('صورة إيصال التحويل', [
      el('img', { className: 'receipt-img', src: dataUrl, alt: 'إيصال التحويل', referrerpolicy: 'no-referrer' }),
      el('div', { className: 'modal-actions' }, [
        el('button', { type: 'button', className: 'btn btn-secondary', text: 'إغلاق', onClick: closeModal })
      ])
    ]);
  }

  function openBalanceModal(user) {
    const modeSel = el('select', {}, [
      el('option', { value: 'add', text: 'إضافة رصيد (+)' }),
      el('option', { value: 'subtract', text: 'خصم رصيد (-)' }),
      el('option', { value: 'set', text: 'تعيين الرصيد بالضبط (=)' })
    ]);
    const amountInp = el('input', { type: 'number', min: '0', step: '0.01', placeholder: 'مثال: 500' });
    const reasonInp = el('input', { type: 'text', placeholder: 'ملاحظة تظهر للمستخدم (اختياري)' });
    const saveBtn = el('button', {
      type: 'button',
      className: 'btn btn-primary',
      text: 'تنفيذ',
      onClick: async () => {
        saveBtn.disabled = true;
        try {
          await api('/api/admin/users/' + encodeURIComponent(user.id) + '/balance', {
            method: 'POST',
            body: { mode: modeSel.value, amount: Number(amountInp.value), reason: reasonInp.value }
          });
          closeModal();
          showToast('تم تحديث رصيد الحساب بنجاح', 'success');
          await loadOverview(true);
        } catch (err) {
          showToast(err.message, 'error');
          saveBtn.disabled = false;
        }
      }
    });

    openModal('تعديل رصيد: ' + user.id, [
      el('p', { className: 'section-note', text: 'الرصيد الحالي: ' + formatEGP(user.balance) }),
      el('div', { className: 'field' }, [el('label', { text: 'نوع العملية' }), modeSel]),
      el('div', { className: 'field' }, [el('label', { text: 'المبلغ (ج.م)' }), amountInp]),
      el('div', { className: 'field' }, [el('label', { text: 'السبب / ملاحظة' }), reasonInp]),
      el('div', { className: 'modal-actions' }, [
        el('button', { type: 'button', className: 'btn btn-ghost', text: 'إلغاء', onClick: closeModal }),
        saveBtn
      ])
    ]);
  }

  function openEditUserModal(user) {
    const nameInp = el('input', { type: 'text', value: user.name || '' });
    const middleInp = el('input', { type: 'text', value: user.middleName || '' });
    const lastInp = el('input', { type: 'text', value: user.lastName || '' });
    const emailInp = el('input', { type: 'email', value: user.email || '' });
    const cityInp = el('input', { type: 'text', value: user.city || '' });
    const currSel = el('select', {}, ['EGP', 'USD', 'SAR', 'AED', 'EUR'].map((c) => el('option', { value: c, text: c, selected: user.currency === c })));
    const vipSel = el('select', {}, ['VIP 1', 'VIP 2', 'VIP 3', 'VIP 4', 'VIP 5', 'VIP MAX'].map((v) => el('option', { value: v, text: v, selected: user.vipLevel === v })));
    const statusSel = el('select', {}, [
      el('option', { value: 'active', text: 'نشط', selected: user.status === 'active' }),
      el('option', { value: 'banned', text: 'محظور', selected: user.status === 'banned' })
    ]);
    const balInp = el('input', { type: 'number', min: '0', step: '0.01', value: String(user.balance) });
    const passInp = el('input', { type: 'password', placeholder: 'اتركه فارغاً لعدم التغيير', autocomplete: 'new-password' });

    const saveBtn = el('button', {
      type: 'button',
      className: 'btn btn-primary',
      text: 'حفظ التغييرات',
      onClick: async () => {
        saveBtn.disabled = true;
        try {
          const patch = {
            name: nameInp.value,
            middleName: middleInp.value,
            lastName: lastInp.value,
            email: emailInp.value,
            city: cityInp.value,
            currency: currSel.value,
            vipLevel: vipSel.value,
            status: statusSel.value,
            balance: Number(balInp.value)
          };
          if (passInp.value.trim()) patch.newPassword = passInp.value.trim();
          await api('/api/admin/users/' + encodeURIComponent(user.id), {
            method: 'PATCH',
            body: patch
          });
          closeModal();
          showToast('تم حفظ بيانات الحساب', 'success');
          await loadOverview(true);
        } catch (err) {
          showToast(err.message, 'error');
          saveBtn.disabled = false;
        }
      }
    });

    openModal('تعديل الحساب: ' + user.id, [
      el('div', { className: 'form-grid' }, [
        el('div', { className: 'field' }, [el('label', { text: 'الاسم' }), nameInp]),
        el('div', { className: 'field' }, [el('label', { text: 'الاسم الأوسط' }), middleInp]),
        el('div', { className: 'field' }, [el('label', { text: 'اسم العائلة' }), lastInp]),
        el('div', { className: 'field' }, [el('label', { text: 'البريد الإلكتروني' }), emailInp]),
        el('div', { className: 'field' }, [el('label', { text: 'المدينة' }), cityInp]),
        el('div', { className: 'field' }, [el('label', { text: 'العملة' }), currSel]),
        el('div', { className: 'field' }, [el('label', { text: 'مستوى VIP' }), vipSel]),
        el('div', { className: 'field' }, [el('label', { text: 'حالة الحساب' }), statusSel]),
        el('div', { className: 'field' }, [el('label', { text: 'الرصيد (ج.م)' }), balInp]),
        el('div', { className: 'field' }, [el('label', { text: 'كلمة مرور جديدة' }), passInp])
      ]),
      el('div', { className: 'modal-actions' }, [
        el('button', { type: 'button', className: 'btn btn-ghost', text: 'إلغاء', onClick: closeModal }),
        saveBtn
      ])
    ]);
  }

  function openDeleteUserModal(user) {
    const confirmBtn = el('button', {
      type: 'button',
      className: 'btn btn-danger',
      text: 'تأكيد الحذف',
      onClick: async () => {
        confirmBtn.disabled = true;
        try {
          await api('/api/admin/users/' + encodeURIComponent(user.id), { method: 'DELETE' });
          closeModal();
          showToast('تم حذف الحساب نهائياً', 'success');
          await loadOverview(true);
        } catch (err) {
          showToast(err.message, 'error');
          confirmBtn.disabled = false;
        }
      }
    });
    openModal('حذف الحساب', [
      el('p', { className: 'section-note', text: 'هل أنت متأكد من حذف الحساب ' + user.id + ' (' + user.name + ')؟ لا يمكن التراجع عن هذا الإجراء.' }),
      el('div', { className: 'modal-actions' }, [
        el('button', { type: 'button', className: 'btn btn-ghost', text: 'إلغاء', onClick: closeModal }),
        confirmBtn
      ])
    ]);
  }

  // Render helpers
  function buildRequestsTable(items, kind) {
    if (items.length === 0) {
      return el('div', { className: 'empty-state', text: 'لا توجد طلبات مطابقة حالياً.' });
    }
    const rows = items.map((item) => {
      const actions = [];
      if (item.receiptDataUrl) {
        actions.push(
          el('button', {
            type: 'button',
            className: 'btn btn-secondary btn-sm',
            text: 'الإيصال',
            onClick: () => openReceiptModal(item.receiptDataUrl)
          })
        );
      }
      if (item.status === 'pending') {
        const approveBtn = el('button', {
          type: 'button',
          className: 'btn btn-success btn-sm',
          text: 'قبول',
          onClick: () => approveRequest(item, approveBtn, false)
        });
        actions.push(approveBtn);
        if (item.kind === 'deposit' && item.userStatus === 'banned') {
          const approveUnbanBtn = el('button', {
            type: 'button',
            className: 'btn btn-primary btn-sm',
            text: 'قبول وفك الحظر',
            onClick: () => approveRequest(item, approveUnbanBtn, true)
          });
          actions.push(approveUnbanBtn);
        }
        actions.push(
          el('button', {
            type: 'button',
            className: 'btn btn-danger btn-sm',
            text: 'رفض',
            onClick: () => openRejectModal(item)
          })
        );
      }
      const userLabel =
        (item.userName || 'لاعب') + (item.userStatus === 'banned' ? ' (محظور)' : '');
      return el('tr', {}, [
        el('td', { className: 'num', text: item.userId }),
        el('td', { text: userLabel }),
        el('td', { text: item.methodName || METHOD_LABELS[item.methodId] || item.methodId }),
        el('td', { className: 'num', text: formatEGP(item.amount) }),
        el('td', { className: 'num', text: item.walletRef || '—' }),
        el('td', { text: formatDate(item.createdAt) }),
        el('td', {}, [
          el('span', { className: 'status-text status-' + item.status, text: STATUS_LABELS[item.status] || item.status })
        ]),
        el('td', {}, [el('div', { className: 'actions-cell' }, actions.length ? actions : [el('span', { className: 'section-note', text: item.adminNote || '—' })])])
      ]);
    });

    return el('div', { className: 'table-wrap' }, [
      el('table', {}, [
        el('thead', {}, [
          el('tr', {}, [
            el('th', { text: 'ID الحساب' }),
            el('th', { text: 'الاسم' }),
            el('th', { text: 'الوسيلة' }),
            el('th', { text: 'المبلغ' }),
            el('th', { text: kind === 'deposit' ? 'المرسل منه' : 'المحفظة المستلمة' }),
            el('th', { text: 'التاريخ' }),
            el('th', { text: 'الحالة' }),
            el('th', { text: 'إجراء' })
          ])
        ]),
        el('tbody', {}, rows)
      ])
    ]);
  }

  function renderOverview(root) {
    const s = overviewData.stats;
    root.appendChild(
      el('div', { className: 'section-head' }, [
        el('div', {}, [
          el('h1', { className: 'section-title', text: 'نظرة عامة على المنصة' }),
          el('p', { className: 'section-note', text: 'تحديث تلقائي كل 3 ثوانٍ لحالة الطلبات والحسابات.' })
        ]),
        el('button', {
          type: 'button',
          className: 'btn btn-danger',
          text: 'تصفير جميع الأرصدة',
          onClick: () => {
            const btn = el('button', {
              type: 'button',
              className: 'btn btn-danger',
              text: 'نعم، صفّر الكل إلى 0 ج.م',
              onClick: async () => {
                btn.disabled = true;
                try {
                  const res = await api('/api/admin/reset-balances', { method: 'POST' });
                  closeModal();
                  showToast('تم تصفير ' + res.count + ' حساب إلى 0 ج.م', 'success');
                  await loadOverview(true);
                } catch (err) {
                  showToast(err.message, 'error');
                  btn.disabled = false;
                }
              }
            });
            openModal('تصفير جميع أرصدة المنصة', [
              el('p', { className: 'section-note', text: 'سيتم تحويل رصيد كل الحسابات المسجلة إلى 0 ج.م فوراً.' }),
              el('div', { className: 'modal-actions' }, [
                el('button', { type: 'button', className: 'btn btn-ghost', text: 'إلغاء', onClick: closeModal }),
                btn
              ])
            ]);
          }
        })
      ])
    );

    root.appendChild(
      el('div', { className: 'kpi-grid' }, [
        el('div', { className: 'kpi-item' }, [
          el('div', { className: 'kpi-label', text: 'إجمالي الحسابات' }),
          el('div', { className: 'kpi-value num', text: String(s.usersCount) })
        ]),
        el('div', { className: 'kpi-item' }, [
          el('div', { className: 'kpi-label', text: 'إجمالي الأرصدة الحالية' }),
          el('div', { className: 'kpi-value num', text: formatEGP(s.totalBalance) })
        ]),
        el('div', { className: 'kpi-item' }, [
          el('div', { className: 'kpi-label', text: 'طلبات الإيداع المعلقة' }),
          el('div', { className: 'kpi-value num' + (s.pendingDepositsCount > 0 ? ' is-warn' : ''), text: String(s.pendingDepositsCount) })
        ]),
        el('div', { className: 'kpi-item' }, [
          el('div', { className: 'kpi-label', text: 'طلبات السحب المعلقة' }),
          el('div', { className: 'kpi-value num' + (s.pendingWithdrawsCount > 0 ? ' is-warn' : ''), text: String(s.pendingWithdrawsCount) })
        ]),
        el('div', { className: 'kpi-item' }, [
          el('div', { className: 'kpi-label', text: 'إجمالي الإيداعات المقبولة' }),
          el('div', { className: 'kpi-value num is-good', text: formatEGP(s.totalDeposits) })
        ]),
        el('div', { className: 'kpi-item' }, [
          el('div', { className: 'kpi-label', text: 'إجمالي السحوبات المكتملة' }),
          el('div', { className: 'kpi-value num is-bad', text: formatEGP(s.totalWithdraws) })
        ])
      ])
    );

    const allReqs = Array.isArray(overviewData.paymentRequests) ? overviewData.paymentRequests : [];
    const pendingItems = allReqs.filter((r) => r.status === 'pending').slice(0, 12);
    root.appendChild(
      el('section', { className: 'surface' }, [
        el('div', { className: 'section-head', style: 'margin-bottom:12px;' }, [
          el('h2', { className: 'section-title', text: 'أحدث الطلبات بانتظار المراجعة' }),
          el('div', { className: 'actions-cell' }, [
            el('button', { type: 'button', className: 'btn btn-secondary btn-sm', text: 'كل الإيداعات', onClick: () => setView('deposits') }),
            el('button', { type: 'button', className: 'btn btn-secondary btn-sm', text: 'كل السحوبات', onClick: () => setView('withdraws') })
          ])
        ]),
        buildRequestsTable(pendingItems, 'deposit')
      ])
    );
  }

  function renderRequestsView(root, kind) {
    const isDep = kind === 'deposit';
    const currentFilter = isDep ? depFilter : wdFilter;
    const currentSearch = isDep ? depSearch : wdSearch;
    const setFilter = (f) => { if (isDep) depFilter = f; else wdFilter = f; renderView(); };
    const setSearch = (q) => { if (isDep) depSearch = q; else wdSearch = q; renderView(); };

    const allReqs = Array.isArray(overviewData.paymentRequests) ? overviewData.paymentRequests : [];
    const q = currentSearch.trim().toLowerCase();
    const list = allReqs.filter((r) => {
      if (r.kind !== kind) return false;
      if (currentFilter !== 'all' && r.status !== currentFilter) return false;
      if (q && !String(r.userId || '').toLowerCase().includes(q) && !(r.walletRef || '').toLowerCase().includes(q) && !(r.userName || '').toLowerCase().includes(q)) return false;
      return true;
    });

    const searchInp = el('input', {
      id: 'req-search-input',
      type: 'search',
      className: 'search-input',
      value: currentSearch,
      placeholder: 'بحث بالـ ID أو رقم المحفظة...',
      onInput: (e) => {
        const val = e.target.value;
        const pos = e.target.selectionStart;
        setSearch(val);
        const next = document.getElementById('req-search-input');
        if (next) {
          next.focus();
          if (typeof pos === 'number') next.setSelectionRange(pos, pos);
        }
      }
    });

    const tabs = ['pending', 'completed', 'rejected', 'all'].map((f) =>
      el('button', {
        type: 'button',
        className: 'seg-btn' + (currentFilter === f ? ' is-active' : ''),
        text: f === 'all' ? 'الكل' : STATUS_LABELS[f],
        onClick: () => setFilter(f)
      })
    );

    root.appendChild(
      el('section', { className: 'surface' }, [
        el('div', { className: 'section-head', style: 'margin-bottom:14px;' }, [
          el('h1', { className: 'section-title', text: isDep ? 'طلبات الإيداع' : 'طلبات السحب' }),
          el('div', { className: 'toolbar' }, [
            el('div', { className: 'segmented' }, tabs),
            searchInp
          ])
        ]),
        el('p', {
          className: 'section-note',
          style: 'margin-bottom:12px;',
          text: isDep
            ? 'عند قبول الإيداع يُضاف المبلغ تلقائياً لحساب المستخدم، وعند الرفض لا يُضاف شيء.'
            : 'يُحجز مبلغ السحب أثناء المراجعة؛ عند القبول يتأكد الخصم، وعند الرفض يعود المبلغ فوراً لحساب المستخدم.'
        }),
        buildRequestsTable(list, kind)
      ])
    );
  }

  function renderUsersView(root) {
    const q = userSearch.trim().toLowerCase();
    const list = overviewData.users.filter((u) => {
      if (!q) return true;
      return (
        u.id.toLowerCase().includes(q) ||
        (u.name || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q)
      );
    });

    const searchInp = el('input', {
      id: 'users-search-input',
      type: 'search',
      className: 'search-input',
      value: userSearch,
      placeholder: 'بحث بالـ ID أو الاسم أو البريد...',
      onInput: (e) => {
        userSearch = e.target.value;
        const pos = e.target.selectionStart;
        renderView();
        const next = document.getElementById('users-search-input');
        if (next) {
          next.focus();
          if (typeof pos === 'number') next.setSelectionRange(pos, pos);
        }
      }
    });

    const table =
      list.length === 0
        ? el('div', { className: 'empty-state', text: 'لا توجد حسابات مطابقة.' })
        : el('div', { className: 'table-wrap' }, [
            el('table', {}, [
              el('thead', {}, [
                el('tr', {}, [
                  el('th', { text: 'ID' }),
                  el('th', { text: 'الاسم' }),
                  el('th', { text: 'البريد' }),
                  el('th', { text: 'المدينة' }),
                  el('th', { text: 'الرصيد' }),
                  el('th', { text: 'VIP' }),
                  el('th', { text: 'الحالة' }),
                  el('th', { text: 'إجراءات' })
                ])
              ]),
              el(
                'tbody',
                {},
                list.map((u) =>
                  el('tr', {}, [
                    el('td', { className: 'num', text: u.id }),
                    el('td', { text: [u.name, u.lastName].filter(Boolean).join(' ') }),
                    el('td', { text: u.email }),
                    el('td', { text: u.city || '—' }),
                    el('td', { className: 'num', text: formatEGP(u.balance) }),
                    el('td', { text: u.vipLevel }),
                    el('td', {}, [el('span', { className: 'status-text status-' + u.status, text: STATUS_LABELS[u.status] })]),
                    el('td', {}, [
                      el('div', { className: 'actions-cell' }, [
                        (() => {
                          const banBtn = el('button', {
                            type: 'button',
                            className: u.status === 'banned' ? 'btn btn-success btn-sm' : 'btn btn-danger btn-sm',
                            text: u.status === 'banned' ? 'فك الحظر' : 'حظر',
                            onClick: () => toggleUserBan(u, banBtn)
                          });
                          return banBtn;
                        })(),
                        el('button', { type: 'button', className: 'btn btn-primary btn-sm', text: 'رصيد', onClick: () => openBalanceModal(u) }),
                        el('button', { type: 'button', className: 'btn btn-secondary btn-sm', text: 'تعديل', onClick: () => openEditUserModal(u) }),
                        el('button', { type: 'button', className: 'btn btn-ghost btn-sm', text: 'حذف', onClick: () => openDeleteUserModal(u) })
                      ])
                    ])
                  ])
                )
              )
            ])
          ]);

    root.appendChild(
      el('section', { className: 'surface' }, [
        el('div', { className: 'section-head', style: 'margin-bottom:14px;' }, [
          el('h1', { className: 'section-title', text: 'إدارة الحسابات (' + overviewData.users.length + ')' }),
          searchInp
        ]),
        table
      ])
    );
  }

  function renderChargeView(root) {
    const idInp = el('input', { type: 'text', placeholder: 'أدخل ID الحساب (10 أرقام)' });
    const modeSel = el('select', {}, [
      el('option', { value: 'add', text: 'شحن / إضافة رصيد (+)' }),
      el('option', { value: 'subtract', text: 'خصم رصيد (-)' }),
      el('option', { value: 'set', text: 'تعيين الرصيد بالضبط (=)' })
    ]);
    const amountInp = el('input', { type: 'number', min: '0', step: '0.01', placeholder: 'مثال: 400' });
    const reasonInp = el('input', { type: 'text', placeholder: 'ملاحظة للمستخدم (اختياري)' });
    const submitBtn = el('button', { type: 'submit', className: 'btn btn-primary', text: 'تنفيذ العملية' });

    const form = el(
      'form',
      {
        className: 'auth-form',
        style: 'max-width:520px;',
        onSubmit: async (e) => {
          e.preventDefault();
          const uid = idInp.value.trim();
          if (!uid) { showToast('أدخل رقم ID الحساب', 'error'); return; }
          submitBtn.disabled = true;
          try {
            const res = await api('/api/admin/users/' + encodeURIComponent(uid) + '/balance', {
              method: 'POST',
              body: { mode: modeSel.value, amount: Number(amountInp.value), reason: reasonInp.value }
            });
            showToast('تم التحديث! الرصيد الجديد: ' + formatEGP(res.user.balance), 'success');
            amountInp.value = '';
            reasonInp.value = '';
            await loadOverview(true);
          } catch (err) {
            showToast(err.message, 'error');
          } finally {
            submitBtn.disabled = false;
          }
        }
      },
      [
        el('div', { className: 'field' }, [el('label', { text: 'معرّف الحساب (ID)' }), idInp]),
        el('div', { className: 'field' }, [el('label', { text: 'نوع العملية' }), modeSel]),
        el('div', { className: 'field' }, [el('label', { text: 'المبلغ (ج.م)' }), amountInp]),
        el('div', { className: 'field' }, [el('label', { text: 'سبب / ملاحظة' }), reasonInp]),
        el('div', {}, [submitBtn])
      ]
    );

    root.appendChild(
      el('section', { className: 'surface' }, [
        el('h1', { className: 'section-title', style: 'margin-bottom:6px;', text: 'شحن أو خصم مباشر بالـ ID' }),
        el('p', { className: 'section-note', style: 'margin-bottom:18px;', text: 'يمكنك شحن أو خصم أو تعديل رصيد أي حساب فوراً باستخدام رقم الـ ID.' }),
        form
      ])
    );
  }

  function renderNotificationsView(root) {
    const userPicker = el('select', {}, [
      el('option', { value: '', text: 'جميع المستخدمين (' + overviewData.users.length + ')' }),
      ...overviewData.users.map((u) =>
        el('option', {
          value: u.id,
          text: u.id + ' — ' + (u.name || 'لاعب') + (u.status === 'banned' ? ' (محظور)' : '')
        })
      )
    ]);
    const targetInp = el('input', { type: 'text', placeholder: 'اتركه فارغاً للإرسال لجميع المستخدمين' });
    userPicker.addEventListener('change', () => {
      targetInp.value = userPicker.value;
    });
    const typeSel = el('select', {}, [
      el('option', { value: 'security', text: 'تنبيه إداري / أمان' }),
      el('option', { value: 'wallet', text: 'المحفظة والرصيد' }),
      el('option', { value: 'game', text: 'الألعاب والعروض' }),
      el('option', { value: 'welcome', text: 'إشعار عام / ترحيب' })
    ]);
    const titleInp = el('input', { type: 'text', required: true, placeholder: 'مثال: تنبيه هام من الإدارة' });
    const bodyInp = el('textarea', { required: true, placeholder: 'اكتب أي رسالة تريد أن تصل للمستخدمين فوراً...' });
    const sendBtn = el('button', { type: 'submit', className: 'btn btn-primary', text: 'إرسال الإشعار الآن' });

    const form = el(
      'form',
      {
        className: 'auth-form',
        style: 'max-width:540px;',
        onSubmit: async (e) => {
          e.preventDefault();
          sendBtn.disabled = true;
          try {
            const res = await api('/api/admin/notifications', {
              method: 'POST',
              body: {
                userId: targetInp.value.trim(),
                type: typeSel.value,
                title: titleInp.value,
                body: bodyInp.value
              }
            });
            showToast('تم إرسال الإشعار بنجاح إلى ' + res.count + ' حساب', 'success');
            titleInp.value = '';
            bodyInp.value = '';
          } catch (err) {
            showToast(err.message, 'error');
          } finally {
            sendBtn.disabled = false;
          }
        }
      },
      [
        el('div', { className: 'field' }, [el('label', { text: 'اختيار سريع للمستلم' }), userPicker]),
        el('div', { className: 'field' }, [el('label', { text: 'أو اكتب ID المستلم مباشرة' }), targetInp]),
        el('div', { className: 'field' }, [el('label', { text: 'نوع الإشعار' }), typeSel]),
        el('div', { className: 'field' }, [el('label', { text: 'العنوان' }), titleInp]),
        el('div', { className: 'field' }, [el('label', { text: 'نص الرسالة' }), bodyInp]),
        el('div', {}, [sendBtn])
      ]
    );

    root.appendChild(
      el('section', { className: 'surface' }, [
        el('h1', { className: 'section-title', style: 'margin-bottom:6px;', text: 'إرسال إشعار فوري للمستخدمين' }),
        el('p', { className: 'section-note', style: 'margin-bottom:18px;', text: 'يصل الإشعار تلقائياً إلى حساب المستخدم في المنصة كتنبيه منبثق بصوت وداخل صفحة الإشعارات خلال ثوانٍ.' }),
        form
      ])
    );
  }

  function renderSettingsView(root) {
    const st = overviewData.settings;
    const minDepInp = el('input', { type: 'number', min: '10', value: String(st.minDeposit) });
    const minWdInp = el('input', { type: 'number', min: '10', value: String(st.minWithdraw) });
    const annInp = el('input', { type: 'text', value: st.announcementText || '', placeholder: 'رسالة تنبيه أعلى المنصة (اختياري)' });
    const maintChk = el('input', { type: 'checkbox' });
    maintChk.checked = Boolean(st.maintenanceMode);

    const saveBtn = el('button', { type: 'submit', className: 'btn btn-primary', text: 'حفظ الإعدادات' });
    const form = el(
      'form',
      {
        className: 'auth-form',
        onSubmit: async (e) => {
          e.preventDefault();
          saveBtn.disabled = true;
          try {
            await api('/api/admin/settings', {
              method: 'PATCH',
              body: {
                minDeposit: Number(minDepInp.value),
                minWithdraw: Number(minWdInp.value),
                announcementText: annInp.value.trim(),
                maintenanceMode: maintChk.checked
              }
            });
            showToast('تم حفظ الإعدادات بنجاح (أرقام المحافظ ثابتة ومقفلة)', 'success');
            await loadOverview(false);
          } catch (err) {
            showToast(err.message, 'error');
          } finally {
            saveBtn.disabled = false;
          }
        }
      },
      [
        el('div', { className: 'form-grid' }, [
          el('div', { className: 'field' }, [el('label', { text: 'أقل إيداع (ج.م)' }), minDepInp]),
          el('div', { className: 'field' }, [el('label', { text: 'أقل سحب (ج.م)' }), minWdInp])
        ]),
        el('p', {
          className: 'section-note',
          text: 'أرقام محافظ الاستلام مثبتة ومقفلة نهائياً على المنصة (' + LOCKED_WALLET_NUMBER + ') ولا يمكن تعديلها من لوحة التحكم.'
        }),
        el('div', { className: 'field' }, [el('label', { text: 'رسالة إعلان عامة' }), annInp]),
        el('label', { className: 'checkbox-row' }, [maintChk, el('span', { text: 'تفعيل وضع الصيانة (إيقاف الرهانات مؤقتاً)' })]),
        el('div', {}, [saveBtn])
      ]
    );

    root.appendChild(
      el('section', { className: 'surface' }, [
        el('h1', { className: 'section-title', style: 'margin-bottom:14px;', text: 'إعدادات المنصة ووسائل الدفع' }),
        form
      ])
    );

    const curPassInp = el('input', { type: 'password', required: 'required', autocomplete: 'current-password', placeholder: 'كلمة المرور الحالية' });
    const newPassInp = el('input', { type: 'password', required: 'required', minlength: '6', autocomplete: 'new-password', placeholder: 'كلمة المرور الجديدة (6 أحرف على الأقل)' });
    const cfmPassInp = el('input', { type: 'password', required: 'required', minlength: '6', autocomplete: 'new-password', placeholder: 'تأكيد كلمة المرور الجديدة' });
    const passBtn = el('button', { type: 'submit', className: 'btn btn-primary', text: 'تغيير كلمة مرور الإدارة' });
    const passForm = el(
      'form',
      {
        className: 'auth-form',
        onSubmit: async (e) => {
          e.preventDefault();
          const currentPassword = curPassInp.value.trim();
          const newPassword = newPassInp.value.trim();
          const confirmPassword = cfmPassInp.value.trim();
          if (newPassword.length < 6) {
            showToast('كلمة المرور الجديدة يجب ألا تقل عن 6 أحرف', 'error');
            return;
          }
          if (newPassword !== confirmPassword) {
            showToast('كلمتا المرور غير متطابقتين', 'error');
            return;
          }
          passBtn.disabled = true;
          try {
            await api('/api/admin/password', {
              method: 'PATCH',
              body: { currentPassword, newPassword }
            });
            curPassInp.value = '';
            newPassInp.value = '';
            cfmPassInp.value = '';
            showToast('تم تغيير كلمة مرور لوحة التحكم بنجاح', 'success');
            await loadOverview(true);
          } catch (err) {
            showToast(err.message, 'error');
          } finally {
            passBtn.disabled = false;
          }
        }
      },
      [
        el('div', { className: 'form-grid' }, [
          el('div', { className: 'field' }, [el('label', { text: 'كلمة المرور الحالية' }), curPassInp]),
          el('div', { className: 'field' }, [el('label', { text: 'كلمة المرور الجديدة' }), newPassInp]),
          el('div', { className: 'field' }, [el('label', { text: 'تأكيد كلمة المرور الجديدة' }), cfmPassInp])
        ]),
        el('div', {}, [passBtn])
      ]
    );

    root.appendChild(
      el('section', { className: 'surface' }, [
        el('h2', { className: 'section-title', style: 'margin-bottom:6px;', text: 'حماية لوحة التحكم (كلمة المرور)' }),
        el('p', {
          className: 'section-note',
          style: 'margin-bottom:14px;',
          text: 'الداشبورد محمية بكلمة مرور ولا تفتح إلا بعد إدخالها. يمكنك تحديث كلمة المرور الخاصة بك من هنا في أي وقت.'
        }),
        passForm
      ])
    );

    const logs = overviewData.auditLogs || [];
    root.appendChild(
      el('section', { className: 'surface' }, [
        el('h2', { className: 'section-title', style: 'margin-bottom:12px;', text: 'سجل عمليات الإدارة' }),
        logs.length === 0
          ? el('div', { className: 'empty-state', text: 'لا توجد عمليات مسجلة بعد.' })
          : el('div', { className: 'table-wrap' }, [
              el('table', {}, [
                el('thead', {}, [
                  el('tr', {}, [
                    el('th', { text: 'العملية' }),
                    el('th', { text: 'الهدف' }),
                    el('th', { text: 'التفاصيل' }),
                    el('th', { text: 'الوقت' })
                  ])
                ]),
                el(
                  'tbody',
                  {},
                  logs.map((l) =>
                    el('tr', {}, [
                      el('td', { text: l.action }),
                      el('td', { className: 'num', text: l.target }),
                      el('td', { text: l.detail }),
                      el('td', { text: formatDate(l.createdAt) })
                    ])
                  )
                )
              ])
            ])
      ])
    );
  }

  function renderSupportView(root) {
    const q = supportSearch.trim().toLowerCase();
    const filteredThreads = supportThreads.filter((t) => {
      if (!q) return true;
      const u = t.user || {};
      return (
        String(t.userId || '').toLowerCase().includes(q) ||
        String(u.name || '').toLowerCase().includes(q) ||
        String(u.email || '').toLowerCase().includes(q) ||
        String(t.lastMessageText || '').toLowerCase().includes(q)
      );
    });

    const searchInput = el('input', {
      id: 'sup-search-input',
      type: 'search',
      className: 'search-input',
      style: 'width:100%;',
      placeholder: 'بحث بالـ ID أو الاسم أو نص الرسالة...',
      value: supportSearch,
      onInput: (e) => {
        supportSearch = e.target.value;
        renderSupportViewPreserveInput();
      }
    });

    const allUsers = overviewData.users || [];
    const newChatSelect = el(
      'select',
      {
        onChange: async (e) => {
          const uid = e.target.value;
          if (!uid) return;
          e.target.value = '';
          supportDraft = '';
          await loadSupportThread(uid, false);
        }
      },
      [
        el('option', { value: '', text: '+ فتح محادثة خاصة مع حساب...' }),
        ...allUsers.map((u) =>
          el('option', {
            value: u.id,
            text: u.name + ' (' + u.id + ')' + (u.status === 'banned' ? ' — محظور' : '')
          })
        )
      ]
    );

    const threadNodes = filteredThreads.map((t) => {
      const u = t.user || {};
      const active = t.userId === supportSelectedUserId;
      return el(
        'button',
        {
          type: 'button',
          className: 'thread-item' + (active ? ' is-active' : ''),
          onClick: async () => {
            supportDraft = '';
            await loadSupportThread(t.userId, false);
            await loadOverview(true);
          }
        },
        [
          el('div', { className: 'thread-top' }, [
            el('span', {
              className: 'thread-name',
              text: (u.name || 'لاعب') + (u.status === 'banned' ? ' (محظور)' : '')
            }),
            t.unreadCount > 0
              ? el('span', { className: 'nav-count', text: String(t.unreadCount) })
              : null
          ]),
          el('div', { className: 'thread-meta' }, [
            el('span', { className: 'num', dir: 'ltr', text: 'ID: ' + t.userId }),
            el('span', {
              className: t.aiPaused ? 'thread-mode-human' : 'thread-mode-ai',
              text: t.aiPaused ? 'رد بشري' : 'AI نشط'
            })
          ]),
          el('div', {
            className: 'thread-preview',
            text: t.lastMessageText || 'لا توجد رسائل بعد'
          })
        ]
      );
    });

    const listPanel = el('section', { className: 'surface support-list-panel' }, [
      el('div', { className: 'section-head', style: 'margin-bottom:4px;' }, [
        el('h1', { className: 'section-title', text: 'محادثات المستخدمين' }),
        el('span', { className: 'section-note', text: filteredThreads.length + ' محادثة' })
      ]),
      searchInput,
      el('div', { className: 'support-new-row' }, [newChatSelect]),
      el(
        'div',
        { className: 'thread-list' },
        threadNodes.length > 0
          ? threadNodes
          : [el('div', { className: 'empty-state', text: 'لا توجد محادثات دعم بعد. يمكنك اختيار حساب من القائمة أعلاه.' })]
      )
    ]);

    let chatPanel;
    if (!supportSelectedUserId || !supportActiveData) {
      chatPanel = el('section', { className: 'surface chat-pane' }, [
        el('div', {
          className: 'empty-state',
          style: 'margin:auto;',
          text: 'اختر محادثة مستخدم من القائمة لعرض الشات المخصص لحسابه والرد عليه بشكل منفرد.'
        })
      ]);
    } else {
      const targetUser = supportActiveData.user || {};
      const thread = supportActiveData.thread || { aiPaused: false };
      const msgs = Array.isArray(supportActiveData.messages) ? supportActiveData.messages : [];

      const toggleAiBtn = el('button', {
        type: 'button',
        className: thread.aiPaused ? 'btn btn-secondary' : 'btn btn-danger',
        text: thread.aiPaused ? 'إعادة تفعيل AI لهذا الحساب' : 'إيقاف AI (رد بشري فقط)',
        onClick: async () => {
          toggleAiBtn.disabled = true;
          try {
            const nextPaused = !thread.aiPaused;
            await api('/api/admin/support/threads/' + encodeURIComponent(supportSelectedUserId) + '/mode', {
              method: 'PATCH',
              body: { aiPaused: nextPaused }
            });
            showToast(
              nextPaused ? 'تم إيقاف AI لهذا المستخدم — الرد بشري فقط' : 'تم تفعيل المساعد الذكي لهذا المستخدم',
              'success'
            );
            await loadSupportThread(supportSelectedUserId, true);
            await loadSupportThreads(true);
          } catch (err) {
            showToast(err.message, 'error');
            toggleAiBtn.disabled = false;
          }
        }
      });

      const msgList = el(
        'div',
        { className: 'chat-messages' },
        msgs.length === 0
          ? [el('div', { className: 'empty-state', text: 'لا توجد رسائل في هذه المحادثة الخاصة بعد.' })]
          : msgs.map((m) => {
              const cls = m.sender === 'admin' ? 'is-admin' : m.sender === 'ai' ? 'is-ai' : 'is-user';
              const label =
                m.sender === 'admin'
                  ? 'الإدارة (أنت)'
                  : m.sender === 'ai'
                    ? 'مساعد الدعم الذكي'
                    : (targetUser.name || 'المستخدم');
              return el('div', { className: 'msg-wrap ' + cls }, [
                el('span', { className: 'msg-sender ' + cls, text: label }),
                el('div', { className: 'msg-bubble ' + cls, text: m.text }),
                el('span', { className: 'msg-time', text: m.timeLabel || formatDate(m.createdAt) })
              ]);
            })
      );

      const replyInput = el('textarea', {
        id: 'sup-reply-input',
        placeholder: 'اكتب ردك الخاص لـ ' + (targetUser.name || supportSelectedUserId) + ' فقط...',
        maxlength: '1000',
        onInput: (e) => {
          supportDraft = e.target.value;
        }
      });
      replyInput.value = supportDraft;

      const sendBtn = el('button', { type: 'submit', className: 'btn btn-primary', text: 'إرسال الرد' });

      const composer = el(
        'form',
        {
          className: 'chat-composer',
          onSubmit: async (e) => {
            e.preventDefault();
            const text = replyInput.value.trim();
            if (!text) return;
            sendBtn.disabled = true;
            try {
              const res = await api('/api/admin/support/threads/' + encodeURIComponent(supportSelectedUserId) + '/reply', {
                method: 'POST',
                body: { text }
              });
              supportDraft = '';
              supportActiveData = res;
              showToast('تم إرسال الرد للحساب ' + supportSelectedUserId + ' وإيقاف AI لهذه المحادثة', 'success');
              await loadSupportThreads(true);
              await loadOverview(true);
              renderSupportViewPreserveInput();
            } catch (err) {
              showToast(err.message, 'error');
              sendBtn.disabled = false;
            }
          }
        },
        [
          el('div', {
            className: 'section-note',
            text:
              'هذه الرسالة تُرسل لهذا الحساب فقط (ID: ' +
              supportSelectedUserId +
              ') ولن تصل لأي مستخدم آخر، وسيُوقف AI تلقائياً في هذه المحادثة.'
          }),
          el('div', { className: 'chat-composer-row' }, [replyInput, sendBtn])
        ]
      );

      replyInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          composer.requestSubmit();
        }
      });

      chatPanel = el('section', { className: 'surface chat-pane' }, [
        el('div', { className: 'chat-head' }, [
          el('div', { className: 'chat-head-info' }, [
            el('div', {
              className: 'section-title',
              text: (targetUser.name || 'لاعب') + (targetUser.status === 'banned' ? ' — محظور' : '')
            }),
            el('div', {
              className: 'section-note num',
              text:
                'ID: ' +
                supportSelectedUserId +
                '  |  الرصيد: ' +
                formatEGP(targetUser.balance || 0) +
                '  |  الوضع: ' +
                (thread.aiPaused ? 'رد بشري مباشر' : 'AI نشط')
            })
          ]),
          toggleAiBtn
        ]),
        msgList,
        composer
      ]);

      // Scroll messages pane to bottom after mount
      setTimeout(() => {
        msgList.scrollTop = msgList.scrollHeight;
      }, 0);
    }

    root.appendChild(el('div', { className: 'support-layout' }, [listPanel, chatPanel]));
  }

  function renderView() {
    if (!overviewData) return;
    const root = document.getElementById('content');
    clear(root);
    if (activeView === 'overview') renderOverview(root);
    else if (activeView === 'deposits') renderRequestsView(root, 'deposit');
    else if (activeView === 'withdraws') renderRequestsView(root, 'withdraw');
    else if (activeView === 'users') renderUsersView(root);
    else if (activeView === 'charge') renderChargeView(root);
    else if (activeView === 'notifications') renderNotificationsView(root);
    else if (activeView === 'support') renderSupportView(root);
    else if (activeView === 'settings') renderSettingsView(root);
  }

  // Event bindings
  document.getElementById('auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('auth-error');
    const pass = document.getElementById('auth-passcode').value.trim();
    const confirm = document.getElementById('auth-passcode-confirm').value.trim();
    const btn = document.getElementById('auth-submit');
    errEl.classList.add('hidden');

    if (needsSetup) {
      if (pass.length < 6) {
        errEl.textContent = 'كلمة المرور يجب ألا تقل عن 6 أحرف';
        errEl.classList.remove('hidden');
        return;
      }
      if (pass !== confirm) {
        errEl.textContent = 'كلمتا المرور غير متطابقتين';
        errEl.classList.remove('hidden');
        return;
      }
    }

    btn.disabled = true;
    try {
      const endpoint = needsSetup ? '/api/admin/setup' : '/api/admin/login';
      const res = await api(endpoint, { method: 'POST', body: { passcode: pass } });
      adminToken = res.token;
      document.getElementById('auth-screen').classList.add('hidden');
      document.getElementById('app-shell').classList.remove('hidden');
      setView('overview');
      await loadOverview(false);
      startPolling();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    } finally {
      btn.disabled = false;
    }
  });

  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => setView(btn.dataset.view));
  });

  document.getElementById('refresh-btn').addEventListener('click', () => loadOverview(false));
  document.getElementById('logout-btn').addEventListener('click', logout);
  document.getElementById('modal-close').addEventListener('click', closeModal);
  document.getElementById('modal-backdrop').addEventListener('click', closeModal);

  document.getElementById('menu-toggle').addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('is-open');
    document.getElementById('sidebar-backdrop').classList.toggle('hidden');
  });
  document.getElementById('sidebar-backdrop').addEventListener('click', () => {
    document.getElementById('sidebar').classList.remove('is-open');
    document.getElementById('sidebar-backdrop').classList.add('hidden');
  });

  checkAdminStatus();
})();
