"use strict";

/* ============ 状态 ============ */
const S = {
  cats: [],
  files: new Map(),      // catId -> {files, is_img}
  idx: null,             // 搜索索引
  curCat: null,
  curQ: "",
  curPage: 1,
  PAGE: 50,
  searchQ: "",
  idxLoading: null,
};

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const enc = encodeURIComponent;

const fmtSize = b =>
  b >= 1048576 ? (b / 1048576).toFixed(1) + " MB"
  : b >= 1024 ? (b / 1024).toFixed(0) + " KB"
  : b + " B";

const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function toast(msg, ms = 2600) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove("show"), ms);
}

async function jget(url) {
  const r = await fetch(url, { cache: "force-cache" });
  if (!r.ok) throw new Error(url + " " + r.status);
  return r.json();
}

/* ============ 目录 ============ */
async function loadCatalog() {
  const grid = $("#grid");
  grid.innerHTML = Array.from({ length: 6 }, () => '<div class="sk"></div>').join("");
  try {
    const d = await jget("api/catalog.json");
    S.cats = d.categories;
    $("#stCats").textContent = d.total.cats;
    $("#stFiles").textContent = d.total.count.toLocaleString();
    $("#stSize").textContent = fmtSize(d.total.size);
    $("#heroCount").textContent = d.total.count.toLocaleString();

    grid.innerHTML = d.categories.map((c, i) => {
      const no = (c.id.match(/^\d+/) || ["0" + (i + 1)])[0];
      return `<button class="cat-card" style="animation-delay:${Math.min(i * 45, 420)}ms"
        onclick="openCat('${esc(c.id)}')">
        <div class="cat-top"><span class="cat-no">${esc(no)}</span><span class="cat-ic">${c.id.startsWith("90") ? "🖼" : "📄"}</span></div>
        <h3>${esc(c.name)}</h3>
        <div class="cat-meta"><span><b>${c.count}</b> 份</span><span>${fmtSize(c.size)}</span></div>
        <div class="cat-foot"><span>浏览试卷</span><span class="open-arr">→</span></div>
      </button>`;
    }).join("");
  } catch (e) {
    grid.innerHTML = '<div class="empty"><div class="big">⚠️</div>目录加载失败，请通过本地服务打开页面</div>';
  }
}

/* ============ 抽屉 ============ */
async function ensureFiles(cat) {
  if (S.files.has(cat)) return S.files.get(cat);
  const d = await jget(`api/files/${enc(cat)}.json`);
  S.files.set(cat, d);
  return d;
}

async function openCat(cat) {
  S.curCat = cat;
  S.curQ = "";
  S.curPage = 1;
  $("#drQ").value = "";
  const c = S.cats.find(x => x.id === cat);
  $("#drTitle").textContent = c ? c.name : cat;
  $("#drCnt").textContent = "";
  $("#drBody").innerHTML = '<div class="empty"><span class="spin"></span></div>';
  $("#drPager").innerHTML = "";
  $("#drawerMask").classList.add("show");
  $("#drawer").classList.add("show");
  document.body.style.overflow = "hidden";
  await renderList();
}

function closeDrawer() {
  $("#drawer").classList.remove("show");
  $("#drawerMask").classList.remove("show");
  document.body.style.overflow = "";
}

function filtered() {
  const d = S.files.get(S.curCat);
  if (!d) return [];
  const q = S.curQ.toLowerCase();
  return q ? d.files.filter(f => f.n.toLowerCase().includes(q)) : d.files;
}

