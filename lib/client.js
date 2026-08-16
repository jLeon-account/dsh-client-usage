window.__ModuleLoader__.load({
	id: "dsh-client-usage",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let react = require("react");
		let react_jsx_runtime = require("react/jsx-runtime");
		//#region usage panel
		/** Locale namespace for the usage panel strings. */
		const NS = "dsh-client-usage";
		/**
		* Default prices (DeepSeek 官方, 元/百万 tokens, deepseek-v4-flash).
		*
		* 2026-08-17 00:00（北京时间）起 DeepSeek 采用峰谷定价
		* （高峰 09:00–12:00、14:00–18:00，其余空闲，空闲为高峰一半）。
		* 均可通过 host 用户设置文档 `usage-panel:` 覆盖。
		*/
		const DEFAULTS = {
			priceMode: "auto",
			/** 峰谷价（2026-08-17 起）。 */
			cacheHitPeakYuan: 0.1,
			cacheMissPeakYuan: 3,
			outputPeakYuan: 9,
			cacheHitOffpeakYuan: 0.05,
			cacheMissOffpeakYuan: 1.5,
			outputOffpeakYuan: 4.5
		};
		/** Beijing-time peak windows: 09:00–12:00, 14:00–18:00 (UTC+8). */
		function beijingPeakNow() {
			const d = new Date(Date.now() + 8 * 3600e3);
			const h = d.getUTCHours();
			return h >= 9 && h < 12 || h >= 14 && h < 18;
		}
		/** Resolve the effective per-million-token prices for now. */
		function pricesOf(section) {
			const s = { ...DEFAULTS, ...(section ?? {}) };
			const peak = s.priceMode === "peak" || s.priceMode === "auto" && beijingPeakNow();
			return {
				peak,
				cacheHit: peak ? s.cacheHitPeakYuan : s.cacheHitOffpeakYuan,
				cacheMiss: peak ? s.cacheMissPeakYuan : s.cacheMissOffpeakYuan,
				output: peak ? s.outputPeakYuan : s.outputOffpeakYuan
			};
		}
		/** Compact token count: 1.23M / 456K / 789. */
		function formatTokens(n) {
			const scaled = (v) => v >= 100 ? String(Math.round(v)) : String(Math.round(v * 10) / 10);
			if (n < 1e3) return String(n);
			if (n < 1e6) return scaled(n / 1e3) + "K";
			return scaled(n / 1e6) + "M";
		}
		/** Money with adaptive precision. */
		function formatYuan(n) {
			if (n >= 1) return "¥" + n.toFixed(2);
			if (n >= 0.01) return "¥" + n.toFixed(3).replace(/0$/, "");
			return "¥" + n.toFixed(5).replace(/0+$/, "");
		}
		const zh = {
			"usage.chip": "API 用量 ↑{input} ↓{output} ≈{cost}",
			"usage.title": "API 用量",
			"usage.miss": "输入（缓存未命中）",
			"usage.hit": "输入（缓存命中）",
			"usage.output": "输出",
			"usage.occupancy": "上下文占用",
			"usage.total": "估算费用",
			"usage.peak": "高峰价",
			"usage.offpeak": "空闲价",
			"usage.auto": "自动（按北京时段）",
			"usage.balance": "余额",
			"usage.today": "今日约消费",
			"usage.noData": "暂无用量数据"
		};
		const en = {
			"usage.chip": "API ↑{input} ↓{output} ≈{cost}",
			"usage.title": "API usage",
			"usage.miss": "Input (cache miss)",
			"usage.hit": "Input (cache hit)",
			"usage.output": "Output",
			"usage.occupancy": "Context occupancy",
			"usage.total": "Estimated cost",
			"usage.peak": "peak price",
			"usage.offpeak": "off-peak price",
			"usage.auto": "auto (Beijing hours)",
			"usage.balance": "Balance",
			"usage.today": "Today (est.)",
			"usage.noData": "No usage data yet"
		};
		const styles = {
			root: { display: "inline-flex", position: "relative", alignItems: "center" },
			trigger: {
				display: "inline-flex",
				alignItems: "center",
				gap: "4px",
				fontSize: "12px",
				lineHeight: "20px",
				color: "var(--dsw-alias-label-tertiary)",
				background: "none",
				border: "none",
				borderRadius: "6px",
				cursor: "pointer",
				padding: "1px 6px",
				whiteSpace: "nowrap"
			},
			panel: {
				position: "absolute",
				bottom: "calc(100% + 8px)",
				right: "0",
				zIndex: 100,
				width: "300px",
				boxSizing: "border-box",
				background: "var(--dsw-specific-menu)",
				border: "1px solid var(--dsw-alias-border-inverted)",
				borderRadius: "12px",
				boxShadow: "var(--dsw-shadow-lv3)",
				color: "var(--dsw-alias-label-secondary)",
				fontSize: "12px",
				lineHeight: "20px",
				padding: "12px",
				cursor: "default"
			},
			header: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "6px", fontWeight: 500, color: "var(--dsw-alias-label-primary)" },
			row: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", padding: "2px 0" },
			rowTotal: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", padding: "2px 0", fontWeight: 500, color: "var(--dsw-alias-label-primary)" },
			figures: { fontVariantNumeric: "tabular-nums" },
			sep: { color: "var(--dsw-alias-separator-primary)", margin: "0 10px", userSelect: "none" },
			separator: { height: "0", borderTop: "1px solid var(--dsw-alias-border-l3)", margin: "6px 0" },
			rowStrong: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", padding: "2px 0", color: "var(--dsw-alias-label-primary)", fontWeight: 500 }
		};
		/** Poll the host balance route (balance + today's consumption), refresh every 60s. */
		function useBalance() {
			const [state, setState] = react.useState({ status: "idle", data: null });
			react.useEffect(() => {
				let alive = true;
				const load = async () => {
					try {
						const resp = await fetch("/api/dsh-client-usage/balance", { cache: "no-store" });
						const body = await resp.json();
						if (alive) setState({ status: body?.ok === true ? "ok" : "error", data: body });
					} catch {
						if (alive) setState({ status: "error", data: null });
					}
				};
				load();
				const timer = setInterval(load, 60000);
				return () => {
					alive = false;
					clearInterval(timer);
				};
			}, []);
			return state;
		}
		/**
		* Composer dock chip: one line of session API usage (billed input,
		* output, cache-hit share) plus an estimated cost; click opens a panel
		* with the bucket breakdown, context occupancy, and the active price
		* tier. Renders nothing until the provider reports usage.
		*/
		function UsagePanel({ useProjection, useUsageSettings, t }) {
			const usage = useProjection("tokenUsage");
			const balance = useBalance();
			const scope = useUsageSettings((value) => value);
			const section = scope?.value;
			const [open, setOpen] = react.useState(false);
			const rootRef = react.useRef(null);
			react.useEffect(() => {
				if (!open) return;
				const onPointerDown = (e) => {
					if (e.target instanceof Node && rootRef.current?.contains(e.target) === true) return;
					setOpen(false);
				};
				const onKeyDown = (e) => {
					if (e.key === "Escape") setOpen(false);
				};
				document.addEventListener("pointerdown", onPointerDown);
				document.addEventListener("keydown", onKeyDown);
				return () => {
					document.removeEventListener("pointerdown", onPointerDown);
					document.removeEventListener("keydown", onKeyDown);
				};
			}, [open]);
			if (usage === void 0) return null;
			const input = usage.uncachedInputTokens + usage.cacheWriteTokens;
			const output = usage.outputTokens;
			const hit = usage.cacheReadTokens;
			if (input === 0 && output === 0 && hit === 0) return null;
			const prices = pricesOf(section);
			const missCost = input / 1e6 * prices.cacheMiss;
			const hitCost = hit / 1e6 * prices.cacheHit;
			const outCost = output / 1e6 * prices.output;
			const total = missCost + hitCost + outCost;
			const cacheHitPercent = hit + input > 0 ? Math.round(hit / (hit + input) * 100) : null;
			const balanceOk = balance.status === "ok" && Number.isFinite(balance.data?.total);
			const balanceText = balanceOk ? formatYuan(balance.data.total) : "—";
			const todayText = balanceOk && balance.data.todayConsumed != null
				? (balance.data.todayConsumedSource === "official" ? formatYuan(balance.data.todayConsumed) : `≈${formatYuan(balance.data.todayConsumed)}`)
				: "—";
			const mode = prices.peak ? t("usage.peak") : t("usage.offpeak");
			const chipText = t("usage.chip", {
				input: formatTokens(input + hit),
				output: formatTokens(output),
				cost: formatYuan(total)
			});
			return react_jsx_runtime.jsx("span", {
				ref: rootRef,
				style: styles.root,
				children: [
					react_jsx_runtime.jsx("button", {
						type: "button",
						style: styles.trigger,
						"aria-label": chipText,
						"aria-haspopup": "dialog",
						"aria-expanded": open,
						onClick: () => setOpen(!open),
						children: [chipText, balanceOk && react_jsx_runtime.jsx(react.Fragment, {
							children: [
								react_jsx_runtime.jsx("span", { style: styles.sep, children: "|" }),
								react_jsx_runtime.jsx("span", { children: `${t("usage.balance")}：${balanceText}` })
							]
						})]
					}),
					open && react_jsx_runtime.jsx("div", {
						role: "dialog",
						style: styles.panel,
						children: [
							react_jsx_runtime.jsx("div", {
								style: styles.row,
								children: [t("usage.miss"), react_jsx_runtime.jsx("span", { style: styles.figures, children: `${formatTokens(input)} · ${formatYuan(missCost)}` })]
							}),
							react_jsx_runtime.jsx("div", {
								style: styles.row,
								children: [t("usage.hit") + (cacheHitPercent !== null ? ` (${cacheHitPercent}%)` : ""), react_jsx_runtime.jsx("span", { style: styles.figures, children: `${formatTokens(hit)} · ${formatYuan(hitCost)}` })]
							}),
							react_jsx_runtime.jsx("div", {
								style: styles.row,
								children: [t("usage.output"), react_jsx_runtime.jsx("span", { style: styles.figures, children: `${formatTokens(output)} · ${formatYuan(outCost)}` })]
							}),
							react_jsx_runtime.jsx("div", {
								style: styles.rowTotal,
								children: [t("usage.total") + ` · ${mode}`, react_jsx_runtime.jsx("span", { style: styles.figures, children: formatYuan(total) })]
							}),
							react_jsx_runtime.jsx("div", { style: styles.separator }),
							react_jsx_runtime.jsx("div", {
								style: styles.row,
								children: [t("usage.today"), react_jsx_runtime.jsx("span", { style: styles.figures, children: todayText })]
							}),
							react_jsx_runtime.jsx("div", {
								style: styles.rowStrong,
								children: [t("usage.balance"), react_jsx_runtime.jsx("span", { style: styles.figures, children: balanceText })]
							})
						]
					})
				]
			});
		}
		//#endregion
		//#region apply
		/**
		* Required services. `settingsScope.bind` needs `connection` + `remote`
		* for the settings transport; the dock slot needs `slots` + `locale`.
		*/
		const inject = [
			"slots",
			"locale",
			"settingsScope",
			"connection",
			"remote"
		];
		/**
		* Register the usage chip into the composer dock (after the built-in
		* stats line) and bind the durable pricing scope.
		* @param ctx - Client root context.
		*/
		function apply(ctx) {
			const usageScope = ctx.settingsScope.bind({ namespace: "usage-panel" });
			ctx.effect(() => ctx.locale.register(NS, { zh, en }), "dsh-client-usage: dictionaries");
			ctx.slots.inject("conversation.composer.dock", () => ctx.slots.register({
				name: "conversation.composer.dock",
				id: "usage",
				order: 1,
				locale: NS,
				inject: () => ({
					hooks: { usageSettings: usageScope }
				})
			}, UsagePanel));
		}
		//#endregion
		exports.inject = inject;
		exports.apply = apply;
		return module.exports;
	}
});
