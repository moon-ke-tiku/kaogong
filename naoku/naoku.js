"use strict";

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const enc = encodeURIComponent;

const S = { tree: null, idx: null, loading: null, mod: null, cat: null };

async function jget(u) {
  const r = await fetch(u, { cache: "force-cache" });
  if (!r.ok) throw new Error(u + " " + r.status);
  return r.json();
}

/* ============ 首页 ============ */
async function boot() {
  try {
    S.tree = await jget("api/tree.json");
  } catch (e) {
    $("#modGrid").innerHTML = '<div class="empty">导航数据加载失败</div>';
    return;
  }
  const st = S.tree.stats || {};
  const nums = $("#nkStats").children;
  const set = (i, v) => { if (nums[i]) nums[i].querySelector("b").textContent = v; };
  set(0, (st.notes || 0).toLocaleString());
  set(1, (st.points || 0).toLocaleString());
  set(2, (st.materials || 0).toLocaleString());
  set(3, (st.links || 0).toLocaleString());

  $("#modGrid").innerHTML = S.tree.modules.map((m, i) => {
    const points = m.cats.reduce((a, c) => a + c.n, 0);
    const qs = m.cats.reduce((a, c) => a + (c.q || 0), 0);
    return `<a class="nk-mod" href="#/m/${enc(m.name)}" style="animation-delay:${i * 60}ms">
      <div class="nk-mod-top">
        <span class="nk-mod-k">${String(i + 1).padStart(2, "0")}</span>
        <span class="nk-mod-arr">↗</span>
      </div>
      <h3>${esc(m.name)}</h3>
      <div class="nk-mod-meta">
        <span><b>${m.cats.length}</b> 大类</span>
        <span><b>${points}</b> 考点</span>
        <span><b>${qs}</b> 题</span>
      </div>
    </a>`;
  }).join("");

  const guide = $("#guideLink");
  if (st.guide) guide.href = `note.html?id=${st.guide}`; else guide.style.display = "none";

  route();
}

/* ============ 模块视图 ============ */
function show(id) {
  const hv = $("#heroView");
  if (hv) hv.hidden = id !== "homeView";
  ["homeView", "modView", "srView"].forEach(v => { $("#" + v).hidden = v !== id; });
}

function heroSearch(e) {
  if (e) e.preventDefault();
  const el = $("#heroQ");
  const v = el ? el.value.trim() : "";
  if (!v) return;
  $("#q").value = v;
  search(v);
}