async function renderList() {
  let d;
  try { d = await ensureFiles(S.curCat); }
  catch (e) { $("#drBody").innerHTML = '<div class="empty">加载失败</div>'; return; }

  const rows = filtered();
  $("#drCnt").textContent = `共 ${rows.length} 份`;

  if (!rows.length) {
    $("#drBody").innerHTML = '<div class="empty"><div class="big">🔍</div>没有匹配的试卷</div>';
    $("#drPager").innerHTML = "";
    return;
  }

  const per = S.PAGE;
  const pages = Math.ceil(rows.length / per);
  if (S.curPage > pages) S.curPage = pages;
  const slice = rows.slice((S.curPage - 1) * per, S.curPage * per);

  $("#drBody").innerHTML = slice.map(f => {
    const meta = d.is_img ? "" : `${fmtSize(f.s)}${f.q ? " · " + f.q + " 题" : ""}${f.y ? " · " + f.y : ""}`;
    const ic = d.is_img ? "IMG" : "MD";
    return `<div class="f-row">
      <span class="f-ic">${ic}</span>
      <div class="f-name"><span class="t" title="${esc(f.n)}">${esc(f.n)}</span><span class="m">${meta}</span></div>
      <button class="mini" onclick="preview('${esc(S.curCat)}','${esc(f.n)}')">预览</button>
      <button class="mini fill" onclick="downloadFile('${esc(S.curCat)}','${esc(f.n)}',${d.is_img})">下载</button>
    </div>`;
  }).join("");

  if (pages > 1) {
    let html = `<button class="pg" ${S.curPage <= 1 ? "disabled" : ""} onclick="goto(${S.curPage - 1})">‹</button>`;
    let last = 0;
    for (let p = 1; p <= pages; p++) {
      if (!(p === 1 || p === pages || Math.abs(p - S.curPage) <= 2)) continue;
      if (p - last > 1) html += '<span class="pg-info">…</span>';
      html += `<button class="pg ${p === S.curPage ? "cur" : ""}" onclick="goto(${p})">${p}</button>`;
      last = p;
    }
    html += `<button class="pg" ${S.curPage >= pages ? "disabled" : ""} onclick="goto(${S.curPage + 1})">›</button>`;
    html += `<span class="pg-info">${S.curPage} / ${pages}</span>`;
    $("#drPager").innerHTML = html;
  } else {
    $("#drPager").innerHTML = `<span class="pg-info">${rows.length} 份</span>`;
  }
  $("#drBody").scrollTop = 0;
}

function goto(p) { S.curPage = p; renderList(); }

/* ============ 预览 ============ */
function preview(cat, name) {
  Gate.need(() => doPreview(cat, name));
}

async function doPreview(cat, name) {
  const d = S.files.get(cat);
  const isImg = (d && d.is_img) || cat.startsWith("90");
  $("#mdTitle").textContent = name.replace(/\.md$/, "");
  $("#mdBody").innerHTML = '<div class="empty"><span class="spin"></span></div>';
  $("#mdDl").onclick = () => downloadFile(cat, name, isImg);

  $("#drawer").classList.remove("show");
  $("#drawerMask").classList.remove("show");
  $("#modalMask").classList.add("show");
  $("#modal").classList.add("show");
  document.body.style.overflow = "hidden";

  try {
    if (isImg) {
      $("#mdBody").innerHTML = `<div class="md"><p style="justify-content:center"><img src="uploads/图片/${enc(name)}" alt="${esc(name)}"></p></div>`;
    } else {
      const r = await fetch(`tiku/${enc(cat)}/@${enc(name)}`);
      if (!r.ok) throw new Error(r.status);
      const md = await r.text();
      $("#mdBody").innerHTML = `<div class="md">${marked.parse(md)}</div>`;
      decorate($("#mdBody"));
    }
    $("#mdBody").scrollTop = 0;
  } catch (e) {
    $("#mdBody").innerHTML = '<div class="empty"><div class="big">⚠️</div>预览加载失败</div>';
  }
}

function decorate(root) {
  root.querySelectorAll(".md li > strong:first-child").forEach(st => {
    let n = st.nextSibling;
    while (n && n.nodeType === 3 && !n.textContent.trim()) n = n.nextSibling;
    if (n && n.nodeType === 3) n.textContent = n.textContent.replace(/^[.．、]\s*/, "");
  });
  root.querySelectorAll(".md p").forEach(p => {
    const t = (p.textContent || "").trim();
    if (/^答案[：:]/.test(t) && t.length <= 24) p.classList.add("ans");
    else if (t === "官方解析" || t === "解析") p.classList.add("sec");
  });
}

