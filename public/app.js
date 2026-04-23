const API = "/api";

async function fetchData() {
  try {
    const r = await fetch(`${API}/data`);
    if (!r.ok) throw new Error("Network");
    return await r.json();
  } catch (e) {
    console.error("fetchData failed:", e);
    return null;
  }
}

function fmt(n) { return "$" + Number(n).toFixed(2); }

function scoreClass(score) {
  if (score >= 740) return "score-good";
  if (score >= 670) return "score-warn";
  return "score-bad";
}

function utilClass(util) {
  if (util > 50) return "bad";
  if (util > 30) return "warn";
  return "";
}

function showToast(toast, message, kind) {
  toast.className = "toast show " + kind;
  toast.textContent = message;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (toast.className = "toast"), 2800);
}

function setActiveNav() {
  const path = location.pathname.split("/").pop() || "index.html";
  document.querySelectorAll("nav.main-nav a").forEach((a) => {
    if (a.getAttribute("href") === path) a.classList.add("active");
  });
}

async function renderDashboard() {
  const d = await fetchData();
  if (!d) return showError("Could not load dashboard data.");

  const scoreEl = document.getElementById("score");
  scoreEl.textContent = d.score;
  scoreEl.className = "stat-value " + scoreClass(d.score);

  document.getElementById("balance").textContent = fmt(d.balance);
  document.getElementById("limit").textContent = fmt(d.creditLimit);
  document.getElementById("util").textContent = d.utilization + "%";

  const fill = document.getElementById("utilFill");
  fill.style.width = Math.min(100, d.utilization) + "%";
  fill.className = "util-gauge-fill " + utilClass(d.utilization);

  drawLineChart("scoreChart", d.scoreHistory);

  const ul = document.getElementById("recentTx");
  ul.innerHTML = "";
  d.transactions.slice(0, 6).forEach((t) => {
    const li = document.createElement("li");
    li.innerHTML = `
      <div>
        <div><strong>${escapeHtml(t.category)}</strong> <span class="tx-meta">(${t.type})</span></div>
        <div class="tx-meta">${new Date(t.date).toLocaleDateString()}</div>
      </div>
      <div class="tx-amt ${t.type}">${t.type === "payment" ? "−" : "+"}${fmt(t.amount)}</div>`;
    ul.appendChild(li);
  });
  if (!d.transactions.length) {
    ul.innerHTML = '<li class="tx-meta">No transactions yet. Add one to get started.</li>';
  }
}

function bindAddForm() {
  const form = document.getElementById("txForm");
  const toast = document.getElementById("toast");
  const amountErr = document.getElementById("amountError");

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    amountErr.textContent = "";
    const amt = parseFloat(form.amount.value);
    if (!amt || amt <= 0) {
      amountErr.textContent = "Please enter a positive amount.";
      form.amount.focus();
      return;
    }
    if (amt > 100000) {
      amountErr.textContent = "Amount is unrealistically large.";
      return;
    }
    const body = { amount: amt, category: form.category.value, type: form.type.value };
    try {
      const r = await fetch(`${API}/transaction`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const out = await r.json();
      if (out.success) {
        showToast(toast, "Transaction saved! View it on the dashboard.", "good");
        form.reset();
      } else {
        showToast(toast, out.error || "Error saving transaction.", "bad");
      }
    } catch (err) {
      showToast(toast, "Network error. Try again.", "bad");
    }
  });

  const lf = document.getElementById("limitForm");
  const limitErr = document.getElementById("limitError");
  if (lf) {
    lf.addEventListener("submit", async (e) => {
      e.preventDefault();
      limitErr.textContent = "";
      const lim = parseFloat(lf.creditLimit.value);
      if (!lim || lim <= 0) {
        limitErr.textContent = "Please enter a positive credit limit.";
        return;
      }
      try {
        const r = await fetch(`${API}/limit`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ creditLimit: lim }),
        });
        const out = await r.json();
        if (out.success) showToast(toast, "Credit limit updated!", "good");
        else showToast(toast, out.error || "Error updating limit.", "bad");
      } catch {
        showToast(toast, "Network error. Try again.", "bad");
      }
    });
  }

  const reset = document.getElementById("resetBtn");
  if (reset) {
    reset.addEventListener("click", async () => {
      if (!confirm("Reset all data back to the sample dataset?")) return;
      await fetch(`${API}/reset`, { method: "POST" });
      showToast(toast, "Demo data has been reset.", "good");
    });
  }
}