function route() {
  const h = decodeURIComponent(location.hash.replace(/^#\/?/, ""));
  const m = h.match(/^m\/(.+)$/);
  if (m) {
    const mod = S.tree.modules.find(x => x.name === m[1]);
    if (mod) return renderModule(mod);
  }
  show("homeView");
  $("#q").value = "";
  const hq = $("#heroQ"); if (hq) hq.value = "";
}

function renderModule(mod) {
  S.mod = mod;
  show("modView");
  $("#modCrumb").innerHTML = `<a href="#/">考点脑库</a><span>/</span><b>${esc(mod.name)}</b>`;
  $("#catBar").innerHTML = mod.cats.map((c, i) =>
    `<button class="nk-cat ${i === 0 ? "on" : ""}" data-cat="${esc(c.name)}">
       ${esc(c.name)}<i>${c.n}</i>
     </button>`).join("");
  $("#pointList").innerHTML = "";

  const btns = [...$("#catBar").querySelectorAll(".nk-cat")];
  btns.forEach(b => b.addEventListener("click", () => {
    btns.forEach(x => x.classList.toggle("on", x === b));
    renderCat(mod, mod.cats.find(c => c.name === b.dataset.cat));
  }));
  renderCat(mod, mod.cats[0]);
  window.scrollTo({ top: 0 });
}

const catCache = new Map();
const PER_PAGE = 40;

async function renderCat(mod, cat) {
  if (!cat) return;
  const key = mod.name + "-" + cat.name;
  S.curCatKey = key;              // 先占位，丢弃过期请求的返回
  const head = `<div class="nk-cat-head"><h2>${esc(cat.name)}</h2>
      <span>${cat.n} 个考点 · ${cat.q} 道真题</span></div>`;

  $("#pointList").innerHTML = head + '<div class="empty"><span class="spin"></span></div>';
  let points = catCache.get(key);
  if (!points) {
    try {
      const d = await jget(`api/points/${enc(key)}.json`);
      points = d.points;
      catCache.set(key, points);
    } catch (e) {
      $("#pointList").innerHTML = head + '<div class="empty">考点列表加载失败</div>';
      return;
    }
  }
  if (S.curCatKey !== key) return; // 期间已切到别的大类
  S.points = points;
  S.curCluster = "";
  S.catQ = "";
  S.curPage = 1;

  // 簇统计
  const cnt = new Map();
  for (const p of points) if (p.c) cnt.set(p.c, (cnt.get(p.c) || 0) + 1);
  S.clusters = [...cnt.entries()].sort((a, b) => b[1] - a[1]);
  // 只有单一簇（簇名即大类名）时不需要簇栏
  S.curCluster = S.clusters.length === 1 ? S.clusters[0][0] : "";
  S.curSub = "";

  $("#pointList").innerHTML = `
    ${head}
    <div class="nk-toolbar">
      <div class="nk-clusterbar" id="clusterBar"></div>
      <input id="catQ" class="nk-catq" type="search" placeholder="在本类 ${points.length} 个考点里筛…" autocomplete="off">
    </div>
    <div class="nk-subbar" id="subBar"></div>
    <div class="nk-list" id="pointRows"></div>
    <div class="nk-pager pager" id="catPager"></div>`;

  renderClusterBar();

  $("#catQ").addEventListener("input", e => {
    clearTimeout(S._t);
    S._t = setTimeout(() => { S.catQ = e.target.value.trim(); S.curPage = 1; renderRows(); }, 160);
  });

  renderSubBar();
  renderRows();
  window.scrollTo({ top: 0 });
}

function renderClusterBar() {
  const bar = $("#clusterBar");
  if (!bar) return;
  if (S.clusters.length <= 1) { bar.innerHTML = ""; bar.style.display = "none"; return; }
  bar.style.display = "";
  const total = S.points.length;
  bar.innerHTML =
    `<button class="nk-cl ${!S.curCluster ? "on" : ""}" data-c="">全部<i>${total}</i></button>` +
    S.clusters.map(([name, n]) =>
      `<button class="nk-cl ${S.curCluster === name ? "on" : ""}" data-c="${esc(name)}">${esc(name)}<i>${n}</i></button>`
    ).join("");
  bar.querySelectorAll(".nk-cl").forEach(b => b.addEventListener("click", () => {
    S.curCluster = b.dataset.c;
    S.curSub = "";
    S.curPage = 1;
    bar.querySelectorAll(".nk-cl").forEach(x => x.classList.toggle("on", x === b));
    renderSubBar();
    renderRows();
  }));
}

function renderSubBar() {
  const bar = $("#subBar");
  if (!bar) return;
  let subs = [];
  if (S.curCluster) {
    const cnt = new Map();
    for (const p of S.points) {
      if (p.c === S.curCluster && p.s) cnt.set(p.s, (cnt.get(p.s) || 0) + 1);
    }
    subs = [...cnt.entries()].sort((a, b) => b[1] - a[1]);
  }
  const total = S.curCluster ? S.points.filter(p => p.c === S.curCluster).length : 0;
  if (subs.length < 2 || total < 80) {
    bar.innerHTML = ""; bar.style.display = "none"; S.curSub = ""; return;
  }
  bar.style.display = "";
  bar.innerHTML =
    `<button class="nk-sb ${!S.curSub ? "on" : ""}" data-s="">全部<i>${total}</i></button>` +
    subs.map(([name, n]) =>
      `<button class="nk-sb ${S.curSub === name ? "on" : ""}" data-s="${esc(name)}">${esc(name)}<i>${n}</i></button>`
    ).join("");
  bar.querySelectorAll(".nk-sb").forEach(b => b.addEventListener("click", () => {
    S.curSub = b.dataset.s;
    S.curPage = 1;
    bar.querySelectorAll(".nk-sb").forEach(x => x.classList.toggle("on", x === b));
    renderRows();
  }));
}

function renderRows() {
  let rows = S.points;
  if (S.curCluster) rows = rows.filter(p => p.c === S.curCluster);
  if (S.curSub) rows = rows.filter(p => p.s === S.curSub);
  if (S.catQ) {
    const q = S.catQ.toLowerCase();
    rows = rows.filter(p => p.n.toLowerCase().includes(q));
  }
  rows = [...rows].sort((a, b) => (b.q - a.q) || a.n.localeCompare(b.n, "zh"));

  const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE));
  if (S.curPage > pages) S.curPage = pages;
  const slice = rows.slice((S.curPage - 1) * PER_PAGE, S.curPage * PER_PAGE);

  const box = $("#pointRows");
  if (!slice.length) {
    box.innerHTML = '<div class="empty"><div class="big">🔍</div>没有匹配的考点</div>';
    $("#catPager").innerHTML = "";
    return;
  }

  box.innerHTML = slice.map(p => `
    <a class="nk-row" href="note.html?id=${p.i}">
      <span class="nk-row-t">${esc(p.n)}</span>
      ${(S.curSub ? "" : (p.s || p.c)) ? `<span class="nk-row-c">${esc(S.curSub ? "" : (p.s || p.c))}</span>` : ""}
      <span class="nk-row-q">${p.q} 题</span>
      <span class="nk-row-a">→</span>
    </a>`).join("");

  // 分页
  const pager = $("#catPager");
  if (pages <= 1) {
    pager.innerHTML = `<span class="pg-info">共 ${rows.length} 个考点</span>`;
    return;
  }
  let html = `<button class="pg" ${S.curPage <= 1 ? "disabled" : ""} data-p="${S.curPage - 1}">‹</button>`;
  let last = 0;
  for (let i = 1; i <= pages; i++) {
    if (!(i === 1 || i === pages || Math.abs(i - S.curPage) <= 2)) continue;
    if (i - last > 1) html += '<span class="pg-info">…</span>';
    html += `<button class="pg ${i === S.curPage ? "cur" : ""}" data-p="${i}">${i}</button>`;
    last = i;
  }
  html += `<button class="pg" ${S.curPage >= pages ? "disabled" : ""} data-p="${S.curPage + 1}">›</button>`;
  html += `<span class="pg-info">第 ${S.curPage} / ${pages} 页 · ${rows.length} 个</span>`;
  pager.innerHTML = html;
  pager.querySelectorAll(".pg[data-p]").forEach(b => b.addEventListener("click", () => {
    S.curPage = +b.dataset.p;
    renderRows();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }));
}