function closePreview() {
  $("#modal").classList.remove("show");
  $("#modalMask").classList.remove("show");
  document.body.style.overflow = "";
  $("#mdBody").innerHTML = "";
}

/* ============ 下载 ============ */
function downloadFile(cat, name, isImg) {
  Gate.need(() => {
    const url = isImg
      ? `uploads/图片/${enc(name)}`
      : `tiku/${enc(cat)}/${enc(name)}`;
    const a = document.createElement("a");
    a.href = url;
    a.download = name.split("/").pop();
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast("开始下载：" + name.split("/").pop());
  });
}

function downloadCat() {
  if (!S.curCat) return;
  Gate.need(() => {
    toast("正在准备压缩包…");
    const a = document.createElement("a");
    a.href = `zip/${enc(S.curCat)}.zip`;
    a.download = "";
    document.body.appendChild(a);
    a.click();
    a.remove();
  });
}

function downloadAll(btn) {
  Gate.need(() => {
    btn.disabled = true;
    toast("正在打包全部资料，请稍候…");
    const a = document.createElement("a");
    a.href = "zip/全部资料.zip";
    a.download = "";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => { btn.disabled = false; }, 4000);
  });
}

/* ============ 搜索 ============ */
async function loadIndex() {
  if (S.idx) return S.idx;
  if (S.idxLoading) return S.idxLoading;
  S.idxLoading = (async () => {
    const shards = await Promise.all(
      S.cats.map(c => jget(`api/search/${enc(c.id)}.json`).catch(() => []))
    );
    const flat = [];
    shards.forEach(rows => flat.push(...rows));
    S.idx = flat;
    return flat;
  })();
  return S.idxLoading;
}

function heroSearch(e) {
  if (e) e.preventDefault();
  const v = ($("#heroQ").value || "").trim();
  if (!v) return;
  $("#q").value = v;
  runSearch(v);
  document.getElementById("categories").scrollIntoView({ behavior: "smooth" });
}

function goHome(e) {
  if (e) e.preventDefault();
  $("#searchView").style.display = "none";
  $("#grid").style.display = "";
  $("#q").value = "";
  const hq = $("#heroQ"); if (hq) hq.value = "";
  document.body.classList.remove("searching");
  location.hash = "";
  window.scrollTo({ top: 0, behavior: "smooth" });
}

let srTimer = null;
async function runSearch(v) {
  const grid = $("#grid");
  const view = $("#searchView");
  grid.style.display = "none";
  view.style.display = "block";
  document.body.classList.add("searching");
  $("#srTitle").textContent = `“${v}” 的搜索结果`;
  $("#srMeta").textContent = "";
  $("#srList").innerHTML = '<div class="empty"><span class="spin"></span></div>';
  window.scrollTo({ top: 0 });

  try {
    const idx = await loadIndex();
    const terms = v.toLowerCase().split(/\s+/).filter(Boolean);
    const all = s => terms.every(t => s.includes(t));
    const hits = [];
    for (const [cat, name, text] of idx) {
      const nHit = all(name.toLowerCase());
      const cHit = all(cat.toLowerCase());
      if (nHit || cHit || all(text)) {
        hits.push({ cat, name, text, rank: nHit ? 2 : cHit ? 1 : 0 });
      }
    }
    hits.sort((a, b) => b.rank - a.rank);
    $("#srMeta").textContent = `命中 ${hits.length} 份${hits.length > 200 ? "，显示前 200 份" : ""}`;

    if (!hits.length) {
      $("#srList").innerHTML = '<div class="empty"><div class="big">🔍</div>没有找到相关内容，换个关键词试试</div>';
      return;
    }
    const kw = terms.slice().sort((a, b) => b.length - a.length)[0] || v;
    const re = new RegExp("(" + kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "gi");
    const catName = id => (S.cats.find(c => c.id === id) || {}).name || id;
    const isImgCat = id => id.startsWith("90");

    $("#srList").innerHTML = hits.slice(0, 200).map(h => `
      <div class="sr-row">
        <span class="sr-tag">${esc(catName(h.cat))}</span>
        <span class="sr-name" title="${esc(h.name)}">${esc(h.name).replace(re, "<mark>$1</mark>")}</span>
        <span class="sr-act">
          <button class="mini" onclick="preview('${esc(h.cat)}','${esc(h.name)}')">预览</button>
          <button class="mini fill" onclick="downloadFile('${esc(h.cat)}','${esc(h.name)}',${isImgCat(h.cat)})">下载</button>
        </span>
        ${snip(h.text, v) ? `<span class="sr-snip">${snip(h.text, v)}</span>` : ""}
      </div>`).join("");
  } catch (e) {
    $("#srList").innerHTML = '<div class="empty"><div class="big">⚠️</div>搜索索引加载失败</div>';
  }
}

