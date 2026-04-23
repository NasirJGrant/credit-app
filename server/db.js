const fs = require("fs");
const path = require("path");

const DB_FILE = path.join(__dirname, "data.json");

function seedData() {
  const today = new Date();
  const day = (offset) => {
    const d = new Date(today);
    d.setDate(d.getDate() - offset);
    return d.toISOString();
  };
  const transactions = [
    { id: "s1", amount: 45.0, category: "Food", type: "purchase", date: day(20) },
    { id: "s2", amount: 18.5, category: "Transport", type: "purchase", date: day(18) },
    { id: "s3", amount: 120.0, category: "Books", type: "purchase", date: day(16) },
    { id: "s4", amount: 60.0, category: "Payment", type: "payment", date: day(14) },
    { id: "s5", amount: 32.0, category: "Entertainment", type: "purchase", date: day(12) },
    { id: "s6", amount: 14.99, category: "Subscriptions", type: "purchase", date: day(10) },
    { id: "s7", amount: 80.0, category: "Payment", type: "payment", date: day(7) },
    { id: "s8", amount: 27.5, category: "Food", type: "purchase", date: day(5) },
    { id: "s9", amount: 55.0, category: "Shopping", type: "purchase", date: day(3) },
    { id: "s10", amount: 40.0, category: "Payment", type: "payment", date: day(1) },
  ];
  const scoreHistory = [];
  for (let i = 21; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const cutoff = d.getTime();
    const txSoFar = transactions.filter((t) => new Date(t.date).getTime() <= cutoff);
    scoreHistory.push({
      date: d.toISOString().slice(0, 10),
      score: computeScore(txSoFar, 1000),
    });
  }
  return { creditLimit: 1000, transactions, scoreHistory };
}

function load() {
  try {
    if (!fs.existsSync(DB_FILE)) {
      const seeded = seedData();
      save(seeded);
      return seeded;
    }
    return JSON.parse(fs.readFileSync(DB_FILE, "utf-8"));
  } catch (e) {
    console.error("DB load error:", e);
    return seedData();
  }
}

function save(data) {
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

function computeBalance(transactions) {
  let bal = 0;
  for (const t of transactions) {
    if (t.type === "payment") bal -= Number(t.amount);
    else bal += Number(t.amount);
  }
  return Math.max(0, Math.round(bal * 100) / 100);
}

function computeUtilization(balance, limit) {
  if (!limit || limit <= 0) return 0;
  return Math.round((balance / limit) * 1000) / 10;
}

function computeScore(transactions, limit) {
  let score = 700;
  const balance = computeBalance(transactions);
  const util = computeUtilization(balance, limit);

  if (util > 30) score -= Math.min(150, Math.round((util - 30) * 2));
  else score += Math.min(40, Math.round((30 - util) * 1));

  const payments = transactions.filter((t) => t.type === "payment").length;
  score += Math.min(60, payments * 2);

  const purchases = transactions.filter((t) => t.type === "purchase").length;
  score -= Math.min(40, Math.floor(purchases / 3));

  if (score < 300) score = 300;
  if (score > 850) score = 850;
  return score;
}

function recordScoreSnapshot(data) {
  const score = computeScore(data.transactions, data.creditLimit);
  const today = new Date().toISOString().slice(0, 10);
  const idx = data.scoreHistory.findIndex((s) => s.date === today);
  if (idx >= 0) data.scoreHistory[idx].score = score;
  else data.scoreHistory.push({ date: today, score });
  if (data.scoreHistory.length > 60) data.scoreHistory = data.scoreHistory.slice(-60);
  return score;
}

module.exports = {
  load,
  save,
  seedData,
  computeBalance,
  computeUtilization,
  computeScore,
  recordScoreSnapshot,
};
