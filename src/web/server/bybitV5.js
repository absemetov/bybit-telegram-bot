import { RestClientV5 } from "bybit-api";
import dotenv from "dotenv";
dotenv.config();
class UserAPI {
  constructor(restClient) {
    this.bybitClient = restClient;
  }
  //win rate
  async getDailyWinRate(days = 7, symbol = null) {
    const dailyStats = [];
    const currentDate = new Date();
    for (let i = 0; days - 1 >= i; i++) {
      const targetDate = new Date(currentDate);
      targetDate.setDate(targetDate.getDate() - i);
      const startOfDayMSK = new Date(targetDate);
      startOfDayMSK.setHours(0, 0, 0, 0);
      const endOfDayMSK = new Date(targetDate);
      endOfDayMSK.setHours(23, 59, 59, 999);
      const startTime = startOfDayMSK.getTime();
      const endTime = endOfDayMSK.getTime();
      let allTrades = [];
      let cursor;
      let page = 0;
      const maxPages = 20;
      const dateKey = startOfDayMSK.toLocaleDateString("ru-RU");
      try {
        let hasMorePages = true;
        while (hasMorePages) {
          const params = {
            category: "linear",
            startTime: startTime,
            endTime: endTime,
            limit: 100,
            cursor: cursor,
          };
          if (symbol) params.symbol = symbol;
          const response = await this.bybitClient.getClosedPnL(params);
          if (response.retCode !== 0) {
            console.error(`Ошибка для ${dateKey}:`, response.retMsg);
            break;
          }
          allTrades = [...allTrades, ...response.result.list];
          cursor = response.result.nextPageCursor;
          page++;
          hasMorePages =
            !!cursor && page < maxPages && response.result.list.length > 0;
        }
        if (allTrades.length > 0) {
          const profitableTrades = allTrades.filter(
            (trade) => parseFloat(trade.closedPnl) > 0,
          );
          const lossTrades = allTrades.filter(
            (trade) => parseFloat(trade.closedPnl) < 0,
          );
          const strictWinRate = (
            (profitableTrades.length / allTrades.length) *
            100
          ).toFixed(2);
          const total = {
            pnl: 0,
            lossPrcnt: 0,
            profPrcnt: 0,
          };
          const totalR = allTrades.reduce((acc, trade) => {
            acc.pnl = acc.pnl + +trade.closedPnl;
            const changePrcnt =
              Math.abs(
                (trade.avgExitPrice - trade.avgEntryPrice) /
                  trade.avgEntryPrice,
              ) * 100;
            if (trade.closedPnl > 0) {
              acc.profPrcnt += changePrcnt;
            } else {
              acc.lossPrcnt = acc.lossPrcnt + changePrcnt;
            }
            return acc;
          }, total);
          dailyStats.push({
            dateKey,
            strictWinRate: `${strictWinRate}%`,
            totalTrades: allTrades.length,
            profitable: profitableTrades.length,
            loss: lossTrades.length,
            totalPnl: totalR.pnl,
            lossPrcnt: totalR.lossPrcnt,
            profPrcnt: totalR.profPrcnt,
            totalPrcnt: totalR.profPrcnt - total.lossPrcnt,
            symbol: symbol || "ALL",
          });
        } else {
          dailyStats.push({
            dateKey,
            strictWinRate: "0.00%",
            totalTrades: 0,
            totalPnl: 0,
            profitable: 0,
            loss: 0,
            lossPrcnt: 0,
            profPrcnt: 0,
            totalPrcnt: 0,
            symbol: symbol || "ALL",
          });
        }
      } catch (error) {
        console.error(`Error day ${dateKey}:`, error.message);
        dailyStats.push({
          error: error.message,
          symbol: symbol || "ALL",
        });
      }
    }
    return dailyStats;
  }
  // get closed positions history
  async getClosedPositionsHistory(symbol = null, cursor) {
    const params = {
      category: "linear",
      limit: 20,
      cursor,
    };
    if (symbol) {
      params.symbol = symbol;
    }
    const response = await this.bybitClient.getClosedPnL(params);
    if (response.retCode !== 0) {
      throw new Error(`Error getClosedPositionsHistory: ${response.retMsg}`);
    }
    if (response.result.list && response.result.list.length > 0) {
      const positions = response.result.list;
      const profitableTrades = positions.filter(
        (trade) => parseFloat(trade.closedPnl) > 0,
      ).length;
      const lossTrades = positions.filter(
        (trade) => parseFloat(trade.closedPnl) < 0,
      ).length;
      const winRate = ((profitableTrades / positions.length) * 100).toFixed(2);
      const total = {
        pnl: 0,
        lossPrcnt: 0,
        profPrcnt: 0,
      };
      const totalData = positions.reduce((acc, trade) => {
        acc.pnl = acc.pnl + +trade.closedPnl;
        const changePrcnt =
          Math.abs(
            (trade.avgExitPrice - trade.avgEntryPrice) / trade.avgEntryPrice,
          ) * 100;
        if (trade.closedPnl > 0) {
          acc.profPrcnt += changePrcnt;
        } else {
          acc.lossPrcnt = acc.lossPrcnt + changePrcnt;
        }
        return acc;
      }, total);
      return {
        positions,
        totalData,
        lossTrades,
        profitableTrades,
        winRate,
        nextPageCursor: response.result.nextPageCursor,
      };
    }
    return { positions: [] };
  }
  //get position
  async getTickerPositions(symbol) {
    const positionResponse = await this.bybitClient.getPositionInfo({
      category: "linear",
      symbol,
    });
    if (positionResponse.retCode !== 0) {
      throw new Error(`Error getTickerPositions: ${positionResponse.retMsg}`);
    }
    return positionResponse.result.list
      .filter((p) => p.size > 0)
      .map((order) => ({
        symbol: order.symbol,
        updatedTime: order.updatedTime,
        side: order.side,
        avgPrice: parseFloat(order.avgPrice),
        markPrice: parseFloat(order.markPrice),
        takeProfit: parseFloat(order.takeProfit),
        stopLoss: parseFloat(order.stopLoss),
        positionValue: parseFloat(order.positionValue),
        size: parseFloat(order.size),
        unrealisedPnl: parseFloat(order.unrealisedPnl),
        positionIdx: order.positionIdx,
      }));
  }
  //new partioal orders
  async setPart50(
    symbol,
    size,
    longPart,
    shortPart,
    priceScale,
    orders,
    positions,
  ) {
    const longPosition = positions.find((p) => p.side === "Buy");
    const shortPosition = positions.find((p) => p.side === "Sell");
    //short
    if (shortPosition) {
      const { avgPrice } = shortPosition;
      const partOrders = orders.part.filter((o) => o.side === "Buy");
      //clear parts
      for (const order of partOrders) {
        await this.cancelOrder(symbol, order.orderId);
      }
      if (shortPart > 0 && shortPosition.positionValue > size * 0.6) {
        const newPart50 = avgPrice * (1 - shortPart / 100);
        await this.setPartialTakeProfit(
          shortPosition,
          newPart50.toFixed(priceScale),
        );
      }
    }
    //long position
    if (longPosition) {
      const { avgPrice } = longPosition;
      const partOrders = orders.part.filter((o) => o.side === "Sell");
      //clear parts
      for (const order of partOrders) {
        await this.cancelOrder(symbol, order.orderId);
      }
      if (longPart > 0 && longPosition.positionValue > size * 0.6) {
        const newPart50 = avgPrice * (1 + longPart / 100);
        await this.setPartialTakeProfit(
          longPosition,
          newPart50.toFixed(priceScale),
        );
      }
    }
  }
  //set part50
  async setPartialTakeProfit(position, takeProfit) {
    const { symbol, positionIdx, size } = position;
    await this.bybitClient.setTradingStop({
      category: "linear",
      symbol,
      positionIdx,
      takeProfit,
      tpSize: `${size / 2}`,
      tpslMode: "Partial",
    });
  }
  //edit SL/TP
  async editStopLoss(symbol, side, stopLoss) {
    const params = {
      category: "linear",
      symbol,
      positionIdx: side === "Sell" ? 2 : 1,
      stopLoss,
    };
    const response = await this.bybitClient.setTradingStop(params);
    if (response.retCode !== 0) {
      throw new Error(`Error editStopLoss: ${response.retMsg}`);
    }
  }
  async editTakeProfit(symbol, side, takeProfit) {
    const params = {
      category: "linear",
      symbol,
      positionIdx: side === "Sell" ? 2 : 1,
      takeProfit,
    };
    const response = await this.bybitClient.setTradingStop(params);
    if (response.retCode !== 0) {
      throw new Error(`Error editTakeProfit: ${response.retMsg}`);
    }
  }
  async setDefaultTpPartSl(
    symbol,
    size,
    longTp,
    longPart,
    longSl,
    shortTp,
    shortPart,
    shortSl,
    priceScale,
    side = "all",
  ) {
    //set default SL for break
    const positions = await this.getTickerPositions(symbol);
    const longPosition = positions.find((p) => p.side === "Buy");
    const shortPosition = positions.find((p) => p.side === "Sell");
    if (longPosition && ["all", "Buy"].includes(side)) {
      const { stopLoss, avgPrice, takeProfit } = longPosition;
      const newStopLoss = avgPrice * (1 + longSl / 100);
      if (
        !stopLoss ||
        Math.abs(((newStopLoss - stopLoss) / stopLoss) * 100) >= 0.06
      ) {
        await this.editStopLoss(symbol, "Buy", newStopLoss.toFixed(priceScale));
      }
      const newTakeProfit = avgPrice * (1 + longTp / 100);
      if (
        !takeProfit ||
        (Math.abs(newTakeProfit - takeProfit) / takeProfit) * 100 > 0.06
      ) {
        await this.editTakeProfit(
          symbol,
          "Buy",
          newTakeProfit.toFixed(priceScale),
        );
      }
    }
    if (shortPosition && ["all", "Sell"].includes(side)) {
      const { stopLoss, avgPrice, takeProfit } = shortPosition;
      const newStopLoss = avgPrice * (1 - shortSl / 100);
      if (
        !stopLoss ||
        Math.abs(((newStopLoss - stopLoss) / stopLoss) * 100) >= 0.06
      ) {
        await this.editStopLoss(
          symbol,
          "Sell",
          newStopLoss.toFixed(priceScale),
        );
      }
      const newTakeProfit = avgPrice * (1 - shortTp / 100);
      if (
        !takeProfit ||
        (Math.abs(newTakeProfit - takeProfit) / takeProfit) * 100 >= 0.06
      ) {
        await this.editTakeProfit(
          symbol,
          "Sell",
          newTakeProfit.toFixed(priceScale),
        );
      }
    }
    const orders = await this.getTickerOrders(symbol);
    await this.setPart50(
      symbol,
      size,
      longPart,
      shortPart,
      priceScale,
      orders,
      positions,
    );
  }
  //close position
  async closePosition(symbol, side, qty) {
    const { result } = await this.bybitClient.getInstrumentsInfo({
      category: "linear",
      symbol,
    });
    if (!result?.list?.length) {
      throw new Error(`Ticker ${symbol} not found`);
    }
    const instrument = result.list[0];
    const {
      lotSizeFilter: { minOrderQty, maxOrderQty, qtyStep },
    } = instrument;
    let adjustedQty = Math.floor(qty / qtyStep) * qtyStep;
    if (adjustedQty < minOrderQty) {
      adjustedQty = +minOrderQty;
    }
    if (adjustedQty > maxOrderQty) {
      throw new Error(`Max: ${maxOrderQty} contracts (${maxOrderQty})`);
    }
    const qtyDecimals = (qtyStep + "").split(".")[1]?.length || 0;
    const formattedQty = adjustedQty.toFixed(qtyDecimals);
    const response = await this.bybitClient.submitOrder({
      category: "linear",
      symbol,
      side: side === "Buy" ? "Sell" : "Buy",
      orderType: "Market",
      qty: formattedQty,
      positionIdx: side === "Sell" ? 2 : 1,
      reduceOnly: true,
    });
    if (response.retCode !== 0) {
      throw new Error(`Error closePosition ${response.retMsg}`);
    }
  }
  //get positions
  async getPositions(cursor, limit = 10) {
    const params = {
      category: "linear",
      settleCoin: "USDT",
      limit,
      cursor,
    };
    const response = await this.bybitClient.getPositionInfo(params);
    if (response.retCode !== 0) {
      throw new Error(`Error getPositions: ${response.retMsg}`);
    }
    return {
      positions: response.result.list,
      nextPageCursor: response.result.nextPageCursor,
    };
  }
  //cancel ALL order
  async cancelAllOrders(symbol, side) {
    const orders = await this.getTickerOrders(symbol);
    for (const order of orders.stop.filter((o) => o.side === side)) {
      await this.cancelOrder(symbol, order.orderId);
    }
  }
  //cancel order
  async cancelOrder(symbol, orderId) {
    const response = await this.bybitClient.cancelOrder({
      category: "linear",
      symbol,
      orderId,
    });
    if (response.retCode !== 0) {
      if (response.retCode === 110001) {
        console.warn(`Ордер ${orderId} уже отменён или исполнен`);
        return;
      }
      throw new Error(
        `Error #${response.retCode} in cancelOrder: ${response.retMsg}`,
      );
    }
  }
  //get order
  async getTickerOrders(symbol) {
    const params = {
      category: "linear",
      settleCoin: "USDT",
      symbol,
    };
    const response = await this.bybitClient.getActiveOrders(params);
    if (response.retCode !== 0) {
      throw new Error(
        `Error getTickersOrders: ${response.retMsg} code:${response.retCode}`,
      );
    }
    const stop = response.result.list
      .filter((o) => ["Stop"].includes(o.stopOrderType))
      .map((order) => ({
        orderId: order.orderId,
        symbol: order.symbol,
        createdTime: order.createdTime,
        side: order.side,
        price: order.triggerPrice
          ? parseFloat(order.triggerPrice)
          : parseFloat(order.price),
        qty: parseFloat(order.qty),
        triggerPrice: parseFloat(order.triggerPrice),
        stopOrderType: order.stopOrderType,
      }));
    const part = response.result.list
      .filter((o) => ["PartialTakeProfit"].includes(o.stopOrderType))
      .map((order) => ({
        orderId: order.orderId,
        symbol: order.symbol,
        createdTime: order.createdTime,
        side: order.side,
        price: order.triggerPrice
          ? parseFloat(order.triggerPrice)
          : parseFloat(order.price),
        qty: parseFloat(order.qty),
        triggerPrice: parseFloat(order.triggerPrice),
        stopOrderType: order.stopOrderType,
      }));
    const all = response.result.list.map((order) => ({
      orderId: order.orderId,
      symbol: order.symbol,
      createdTime: order.createdTime,
      side: order.side,
      price: order.triggerPrice
        ? parseFloat(order.triggerPrice)
        : parseFloat(order.price),
      qty: parseFloat(order.qty),
      triggerPrice: parseFloat(order.triggerPrice),
      stopOrderType: order.stopOrderType,
    }));
    return { stop, part, all };
  }
  //list orders
  async getLimitOrders(cursor, limit = 10) {
    const params = {
      category: "linear",
      settleCoin: "USDT",
      limit,
      cursor,
    };
    const response = await this.bybitClient.getActiveOrders(params);
    if (response.retCode !== 0) {
      throw new Error(`Error getLimitOrders: ${response.retMsg}`);
    }
    return {
      orders: response.result.list,
      nextPageCursor: response.result.nextPageCursor,
    };
  }
  //create stopLimit order
  async createStopLimitOrder(symbol, side, triggerPrice, size, tp, sl) {
    try {
      const { result } = await this.bybitClient.getInstrumentsInfo({
        category: "linear",
        symbol,
      });
      if (!result?.list?.length) {
        throw new Error(`Ticker ${symbol} not found`);
      }
      const instrument = result.list[0];
      const {
        lotSizeFilter: { minOrderQty, maxOrderQty, qtyStep },
        priceScale,
      } = instrument;
      const baseQty = size / triggerPrice;
      let adjustedQty = Math.floor(baseQty / qtyStep) * qtyStep;
      if (adjustedQty < minOrderQty) {
        adjustedQty = +minOrderQty;
      }
      if (adjustedQty > maxOrderQty) {
        throw new Error(
          `Max: ${maxOrderQty} contracts (${maxOrderQty * triggerPrice} USDT)`,
        );
      }
      const qtyDecimals = (qtyStep + "").split(".")[1]?.length || 0;
      const formattedQty = adjustedQty.toFixed(qtyDecimals);
      //format
      const formatPrice = (value) => {
        return value.toFixed(priceScale);
      };
      const price =
        side === "Buy"
          ? formatPrice(triggerPrice * (1 + 1 / 100))
          : formatPrice(triggerPrice * (1 - 1 / 100));
      const response = await this.bybitClient.submitOrder({
        category: "linear",
        symbol,
        side,
        orderType: "Limit",
        qty: formattedQty,
        triggerPrice: formatPrice(triggerPrice),
        price,
        takeProfit: formatPrice(tp),
        stopLoss: formatPrice(sl),
        triggerDirection: side === "Sell" ? 2 : 1,
        timeInForce: "GTC",
        positionIdx: side === "Sell" ? 2 : 1,
      });
      if (response.retCode !== 0) {
        throw new Error(`Order create Error: ${response.retMsg}`);
      }
      return { orderId: response.result.orderId };
    } catch (error) {
      throw new Error(
        `${symbol} ${side} Order creation failed: ${error.message}`,
      );
    }
  }
  //create limit order
  async createLimitOrder(symbol, side, price, size, tp, sl) {
    try {
      const ticker = await this.bybitClient.getTickers({
        category: "linear",
        symbol,
      });
      const lastPrice = parseFloat(ticker.result.list[0].lastPrice);
      if (side === "Buy" && price >= lastPrice) {
        throw new Error(
          `For Buy order price (${price}) must be down (${lastPrice})`,
        );
      }
      if (side === "Sell" && price <= lastPrice) {
        throw new Error(
          `For Sell order price (${price}) must be up (${lastPrice})`,
        );
      }
      const { result } = await this.bybitClient.getInstrumentsInfo({
        category: "linear",
        symbol: symbol,
      });
      if (!result?.list?.length) {
        throw new Error(`Символ ${symbol} не найден`);
      }
      const instrument = result.list[0];
      const {
        lotSizeFilter: { minOrderQty, maxOrderQty, qtyStep },
        priceScale,
      } = instrument;
      const baseQty = size / price;
      let adjustedQty = Math.floor(baseQty / qtyStep) * qtyStep;
      if (adjustedQty < minOrderQty) {
        adjustedQty = +minOrderQty;
      }
      if (adjustedQty > maxOrderQty) {
        throw new Error(
          `Max: ${maxOrderQty} contracts (${maxOrderQty * price} USDT)`,
        );
      }
      const qtyDecimals = (qtyStep + "").split(".")[1]?.length || 0;
      const formattedQty = adjustedQty.toFixed(qtyDecimals);
      const formatPrice = (value) => {
        return value.toFixed(priceScale);
      };
      const response = await this.bybitClient.submitOrder({
        category: "linear",
        symbol,
        side,
        orderType: "Limit",
        qty: formattedQty,
        price: formatPrice(price),
        takeProfit: formatPrice(tp),
        stopLoss: formatPrice(sl),
        timeInForce: "GTC",
        positionIdx: side === "Sell" ? 2 : 1,
      });
      if (response.retCode !== 0) {
        throw new Error(`Order create Error: ${response.retMsg}`);
      }
      return { orderId: response.result.orderId };
    } catch (error) {
      throw new Error(
        `${symbol} ${side} Order creation failed: ${error.message}`,
      );
    }
  }
  async getBybitBalance() {
    try {
      const response = await this.bybitClient.getWalletBalance({
        accountType: "UNIFIED",
      });
      return +response.result.list[0].totalEquity;
    } catch (error) {
      console.error("Failed to get wallet balance:", error);
    }
  }
  async getCandles(symbol, timeframe = "1h", limit = 200) {
    try {
      const response = await this.bybitClient.getKline({
        category: "linear",
        symbol: symbol,
        interval: intervalKline[timeframe],
        limit,
      });
      if (response.retCode !== 0) {
        throw new Error(`Error getCandles: ${response.retMsg}`);
      }
      return response.result.list
        .map((candle) => ({
          time: parseInt(candle[0]),
          localTime: new Date(parseInt(candle[0])).toLocaleString("ru-RU"),
          open: parseFloat(candle[1]),
          high: parseFloat(candle[2]),
          low: parseFloat(candle[3]),
          close: parseFloat(candle[4]),
          color: candle[4] > candle[1] ? "green" : "red",
          volume: parseFloat(candle[5]),
        }))
        .reverse();
    } catch (error) {
      console.error(`Error getting candles for ${symbol}:`, error);
      return [];
    }
  }
}
export const getTicker = async (symbol) => {
  try {
    const response = await restMain.getInstrumentsInfo({
      category: "linear",
      symbol,
    });
    if (response.retCode !== 0) {
      console.error("Bybit API Error:", response.retMsg);
      return [];
    }
    return response.result.list;
  } catch (error) {
    console.error("Error in getActiveSymbols:", error.message);
    return [];
  }
};
export const getActiveSymbols = async (cursor, limit = 30) => {
  try {
    const response = await restMain.getInstrumentsInfo({
      category: "linear",
      limit,
      cursor,
    });
    if (response.retCode !== 0) {
      console.error("Bybit API Error:", response.retMsg);
      return [];
    }
    const STABLECOINS = ["USDE", "USDC", "RLUSD", "USD1"];
    const tickers = response.result.list.filter((symbol) => {
      if (STABLECOINS.includes(symbol.baseCoin)) return false;
      return symbol.status === "Trading" && symbol.symbol.endsWith("USDT");
    });
    return { tickers, nextCursor: response.result.nextPageCursor };
  } catch (error) {
    console.error("Error in getActiveSymbols:", error.message);
    return { symbols: [], nextCursor: null };
  }
};

