import Ticker from "./Ticker.js";
import bot from "./telegram.js";
const MAX_POSITION_USDT = parseFloat(process.env.MAX_POSITION_USDT);
//check TP SL break set default values
async function checkPositions(
  ticker,
  currentPrice,
  bybit,
  user,
  positions,
  orders,
  support,
  resistance,
) {
  const { symbol, priceScale, algoSettings = {} } = ticker;
  const {
    autoTp,
    autoPart,
    longTp,
    longPart,
    longSl,
    shortTp,
    shortPart,
    shortSl,
    longBreakeven,
    longTrailing,
    shortBreakeven,
    shortTrailing,
    size,
  } = algoSettings || {};
  //edit TP, SL set breakeven
  for (const position of positions) {
    const { side, avgPrice, markPrice, stopLoss, positionValue, takeProfit } =
      position;
    const pnlPersent = ((markPrice - avgPrice) / avgPrice) * 100;
    //check position size max and FOMO!!!
    if (positionValue >= MAX_POSITION_USDT * 1.2) {
      await bybit.closePosition(
        symbol,
        side,
        positionValue / avgPrice - MAX_POSITION_USDT / avgPrice,
      );
      await bot.sendMessage({
        text:
          `☢️[${user}] html<code>${symbol.slice(0, -4)}</code>html\n` +
          `FOMO!!! Emotions!!! Worning positions size increase ${MAX_POSITION_USDT.toFixed(2)}$  ${positionValue}$\n` +
          `#${symbol.slice(0, -4)} #FOMO`,
      });
    }
    if (positionValue > MAX_POSITION_USDT * 1.2 && orders.stop.length > 0) {
      for (const order of orders.stop) {
        await bybit.cancelOrder(symbol, order.orderId);
      }
      await bot.sendMessage({
        text:
          `☢️[${user}] html<code>${symbol.slice(0, -4)}</code>html\n` +
          `Orders closed! Worning positions size increase ${MAX_POSITION_USDT.toFixed(2)}$  ${positionValue}$\n` +
          `#${symbol.slice(0, -4)} #${symbol.slice(0, -4)}_Fomo`,
      });
    }
    //short side
    if (side === "Sell") {
      //autoTp
      if (autoTp) {
        let newTakeProfit = avgPrice * (1 - shortTp / 100);
        if (support > 0 && support < markPrice) {
          const sPercent = ((support - avgPrice) / avgPrice) * 100;
          if (sPercent < -Math.abs(shortSl)) {
            newTakeProfit = support;
          }
        }
        if (
          !takeProfit ||
          (Math.abs(newTakeProfit - takeProfit) / takeProfit) * 100 >= 0.06
        ) {
          await bybit.editTakeProfit(
            symbol,
            "Sell",
            newTakeProfit.toFixed(priceScale),
          );
        }
      }
      //autoPart
      if (autoPart) {
        let newPart = avgPrice * (1 - shortPart / 100);
        let newPartPercent = shortPart;
        if (support > 0 && support < markPrice) {
          const sPercent = ((support - avgPrice) / avgPrice) * 100;
          if (sPercent < -Math.abs(shortSl * 2)) {
            newPart = support;
            newPartPercent = Math.abs(sPercent);
            //set part orders
            const partOrders = orders.part.filter((o) => o.side === "Buy");
            //if not exist
            if (!partOrders[0]) {
              await bybit.setPart50(
                symbol,
                size,
                0,
                newPartPercent,
                priceScale,
                orders,
                positions,
              );
            }
            if (
              partOrders[0] &&
              (Math.abs(newPart - partOrders[0].price) / partOrders[0].price) *
                100 >=
                0.06
            ) {
              await bybit.setPart50(
                symbol,
                size,
                0,
                newPartPercent,
                priceScale,
                orders,
                positions,
              );
            }
          }
        }
      }
      //breakeven <3 fixed SL
      if (
        shortBreakeven < 3 &&
        shortTrailing > 0 &&
        pnlPersent < -shortBreakeven
      ) {
        const newStopLoss = avgPrice * (1 - shortTrailing / 100);
        if (((newStopLoss - stopLoss) / stopLoss) * 100 < -0.2) {
          await bybit.editStopLoss(
            symbol,
            side,
            newStopLoss.toFixed(priceScale),
          );
          const slPersent = ((newStopLoss - avgPrice) / avgPrice) * 100;
          await bot.sendMessage({
            text:
              `📝[${user}] html<code>${symbol.slice(0, -4)}</code>html\n` +
              `Set Breakeven Fixed SL ${shortTrailing}% 🔴 Short Size: ${positionValue.toFixed(1)}$` +
              `pnlPersent ${pnlPersent.toFixed(2)}%\n` +
              `SL: ${slPersent.toFixed(2)}%\n` +
              `#${symbol.slice(0, -4)}_${user}`,
          });
        }
      }
      if (shortBreakeven >= 3 && pnlPersent < -shortBreakeven) {
        const newStopLoss = markPrice * (1 + shortTrailing / 100);
        if (((newStopLoss - stopLoss) / stopLoss) * 100 < -0.2) {
          await bybit.editStopLoss(
            symbol,
            side,
            newStopLoss.toFixed(priceScale),
          );
        }
      }
    }
    //long position
    if (side === "Buy") {
      //autoTp
      if (autoTp) {
        let newTakeProfit = avgPrice * (1 + longTp / 100);
        if (resistance > 0 && resistance > markPrice) {
          const sPercent = ((resistance - avgPrice) / avgPrice) * 100;
          if (sPercent > Math.abs(longSl)) {
            newTakeProfit = resistance;
          }
        }
        if (
          !takeProfit ||
          (Math.abs(newTakeProfit - takeProfit) / takeProfit) * 100 > 0.06
        ) {
          await bybit.editTakeProfit(
            symbol,
            "Buy",
            newTakeProfit.toFixed(priceScale),
          );
        }
      }
      //autoPart
      if (autoPart) {
        let newPart = avgPrice * (1 + longPart / 100);
        let newPartPercent = longPart;
        if (resistance > 0 && resistance > markPrice) {
          const sPercent = ((resistance - avgPrice) / avgPrice) * 100;
          if (sPercent > Math.abs(longSl * 2)) {
            newPart = resistance;
            newPartPercent = sPercent;
            const partOrders = orders.part.filter((o) => o.side === "Sell");
            //first set
            if (!partOrders[0]) {
              await bybit.setPart50(
                symbol,
                size,
                newPartPercent,
                0,
                priceScale,
                orders,
                positions,
              );
            }
            //edit part
            if (
              partOrders[0] &&
              (Math.abs(newPart - partOrders[0].price) / partOrders[0].price) *
                100 >
                0.06
            ) {
              await bybit.setPart50(
                symbol,
                size,
                newPartPercent,
                0,
                priceScale,
                orders,
                positions,
              );
            }
          }
        }
      }
      //breakeven < 3 set Fixed SL
      if (longBreakeven < 3 && longTrailing > 0 && pnlPersent > longBreakeven) {
        const newStopLoss = avgPrice * (1 + longTrailing / 100);
        if (((newStopLoss - stopLoss) / stopLoss) * 100 > 0.2) {
          await bybit.editStopLoss(
            symbol,
            side,
            newStopLoss.toFixed(priceScale),
          );
          const slPersent = ((newStopLoss - avgPrice) / avgPrice) * 100;
          await bot.sendMessage({
            text:
              `📝[${user}] html<code>${symbol.slice(0, -4)}</code>html\n` +
              `Set Breakeven Fixed SL ${longTrailing}% 🟢 Long Size: ${positionValue.toFixed(1)}$\n` +
              `pnlPersent ${pnlPersent.toFixed(2)}%\n` +
              `SL: ${slPersent.toFixed(2)}%\n` +
              `#${symbol.slice(0, -4)}_${user}`,
          });
        }
      }
      if (longBreakeven >= 3 && pnlPersent > longBreakeven) {
        const newStopLoss = markPrice * (1 - longTrailing / 100);
        if (((newStopLoss - stopLoss) / stopLoss) * 100 > 0.2) {
          await bybit.editStopLoss(
            symbol,
            side,
            newStopLoss.toFixed(priceScale),
          );
        }
      }
    }
  }
}
//telegram close position msg
async function sendTelegramReport(
  symbol,
  bybit,
  user,
  priceScale,
  attemptsCount,
) {
  const closedPositions = await bybit.getClosedPositionsHistory(symbol);
  const lastClosedPosition = closedPositions.positions[0];
  const { closedPnl, side } = lastClosedPosition || {};
  function changePercent(a, b) {
    return ((Math.abs(a - b) / b) * 100).toFixed(2);
  }
  function formatDate(timestamp) {
    if (!timestamp) return "";
    return new Date(+timestamp).toLocaleString("ru-RU");
  }
  const { positions } = closedPositions;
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
  totalData.totalPrcnt = totalData.profPrcnt - totalData.lossPrcnt;
  const balance = await bybit.getBybitBalance();
  await bot.sendMessage({
    text:
      `${closedPnl > 0 ? "✅" : "⛔️"}[${user}] html<code>${symbol.slice(0, -4)}</code>html\n` +
      `${closedPnl > 0 ? "👍Profit" : "☝️Loss"} ${side !== "Buy" ? "📈 Long" : "📉 Short"} position closed\n` +
      `💰Balance: ${balance.toFixed(2)}$\n` +
      `html<b>attemptsCount: ${attemptsCount}</b>html\n` +
      `${positions.length} trades analytics\n` +
      `Total Pnl: ${totalData.pnl.toFixed(2)}$ (${totalData.totalPrcnt > 0 ? "+" : ""}${totalData.totalPrcnt.toFixed(2)}%), WinRate: ${winRate}%, profitTrades: +${profitableTrades}(+${totalData.profPrcnt.toFixed(2)}%), lossTrades: -${lossTrades}(-${totalData.lossPrcnt.toFixed(2)}%)\n` +
      closedPositions.positions
        .slice(0, 10)
        .map(
          (item, index) =>
            `${index + 1}) ${item.side !== "Buy" ? "📈 Long" : "📉 Short"}${item.closedPnl > 0 ? "🟢" : "🔴"} ` +
            `html<b>${(+item.closedPnl).toFixed(1)}$</b>html |` +
            `${formatDate(item.updatedTime)} |` +
            `Entry ${(+item.avgEntryPrice).toFixed(priceScale)}$ |` +
            `${(+item.cumExitValue).toFixed(1)}$ |` +
            `${item.closedPnl > 0 ? "+" : "-"}${changePercent(item.avgExitPrice, item.avgEntryPrice)}%`,
        )
        .join("\n") +
      `\n#${symbol.slice(0, -4)}_${user} #${closedPnl > 0 ? "profit" : "loss"}`,
    button: {
      text: `${symbol} chart`,
      url: `https://kz.rzk.com.ru/#/${symbol}`,
    },
  });
}
//core 2/03/2026 4/03/2026 26/06/2026 only algotrading
//The bot acts strictly according to predefined rules: no greed, fear, or hope. It will not move a stop-loss "because it feels right,"
//nor will it enter a trade out of euphoria after news events.
//Emotions are the primary reason retail traders blow up their accounts, and an algorithm completely removes them from the equation.
export const algoTrading = async (
  ticker,
  price,
  bybit,
  user,
  trend,
  triggerBuy,
  triggerSell,
  support,
  resistance,
) => {
  const { symbol, priceScale, algoSettings = {} } = ticker;
  try {
    const {
      size,
      attemptsCount,
      longTp,
      longPart,
      longSl,
      shortTp,
      shortPart,
      shortSl,
    } = algoSettings || {};
    const orders = await bybit.getTickerOrders(symbol);
    const positions = await bybit.getTickerPositions(symbol);
    //create LONG orders
    if (triggerBuy && ["up", "flat"].includes(trend) && attemptsCount > 0) {
      const triggerId = triggerBuy[0];
      const triggerPrice = triggerBuy[1].price;
      const triggerSize = triggerBuy[1].size;
      if (triggerSize > 10 && triggerPrice) {
        await bybit.createStopLimitOrder(
          symbol,
          "Buy",
          triggerPrice,
          triggerSize,
          triggerPrice * (1 + longTp / 100),
          triggerPrice * (1 - Math.abs(longSl) / 100),
        );
        //disable trigger
        await Ticker.update(symbol, {
          [`${user}TriggersBuy.${triggerId}`]: {
            active: false,
            price: triggerPrice,
            size: triggerSize,
          },
        });
      }
      // await bot.sendMessage({
      //   text:
      //     `💰[${user}] html<code>${symbol.slice(0, -4)}</code>html\n` +
      //     `triggersBuy.${triggerId}.active Price: ${triggerPrice.toFixed(priceScale)}$ Size: ${triggerSize.toFixed(1)}$\n` +
      //     `Position size: ${size}$, Levels html<b>${timeframe}</b>html [${candlesCount}/${touchesCount}/${candlePart}]\n` +
      //     `Triggers [${triggersCount}/${triggersStep}]\n` +
      //     `TP/PART/SL [${longTp}/${longPart}/${longSl}]\n` +
      //     `#${symbol.slice(0, -4)}_${user}`,
      // });
    }
    //create SHORT order
    if (triggerSell && ["down", "flat"].includes(trend) && attemptsCount > 0) {
      const triggerId = triggerSell[0];
      const triggerPrice = triggerSell[1].price;
      const triggerSize = triggerSell[1].size;
      if (triggerSize > 10 && triggerPrice) {
        await bybit.createStopLimitOrder(
          symbol,
          "Sell",
          triggerPrice,
          triggerSize,
          triggerPrice * (1 - shortTp / 100),
          triggerPrice * (1 + Math.abs(shortSl) / 100),
        );
        //disable trigger
        await Ticker.update(symbol, {
          [`${user}TriggersSell.${triggerId}`]: {
            active: false,
            price: triggerPrice,
            size: triggerSize,
          },
        });
      }
      // await bot.sendMessage({
      //   text:
      //     `💰[${user}] html<code>${symbol.slice(0, -4)}</code>html\n` +
      //     `triggersSell.${triggerId}.active Price: ${triggerPrice.toFixed(priceScale)}$ Size: ${triggerSize.toFixed(1)}$\n` +
      //     `Position size: ${size}$, Levels ${timeframe} [${candlesCount}/${touchesCount}/${candlePart}]\n` +
      //     `Triggers [${triggersCount}/${triggersStep}]\n` +
      //     `TP/PART/SL [${shortTp}/${shortPart}/${shortSl}]\n` +
      //     `#${symbol.slice(0, -4)}_${user}`,
      // });
    }
    //set TP/SL break trailing control FOMO
    await checkPositions(
      ticker,
      price,
      bybit,
      user,
      positions,
      orders,
      support,
      resistance,
    );
    //events
    const currentMap = {};
    positions.forEach((p) => {
      currentMap[p.side] = p;
    });
    //positions events new 6/03/2026
    for (const side of ["Buy", "Sell"]) {
      const posIcon = side === "Buy" ? "🟢 Long" : "🔴 Short";
      //position created
      const currentPosition = positions.find((p) => p.side === side);
      if (!ticker[`position${side}Value`] && currentPosition) {
        const posValue = currentPosition.avgPrice * currentPosition.size;
        await Ticker.update(symbol, {
          [`${user}.attemptsCount`]: attemptsCount - 1,
          [`${user}Position${side}Value`]: posValue,
          [`${user}Part${side}Active`]: false,
        });
        //set SL/Part/TP
        await bybit.setDefaultTpPartSl(
          symbol,
          size,
          longTp,
          longPart,
          longSl,
          shortTp,
          shortPart,
          shortSl,
          priceScale,
          side,
        );
        //nafs silent!
        await bot.sendMessage({
          text:
            `🆕[${user}] html<code>${symbol.slice(0, -4)}</code>html\n` +
            `Position ${posIcon} Opened +${posValue.toFixed(1)}$\n` +
            `avgPrice ${currentPosition.avgPrice.toFixed(priceScale)}$\n` +
            `Size: ${posValue.toFixed(1)} (${size})$\n` +
            `#${symbol.slice(0, -4)}_${user}`,
        });
      }
      //position updated size
      if (ticker[`position${side}Value`] && currentPosition) {
        const posValue = currentPosition.avgPrice * currentPosition.size;
        const diff = posValue - ticker[`position${side}Value`];
        if (Math.abs(diff) > 50) {
          await Ticker.update(symbol, {
            [`${user}Position${side}Value`]: posValue,
          });
          if (diff > 0) {
            //set SL/Part/TP
            await bybit.setDefaultTpPartSl(
              symbol,
              size,
              longTp,
              longPart,
              longSl,
              shortTp,
              shortPart,
              shortSl,
              priceScale,
              side,
            );
          }
          //nafs silent!
          await bot.sendMessage({
            text:
              `💰[${user}] html<code>${symbol.slice(0, -4)}</code>html\n` +
              `Position ${posIcon} ${diff > 0 ? "increased +" : "decreased "}${diff.toFixed(2)}$\n` +
              `avgPrice ${currentPosition.avgPrice.toFixed(priceScale)}$\n` +
              `posValue: ${posValue.toFixed(1)} (${size})$.\n` +
              `#${symbol.slice(0, -4)}_${user}`,
          });
        }
      }
      //position closed
      if (ticker[`position${side}Value`] && !currentMap[side]) {
        //delete triggers
        await Ticker.update(symbol, {
          [`${user}Position${side}Value`]: 0,
          [`${user}Triggers${side}`]: {},
          [`${user}Part${side}Active`]: false,
        });
        await new Promise((resolve) => setTimeout(resolve, 2000));
        await sendTelegramReport(
          symbol,
          bybit,
          user,
          priceScale,
          attemptsCount,
        );
      }
    }
  } catch (error) {
    console.error(`Error processing:`, error.message);
    await bot.sendMessage({
      text: `Error in levels.js [${user}] ${symbol} ${error.message}`,
    });
  }
};
