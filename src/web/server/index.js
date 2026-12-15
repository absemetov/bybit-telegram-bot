import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import jwt from "jsonwebtoken";
import { bybitUsers } from "./bybitV5.js";
import Ticker from "./Ticker.js";
import { startScanner, stopScanner, getScannerStatus } from "./schedule.js";
import dotenv from "dotenv";
dotenv.config();
const app = express();
app.use(cors());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(express.json());
startScanner();
//firebase rest api
async function firebaseRequest(endpoint, body) {
  const url = `https://identitytoolkit.googleapis.com/v1/${endpoint}?key=${process.env.FIREBASE_API_KEY}`;
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) {
    const error = data.error || { message: "Unknown error" };
    throw new Error(error.message);
  }
  return data;
}
// ===== Middleware JWT =====
function auth(req, res, next) {
  const authHeader = req.get("authorization");
  const bybitUser = req.get("bybitUser");
  req.bybitUser = bybitUser;
  const token = authHeader && authHeader.split(" ")[1];
  if (!token) {
    return res.status(401).json({ error: "Токен не предоставлен" });
  }
  jwt.verify(token, process.env.TELEGRAM_BOT_TOKEN, (err, user) => {
    if (err) {
      return res.status(403).json({ error: "Неверный или просроченный токен" });
    }
    req.user = user;
    next();
  });
}
//scaner
app.get("/api/scanner/status", (req, res) => {
  res.json({ running: getScannerStatus() });
});

app.post("/api/scanner/start", (req, res) => {
  startScanner();
  res.json({ running: true });
});

app.post("/api/scanner/stop", (req, res) => {
  stopScanner();
  res.json({ running: false });
});