/* ============ 搜索 ============ */
async function loadIndex() {
  if (S.idx) return S.idx;
  if (S.loading) return S.loading;
  S.loading = (async () => {
    const mods = S.tree.modules.map(m => m.name);
    const shards = await Promise.all(
      [...mods, "其他"].map(k => jget(`api/search/${enc(k)}.json`).catch(() => []))
    );
    S.idx = shards.flat();
    return S.idx;
  })();
  return S.loading;
}

let tmr = null;
$("#q").addEventListener("input", e => {
  clearTimeout(tmr);
  const v = e.target.value.trim();
  tmr = setTimeout(() => v ? search(v) : route(), 240);
});

async function search(v) {
  show("srView");
  $("#srTitle").textContent = `“${v}” 的搜索结果`;
  $("#srMeta").textContent = "";
  $("#srList").innerHTML = '<div class="empty"><span class="spin"></span></div>';
  window.scrollTo({ top: 0 });

  try {
    const idx = await loadIndex();
    const q = v.toLowerCase();
    const hits = [];
    for (const [id, mod, cat, title, text] of idx) {
      const t = title.toLowerCase().includes(q);
      const c = (mod + cat).toLowerCase().includes(q);
      if (t || c || text.includes(q)) hits.push({ id, mod, cat, title, text, r: t ? 2 : c ? 1 : 0 });
    }
    hits.sort((a, b) => b.r - a.r);
    $("#srMeta").textContent = `命中 ${hits.length} 篇${hits.length > 120 ? "，显示前 120 篇" : ""}`;
    if (!hits.length) {
      $("#srList").innerHTML = '<div class="empty"><div class="big">🔍</div>没有找到相关笔记</div>';
      return;
    }
    const re = new RegExp("(" + v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "gi");
    $("#srList").innerHTML = hits.slice(0, 120).map(h => `
      <a class="sr-row nk-sr" href="note.html?id=${h.id}">
        <span class="sr-tag">${esc(h.cat || h.mod || "笔记")}</span>
        <span class="sr-name">${esc(h.title).replace(re, "<mark>$1</mark>")}</span>
        <span class="sr-snip">${snip(h.text, v)}</span>
      </a>`).join("");
  } catch (e) {
    $("#srList").innerHTML = '<div class="empty">搜索索引加载失败</div>';
  }
}

function snip(text, q) {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return text ? "…" + esc(text.slice(0, 54)) + "…" : "";
  let s = Math.max(0, i - 14);
  for (let k = i; k > Math.max(0, i - 36); k--) {
    if ("。；;！!？?\n".includes(text[k])) { s = k + 1; break; }
  }
  let e = Math.min(text.length, s + 58);
  for (let k = e; k < Math.min(text.length, s + 84); k++) {
    if ("。；;！!？?".includes(text[k])) { e = k + 1; break; }
  }
  return (s > 0 ? "…" : "") + esc(text.slice(s, e)) + (e < text.length ? "…" : "");
}

window.addEventListener("hashchange", route);
boot();

if (window.innerWidth < 620) {
  const hq1 = document.getElementById("heroQ");
  if (hq1) hq1.placeholder = "搜索考点、题干、解法";
}
