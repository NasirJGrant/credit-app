const express = require("express");
const db = require("./db");

const router = express.Router();

router.get("/data", (req, res) => {
  const data = db.load();
  const balance = db.computeBalance(data.transactions);
  const utilization = db.computeUtilization(balance, data.creditLimit);
  const score = db.computeScore(data.transactions, data.creditLimit);

  const byCategory = {};
  for (const t of data.transactions) {
    if (t.type !== "purchase") continue;
    byCategory[t.category] = (byCategory[t.category] || 0) + Number(t.amount);
  }

  const insights = [];
  if (utilization > 50) {
    insights.push({
      level: "warning",
      text: "Your credit utilization is high. Lenders prefer it under 30% — paying down your balance can boost your score quickly.",
    });
  } else if (utilization > 30) {
    insights.push({
      level: "caution",
      text: "Utilization is creeping above 30%. Try to pay down a bit before the statement closes.",
    });
  } else {
    insights.push({
      level: "good",
      text: "Your utilization is in a healthy range — keep it up to protect your score.",
    });
  }

  const now = Date.now();
  const week = 7 * 24 * 60 * 60 * 1000;
  const last7 = data.transactions
    .filter((t) => t.type === "purchase" && now - new Date(t.date).getTime() <= week)
    .reduce((s, t) => s + Number(t.amount), 0);
  const prev7 = data.transactions
    .filter((t) => {
      const d = new Date(t.date).getTime();
      return t.type === "purchase" && now - d > week && now - d <= 2 * week;
    })
    .reduce((s, t) => s + Number(t.amount), 0);

  if (prev7 > 0 && last7 > prev7 * 1.25) {
    insights.push({
      level: "warning",
      text: `You spent $${last7.toFixed(2)} this week vs $${prev7.toFixed(2)} last week — a noticeable jump.`,
    });
  } else if (prev7 > 0 && last7 < prev7 * 0.75) {
    insights.push({
      level: "good",
      text: "Your spending dropped this week compared to last week. Your financial habits are improving!",
    });
  }

  if (data.scoreHistory.length >= 2) {
    const first = data.scoreHistory[0].score;
    const last = data.scoreHistory[data.scoreHistory.length - 1].score;
    if (last > first) {
      insights.push({
        level: "good",
        text: `Your score is up ${last - first} points since you started tracking. Keep it up!`,
      });
    } else if (last < first) {
      insights.push({
        level: "caution",
        text: `Your score has dropped ${first - last} points. Paying down your balance is the fastest way to recover.`,
      });
    }
  }

  const payments = data.transactions.filter((t) => t.type === "payment").length;
  if (payments === 0) {
    insights.push({
      level: "caution",
      text: "You haven't logged any payments yet. On-time payments are the single biggest factor in your credit score.",
    });
  }

  res.json({
    creditLimit: data.creditLimit,
    balance,
    utilization,
    score,
    transactions: data.transactions.slice().reverse(),
    scoreHistory: data.scoreHistory,
    spendingByCategory: byCategory,
    insights,
  });
});

router.post("/transaction", (req, res) => {
  const { amount, category, type } = req.body || {};
  const amt = Number(amount);
  if (!amt || amt <= 0 || isNaN(amt)) {
    return res.status(400).json({ error: "Amount must be a positive number." });
  }
  if (amt > 100000) {
    return res.status(400).json({ error: "Amount is unrealistically large." });
  }
  const validType = type === "payment" ? "payment" : "purchase";
  const cat = (category || (validType === "payment" ? "Payment" : "Other"))
    .toString()
    .trim()
    .slice(0, 40);

  const data = db.load();
  data.transactions.push({
    id: Date.now().toString(),
    amount: Math.round(amt * 100) / 100,
    category: cat,
    type: validType,
    date: new Date().toISOString(),
  });
  db.recordScoreSnapshot(data);
  db.save(data);

  res.json({ success: true });
});

router.post("/simulate", (req, res) => {
  const { payment } = req.body || {};
  const pay = Math.max(0, Number(payment) || 0);

  const data = db.load();
  const currentBalance = db.computeBalance(data.transactions);
  const currentUtil = db.computeUtilization(currentBalance, data.creditLimit);
  const currentScore = db.computeScore(data.transactions, data.creditLimit);

  const simulatedTx = data.transactions.concat([
    { amount: pay, category: "Payment", type: "payment", date: new Date().toISOString() },
  ]);
  const newBalance = db.computeBalance(simulatedTx);
  const newUtil = db.computeUtilization(newBalance, data.creditLimit);
  const newScore = db.computeScore(simulatedTx, data.creditLimit);

  res.json({
    current: { balance: currentBalance, utilization: currentUtil, score: currentScore },
    projected: { balance: newBalance, utilization: newUtil, score: newScore },
    delta: {
      balance: Math.round((newBalance - currentBalance) * 100) / 100,
      utilization: Math.round((newUtil - currentUtil) * 10) / 10,
      score: newScore - currentScore,
    },
  });
});

router.post("/limit", (req, res) => {
  const { creditLimit } = req.body || {};
  const lim = Number(creditLimit);
  if (!lim || lim <= 0 || isNaN(lim)) {
    return res.status(400).json({ error: "Credit limit must be a positive number." });
  }
  const data = db.load();
  data.creditLimit = lim;
  db.recordScoreSnapshot(data);
  db.save(data);
  res.json({ success: true });
});

router.post("/reset", (req, res) => {
  db.save(db.seedData());
  res.json({ success: true });
});

router.delete("/transaction/:id", (req, res) => {
  const data = db.load();
  const before = data.transactions.length;
  data.transactions = data.transactions.filter((t) => t.id !== req.params.id);
  if (data.transactions.length === before) {
    return res.status(404).json({ error: "Transaction not found." });
  }
  db.recordScoreSnapshot(data);
  db.save(data);
  res.json({ success: true });
});

module.exports = router;
