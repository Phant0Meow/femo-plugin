/**
 * identity.mjs — 投影页身份层（2026-10-11 双user 刀E）。
 *
 * ── 裁决依据（施工清单 docs/ActiveRoadmaps/双user施工清单.md）──────────
 * 投影中心多 user 共用一个网页，身份缓存在各设备自己的浏览器（localStorage）
 * ——不同设备不同 user 身份；不登录就要求登录，至少输入一个 User ID（作者
 * 原话「投影中心如果不登录，就要求登录一下吧，至少输入一个 User ID」）。
 * 登录的 user 是人类 actor 绑定的缺省（「记住投影中心的登录 User，然后人类
 * Actor 默认就这个 User 呗」）——认领未绑定的等待席时直接用本身份，不用再填。
 *
 * hub 不存全局登录态：身份是各设备自持的；hub 侧的等待席 user 由驿站查演员
 * 定格账标注（set_waiting 补 user），页面只拿席位 user 与本身份对号决定输入
 * 框亮不亮。
 */

const KEY_ID = 'femoUserId';
const KEY_NAME = 'femoUserName';
const KEY_DEVICE = 'femoDeviceId';

export function myUserId() {
  try { return String(localStorage.getItem(KEY_ID) || '').trim(); } catch (e) { return ''; }
}
export function myUserName() {
  try { return String(localStorage.getItem(KEY_NAME) || '').trim(); } catch (e) { return ''; }
}

// 设备号（2026-10-11 刀F）：标「这台浏览器」不标人——换 user 不换设备号。
// 首次用到时生成并落 localStorage；存不进（隐私模式）就每次现生成，交卷闸
// 会以「设备未登记」响亮拦下，不静默放行。
export function myDeviceId() {
  try {
    const v = String(localStorage.getItem(KEY_DEVICE) || '').trim();
    if (v) return v;
    let hex = '';
    try {
      const a = new Uint8Array(8);
      crypto.getRandomValues(a);
      hex = Array.from(a).map(b => b.toString(16).padStart(2, '0')).join('');
    } catch (e) {
      hex = Date.now().toString(16) + Math.random().toString(16).slice(2, 10);
    }
    const dev = 'dev-' + hex;
    localStorage.setItem(KEY_DEVICE, dev);
    return dev;
  } catch (e) {
    return 'dev-' + Date.now().toString(16) + Math.random().toString(16).slice(2, 10);
  }
}

export function setIdentity(id, name) {
  const uid = String(id || '').trim();
  if (!uid) return false;
  try {
    localStorage.setItem(KEY_ID, uid);
    const nm = String(name || '').trim();
    if (nm) localStorage.setItem(KEY_NAME, nm);
  } catch (e) { /* 隐私模式等存不进：会话内仍可用，刷新后需重登 */ }
  return true;
}

// ── 登录门（boot 前置）：没有身份就拦住整页，输入 User ID 才放行 ─────────
// 元素在 index.html（#loginGate，hidden 起步）；本件只管显隐与落账。
export function ensureLogin(proceed) {
  if (myUserId()) { proceed(); return; }
  const gate = document.getElementById('loginGate');
  const inpId = document.getElementById('loginId');
  const inpName = document.getElementById('loginName');
  const btn = document.getElementById('loginBtn');
  if (!gate || !inpId || !btn) { proceed(); return; }   // 夹具/异常页：不拦
  const submit = () => {
    if (setIdentity(inpId.value, inpName.value)) {
      gate.hidden = true;
      proceed();
    } else {
      inpId.focus();
    }
  };
  btn.addEventListener('click', submit);
  inpId.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  inpName.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  gate.hidden = false;
  inpId.focus();
}

// ── 设备登记上报帧（刀F）：形状唯一定义处 ────────────────────────────────
// 连接开张（main.mjs onopen）与身份改设（本件对话框保存）都从这里拿帧——
// 两处各写一份必然漂移。没登录=null（不发）。
export function identitySyncMsg() {
  const uid = myUserId();
  if (!uid) return null;
  return { ctrl: 'user-login', device_id: myDeviceId(), user_id: uid, name: myUserName() };
}

// ── 身份设置框（刀F 配套）：顶/底栏「设置本机身份」钮的正文 ───────────────
// 打开=现值回填（User ID/显示名/设备号写进提示行）；保存=落 localStorage 并
// 广播 femo-identity-changed（main.mjs 监听：重发登记帧 + 重绘——席位点亮、
// 认领钮文案、chronica「我」标注都是按身份现算的，换人即时生效）。本件不碰
// WS 与渲染——连接归 main、画归 render，这里只管身份账。
export function initIdentityDlg() {
  const dlg = document.getElementById('identityDlg');
  const inpId = document.getElementById('identityDlgId');
  const inpName = document.getElementById('identityDlgName');
  const hint = document.getElementById('identityDlgHint');
  const btnSave = document.getElementById('identityDlgSave');
  const btnCancel = document.getElementById('identityDlgCancel');
  if (!dlg || !inpId || !btnSave || !btnCancel) return null;   // 夹具/异常页：安静不装
  const close = () => { dlg.hidden = true; };
  const open = () => {
    inpId.value = myUserId();
    inpName.value = myUserName();
    if (hint) hint.textContent = '设备号 ' + myDeviceId() + ' 不变；改 User 保存后，'
      + '投影中心按这台设备最后一次登记的 user 算。';
    dlg.hidden = false;
    inpId.focus();
  };
  const submit = () => {
    if (!setIdentity(inpId.value, inpName.value)) { inpId.focus(); return; }   // 空响亮不收
    close();
    document.dispatchEvent(new CustomEvent('femo-identity-changed'));
  };
  btnSave.addEventListener('click', submit);
  btnCancel.addEventListener('click', close);
  [inpId, inpName].forEach((inp) => {
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') submit();
      if (e.key === 'Escape') close();
    });
  });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });   // 点遮罩即收
  return open;
}