function snip(text, q) {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) {
    // 命中分类而非正文时，展示开篇内容作为预览
    return text ? "…" + esc(text.slice(0, 56)) + (text.length > 56 ? "…" : "") : "";
  }
  let s = Math.max(0, i - 16);
  // 向左找到句读，避免从词中间切
  const leftStop = Math.max(0, i - 40);
  for (let k = i; k > leftStop; k--) {
    if ("。；;！!？?\n".includes(text[k])) { s = k + 1; break; }
  }
  let e = Math.min(text.length, s + 60);
  const rightStop = Math.min(text.length, s + 90);
  for (let k = e; k < rightStop; k++) {
    if ("。；;！!？?".includes(text[k])) { e = k + 1; break; }
  }
  return (s > 0 ? "…" : "") + esc(text.slice(s, e)) + (e < text.length ? "…" : "");
}

/* ============ 事件 ============ */
$("#q").addEventListener("input", e => {
  clearTimeout(srTimer);
  const v = e.target.value.trim();
  srTimer = setTimeout(() => {
    if (!v) { $("#searchView").style.display = "none"; $("#grid").style.display = ""; return; }
    runSearch(v);
  }, 260);
});

$("#q").addEventListener("keydown", e => {
  if (e.key === "Escape") goHome();
});

$("#drQ").addEventListener("input", e => {
  clearTimeout(S._dt);
  S._dt = setTimeout(() => { S.curQ = e.target.value.trim(); S.curPage = 1; renderList(); }, 200);
});

document.addEventListener("keydown", e => {
  if (e.key === "Escape") { closePreview(); closeDrawer(); }
  if (e.key === "/" && document.activeElement.tagName !== "INPUT") {
    e.preventDefault(); $("#q").focus();
  }
});

/* 图片分类需要在预览时先加载文件表，做一次预取 */
async function prefetchImageCat() {
  const c = S.cats.find(x => x.id.startsWith("90"));
  if (c) ensureFiles(c.id).catch(() => {});
}

loadCatalog().then(async () => {
  await prefetchImageCat();
  // 支持 ?cat=01-政治理论 或 ?cat=…&f=… 直接定位
  const p = new URLSearchParams(location.search);
  const cat = p.get("cat");
  if (cat && S.cats.some(c => c.id === cat)) {
    await openCat(cat);
    const f = p.get("f");
    if (f) {
      const d = S.files.get(cat);
      if (d && d.files.some(x => x.n === f)) preview(cat, f);
    }
  }
});


// 移动端 hero 搜索占位文案缩短，避免被截断
if (window.innerWidth < 720) {
  const hq0 = document.getElementById("heroQ");
  if (hq0) hq0.placeholder = "搜索试卷、题干、年份";
}