app.get("/api/health", (req, res) =>
  res.json({ status: "ok", uptime: process.uptime() }),
);
//new firebase rest api auth
app.post("/api/login", async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: "Email and Pass not set" });
  }
  try {
    const data = await firebaseRequest("accounts:signInWithPassword", {
      email,
      password,
      returnSecureToken: true,
    });
    const payload = {
      userId: data.localId,
      email: data.email,
    };
    const token = jwt.sign(payload, process.env.TELEGRAM_BOT_TOKEN);
    res.json({ token, email });
  } catch {
    res.status(401).json({ error: "Неверный email или пароль" });
  }
});
app.post("/api/profile", auth, (req, res) => {
  res.json({ email: req.user.email, userId: req.user.userId });
});
//new route vite chart:load
app.post("/api/:symbol/info", auth, async (req, res) => {
  try {
    const { symbol } = req.params;
    const info = await Ticker.getInfo(symbol, req.bybitUser);
    return res.json(info);
  } catch (error) {
    return res.status(422).json({ message: error.message });
  }
});
//New set triggers 17/04/2026 vite
app.post("/api/tickers", auth, async (req, res) => {
  const { direction, lastVisibleId, tab, limit = 10 } = req.query;
  const data = await Ticker.paginate(
    +limit,
    direction,
    lastVisibleId,
    tab,
    req.bybitUser,
  );
  return res.json(data);
});
//AlgoTrading
//set fixed levels
app.post("/api/set-fixed-levels/:symbol", auth, async (req, res) => {
  try {
    const { symbol } = req.params;
    const { support, resistance, triggersCount, triggersStep, size, trend } =
      req.body;
    await Ticker.update(symbol, {
      [`${req.bybitUser}SupportPrice`]: support,
      [`${req.bybitUser}ResistancePrice`]: resistance,
    });
    let triggersBuy = {};
    let triggersSell = {};
    if (trend === "flat" || trend === "up") {
      triggersBuy = await Ticker.setTriggers(
        symbol,
        support,
        req.bybitUser,
        triggersStep,
        size,
        triggersCount,
        "Buy",
      );
    }
    if (trend === "flat" || trend === "down") {
      triggersSell = await Ticker.setTriggers(
        symbol,
        resistance,
        req.bybitUser,
        triggersStep,
        size,
        triggersCount,
        "Sell",
      );
    }
    return res.json({ triggersBuy, triggersSell });
  } catch (error) {
    return res.status(422).json({ message: error.message });
  }
});
app.post("/api/algo-trading/:symbol", auth, async (req, res) => {
  try {
    const { symbol } = req.params;
    const {
      size,
      attemptsCount,
      timeframe,
      trend,
      priceScale,
      candlesCount,
      touchesCount,
      candlePart,
      triggersCount,
      triggersStep,
      autoTp,
      autoPart,
      longTp,
      longPart,
      longSl,
      longBreakeven,
      longTrailing,
      shortTp,
      shortPart,
      shortSl,
      shortBreakeven,
      shortTrailing,
    } = req.body;
    //anti-degen check
    const winRate = await bybitUsers[req.bybitUser].getDailyWinRate(1);
    const DAILY_LOSS_LIMIT = parseFloat(process.env.DAILY_LOSS_LIMIT) || 50;
    if (
      winRate[0].totalPnl < -DAILY_LOSS_LIMIT &&
      attemptsCount > 0 &&
      attemptsCount !== 6
    ) {
      throw new Error(
        `🛑 Anti-Degen daily loss more ${DAILY_LOSS_LIMIT}$: DailyWinRate is ${winRate[0].totalPnl.toFixed(1)}$. Algotrading stoped!`,
      );
    }
    await Ticker.update(symbol, {
      [req.bybitUser]: {
        attemptsCount,
        timeframe,
        trend,
        size,
        candlesCount,
        touchesCount,
        candlePart,
        triggersCount,
        triggersStep,
        autoTp,
        autoPart,
        longTp,
        longPart,
        longSl,
        longBreakeven,
        longTrailing,
        shortTp,
        shortPart,
        shortSl,
        shortBreakeven,
        shortTrailing,
      },
      [`${req.bybitUser}TriggersBuy`]: {},
      [`${req.bybitUser}TriggersSell`]: {},
    });
    //clear orders
    await bybitUsers[req.bybitUser].cancelAllOrders(symbol, "Buy");
    await bybitUsers[req.bybitUser].cancelAllOrders(symbol, "Sell");
    await bybitUsers[req.bybitUser].setDefaultTpPartSl(
      symbol,
      size,
      longTp,
      longPart,
      longSl,
      shortTp,
      shortPart,
      shortSl,
      priceScale,
    );
    return res.json({ ok: "Goodluck!" });
  } catch (error) {
    return res.status(422).json({ message: error.message });
  }
});
//get limit orders
app.post("/api/orders", auth, async (req, res) => {
  try {
    const { cursor } = req.body;
    const response = await bybitUsers[req.bybitUser].getLimitOrders(cursor);
    return res.json(response);
  } catch (error) {
    return res.status(422).json({ message: error.message });
  }
});
//cancel all order
app.post("/api/order/cancel-all/:symbol/:side", auth, async (req, res) => {
  try {
    const { symbol, side } = req.params;
    await bybitUsers[req.bybitUser].cancelAllOrders(symbol, side);
    const orders = await bybitUsers[req.bybitUser].getTickerOrders(symbol);
    const response = await bybitUsers[req.bybitUser].getLimitOrders();
    return res.json({ ...response, tickerOrders: orders.all });
  } catch (error) {
    return res.status(422).json({ message: error.message });
  }
});
//cancel order
app.post("/api/order/cancel/:symbol", auth, async (req, res) => {
  try {
    const { symbol } = req.params;
    const { orderId } = req.body;
    await bybitUsers[req.bybitUser].cancelOrder(symbol, orderId);
    const response = await bybitUsers[req.bybitUser].getLimitOrders();
    const orders = await bybitUsers[req.bybitUser].getTickerOrders(symbol);
    return res.json({ ...response, tickerOrders: orders.all });
  } catch (error) {
    return res.status(422).json({ message: error.message });
  }
});
//get positions
app.post("/api/positions", auth, async (req, res) => {
  try {
    const { cursor } = req.body;
    const response = await bybitUsers[req.bybitUser].getPositions(cursor);
    return res.json(response);
  } catch (error) {
    return res.status(422).json({ message: error.message });
  }
});
//cancel position
app.post("/api/position/close/:symbol", auth, async (req, res) => {
  try {
    const { symbol } = req.params;
    const { side, qty } = req.body;
    await bybitUsers[req.bybitUser].closePosition(symbol, side, qty);
    const response = await bybitUsers[req.bybitUser].getPositions();
    return res.json(response);
  } catch (error) {
    return res.status(422).json({ message: error.message });
  }
});
//get PnL
app.post("/api/positions-history/:symbol?", auth, async (req, res) => {
  try {
    const { symbol } = req.params;
    const { cursor } = req.body;
    const closedPositions = await bybitUsers[
      req.bybitUser
    ].getClosedPositionsHistory(symbol, cursor);
    return res.json(closedPositions);
  } catch (error) {
    return res.status(422).json({ message: error.message });
  }
});
//win rate
app.post("/api/win-rate/:symbol?", auth, async (req, res) => {
  try {
    const { symbol } = req.params;
    const { page = 1 } = req.body;
    const winRate = await bybitUsers[req.bybitUser].getDailyWinRate(
      page,
      symbol,
    );
    return res.json(winRate);
  } catch (error) {
    return res.status(422).json({ message: error.message });
  }
});
//create ticker
app.post("/api/create/", auth, async (req, res) => {
  try {
    let { symbol } = req.body;
    symbol = symbol.trim().toUpperCase();
    // Если нет суффикса USDT, добавляем
    if (!symbol.endsWith("USDT")) {
      symbol = symbol + "USDT";
    }
    await Ticker.create(symbol);
    return res.json({ create: true });
  } catch (error) {
    return res.status(422).json({ message: error.message });
  }
});
//edit ticker
app.post("/api/edit/:symbol", auth, async (req, res) => {
  try {
    const { symbol } = req.params;
    const { fieldName, fieldData } = req.body;
    await Ticker.updateField(symbol, fieldName, fieldData);
    return res.json({ ok: "ok" });
  } catch (error) {
    return res.status(422).json({ message: error.message });
  }
});
//delete ticker
app.post("/api/delete/:symbol", auth, async (req, res) => {
  try {
    const { symbol } = req.params;
    await Ticker.delete(symbol);
    return res.json({ deleted: "ok" });
  } catch (error) {
    return res.status(422).json({ message: error.message });
  }
});
//run app
app.listen(process.env.PORT, () => {
  console.log(`Anti-Degen bot v3.1.8 listening on port ${process.env.PORT}`);
});
