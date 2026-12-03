"use strict";

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const id = new URLSearchParams(location.search).get("id");

function boot() {
  if (window.Gate && !Gate.unlocked()) {
    Gate.need(render);
    return;
  }
  render();
}

async function render() {
  if (!id) {
    $("#title").textContent = "缺少笔记编号";
    $("#body").innerHTML = '<div class="empty">请从脑库首页或搜索结果进入</div>';
    return;
  }

  // 加载原始 text 取标题
  let raw;
  try {
    const r = await fetch(`notes/${encodeURIComponent(id)}.md`);
    if (!r.ok) throw new Error(r.status);
    raw = await r.text();
  } catch (e) {
    $("#title").textContent = "笔记加载失败";
    $("#body").innerHTML = '<div class="empty"><div class="big">⚠️</div>这篇笔记可能已被删除</div>';
    return;
  }

  let meta = {};
  const m = raw.match(/^<!--NK:(\{.*?\})-->\n/);
  if (m) {
    try { meta = JSON.parse(m[1]); } catch (e) {}
    raw = raw.slice(m[0].length);
  }

  // 标题
  const h1 = raw.match(/^#\s+(.+)$/m);
  let title = h1 ? h1[1].trim() : "笔记";
  if (title.includes(" / ")) title = title.split(" / ").pop();
  $("#title").textContent = title;
  document.title = title + " · 考点脑库";

  // 面包屑
  const crumbs = ['<a href="index.html">考点脑库</a>'];
  if (meta.m) crumbs.push(`<a href="index.html#/m/${encodeURIComponent(meta.m)}">${esc(meta.m)}</a>`);
  if (meta.c) crumbs.push(`<span>${esc(meta.c)}</span>`);
  $("#crumb").innerHTML = crumbs.join("<i>/</i>");

  // 类型标签
  const typeName = { "真题": "真题标注", "考点": "考点 MOC", "材料": "材料档案" }[meta.t] || "笔记";
  $("#meta").innerHTML = `<span class="nk-tag">${typeName}</span>` +
    (meta.m ? `<span class="nk-tag ghost">${esc(meta.m)}${meta.c ? " / " + esc(meta.c) : ""}</span>` : "");

  // 正文
  const html = marked.parse(raw);
  $("#body").innerHTML = html;
  decorate($("#body"));
  window.scrollTo({ top: 0 });
}

/* 把「答案」「易错点」「推理链」这类小标题做成区块 */
function decorate(root) {
  root.querySelectorAll("h2").forEach(h => {
    const t = h.textContent.trim();
    if (/推理链|最快解法|易错点|母题抽象|结构拆解|阅读陷阱|题干|真题|核心立场/.test(t)) {
      h.classList.add("nk-sec");
    }
  });
  root.querySelectorAll("li > strong:first-child").forEach(st => {
    let n = st.nextSibling;
    while (n && n.nodeType === 3 && !n.textContent.trim()) n = n.nextSibling;
    if (n && n.nodeType === 3) n.textContent = n.textContent.replace(/^[.．、]\s*/, "");
  });
  root.querySelectorAll("blockquote").forEach(b => b.classList.add("nk-quote"));
}

boot();