export const resample1hCandles = (candles) => {
  // ВНИМАНИЕ: Если у вас таймстампы в секундах, замените 1000 на 1
  if (!candles || candles.length === 0) {
    return { candles4h: [], candles6h: [], candles12h: [], candles1d: [] };
  }
  const HOUR_MS = 60 * 60 * 1000;
  function resampleTo(baseCandles, hours) {
    const intervalMs = hours * HOUR_MS;
    const buckets = new Map();

    for (const candle of baseCandles) {
      // Округляем вниз до начала интервала (UTC)
      const bucketTime = Math.floor(candle.time / intervalMs) * intervalMs;

      const existing = buckets.get(bucketTime);
      if (!existing) {
        buckets.set(bucketTime, {
          time: bucketTime,
          open: candle.open,
          high: candle.high,
          low: candle.low,
          close: candle.close,
          volume: candle.volume || 0,
        });
      } else {
        existing.high = Math.max(existing.high, candle.high);
        existing.low = Math.min(existing.low, candle.low);
        existing.close = candle.close;
        existing.volume += candle.volume || 0;
      }
    }

    return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
  }

  return {
    candles6h: resampleTo(candles, 6),
    candles12h: resampleTo(candles, 12),
    candles1d: resampleTo(candles, 24),
  };
};

export const intervalKline = {
  "1min": 1,
  "5min": 5,
  "15min": 15,
  "30min": 30,
  "1h": 60,
  "2h": 120,
  "4h": 240,
  "6h": 360,
  "12h": 720,
  "1d": "D",
  "1w": "W",
  "1m": "M",
};
//new class for main and sub account
const restMain = new RestClientV5({
  key: process.env.BYBIT_API_KEY,
  secret: process.env.BYBIT_API_SECRET,
});
const restDemo = new RestClientV5({
  key: process.env.BYBIT_DEMO_API_KEY,
  secret: process.env.BYBIT_DEMO_API_SECRET,
  demoTrading: true,
});
export const bybitUsers = {
  main: new UserAPI(restMain),
  demo: new UserAPI(restDemo),
};
