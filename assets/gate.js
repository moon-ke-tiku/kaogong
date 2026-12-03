"use strict";
/* ==========================================================
   访问门禁 · 详情页 / 预览 / 下载前的验证码校验
   ----------------------------------------------------------
   ⚠️ 这是前端门禁，作用是拦住随手点开的普通访客，
      不是真正的权限系统。懂技术的人打开 F12 仍可绕过，
      静态文件的直链（如 /tiku/…\.pdf）本身也无法阻止访问。
      需要真正的内容保护，必须上带服务端校验的托管。
   ========================================================== */

/* ---------- 配置区（改这里） ---------- */

// 验证码。改码步骤见 README「访问验证」一节。
// 当前验证码：1yzx
const GATE_KEYS = [
  "2b1833de2a18324b",
];

// 公众号名称（提示语会用到）
const GATE_GZH = "大学生知识星球";

// 提示语：发送什么内容获取验证码
const GATE_CMD = "提取码";

// 解锁有效期（天）。设为 0 表示每次都要重新验证
const GATE_DAYS = 7;

// 公众号二维码图片（放到 assets/gzh-qr.png 就会自动显示；没有则隐藏）
const GATE_QR = "gzh-qr.png";

/* ---------- 内部实现 ---------- */

const GATE_STORE = "gk_gate_v1";

function gateHash(code) {
  const s = String(code || "").trim().toLowerCase();
  if (!s) return "";
  const fnv = (str) => {
    let x = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      // Math.imul 保证 32 位乘法不丢精度（直接乘会超出 2^53）
      x = Math.imul(x ^ str.charCodeAt(i), 0x01000193) >>> 0;
    }
    return x.toString(16).padStart(8, "0");
  };
  return fnv(s + "|gk-gate-2026-a") + fnv(s + "|gk-gate-2026-b");
}

const Gate = {
  unlocked() {
    if (GATE_DAYS <= 0) return false;
    try {
      const t = Number(localStorage.getItem(GATE_STORE) || 0);
      if (!t) return false;
      return Date.now() - t < GATE_DAYS * 864e5;
    } catch (e) {
      return false;
    }
  },

  lock() {
    try { localStorage.removeItem(GATE_STORE); } catch (e) {}
  },

  /* 已解锁就直接执行，否则弹窗，验证通过后执行 */
  need(fn) {
    if (this.unlocked()) { fn && fn(); return; }
    this.open(fn);
  },

  open(fn) {
    if (document.getElementById("gateMask")) return;

    const mask = document.createElement("div");
    mask.id = "gateMask";
    mask.className = "gate-mask";
    mask.innerHTML = `
      <div class="gate-card" role="dialog" aria-modal="true" aria-labelledby="gateTitle">
        <button class="gate-x" aria-label="关闭">✕</button>
        <div class="gate-ic">
          <svg viewBox="0 0 24 24"><rect x="4" y="10" width="16" height="11" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/><circle cx="12" cy="15.5" r="1.6"/></svg>
        </div>
        <h3 id="gateTitle">访问验证</h3>
        <p class="gate-sub">
          请前往公众号「<b>${GATE_GZH}</b>」<br>发送「<b>${GATE_CMD}</b>」获取验证码
        </p>
        <div class="gate-qr" hidden>
          <img alt="公众号二维码">
          <span>长按识别 / 扫码关注</span>
        </div>
        <form class="gate-form" autocomplete="off">
          <input class="gate-input" type="text" inputmode="latin" maxlength="32"
                 placeholder="输入验证码" aria-label="验证码">
          <button class="gate-btn" type="submit">验证并进入</button>
        </form>
        <p class="gate-err" role="alert"></p>
        <p class="gate-foot">${GATE_DAYS > 0 ? `验证通过后 ${GATE_DAYS} 天内免重复输入` : "每次访问都需要验证"}</p>
      </div>`;

    document.body.appendChild(mask);
    document.body.style.overflow = "hidden";
    requestAnimationFrame(() => mask.classList.add("show"));

    const card = mask.querySelector(".gate-card");
    const input = mask.querySelector(".gate-input");
    const err = mask.querySelector(".gate-err");

    // 二维码：存在才显示（按页面所在层级解析路径）
    const qr = mask.querySelector(".gate-qr");
    const img = qr.querySelector("img");
    img.onload = () => { if (img.naturalWidth > 1) qr.hidden = false; };
    img.onerror = () => { qr.hidden = true; };
    img.src = (location.pathname.includes("/naoku/") ? "../assets/" : "assets/") + GATE_QR;

    const close = () => {
      mask.classList.remove("show");
      document.body.style.overflow = "";
      setTimeout(() => mask.remove(), 220);
    };

    mask.querySelector(".gate-x").onclick = close;
    mask.onclick = (e) => { if (e.target === mask) close(); };

    const submit = (e) => {
      if (e) e.preventDefault();
      const v = input.value.trim();
      if (!v) { err.textContent = "请输入验证码"; card.classList.add("shake"); setTimeout(() => card.classList.remove("shake"), 400); return; }
      if (!GATE_KEYS.includes(gateHash(v))) {
        err.textContent = "验证码不正确，请核对后重试";
        card.classList.add("shake");
        setTimeout(() => card.classList.remove("shake"), 400);
        input.select();
        return;
      }
      try { localStorage.setItem(GATE_STORE, String(Date.now())); } catch (e2) {}
      mask.querySelector(".gate-btn").textContent = "验证通过 ✓";
      setTimeout(() => {
        close();
        fn && fn();
      }, 260);
    };

    mask.querySelector(".gate-form").onsubmit = submit;
    setTimeout(() => input.focus(), 260);
  },
};

window.Gate = Gate;

/* 脑库详情页链接统一拦截：未解锁时先弹验证，通过后再跳转 */
document.addEventListener("click", (e) => {
  const a = e.target && e.target.closest && e.target.closest('a[href*="note.html"]');
  if (!a) return;
  if (Gate.unlocked()) return;
  e.preventDefault();
  Gate.need(() => { location.href = a.getAttribute("href"); });
}, true);