async function renderAnalytics() {
  const d = await fetchData();
  if (!d) return showError("Could not load analytics.");

  drawLineChart("trendChart", d.scoreHistory);
  drawBars("catBars", d.spendingByCategory);

  const totalSpent = d.transactions
    .filter((t) => t.type === "purchase")
    .reduce((s, t) => s + Number(t.amount), 0);
  const totalPaid = d.transactions
    .filter((t) => t.type === "payment")
    .reduce((s, t) => s + Number(t.amount), 0);

  document.getElementById("totalSpent").textContent = fmt(totalSpent);
  document.getElementById("totalPaid").textContent = fmt(totalPaid);
  document.getElementById("txCount").textContent = d.transactions.length;

  const ul = document.getElementById("allTx");
  ul.innerHTML = "";
  if (!d.transactions.length) {
    ul.innerHTML = '<li class="tx-meta">No transactions yet.</li>';
  } else {
    d.transactions.forEach((t) => {
      const li = document.createElement("li");
      li.innerHTML = `
        <div>
          <div><strong>${escapeHtml(t.category)}</strong> <span class="tx-meta">(${t.type})</span></div>
          <div class="tx-meta">${new Date(t.date).toLocaleString()}</div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          <span class="tx-amt ${t.type}">${t.type === "payment" ? "−" : "+"}${fmt(t.amount)}</span>
          <button class="tx-del" data-id="${t.id}" aria-label="Delete transaction">✕</button>
        </div>`;
      ul.appendChild(li);
    });
    ul.querySelectorAll(".tx-del").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!confirm("Delete this transaction?")) return;
        await fetch(`${API}/transaction/${btn.dataset.id}`, { method: "DELETE" });
        renderAnalytics();
      });
    });
  }
}

