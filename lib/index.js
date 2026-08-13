import { settingsNamespace } from "@deepseek-ai/dsh-settings";
import z from "@deepseek-ai/schemastery";

/** Settings section key in the host user-settings document (e.g. `~/.dsh/settings.yaml`). */
const USAGE_NAMESPACE = "usage-panel";

/**
 * Durable pricing for the usage panel, defaults = DeepSeek official prices
 * (元 / 百万 tokens, deepseek-v4-flash).
 *
 * 改价背景：2026-08-17 00:00（北京时间）起采用峰谷定价
 * （高峰 09:00–12:00、14:00–18:00，其余空闲，空闲为高峰一半）。
 * 插件按日期自动切换：
 *   - 2026-08-17 之前 → legacy* 字段（平峰统一旧价）
 *   - 2026-08-17 起 → peak/offpeak 字段（新价）
 * `priceMode`: auto = 按北京时间峰谷时段自动选择; peak / offpeak = 固定档位.
 */
const UsageSettingsSchema = z.object({
	priceMode: z.union(["auto", "peak", "offpeak"]).default("auto"),
	legacyCacheHitYuan: z.number().min(0).default(0.02),
	legacyCacheMissYuan: z.number().min(0).default(1),
	legacyOutputYuan: z.number().min(0).default(2),
	cacheHitPeakYuan: z.number().min(0).default(0.1),
	cacheMissPeakYuan: z.number().min(0).default(3),
	outputPeakYuan: z.number().min(0).default(9),
	cacheHitOffpeakYuan: z.number().min(0).default(0.05),
	cacheMissOffpeakYuan: z.number().min(0).default(1.5),
	outputOffpeakYuan: z.number().min(0).default(4.5),
});

/**
 * Host registration for the usage-panel settings section.
 * @param ctx - Host context whose optional settings service owns the section.
 */
function apply(ctx) {
	ctx.inject(["settings"], (settingsCtx) => {
		settingsCtx.settings.register(settingsNamespace(USAGE_NAMESPACE), UsageSettingsSchema);
	});
}

export { USAGE_NAMESPACE, UsageSettingsSchema, apply };
