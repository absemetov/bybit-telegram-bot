import { Templates } from "@js/generated/templates.js";

export class Simulator {
  constructor(app) {
    this.symbol = null;
    this.templates = {
      simulatorSettings: Templates["modals/simulator-settings"],
      optimizerSettings: Templates["modals/optimizer-settings"],
      optimizerResults: Templates["modals/optimizer-results"],
    };
    this.app = app;
    this.isRunning = false;
    const today = new Date();
    const twoMonthsAgo = new Date(today);
    twoMonthsAgo.setMonth(today.getMonth() - 2);
    this.fees = 0.2;
    //settings
    this.defaultSettings = {
      startDate: twoMonthsAgo.toISOString().split("T")[0],
      endDate: today.toISOString().split("T")[0],
      deposit: 5000,
      balance: 5000,
      size: 5000,
      speed: 1000,
      tp: 3,
      part: 2,
      sl: -1,
      candlesCount: 7,
      touchesCount: 3,
      candlePart: 25,
      triggersCount: 3,
      triggersStep: 0.1,
      autoLong: false,
      autoShort: false,
      autoTp: false,
      autoPart: false,
      sound: false,
      result: null,
      breakeven: 0,
      trailing: 0,
    };
    this.longPosition = {
      size: 0,
    };
    this.shortPosition = {
      size: 0,
    };
    this.stats = {
      profitableTrades: 0,
      lossTrades: 0,
      pnl: 0,
      lossPrcnt: 0,
      profPrcnt: 0,
      loss: 0,
      prof: 0,
    };
    //this.historicalCandles = [];
    this.candleIndex = 0;
    this.trades = [];
    this._stopOptimization = false;
    this.longTriggers = {};
    this.shortTriggers = {};
    this.longSilentTriggers = {};
    this.shortSilentTriggers = {};
    this.longTriggersSize = 0;
    this.shortTriggersSize = 0;
  }
  //save to LS
  saveField(key, value) {
    try {
      const saved = this.loadSettings() || {};
      saved[key] = value;
      localStorage.setItem(
        `sim_settings_${this.app.state.get("symbol")}`,
        JSON.stringify(saved),
      );
    } catch (e) {
      console.warn(`[Simulator] Could not save field "${key}"`, e);
    }
  }
  saveSettings(settings) {
    try {
      localStorage.setItem(
        `sim_settings_${this.app.state.get("symbol")}`,
        JSON.stringify(settings),
      );
    } catch (e) {
      console.warn("[Simulator] Could not save settings to localStorage", e);
    }
  }
  // load from localStorage
  loadSettings() {
    try {
      const saved = localStorage.getItem(
        `sim_settings_${this.app.state.get("symbol")}`,
      );
      return saved ? JSON.parse(saved) : null;
    } catch (e) {
      console.warn("[Simulator] Could not load settings from localStorage", e);
      return null;
    }
  }
  //Opt save settings
  _loadOptimizerSettings() {
    try {
      const saved = localStorage.getItem("optimizer_settings");
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  }

  _saveOptimizerSettings(settings) {
    try {
      localStorage.setItem("optimizer_settings", JSON.stringify(settings));
    } catch (e) {
      console.warn("[UI] Could not save optimizer settings", e);
    }
  }
  // new config
  getDefaultConfig() {
    const saved = this.loadSettings();
    if (saved) {
      return {
        startDate: saved.startDate ?? this.defaultSettings.startDate,
        endDate: saved.endDate ?? this.defaultSettings.endDate,
        deposit: saved.deposit ?? this.defaultSettings.deposit,
        balance: saved.balance ?? this.defaultSettings.balance,
        size: saved.size ?? this.defaultSettings.size,
        speed: saved.speed ?? this.defaultSettings.speed,
        part: saved.part ?? this.defaultSettings.part,
        tp: saved.tp ?? this.defaultSettings.tp,
        sl: saved.sl ?? this.defaultSettings.sl,
        candlesCount: saved.candlesCount ?? this.defaultSettings.candlesCount,
        touchesCount: saved.touchesCount ?? this.defaultSettings.touchesCount,
        candlePart: saved.candlePart ?? this.defaultSettings.candlePart,
        triggersStep: saved.triggersStep ?? this.defaultSettings.triggersStep,
        triggersCount:
          saved.triggersCount ?? this.defaultSettings.triggersCount,
        autoLong: saved.autoLong ?? this.defaultSettings.autoLong,
        autoShort: saved.autoShort ?? this.defaultSettings.autoShort,
        autoTp: saved.autoTp ?? this.defaultSettings.autoTp,
        autoPart: saved.autoPart ?? this.defaultSettings.autoPart,
        sound: saved.sound ?? this.defaultSettings.sound,
        result: saved.result ?? this.defaultSettings.result,
        breakeven: saved.breakeven ?? this.defaultSettings.breakeven,
        trailing: saved.trailing ?? this.defaultSettings.trailing,
      };
    }

    return this.defaultSettings;
  }
  init() {
    this.app.on("symbolChanged", () => this.updateSimilatorPanel());
    document.addEventListener("keydown", (e) => {
      if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")
        return;
      if (e.code === "KeyO") {
        e.preventDefault();
        this.showSimulatorSettingsModal();
      }
      if (this.app.state.get("chartMode") == "live") return;
      if (e.code === "KeyA") {
        e.preventDefault();
        this.closeAllPositions();
      }
      if (e.code === "KeyS") {
        e.preventDefault();
        this.setTriggers("Long");
      }
      if (e.code === "KeyD") {
        e.preventDefault();
        this.setTriggers("Short");
      }
      if (e.code === "Space") {
        e.preventDefault();
        this.toggle();
      }
      if (e.code === "ArrowRight") {
        e.preventDefault();
        this.tick();
      }
      if (e.code === "ArrowLeft") {
        e.preventDefault();
        this.removeLastCandle();
      }
    });
  }
  //start simulator open form
  showSimulatorSettingsModal() {
    this.app.get("modal").show({
      title: this.app.get("i18n").t("sim_settings"),
      body: this.templates.simulatorSettings(this.getDefaultConfig()),
      size: "md",
      actions: {
        buttons: [
          {
            text: this.app.get("i18n").t("cancel"),
            class: "btn-secondary",
            dismiss: true,
          },
          {
            text: "Opti",
            class: "btn-primary",
            action: "optimize",
          },
          {
            text: "Silent sim",
            class: "btn-primary",
            action: "silent",
          },
          {
            text: this.app.get("i18n").t("start"),
            class: "btn-primary",
            action: "submit",
          },
        ],
        onAction: async (action) => {
          const symbol = this.app.state.get("symbol");
          this.symbol = symbol;
          const form = document.querySelector("#simulatorForm");
          const data = new FormData(form);
          const isValid = form.checkValidity();
          if (isValid) {
            this.defaultSettings = {
              startDate: data.get("startDate"),
              endDate: data.get("endDate"),
              deposit: parseFloat(data.get("deposit")),
              balance: parseFloat(data.get("deposit")),
              size: parseFloat(data.get("size")),
              speed: parseInt(data.get("speed")),
              tp: parseFloat(data.get("tp")),
              part: parseFloat(data.get("part")),
              sl: parseFloat(data.get("sl")),
              candlesCount: parseFloat(data.get("candlesCount")),
              triggersCount: parseFloat(data.get("triggersCount")),
              touchesCount: parseFloat(data.get("touchesCount")),
              triggersStep: parseFloat(data.get("triggersStep")),
              candlePart: parseFloat(data.get("candlePart")),
              autoLong: !!data.get("autoLong"),
              autoShort: !!data.get("autoShort"),
              autoTp: !!data.get("autoTp"),
              autoPart: !!data.get("autoPart"),
              sound: !!data.get("sound"),
              breakeven: parseFloat(data.get("breakeven")),
              trailing: parseFloat(data.get("trailing")),
              result: null,
            };
            this.saveSettings(this.defaultSettings);
            //load candles
            await this.getCandles();
            if (action === "submit") {
              this.app.get("modal").hide();
              this.startSimulator();
              this.start();
            }
            if (action === "silent") {
              this.startSimulator();
              this.app.get("chart").setChartData(this.app.get("chart").candles);
              this.updateSimilatorPanel();
              this.app.get("chart").markerSeries.setMarkers([]);
              const result = this.runSilentSimulation();
              if (result.error) return null;
              const { profitableTrades, lossTrades } = result.stats;
              const winRate = (
                (profitableTrades / result.trades.length) *
                100
              ).toFixed(2);
              const { deposit } = this.app.get("simulator").getDefaultConfig();
              const totalPrcnt = (result.stats.pnl / deposit) * 100;
              this.app.get("modal").show({
                title: "Silent simulating results",
                body: `<table class="table table-hover table-bordered border-primary">
                  <tbody>
                      <tr class="cursor-pointer table-success" data-action="showSimulatorMarkers">
                        <td>
                          P&amp;L: ${result.stats.pnl.toFixed(1)}$ (${totalPrcnt.toFixed(2)}%)
                        </td>
                        <td class="text-success">
                          Profitable trades: +${profitableTrades} (+${result.stats.profPrcnt.toFixed(1)}%) ${result.stats.prof.toFixed(1)}$
                        </td>
                      </tr>
                      <tr class="cursor-pointer table-success" data-action="showSimulatorMarkers">
                        <td>
                          Win Rate: ${winRate}%
                        </td>
                        <td class="text-danger">
                          Loss trades: -${lossTrades} (${result.stats.lossPrcnt.toFixed(1)}%) ${result.stats.loss.toFixed(1)}$
                        </td>
                      </tr>
                      <tr class="cursor-pointer table-success" data-action="showSimulatorMarkers">
                        <td>
                          Drawdown: ${result.drawdown.toFixed(1)}%
                        </td>
                        <td class="text-danger">
                          DrawdownAbs: ${result.drawdownAbs.toFixed(1)}$
                        </td>
                      </tr>
                  </tbody>
                </table>`,
                size: "md",
                actions: {
                  buttons: [
                    { text: "Отмена", class: "btn-secondary", dismiss: true },
                    {
                      text: "Sim settings",
                      class: "btn-primary",
                      action: "showSimulatorSettings",
                    },
                  ],
                  onAction: async (action) => {
                    if (action === "showSimulatorSettings") {
                      this.showSimulatorSettingsModal();
                    }
                  },
                },
              });
              this.app.get("stats").renderSimulatorTab();
              this.app.get("stats").flagMarkers = true;
              this.app.get("stats").showHistoryMarkers();
            }
            if (action === "optimize") {
              this.showOptimizerModal();
            }
          } else {
            form.reportValidity();
          }
        },
      },
    });
    const form = document.querySelector("#simulatorForm");
    if (!form) return;
    const balanceInput = form.querySelector('[name="deposit"]');
    const posInput = form.querySelector('[name="size"]');
    const slInput = form.querySelector('[name="sl"]');
    const attemptsDisplay = document.getElementById("calculatedAttempts");
    const updateCalculations = () => {
      const balance = parseFloat(balanceInput.value);
      const pos = parseFloat(posInput.value);
      const sl = parseFloat(slInput.value);
      let isValid = true;
      if (isNaN(pos) || pos <= 0) isValid = false;
      if (isNaN(sl) || sl < -100 || sl > 0) isValid = false;
      if (isValid) {
        const risk = pos * ((Math.abs(sl) + this.fees) / 100);
        const attempts = Math.max(1, Math.floor(balance / risk));
        attemptsDisplay.textContent = `${this.app.get("i18n").t("attempts")}: ${attempts},
          ${this.app.get("i18n").t("loss")}1: $${risk.toFixed(2)}`;
      } else {
        attemptsDisplay.textContent = "—";
      }
    };
    balanceInput.addEventListener("input", updateCalculations);
    posInput.addEventListener("input", updateCalculations);
    slInput.addEventListener("input", updateCalculations);
    updateCalculations();
  }
  setTriggers(side, auto) {
    const support = this.app
      .get("chart")
      .levelsLines["support"].options().price;
    const resistance = this.app
      .get("chart")
      .levelsLines["resistance"].options().price;
    if (auto) {
      const supportColor = this.app
        .get("chart")
        .levelsLines["support"].options().color;
      const resistanceColor = this.app
        .get("chart")
        .levelsLines["resistance"].options().color;
      //delete triggers
      if (supportColor !== "green") {
        Object.values(this.longTriggers).forEach((item) => {
          this.app.get("chart").candlestickSeries.removePriceLine(item);
        });
        this.longTriggers = {};
      }
      if (resistanceColor !== "red") {
        Object.values(this.shortTriggers).forEach((item) => {
          this.app.get("chart").candlestickSeries.removePriceLine(item);
        });
        this.shortTriggers = {};
      }
      if (side === "Long" && supportColor === "green") {
        this.setLongTriggers(support);
      }
      if (side === "Short" && resistanceColor === "red") {
        this.setShortTriggers(resistance);
      }
      return;
    }
    if (side === "Long") {
      this.setLongTriggers(support);
    } else {
      this.setShortTriggers(resistance);
    }
  }
  //get Candles
  async getCandles() {
    const { startDate, endDate } = this.getDefaultConfig();
    const symbol = this.app.state.get("symbol");
    const startTime = new Date(startDate).getTime();
    const endTime = new Date(endDate).getTime();
    try {
      this.app.get("chart").candles = await this.app
        .get("chart")
        .getCandles(
          symbol,
          this.app.state.get("timeframe"),
          startTime,
          endTime,
        );
    } catch (err) {
      console.error("[Simulator]", err);
      alert("Ошибка загрузки");
    }
  }
  updateLevels(candles) {
    const { candlesCount, touchesCount, candlePart } = this.getDefaultConfig();
    this.app
      .get("chart")
      .updateIndicators(candles, candlesCount, touchesCount, candlePart, "sim");
  }
  startSimulator() {
    if (this.isRunning) this.stop();
    this.closeAllPositions();
    this.app.state.set("chartMode", "simulator");
    this.candleIndex = 0;
    this.app.get("chart").flagLevels = true;
    this.app.get("chart").flagTriggers = false;
    this.app.get("chart").flagPositions = false;
    this.app.get("chart").visibleTriggers();
    this.app.get("chart").visiblePositions();
    this.app.get("chart").visibleLevels();
    this.trades = [];
    this.longPosition = {
      size: 0,
    };
    this.shortPosition = {
      size: 0,
    };
    this.stats = {
      profitableTrades: 0,
      lossTrades: 0,
      pnl: 0,
      lossPrcnt: 0,
      profPrcnt: 0,
      loss: 0,
      prof: 0,
    };
    this.updateLevels(this.app.get("chart").candles);
  }
  //render panel
  updateSimilatorPanel() {
    const panels = document.querySelectorAll(".simulator-panel");
    if (!panels.length) return;
    const { balance } = this.getDefaultConfig();
    panels.forEach((panel) => {
      panel.innerHTML = `
        <div class="btn-group btn-group-sm d-flex flex-wrap">
          ${
            this.app.state.get("chartMode") == "simulator"
              ? `
            <div class="d-flex align-items-center mx-2 mt-2 fw-bold">
              <h5>${balance.toFixed(1)}$</h5>
            </div>
            <div class="d-flex flex-wrap align-items-center gap-2">
              <button class="btn btn-sm" data-action="openSimulatorSettings" title="${this.app.get("i18n").t("retest")}">🔄</button>
            ${
              this.isRunning
                ? `<button class="btn btn-sm" data-action="stopSimulator" title="${this.app.get("i18n").t("pause")}">⏸</button>`
                : `<button class="btn btn-sm" data-action="startSimulator" title="${this.app.get("i18n").t("resume")}">⏯</button>`
            }
            <button class="btn btn-sm" data-action="resetSimulator" title="${this.app.get("i18n").t("reset")}">⏹</button>
            <button class="btn btn-sm btn-success" data-action="openSimulatorLong">Long</button>
            <button class="btn btn-sm btn-danger" data-action="openSimulatorShort">Short</button>
            <button class="btn btn-sm" data-action="closeAll">CloseAll</button>
          </div>
          <div class="btn-group btn-group-sm d-flex flex-wrap">
            <button class="btn btn-sm" data-action="deleteCandleSimulator" title="${this.app.get("i18n").t("prev")}">⏪</button>
            <button class="btn btn-sm" data-action="tickSimulator" title="${this.app.get("i18n").t("next")}">⏩</button>`
              : `<button class="btn btn-sm" data-action="openSimulatorSettings">▶️ ${this.app.get("i18n").t("simulator")}</button>
            </div>`
          }
        </div>`;
    });
  }
  start() {
    if (!this.isRunning) {
      this.isRunning = true;
      this.app.get("chart").markerSeries.setMarkers([]);
      this.intervalId = setInterval(
        () => this.tick(),
        this.getDefaultConfig().speed,
      );
      // drawdown
      this.peakBalance = this.getDefaultConfig().balance;
      this.maxDrawdown = 0;
      this.maxDrawdownAbs = 0;
      this.app.emit("simulator:started");
      this.app.get("sound").play("start");
    }
  }
  stop() {
    if (!this.isRunning) return;
    this.isRunning = false;
    clearInterval(this.intervalId);
    this.intervalId = null;
    this.updateSimilatorPanel();
    this.app.emit("simulator:stopped");
    this.app.get("sound").play("stop");
  }
  toggle() {
    this.isRunning ? this.stop() : this.start();
  }
  //close Simulator
  close() {
    if (!confirm(this.app.get("i18n").t("sim_confirm_close"))) return;
    this.stop();
    this.candleIndex = 0;
    this.trades = [];
    this.app.state.set("chartMode", "live");
    this.updateSimilatorPanel();
    this.app
      .get("chart")
      .load(this.app.state.get("symbol"), this.app.state.get("timeframe"));
    this.app.emit("simulator:reset");
  }

  tick() {
    if (this.getDefaultConfig().balance < 0) {
      alert(
        `${this.app.get("i18n").t("sim_liquidation")} ${this.getDefaultConfig().balance.toFixed(1)} < 0 ${JSON.stringify(this.getDefaultConfig())}`,
      );
      this.stop();
      return;
    }
    if (this.candleIndex >= this.app.get("chart").candles.length) {
      this.stop();
      this.showSimulatorSettingsModal();
      const {
        profitableTrades,
        lossTrades,
        pnl,
        profPrcnt,
        prof,
        lossPrcnt,
        loss,
      } = this.stats;
      const winRate = ((profitableTrades / this.trades.length) * 100).toFixed(
        2,
      );
      const { deposit } = this.app.get("simulator").getDefaultConfig();
      const totalPrcnt = (pnl / deposit) * 100;
      this.app.get("modal").show({
        title: "Simulating results",
        body: `<table class="table table-hover table-bordered border-primary">
          <tbody>
              <tr class="cursor-pointer table-success" data-action="showSimulatorMarkers">
                <td>
                  P&amp;L: ${pnl.toFixed(1)}$ (${totalPrcnt.toFixed(2)}%)
                </td>
                <td class="text-success">
                  Profitable trades: +${profitableTrades} (+${profPrcnt.toFixed(1)}%) ${prof.toFixed(1)}$
                </td>
              </tr>
              <tr class="cursor-pointer table-success" data-action="showSimulatorMarkers">
                <td>
                  Win Rate: ${winRate}%
                </td>
                <td class="text-danger">
                  Loss trades: -${lossTrades} (${lossPrcnt.toFixed(1)}%) ${loss.toFixed(1)}$
                </td>
              </tr>
              <tr class="cursor-pointer table-success" data-action="showSimulatorMarkers">
                <td>
                  Drawdown: ${this.maxDrawdown.toFixed(1)}%
                </td>
                <td class="text-danger">
                  DrawdownAbs: ${this.maxDrawdownAbs.toFixed(1)}$
                </td>
              </tr>
          </tbody>
        </table>`,
        size: "md",
        actions: {
          buttons: [
            { text: "Отмена", class: "btn-secondary", dismiss: true },
            {
              text: "Sim settings",
              class: "btn-primary",
              action: "showSimulatorSettings",
            },
          ],
          onAction: async (action) => {
            if (action === "showSimulatorSettings") {
              this.showSimulatorSettingsModal();
            }
          },
        },
      });
      this.app.get("stats").flagMarkers = true;
      this.app.get("stats").showHistoryMarkers();
      return;
    }
    const candle = this.app.get("chart").candles[this.candleIndex];
    if (this.candleIndex === 0) {
      this.app.get("chart").setChartData([candle]);
    } else {
      this.app.get("chart").candlestickSeries.update(candle);
      this.app.get("chart").volumeSeries.update({
        time: candle.time,
        value: candle.volume,
        color: candle.close > candle.open ? "#26A69A" : "#EF5350",
      });
    }
    if (this.getDefaultConfig().sound) this.app.get("sound").play("tick");
    //update Levels
    this.candleIndex++;
    const { autoLong, autoShort } = this.getDefaultConfig();
    const candles = this.app.get("chart").candles.slice(0, this.candleIndex);
    this.updateLevels(candles);
    if (autoLong) this.setTriggers("Long", true);
    if (autoShort) this.setTriggers("Short", true);
    this._checkPositions(candle);
    this.updateDrawdown();
  }
  //delete last candle
  removeLastCandle() {
    if (this.candleIndex > 0) {
      this.candleIndex--;
      if (this.getDefaultConfig().sound) this.app.get("sound").play("tick");
    }
    const visibleCandles = this.app
      .get("chart")
      .candles.slice(0, this.candleIndex);
    this.app.get("chart").setChartData(visibleCandles);
    //update Levels
    this.updateLevels(visibleCandles);
  }
  //positions
  closeAllPositions() {
    for (const line of [
      ...Object.values(this.longTriggers),
      ...Object.values(this.shortTriggers),
      ...Object.values(this.app.get("chart").longLines),
      ...Object.values(this.app.get("chart").shortLines),
    ]) {
      line.applyOptions({
        lineVisible: false,
        axisLabelVisible: false,
      });
    }
    this.longPosition.size = 0;
    this.shortPosition.size = 0;
  }
  //first set Triggers
  setLongTriggers(support) {
    const { triggersStep, triggersCount, size } = this.getDefaultConfig();
    this.longTriggersSize = (size - this.longPosition.size) / triggersCount;
    //first delete old price lines
    Object.values(this.longTriggers).forEach((item) => {
      this.app.get("chart").candlestickSeries.removePriceLine(item);
    });
    this.longTriggers = {};
    for (let i = 0; i < triggersCount; i++) {
      this.longTriggers[`enter${i}`] = this.app
        .get("chart")
        .candlestickSeries.createPriceLine({
          price: support * (1 + (triggersStep * i) / 100),
          color: "black",
          lineWidth: 2,
          lineStyle: 1,
          lineVisible: true,
          axisLabelVisible: false,
        });
    }
  }
  setLongParams(entryPrice) {
    const { tp = 2, sl = -0.5, part = 0 } = this.getDefaultConfig();
    this.app.get("chart").longLines["enter"].applyOptions({
      color: "black",
      price: entryPrice,
      lineVisible: true,
      title: "Long",
      axisLabelVisible: true,
    });
    this.app.get("chart").longLines["sl"].applyOptions({
      color: "black",
      price: entryPrice * (1 - Math.abs(sl) / 100),
      lineVisible: true,
      title: `Long SL${sl}%`,
      axisLabelVisible: true,
    });
    if (part > 0) {
      this.app.get("chart").longLines["part"].applyOptions({
        color: "black",
        price: entryPrice * (1 + part / 100),
        lineVisible: true,
        title: `Long Part ${part}%`,
        axisLabelVisible: true,
      });
    }
    this.app.get("chart").longLines["tp"].applyOptions({
      color: "black",
      price: entryPrice * (1 + tp / 100),
      lineVisible: true,
      title: `Long TP ${tp}%`,
      axisLabelVisible: true,
    });
  }
  //Silent simulator
  setLongTriggerSilent(entryPrice, config) {
    const { triggersStep, triggersCount, size } = config;
    this.longTriggersSize = (size - this.longPosition.size) / triggersCount;
    //first delete old price lines
    this.longSilentTriggers = {};
    // this.longSilentTriggers["enter1"] = {
    //   color: "black",
    //   price: entryPrice * (1 - triggersStep / 100),
    // };
    // this.longSilentTriggers["enter2"] = {
    //   color: "black",
    //   price: entryPrice,
    // };
    //let index = 1;
    for (let i = 0; i < triggersCount; i++) {
      this.longSilentTriggers[`enter${i}`] = {
        color: "black",
        price: entryPrice * (1 + (triggersStep * i) / 100),
      };
    }
  }
  setLongParamsSilent(entryPrice, config) {
    const { tp = 2, sl = -0.5, part = 0 } = config;
    this.longPosition["sl"] = {
      color: "black",
      price: entryPrice * (1 - Math.abs(sl) / 100),
    };
    if (part > 0) {
      this.longPosition["part"] = {
        color: "black",
        price: entryPrice * (1 + part / 100),
      };
    }
    this.longPosition["tp"] = {
      color: "black",
      price: entryPrice * (1 + tp / 100),
    };
  }
  setShortTriggers(resistance) {
    const { triggersStep, triggersCount, size } = this.getDefaultConfig();
    this.shortTriggersSize = (size - this.shortPosition.size) / triggersCount;
    //first delete old price lines
    Object.values(this.shortTriggers).forEach((item) => {
      this.app.get("chart").candlestickSeries.removePriceLine(item);
    });
    this.shortTriggers = {};
    for (let i = 0; i < triggersCount; i++) {
      this.shortTriggers[`enter${i}`] = this.app
        .get("chart")
        .candlestickSeries.createPriceLine({
          price: resistance * (1 - (triggersStep * i) / 100),
          color: "black",
          lineWidth: 2,
          lineStyle: 1,
          lineVisible: true,
          axisLabelVisible: false,
        });
    }
  }
  setShortParams(entryPrice) {
    //if (this.shortPosition.size > 0) return;
    const { tp = 2, sl = -0.5, part = 0 } = this.getDefaultConfig();
    this.app.get("chart").shortLines["enter"].applyOptions({
      color: "black",
      price: entryPrice,
      lineVisible: true,
      title: "Short",
      axisLabelVisible: true,
    });
    this.app.get("chart").shortLines["sl"].applyOptions({
      color: "black",
      price: entryPrice * (1 + Math.abs(sl) / 100),
      lineVisible: true,
      title: `Short SL${sl}%`,
      axisLabelVisible: true,
    });
    if (part > 0) {
      this.app.get("chart").shortLines["part"].applyOptions({
        color: "black",
        price: entryPrice * (1 - part / 100),
        lineVisible: true,
        title: `Short Part ${part}%`,
        axisLabelVisible: true,
      });
    }
    this.app.get("chart").shortLines["tp"].applyOptions({
      color: "black",
      price: entryPrice * (1 - tp / 100),
      lineVisible: true,
      title: `Short TP${tp}%`,
      axisLabelVisible: true,
    });
  }
  setShortTriggerSilent(entryPrice, config) {
    const { triggersStep, triggersCount, size } = config;
    this.shortTriggersSize = (size - this.shortPosition.size) / triggersCount;
    //first delete old price lines
    this.shortSilentTriggers = {};
    // this.shortSilentTriggers["enter1"] = {
    //   color: "black",
    //   price: entryPrice * (1 + triggersStep / 100),
    // };
    // this.shortSilentTriggers["enter2"] = {
    //   color: "black",
    //   price: entryPrice,
    // };
    //let index = 1;
    for (let i = 0; i < triggersCount; i++) {
      this.shortSilentTriggers[`enter${i}`] = {
        color: "black",
        price: entryPrice * (1 - (triggersStep * i) / 100),
      };
    }
  }
  setShortParamsSilent(entryPrice, config) {
    const { tp = 2, sl = -0.5, part = 0 } = config;
    this.shortPosition["sl"] = {
      color: "black",
      price: entryPrice * (1 + Math.abs(sl) / 100),
    };
    if (part > 0) {
      this.shortPosition["part"] = {
        color: "black",
        price: entryPrice * (1 - part / 100),
      };
    }
    this.shortPosition["tp"] = {
      color: "black",
      price: entryPrice * (1 - tp / 100),
    };
  }
  //calc Stats
  calcStats(trade) {
    this.stats.pnl += trade.closedPnl;
    const changePrcnt =
      ((trade.exitPrice - trade.entryPrice) / trade.entryPrice) *
      100 *
      (trade.side === "Buy" ? -1 : 1);
    if (trade.closedPnl > 0) {
      this.stats.profitableTrades += 1;
      this.stats.profPrcnt += changePrcnt;
      this.stats.prof += trade.closedPnl;
    } else {
      this.stats.lossTrades += 1;
      this.stats.lossPrcnt += changePrcnt;
      this.stats.loss += trade.closedPnl;
    }
  }
  //calc positions
  _checkPositions(candle) {
    //candle colors
    const candleUp = candle.close > candle.open;
    //levels
    const { autoTp, autoPart, breakeven, trailing, sl } =
      this.getDefaultConfig();
    const support = this.app
      .get("chart")
      .levelsLines["support"].options().price;
    const resistance = this.app
      .get("chart")
      .levelsLines["resistance"].options().price;
    const colorS =
      this.app.get("chart").levelsLines["support"].options().color === "green";
    const colorR =
      this.app.get("chart").levelsLines["resistance"].options().color === "red";
    //calc pnl
    this.longPosition.markPrice = candle.low;
    this.shortPosition.markPrice = candle.high;
    //LONG open position
    for (const line of Object.values(this.longTriggers)) {
      const price = line.options().price;
      const color = line.options().color;
      const visible = line.options().lineVisible;
      if (
        visible &&
        price <= candle.high &&
        price >= candle.low &&
        color === "black"
      ) {
        //position opened
        if (this.getDefaultConfig().sound) this.app.get("sound").play("open");
        const { size } = this.getDefaultConfig();
        if (this.longPosition.size === 0) {
          line.applyOptions({
            color: "green",
          });
          this.longPosition.size = this.longTriggersSize;
          this.longPosition.entryPrice = price;
          this.longPosition.createdTime = candle.time * 1000;
        } else {
          const remaining = size - this.longPosition.size;
          if (remaining) {
            line.applyOptions({
              color: "green",
            });
            const qtyPosition =
              this.longPosition.size / this.longPosition.entryPrice;
            const qtyTrigger = this.longTriggersSize / price;
            this.longPosition.size += this.longTriggersSize;
            this.longPosition.entryPrice =
              this.longPosition.size / (qtyPosition + qtyTrigger);
          }
        }
        this.setLongParams(this.longPosition.entryPrice);
      }
    }
    //check position
    for (const [name, line] of Object.entries(
      this.app.get("chart").longLines,
    )) {
      //autoTp Part
      if (
        ["tp", "part"].includes(name) &&
        this.longPosition.size > 0 &&
        colorR &&
        (autoPart || autoTp)
      ) {
        const { entryPrice } = this.longPosition;
        const sPercent = ((resistance - entryPrice) / entryPrice) * 100;
        if (sPercent > Math.abs(name === "tp" ? sl : sl * 2))
          line.applyOptions({
            price: resistance,
          });
      }
      const price = line.options().price;
      const color = line.options().color;
      const visible = line.options().lineVisible;
      //breakeven
      if (name === "sl" && this.longPosition.size > 0) {
        const { entryPrice, markPrice } = this.longPosition;
        const pnl = ((markPrice - entryPrice) / entryPrice) * 100;
        if (breakeven !== 0 && pnl > breakeven) {
          const newStopLoss = markPrice * (1 - trailing / 100);
          if (((newStopLoss - price) / price) * 100 > 0.1) {
            line.applyOptions({
              price: newStopLoss,
            });
          }
        }
      }
      //check position
      if (visible && this.longPosition.size > 0 && color === "black") {
        const { entryPrice, createdTime } = this.longPosition;
        //sl
        if (name === "sl" && price >= candle.low) {
          if (this.getDefaultConfig().sound) this.app.get("sound").play("sl");
          const sl = ((price - entryPrice) / entryPrice) * 100;
          const stopLoss = sl - this.fees;
          const loss = (this.longPosition.size * stopLoss) / 100;
          this.saveField("balance", this.getDefaultConfig().balance + loss);
          line.applyOptions({
            color: "red",
          });
          //trades history
          const trade = {
            updatedTime: candle.time * 1000,
            createdTime,
            side: "Sell",
            size: this.longPosition.size,
            exitPrice: price,
            entryPrice,
            closedPnl: loss,
            trigger: "sl",
          };
          this.trades.push(trade);
          this.calcStats(trade);
          this.longPosition = {
            size: 0,
          };
          this.setTriggers("Long", true);
        }
        if (name === "part" && candleUp && price <= candle.high) {
          if (this.getDefaultConfig().sound) this.app.get("sound").play("tp");
          const part = ((price - entryPrice) / entryPrice) * 100;
          const partF = part - this.fees;
          this.longPosition.size = this.longPosition.size / 2;
          const take = (this.longPosition.size * partF) / 100;
          this.saveField("balance", this.getDefaultConfig().balance + take);
          line.applyOptions({
            color: "green",
          });
          //trades history
          const trade = {
            updatedTime: candle.time * 1000,
            createdTime,
            side: "Sell",
            size: this.longPosition.size,
            exitPrice: price,
            entryPrice,
            closedPnl: take,
            trigger: "part",
          };
          this.trades.push(trade);
          this.calcStats(trade);
        }
        if (name === "tp" && candleUp && price <= candle.high) {
          //close position
          if (this.getDefaultConfig().sound) this.app.get("sound").play("tp");
          const tp = ((price - entryPrice) / entryPrice) * 100;
          const tpF = tp - this.fees;
          const take2 = (this.longPosition.size * tpF) / 100;
          this.saveField("balance", this.getDefaultConfig().balance + take2);
          line.applyOptions({
            color: "red",
          });
          const trade = {
            updatedTime: candle.time * 1000,
            createdTime,
            side: "Sell",
            size: this.longPosition.size,
            exitPrice: price,
            entryPrice,
            closedPnl: take2,
            trigger: "tp",
          };
          this.trades.push(trade);
          this.calcStats(trade);
          this.longPosition = {
            size: 0,
          };
        }
      }
    }
    //if SL create new LONG open position
    for (const line of Object.values(this.longTriggers)) {
      const price = line.options().price;
      const color = line.options().color;
      const visible = line.options().lineVisible;
      if (
        visible &&
        price <= candle.high &&
        price >= candle.low &&
        color === "black"
      ) {
        //position opened
        if (this.getDefaultConfig().sound) this.app.get("sound").play("open");
        const { size } = this.getDefaultConfig();
        if (this.longPosition.size === 0) {
          line.applyOptions({
            color: "green",
          });
          this.longPosition.size = this.longTriggersSize;
          this.longPosition.entryPrice = price;
          this.longPosition.createdTime = candle.time * 1000;
        } else {
          const remaining = size - this.longPosition.size;
          if (remaining) {
            line.applyOptions({
              color: "green",
            });
            const qtyPosition =
              this.longPosition.size / this.longPosition.entryPrice;
            const qtyTrigger = this.longTriggersSize / price;
            this.longPosition.size += this.longTriggersSize;
            this.longPosition.entryPrice =
              this.longPosition.size / (qtyPosition + qtyTrigger);
          }
        }
        this.setLongParams(this.longPosition.entryPrice);
      }
    }
    //Short position opened
    for (const line of Object.values(this.shortTriggers)) {
      const price = line.options().price;
      const color = line.options().color;
      const visible = line.options().lineVisible;
      if (
        visible &&
        price <= candle.high &&
        price >= candle.low &&
        color === "black"
      ) {
        if (this.getDefaultConfig().sound) this.app.get("sound").play("open");
        const { size } = this.getDefaultConfig();
        if (this.shortPosition.size === 0) {
          line.applyOptions({
            color: "green",
          });
          this.shortPosition.size = this.shortTriggersSize;
          this.shortPosition.entryPrice = price;
          this.shortPosition.createdTime = candle.time * 1000;
        } else {
          const remaining = size - this.shortPosition.size;
          if (remaining) {
            line.applyOptions({
              color: "green",
            });
            const qtyPosition =
              this.shortPosition.size / this.shortPosition.entryPrice;
            const qtyTrigger = this.shortTriggersSize / price;
            this.shortPosition.size += this.shortTriggersSize;
            this.shortPosition.entryPrice =
              this.shortPosition.size / (qtyPosition + qtyTrigger);
          }
        }
        this.setShortParams(this.shortPosition.entryPrice);
      }
    }
    //check position Short
    for (const [name, line] of Object.entries(
      this.app.get("chart").shortLines,
    )) {
      //autoPart Short
      if (
        ["tp", "part"].includes(name) &&
        this.shortPosition.size > 0 &&
        colorS &&
        (autoPart || autoTp)
      ) {
        const { entryPrice } = this.shortPosition;
        const sPercent = ((support - entryPrice) / entryPrice) * 100;
        if (sPercent < -Math.abs(name === "tp" ? sl : sl * 2))
          line.applyOptions({
            price: support,
          });
      }
      const price = line.options().price;
      const color = line.options().color;
      const visible = line.options().lineVisible;
      //breakeven
      if (name === "sl" && this.shortPosition.size > 0) {
        const { entryPrice, markPrice } = this.shortPosition;
        const pnl = ((markPrice - entryPrice) / entryPrice) * 100 * -1;
        if (breakeven !== 0 && pnl > breakeven) {
          const newStopLoss = markPrice * (1 + trailing / 100);
          if (((newStopLoss - price) / price) * 100 < -0.1) {
            line.applyOptions({
              price: newStopLoss,
            });
          }
        }
      }
      //check positions
      if (visible && this.shortPosition.size > 0 && color === "black") {
        const { entryPrice, createdTime } = this.shortPosition;
        if (name === "sl" && price <= candle.high) {
          //close position
          if (this.getDefaultConfig().sound) this.app.get("sound").play("sl");
          const sl = ((price - entryPrice) / entryPrice) * 100 * -1;
          const stopLoss = sl - this.fees;
          const loss = (this.shortPosition.size * stopLoss) / 100;
          this.saveField("balance", this.getDefaultConfig().balance + loss);
          line.applyOptions({
            color: "red",
          });
          //trades history
          const trade = {
            updatedTime: candle.time * 1000,
            createdTime,
            side: "Buy",
            size: this.shortPosition.size,
            exitPrice: price,
            entryPrice,
            closedPnl: loss,
            trigger: "sl",
          };
          this.trades.push(trade);
          this.calcStats(trade);
          this.shortPosition = {
            size: 0,
          };
          //first update levels
          this.setTriggers("Short", true);
        }
        if (name === "part" && !candleUp && price <= candle.low) {
          if (this.getDefaultConfig().sound) this.app.get("sound").play("tp");
          const part = ((price - entryPrice) / entryPrice) * 100 * -1;
          const partF = part - this.fees;
          this.shortPosition.size = this.shortPosition.size / 2;
          const take = (this.shortPosition.size * partF) / 100;
          this.saveField("balance", this.getDefaultConfig().balance + take);
          line.applyOptions({
            color: "green",
          });
          const trade = {
            updatedTime: candle.time * 1000,
            createdTime: createdTime,
            side: "Buy",
            size: this.shortPosition.size,
            exitPrice: price,
            entryPrice: entryPrice,
            closedPnl: take,
            trigger: "part",
          };
          this.trades.push(trade);
          this.calcStats(trade);
        }
        if (name === "tp" && !candleUp && price <= candle.low) {
          //close position
          if (this.getDefaultConfig().sound) this.app.get("sound").play("tp");
          const tp = ((price - entryPrice) / entryPrice) * 100 * -1;
          const tpF = tp - this.fees;
          const take2 = (this.shortPosition.size * tpF) / 100;
          this.saveField("balance", this.getDefaultConfig().balance + take2);
          line.applyOptions({
            color: "red",
          });
          const trade = {
            updatedTime: candle.time * 1000,
            createdTime,
            side: "Buy",
            size: this.shortPosition.size,
            exitPrice: price,
            entryPrice: entryPrice,
            closedPnl: take2,
            trigger: "tp",
          };
          this.trades.push(trade);
          this.calcStats(trade);
          this.shortPosition = {
            size: 0,
          };
        }
      }
    }
    //Short position opened again if SL triggered
    for (const line of Object.values(this.shortTriggers)) {
      const price = line.options().price;
      const color = line.options().color;
      const visible = line.options().lineVisible;
      if (
        visible &&
        price <= candle.high &&
        price >= candle.low &&
        color === "black"
      ) {
        if (this.getDefaultConfig().sound) this.app.get("sound").play("open");
        const { size } = this.getDefaultConfig();
        if (this.shortPosition.size === 0) {
          line.applyOptions({
            color: "green",
          });
          this.shortPosition.size = this.shortTriggersSize;
          this.shortPosition.entryPrice = price;
          this.shortPosition.createdTime = candle.time * 1000;
        } else {
          const remaining = size - this.shortPosition.size;
          if (remaining) {
            line.applyOptions({
              color: "green",
            });
            const qtyPosition =
              this.shortPosition.size / this.shortPosition.entryPrice;
            const qtyTrigger = this.shortTriggersSize / price;
            this.shortPosition.size += this.shortTriggersSize;
            this.shortPosition.entryPrice =
              this.shortPosition.size / (qtyPosition + qtyTrigger);
          }
        }
        this.setShortParams(this.shortPosition.entryPrice);
      }
    }
    this.updateSimilatorPanel();
    this.app.get("stats").renderSimulatorTab();
  }
  // Вспомогательная рекурсивная функция для генерации комбинаций
  generateCombinations(paramRanges, isValid) {
    const keys = Object.keys(paramRanges);
    const result = [];

    function dfs(index, current) {
      if (index === keys.length) {
        if (isValid(current)) {
          result.push({ ...current });
        }
        return;
      }
      const key = keys[index];
      const values = paramRanges[key];
      for (const value of values) {
        current[key] = value;
        dfs(index + 1, current);
      }
    }

    dfs(0, {});
    return result;
  }
  //Optimizer
  async runOptimization(ranges = {}) {
    if (this.isOptimizing) {
      console.warn("[Simulator] Optimization already in progress.");
      alert("[Simulator] Optimization already in progress");
      return null;
    }
    // const { autoLong, autoShort } = this.getDefaultConfig();
    // if (!autoLong && !autoShort) {
    //   alert("[Simulator] Please set autoLong or autoShort");
    //   return null;
    // }
    const paramRanges = {};
    if (ranges.tpValues) paramRanges.tp = ranges.tpValues;
    if (ranges.slValues) paramRanges.sl = ranges.slValues;
    if (ranges.partValues) paramRanges.part = ranges.partValues;
    if (ranges.breakValues) paramRanges.breakeven = ranges.breakValues;
    if (ranges.trailingValues) paramRanges.trailing = ranges.trailingValues;
    if (ranges.candlesCount) paramRanges.candlesCount = ranges.candlesCount;
    if (ranges.touchesCount) paramRanges.touchesCount = ranges.touchesCount;
    if (ranges.candlePart) paramRanges.candlePart = ranges.candlePart;

    if (Object.keys(paramRanges).length === 0) {
      alert("Выберите хотя бы один параметр для оптимизации.");
      return null;
    }
    const isValid = (combo) => {
      if (combo.tp <= combo.part) return false;
      if (combo.candlesCount < combo.touchesCount) return false;
      if (combo.touchesCount < 2) return false;
      if (combo.candlesCount < 2) return false;
      if (combo.trailing === 0) return false;
      if (combo.breakeven === 0 && combo.trailing >= 0) return false;
      return true;
    };

    const validCombos = this.generateCombinations(paramRanges, isValid);
    const totalCombinations = validCombos.length;
    let bestPnlCombo = null,
      bestPnl = -Infinity;
    let bestSharpeCombo = null,
      bestSharpe = -Infinity;
    let bestSortinoCombo = null,
      bestSortino = -Infinity;
    let completed = 0;
    this.isOptimizing = true;
    this._stopOptimization = false;
    this.app.emit("optimization:start", { total: totalCombinations });
    this.app.emit("optimization:progress", {
      completed,
      total: totalCombinations,
    });
    try {
      for (const combo of validCombos) {
        // Проверяем флаг прерывания
        if (this._stopOptimization) {
          console.log("[Simulator] Optimization aborted by user.");
          break;
        }
        const result = this.runSilentSimulation(combo);
        if (result.error) {
          this.stopOptimization();
          break;
        }
        completed++;
        const profitsPercent = result.trades.map((trade) => {
          return (trade.closedPnl / trade.size) * 100 || 0;
        });
        // --- P&L ---
        if (result.stats.pnl > bestPnl) {
          bestPnl = result.stats.pnl;
          const sharpe = this._calcSharpe(profitsPercent);
          const sortino = this._calcSortino(profitsPercent);
          bestPnlCombo = {
            ...combo,
            pnl: result.stats.pnl,
            sharpe,
            sortino,
            tradesCount: result.trades.length,
          };
        }

        // --- Sharpe ---
        const sharpe = this._calcSharpe(profitsPercent);
        if (sharpe > bestSharpe) {
          bestSharpe = sharpe;
          const sortino = this._calcSortino(profitsPercent);
          bestSharpeCombo = {
            ...combo,
            pnl: result.stats.pnl,
            sharpe,
            sortino,
            tradesCount: result.trades.length,
          };
        }
        // --- Sortino ---
        const sortino = this._calcSortino(profitsPercent);
        if (sortino > bestSortino) {
          bestSortino = sortino;
          bestSortinoCombo = {
            ...combo,
            pnl: result.stats.pnl,
            sharpe,
            sortino,
            tradesCount: result.trades.length,
          };
        }
        if (completed % 50 === 0 || completed === totalCombinations) {
          this.app.emit("optimization:progress", {
            completed,
            total: totalCombinations,
          });
        }
        // Даём браузеру шанс обновить интерфейс
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      // Если оптимизация была прервана, не показываем результат
      if (this._stopOptimization) {
        this.app.emit("optimization:aborted");
        this.showOptimizerModal();
        this._stopOptimization = false; // сбрасываем флаг
        return null;
      }
      this._showOptimizationResult(
        bestPnlCombo,
        bestSharpeCombo,
        bestSortinoCombo,
        totalCombinations,
      );
    } finally {
      this.isOptimizing = false;
      this._stopOptimization = false;
    }
  }
  _calcSortino(profits) {
    if (!profits || profits.length === 0) return 0;
    const avg = profits.reduce((sum, p) => sum + p, 0) / profits.length;
    // Downside-отклонения: только отрицательные значения, положительные заменяются нулём
    const downsideVariance =
      profits.reduce((sum, p) => {
        const deviation = p - avg;
        return deviation < 0 ? sum + deviation * deviation : sum;
      }, 0) / profits.length;

    const downsideStdDev = Math.sqrt(downsideVariance);
    if (downsideStdDev === 0) return 0;

    return avg / downsideStdDev;
  }
  //sharpe
  _calcSharpe(profits) {
    if (!profits || profits.length === 0) return 0;

    const avg = profits.reduce((sum, p) => sum + p, 0) / profits.length;

    // Дисперсия (средний квадрат отклонений от среднего)
    const variance =
      profits.reduce((sum, p) => sum + (p - avg) ** 2, 0) / profits.length;
    const stdDev = Math.sqrt(variance);

    // Если стандартное отклонение равно нулю (все сделки с одинаковой прибылью),
    // считаем Шарп равным 0, чтобы избежать деления на ноль.
    if (stdDev === 0) return 0;

    return avg / stdDev;
  }
  updateDrawdown() {
    // Обновляем пик, если текущий баланс выше
    if (this.getDefaultConfig().balance > this.peakBalance) {
      this.peakBalance = this.getDefaultConfig().balance;
    }

    // Текущая просадка
    const ddPercent =
      this.peakBalance > 0
        ? ((this.peakBalance - this.getDefaultConfig().balance) /
            this.peakBalance) *
          100
        : 0;
    const ddAbs = this.peakBalance - this.getDefaultConfig().balance;

    // Обновляем максимальную
    if (ddPercent > this.maxDrawdown) {
      this.maxDrawdown = ddPercent;
      this.maxDrawdownAbs = ddAbs;
    }
  }
  //check Silent positions
  _checkPositionsSilent(candle, support, resistance, testConfig) {
    //gren or red candle
    const candleUp = candle.close > candle.open;
    //levels
    const { autoTp, autoPart, breakeven, trailing, size, sl } = testConfig;
    this.longPosition.markPrice = candle.low;
    this.shortPosition.markPrice = candle.high;
    //LONG open position
    for (const [name, line] of Object.entries(this.longSilentTriggers)) {
      const price = line.price;
      const color = line.color;
      if (price <= candle.high && price >= candle.low && color === "black") {
        if (this.longPosition.size === 0) {
          this.longSilentTriggers[name].color = "green";
          this.longPosition.size = this.longTriggersSize;
          this.longPosition.entryPrice = price;
          this.longPosition.createdTime = candle.time * 1000;
        } else {
          const remaining = size - this.longPosition.size;
          if (remaining) {
            this.longSilentTriggers[name].color = "green";
            const qtyPosition =
              this.longPosition.size / this.longPosition.entryPrice;
            const qtyTrigger = this.longTriggersSize / price;
            this.longPosition.size += this.longTriggersSize;
            this.longPosition.entryPrice =
              this.longPosition.size / (qtyPosition + qtyTrigger);
          }
        }
        this.setLongParamsSilent(this.longPosition.entryPrice, testConfig);
      }
    }
    //check position
    for (const [name, line] of Object.entries(this.longPosition)) {
      if (!["sl", "tp", "part"].includes(name)) continue;
      //autoTp Part
      if (
        name === "part" &&
        this.longPosition.size > 0 &&
        resistance &&
        autoPart &&
        this.longPosition[name]
      ) {
        const { entryPrice } = this.longPosition;
        const sPercent = ((resistance - entryPrice) / entryPrice) * 100;
        if (sPercent > Math.abs(sl * 2))
          this.longPosition[name].price = resistance;
      }
      //autoTp Tp
      if (name === "tp" && this.longPosition.size > 0 && resistance && autoTp) {
        const { entryPrice } = this.longPosition;
        const sPercent = ((resistance - entryPrice) / entryPrice) * 100;
        if (sPercent > Math.abs(sl)) this.longPosition[name].price = resistance;
      }
      //breakeven
      const price = line.price;
      const color = line.color;
      if (name === "sl" && this.longPosition.size > 0) {
        const { entryPrice, markPrice } = this.longPosition;
        const pnl = ((markPrice - entryPrice) / entryPrice) * 100;
        if (breakeven !== 0 && pnl > breakeven) {
          const newStopLoss = markPrice * (1 - trailing / 100);
          if (((newStopLoss - price) / price) * 100 > 0.1) {
            this.longPosition[name].price = newStopLoss;
          }
        }
      }
      //check position
      if (this.longPosition.size > 0 && color === "black") {
        const { entryPrice, createdTime } = this.longPosition;
        //sl
        if (name === "sl" && price >= candle.low) {
          const sl = ((price - entryPrice) / entryPrice) * 100;
          const stopLoss = sl - this.fees;
          const loss = (this.longPosition.size * stopLoss) / 100;
          this.saveField("balance", this.getDefaultConfig().balance + loss);
          this.longPosition[name].color = "red";
          //trades history
          const trade = {
            updatedTime: candle.time * 1000,
            createdTime,
            side: "Sell",
            size: this.longPosition.size,
            exitPrice: price,
            entryPrice,
            closedPnl: loss,
            trigger: "sl",
          };
          this.trades.push(trade);
          this.calcStats(trade);
          this.longPosition = {
            size: 0,
          };
          //create new triggers
          this.setLongTriggerSilent(support, testConfig);
        }
        if (name === "part" && candleUp && price <= candle.high) {
          const part = ((price - entryPrice) / entryPrice) * 100;
          const partF = part - this.fees;
          this.longPosition.size = this.longPosition.size / 2;
          const take = (this.longPosition.size * partF) / 100;
          this.saveField("balance", this.getDefaultConfig().balance + take);
          this.longPosition[name].color = "red";
          //trades history
          const trade = {
            updatedTime: candle.time * 1000,
            createdTime,
            side: "Sell",
            size: this.longPosition.size,
            exitPrice: price,
            entryPrice,
            closedPnl: take,
            trigger: "part",
          };
          this.trades.push(trade);
          this.calcStats(trade);
        }
        if (name === "tp" && candleUp && price <= candle.high) {
          //close position
          const tp = ((price - entryPrice) / entryPrice) * 100;
          const tpF = tp - this.fees;
          const take2 = (this.longPosition.size * tpF) / 100;
          this.saveField("balance", this.getDefaultConfig().balance + take2);
          this.longPosition[name].color = "red";
          const trade = {
            updatedTime: candle.time * 1000,
            createdTime,
            side: "Sell",
            size: this.longPosition.size,
            exitPrice: price,
            entryPrice,
            closedPnl: take2,
            trigger: "tp",
          };
          this.trades.push(trade);
          this.calcStats(trade);
          this.longPosition = {
            size: 0,
          };
        }
      }
    }
    //LONG open position
    for (const [name, line] of Object.entries(this.longSilentTriggers)) {
      const price = line.price;
      const color = line.color;
      if (price <= candle.high && price >= candle.low && color === "black") {
        if (this.longPosition.size === 0) {
          this.longSilentTriggers[name].color = "green";
          this.longPosition.size = this.longTriggersSize;
          this.longPosition.entryPrice = price;
          this.longPosition.createdTime = candle.time * 1000;
        } else {
          const remaining = size - this.longPosition.size;
          if (remaining) {
            this.longSilentTriggers[name].color = "green";
            const qtyPosition =
              this.longPosition.size / this.longPosition.entryPrice;
            const qtyTrigger = this.longTriggersSize / price;
            this.longPosition.size += this.longTriggersSize;
            this.longPosition.entryPrice =
              this.longPosition.size / (qtyPosition + qtyTrigger);
          }
        }
        this.setLongParamsSilent(this.longPosition.entryPrice, testConfig);
      }
    }
    //Short open position
    for (const [name, line] of Object.entries(this.shortSilentTriggers)) {
      const price = line.price;
      const color = line.color;
      if (price <= candle.high && price >= candle.low && color === "black") {
        if (this.shortPosition.size === 0) {
          this.shortSilentTriggers[name].color = "green";
          this.shortPosition.size = this.shortTriggersSize;
          this.shortPosition.entryPrice = price;
          this.shortPosition.createdTime = candle.time * 1000;
        } else {
          const remaining = size - this.shortPosition.size;
          if (remaining) {
            this.shortSilentTriggers[name].color = "green";
            const qtyPosition =
              this.shortPosition.size / this.shortPosition.entryPrice;
            const qtyTrigger = this.shortTriggersSize / price;
            this.shortPosition.size += this.shortTriggersSize;
            this.shortPosition.entryPrice =
              this.shortPosition.size / (qtyPosition + qtyTrigger);
          }
        }
        this.setShortParamsSilent(this.shortPosition.entryPrice, testConfig);
      }
    }
    //check position Short
    for (const [name, line] of Object.entries(this.shortPosition)) {
      //autoTp Short
      if (!["sl", "tp", "part"].includes(name)) continue;
      if (
        name === "part" &&
        this.shortPosition.size > 0 &&
        support &&
        autoPart &&
        this.shortPosition[name]
      ) {
        const { entryPrice } = this.shortPosition;
        const sPercent = ((support - entryPrice) / entryPrice) * 100;
        if (sPercent < -Math.abs(sl * 2))
          this.shortPosition[name].price = support;
      }
      //autoTp
      if (name === "tp" && this.shortPosition.size > 0 && support && autoTp) {
        const { entryPrice } = this.shortPosition;
        const sPercent = ((support - entryPrice) / entryPrice) * 100;
        if (sPercent < -Math.abs(sl)) this.shortPosition[name].price = support;
      }
      const price = line.price;
      const color = line.color;
      //breakeven
      if (name === "sl" && this.shortPosition.size > 0) {
        const { entryPrice, markPrice } = this.shortPosition;
        const pnl = ((markPrice - entryPrice) / entryPrice) * 100 * -1;
        if (breakeven !== 0 && pnl > breakeven) {
          const newStopLoss = markPrice * (1 + trailing / 100);
          if (((newStopLoss - price) / price) * 100 < -0.1) {
            this.shortPosition[name].price = newStopLoss;
          }
        }
      }
      //check position
      if (this.shortPosition.size > 0 && color === "black") {
        const { entryPrice, createdTime } = this.shortPosition;
        if (name === "sl" && price <= candle.high) {
          //close position
          const sl = ((price - entryPrice) / entryPrice) * 100 * -1;
          const stopLoss = sl - this.fees;
          const loss = (this.shortPosition.size * stopLoss) / 100;
          this.saveField("balance", this.getDefaultConfig().balance + loss);
          this.shortPosition[name].color = "red";
          //trades history
          const trade = {
            updatedTime: candle.time * 1000,
            createdTime,
            side: "Buy",
            size: this.shortPosition.size,
            exitPrice: price,
            entryPrice,
            closedPnl: loss,
            trigger: "sl",
          };
          this.trades.push(trade);
          this.calcStats(trade);
          this.shortPosition = {
            size: 0,
          };
          this.setShortTriggerSilent(resistance, testConfig);
        }
        if (name === "part" && !candleUp && price >= candle.low) {
          const part = ((price - entryPrice) / entryPrice) * 100 * -1;
          const partF = part - this.fees;
          this.shortPosition.size = this.shortPosition.size / 2;
          const take = (this.shortPosition.size * partF) / 100;
          this.saveField("balance", this.getDefaultConfig().balance + take);
          this.shortPosition[name].color = "red";
          const trade = {
            updatedTime: candle.time * 1000,
            createdTime: createdTime,
            side: "Buy",
            size: this.shortPosition.size,
            exitPrice: price,
            entryPrice: entryPrice,
            closedPnl: take,
            trigger: "part",
          };
          this.trades.push(trade);
          this.calcStats(trade);
        }
        if (name === "tp" && !candleUp && price >= candle.low) {
          //close position
          const tp = ((price - entryPrice) / entryPrice) * 100 * -1;
          const tpF = tp - this.fees;
          const take2 = (this.shortPosition.size * tpF) / 100;
          this.saveField("balance", this.getDefaultConfig().balance + take2);
          this.shortPosition[name].color = "red";
          const trade = {
            updatedTime: candle.time * 1000,
            createdTime,
            side: "Buy",
            size: this.shortPosition.size,
            exitPrice: price,
            entryPrice: entryPrice,
            closedPnl: take2,
            trigger: "tp",
          };
          this.trades.push(trade);
          this.calcStats(trade);
          this.shortPosition = {
            size: 0,
          };
          //this.shortSilentTriggers = {};
        }
      }
    }
    //Short open position
    for (const [name, line] of Object.entries(this.shortSilentTriggers)) {
      const price = line.price;
      const color = line.color;
      if (price <= candle.high && price >= candle.low && color === "black") {
        if (this.shortPosition.size === 0) {
          this.shortSilentTriggers[name].color = "green";
          this.shortPosition.size = this.shortTriggersSize;
          this.shortPosition.entryPrice = price;
          this.shortPosition.createdTime = candle.time * 1000;
        } else {
          const remaining = size - this.shortPosition.size;
          if (remaining) {
            this.shortSilentTriggers[name].color = "green";
            const qtyPosition =
              this.shortPosition.size / this.shortPosition.entryPrice;
            const qtyTrigger = this.shortTriggersSize / price;
            this.shortPosition.size += this.shortTriggersSize;
            this.shortPosition.entryPrice =
              this.shortPosition.size / (qtyPosition + qtyTrigger);
          }
        }
        this.setShortParamsSilent(this.shortPosition.entryPrice, testConfig);
      }
    }
  }
  //optimizer
  runSilentSimulation(config) {
    if (!this.app.get("chart").candles.length) {
      alert("No candles for test");
      this.stopOptimization();
    }
    const defaults = this.getDefaultConfig();
    const testConfig = {
      ...defaults,
      ...config,
    };
    this.saveField("balance", testConfig.deposit);
    this.trades = [];
    this.longPosition = {
      size: 0,
    };
    this.shortPosition = {
      size: 0,
    };
    this.longSilentTriggers = {};
    this.shortSilentTriggers = {};
    this.stats = {
      profitableTrades: 0,
      lossTrades: 0,
      pnl: 0,
      lossPrcnt: 0,
      profPrcnt: 0,
      loss: 0,
      prof: 0,
    };
    const { candlesCount, touchesCount, autoLong, autoShort, candlePart } =
      testConfig;
    if (!autoLong && !autoShort) {
      alert("[Simulator] Please set autoLong or autoShort");
      return { error: true };
    }
    // drawdown
    this.peakBalance = this.getDefaultConfig().balance;
    this.maxDrawdown = 0;
    this.maxDrawdownAbs = 0;
    for (
      let candleIndex = 0;
      candleIndex < this.app.get("chart").candles.length;
      candleIndex++
    ) {
      const candle = this.app.get("chart").candles[candleIndex];
      const candles = this.app.get("chart").candles.slice(0, candleIndex + 1);
      const { support, resistance } = this.app
        .get("indicators")
        .findLevels(
          candles.slice(-candlesCount),
          touchesCount,
          candlePart,
          "sim",
        );
      //control balance
      if (this.getDefaultConfig().balance < 0) {
        alert(
          `${this.app.get("i18n").t("sim_liquidation")} ${this.getDefaultConfig().balance.toFixed(1)} < 0 ${JSON.stringify(testConfig)}`,
        );
        break;
      }
      //delete triggers
      if (autoLong && support === 0) {
        this.longSilentTriggers = {};
      }
      if (autoShort && resistance === 0) {
        this.shortSilentTriggers = {};
      }
      if (autoLong && support > 0) {
        this.setLongTriggerSilent(support, testConfig);
      }
      //open Short
      if (autoShort && resistance > 0) {
        this.setShortTriggerSilent(resistance, testConfig);
      }
      this._checkPositionsSilent(candle, support, resistance, testConfig);
      this.updateDrawdown();
      this.updateSimilatorPanel();
    }
    return {
      stats: this.stats,
      trades: this.trades,
      drawdown: this.maxDrawdown,
      drawdownAbs: this.maxDrawdownAbs,
    };
  }

  // Открыть модалку настроек оптимизатора
  showOptimizerModal() {
    const modal = this.app.get("modal");
    const saved = this._loadOptimizerSettings();
    modal.show({
      title: this.app.get("i18n").t("opti_form_title"),
      body: this.templates.optimizerSettings({
        optTP: saved.optTP !== false, // по умолчанию true
        tp_from: saved.tp_from || 1,
        tp_to: saved.tp_to || 5,
        tp_step: saved.tp_step || 0.5,

        sl_from: saved.sl_from || -1.5,
        sl_to: saved.sl_to || -0.5,
        sl_step: saved.sl_step || 0.5,

        part_from: saved.part_from || 0,
        part_to: saved.part_to || 2,
        part_step: saved.part_step || 0.5,

        optBreakeven: saved.optBreakeven || false,
        break_from: saved.break_from || 0,
        break_to: saved.break_to || 1,
        break_step: saved.break_step || 0.5,

        trailing_from: saved.trailing_from || 0,
        trailing_to: saved.trailing_to || 1,
        trailing_step: saved.trailing_step || 0.5,

        optCandles: saved.optCandles || false,
        candlesCount: saved.candlesCount || "3,4,5,6,7,8,9",

        touchesCount: saved.touchesCount || "3,4,5",
        candlePart: saved.candlePart || "25,30,35,40",
      }),
      size: "lg",
      actions: {
        buttons: [
          { text: "Отмена", class: "btn-secondary", dismiss: true },
          {
            text: "Sim settings",
            class: "btn-primary",
            action: "showSimulatorSettings",
          },
          {
            text: this.app.get("i18n").t("start"),
            class: "btn-primary",
            action: "start",
          },
        ],
        onAction: async (action) => {
          if (action === "showSimulatorSettings") {
            this.showSimulatorSettingsModal();
          }
          if (action === "start") {
            const form = document.querySelector("#optimizerForm");
            const data = new FormData(form);
            // Собираем настройки для сохранения
            const toSave = {
              optTP: !!data.get("optTP"),
              tp_from: data.get("tp_from"),
              tp_to: data.get("tp_to"),
              tp_step: data.get("tp_step"),

              sl_from: data.get("sl_from"),
              sl_to: data.get("sl_to"),
              sl_step: data.get("sl_step"),

              part_from: data.get("part_from"),
              part_to: data.get("part_to"),
              part_step: data.get("part_step"),

              optBreakeven: !!data.get("optBreakeven"),
              break_from: data.get("break_from"),
              break_to: data.get("break_to"),
              break_step: data.get("break_step"),

              trailing_from: data.get("trailing_from"),
              trailing_to: data.get("trailing_to"),
              trailing_step: data.get("trailing_step"),

              optCandles: !!data.get("optCandles"),
              candlesCount: data.get("candlesCount"),

              touchesCount: data.get("touchesCount"),
              candlePart: data.get("candlePart"),
            };
            this._saveOptimizerSettings(toSave);
            const ranges = {};
            if (toSave.optTP) {
              ranges.tpValues = this._parseRange(
                toSave.tp_from,
                toSave.tp_to,
                toSave.tp_step,
              );
              ranges.slValues = this._parseRange(
                toSave.sl_from,
                toSave.sl_to,
                toSave.sl_step,
              );
              ranges.partValues = this._parseRange(
                toSave.part_from,
                toSave.part_to,
                toSave.part_step,
              );
            }
            if (toSave.optBreakeven) {
              ranges.breakValues = this._parseRange(
                toSave.break_from,
                toSave.break_to,
                toSave.break_step,
              );
              ranges.trailingValues = this._parseRange(
                toSave.trailing_from,
                toSave.trailing_to,
                toSave.trailing_step,
              );
            }
            if (toSave.optCandles) {
              ranges.candlesCount = toSave.candlesCount
                .split(",")
                .map((v) => parseInt(v));
              ranges.touchesCount = toSave.touchesCount
                .split(",")
                .map((v) => parseInt(v));
              ranges.candlePart = toSave.candlePart
                .split(",")
                .map((v) => parseInt(v));
            }
            await this.runOptimization(ranges);
          }
        },
      },
    });
  }

  // Вспомогательная функция для создания массива от/до/шаг
  _parseRange(from, to, step) {
    from = parseFloat(from);
    to = parseFloat(to);
    step = parseFloat(step) || 1;
    if (isNaN(from) || isNaN(to)) return [];
    const arr = [];
    for (let v = from; v <= to; v += step) {
      // Избегаем проблем с плавающей точкой: округляем до 2 знаков
      arr.push(Math.round(v * 100) / 100);
    }
    return arr;
  }
  _showOptimizationResult(
    bestPnlCombo,
    bestSharpeCombo,
    bestSortinoCombo,
    totalCombinations,
  ) {
    const modal = this.app.get("modal");
    modal.show({
      title: "Оптимизация завершена",
      body: this.templates.optimizerResults({
        bestPnlCombo,
        bestSharpeCombo,
        bestSortinoCombo,
        totalCombinations,
      }),
      size: "lg",
      actions: {
        buttons: [
          { text: "Закрыть", class: "btn-secondary", dismiss: true },
          {
            text: "Sim settings",
            class: "btn-primary",
            action: "showSimulatorSettings",
          },
          {
            text: "Opti settings",
            class: "btn-primary",
            action: "optimize",
          },
        ],
        onAction: (action) => {
          if (action === "showSimulatorSettings") {
            this.showSimulatorSettingsModal();
          }
          if (action === "optimize") {
            this.showOptimizerModal();
          }
          if (action === "applyBestPnl") {
            const defaults = this.getDefaultConfig();
            const saveConfig = {
              ...defaults,
              ...bestPnlCombo,
            };
            this.saveSettings(saveConfig);
            this.showSimulatorSettingsModal();
          }
          if (action === "applyBestSharpe") {
            const defaults = this.getDefaultConfig();
            const saveConfig = {
              ...defaults,
              ...bestSharpeCombo,
            };
            this.saveSettings(saveConfig);
            this.showSimulatorSettingsModal();
          }
          if (action === "applyBestSortino") {
            const defaults = this.getDefaultConfig();
            const saveConfig = {
              ...defaults,
              ...bestSortinoCombo,
            };
            this.saveSettings(saveConfig);
            this.showSimulatorSettingsModal();
          }
        },
      },
    });
  }
  stopOptimization() {
    this._stopOptimization = true;
  }
}