async function renderInsights() {
  const d = await fetchData();
  if (!d) return showError("Could not load insights.");

  const list = document.getElementById("insightList");
  list.innerHTML = "";
  d.insights.forEach((i) => {
    const div = document.createElement("div");
    div.className = "insight " + i.level;
    div.textContent = i.text;
    list.appendChild(div);
  });

  document.getElementById("currentScore").textContent = d.score;
  document.getElementById("currentUtil").textContent = d.utilization + "%";
  document.getElementById("currentBalance").textContent = fmt(d.balance);

  const form = document.getElementById("simForm");
  const simErr = document.getElementById("simError");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    simErr.textContent = "";
    const pay = parseFloat(form.payment.value);
    if (isNaN(pay) || pay < 0) {
      simErr.textContent = "Enter a payment of $0 or more.";
      return;
    }
    try {
      const r = await fetch(`${API}/simulate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payment: pay }),
      });
      const sim = await r.json();
      document.getElementById("simResult").style.display = "grid";
      document.getElementById("projBalance").textContent = fmt(sim.projected.balance);
      document.getElementById("projUtil").textContent = sim.projected.utilization + "%";
      document.getElementById("projScore").textContent = sim.projected.score;

      const dScore = sim.delta.score;
      const dEl = document.getElementById("deltaScore");
      dEl.textContent = (dScore >= 0 ? "+" : "") + dScore + " pts";
      dEl.className = dScore >= 0 ? "delta-good" : "delta-bad";

      const dUtil = sim.delta.utilization;
      const uEl = document.getElementById("deltaUtil");
      uEl.textContent = (dUtil >= 0 ? "+" : "") + dUtil + "%";
      uEl.className = dUtil <= 0 ? "delta-good" : "delta-bad";
    } catch {
      simErr.textContent = "Network error. Please try again.";
    }
  });
}

function drawLineChart(id, history) {
  const svg = document.getElementById(id);
  if (!svg) return;
  svg.innerHTML = "";
  const W = svg.clientWidth || 600;
  const H = 220;
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const padL = 36, padR = 16, padT = 16, padB = 28;

  if (!history || history.length === 0) {
    const t = document.createElementNS("http://www.w3.org/2000/svg", "text");
    t.setAttribute("x", W / 2); t.setAttribute("y", H / 2);
    t.setAttribute("text-anchor", "middle"); t.setAttribute("fill", "#94a3b8");
    t.textContent = "No score history yet — add a transaction to begin.";
    svg.appendChild(t);
    return;
  }

  const scores = history.map((h) => h.score);
  const min = Math.min(...scores, 600) - 10;
  const max = Math.max(...scores, 750) + 10;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;
  const xStep = history.length > 1 ? innerW / (history.length - 1) : 0;

  for (let i = 0; i < 4; i++) {
    const y = padT + (innerH / 3) * i;
    const v = Math.round(max - ((max - min) / 3) * i);
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("x1", padL); line.setAttribute("x2", W - padR);
    line.setAttribute("y1", y); line.setAttribute("y2", y);
    line.setAttribute("stroke", "#e2e8f0");
    svg.appendChild(line);
    const lbl = document.createElementNS("http://www.w3.org/2000/svg", "text");
    lbl.setAttribute("x", 4); lbl.setAttribute("y", y + 4);
    lbl.setAttribute("font-size", "10"); lbl.setAttribute("fill", "#94a3b8");
    lbl.textContent = v;
    svg.appendChild(lbl);
  }

  const labelIdx = history.length > 2 ? [0, Math.floor(history.length / 2), history.length - 1] : [0, history.length - 1];
  labelIdx.forEach((i) => {
    if (!history[i]) return;
    const x = padL + i * xStep;
    const t = document.createElementNS("http://www.w3.org/2000/svg", "text");
    t.setAttribute("x", x); t.setAttribute("y", H - 8);
    t.setAttribute("text-anchor", "middle");
    t.setAttribute("font-size", "10"); t.setAttribute("fill", "#94a3b8");
    const d = new Date(history[i].date);
    t.textContent = `${d.getMonth() + 1}/${d.getDate()}`;
    svg.appendChild(t);
  });

  const points = history.map((h, i) => {
    const x = padL + i * xStep;
    const y = padT + innerH * (1 - (h.score - min) / (max - min));
    return [x, y];
  });

  if (points.length > 1) {
    const dPath = points.map((p, i) => (i === 0 ? "M" : "L") + p[0] + "," + p[1]).join(" ");
    const areaD = dPath + ` L ${points[points.length - 1][0]},${padT + innerH} L ${points[0][0]},${padT + innerH} Z`;
    const area = document.createElementNS("http://www.w3.org/2000/svg", "path");
    area.setAttribute("d", areaD);
    area.setAttribute("fill", "#2563eb");
    area.setAttribute("opacity", "0.08");
    svg.appendChild(area);

    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", dPath);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "#2563eb");
    path.setAttribute("stroke-width", "2.5");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.appendChild(path);
  }

  points.forEach(([x, y], i) => {
    const c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    c.setAttribute("cx", x); c.setAttribute("cy", y); c.setAttribute("r", 3);
    c.setAttribute("fill", "#2563eb");
    const title = document.createElementNS("http://www.w3.org/2000/svg", "title");
    title.textContent = `${history[i].date}: ${history[i].score}`;
    c.appendChild(title);
    svg.appendChild(c);
  });
}

function drawBars(id, byCategory) {
  const wrap = document.getElementById(id);
  if (!wrap) return;
  wrap.innerHTML = "";
  const entries = Object.entries(byCategory);
  if (!entries.length) {
    wrap.innerHTML = '<p class="tx-meta">No spending data yet.</p>';
    return;
  }
  const max = Math.max(...entries.map(([, v]) => v));
  entries.sort((a, b) => b[1] - a[1]).forEach(([cat, val]) => {
    const row = document.createElement("div");
    row.className = "bar-row";
    row.innerHTML = `
      <div class="bar-cat">${escapeHtml(cat)}</div>
      <div class="bar-track"><div class="bar-fill" style="width:${(val / max) * 100}%"></div></div>
      <div class="bar-amt">${fmt(val)}</div>`;
    wrap.appendChild(row);
  });
}

function showError(msg) {
  const main = document.querySelector("main");
  if (main) {
    const div = document.createElement("div");
    div.className = "insight warning";
    div.textContent = msg;
    main.prepend(div);
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

document.addEventListener("DOMContentLoaded", () => {
  setActiveNav();
  const page = document.body.dataset.page;
  if (page === "dashboard") renderDashboard();
  if (page === "add") bindAddForm();
  if (page === "analytics") renderAnalytics();
  if (page === "insights") renderInsights();
});
