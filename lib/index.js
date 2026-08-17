import { settingsNamespace } from "@deepseek-ai/dsh-settings";
import z from "@deepseek-ai/schemastery";
import { credentialRef } from "@deepseek-ai/dsh-credentials";
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";

/** Settings section key in the host user-settings document (e.g. `~/.dsh/settings.yaml`). */
const USAGE_NAMESPACE = "usage-panel";

/**
 * Durable pricing for the usage panel, defaults = DeepSeek official prices
 * (元 / 百万 tokens, deepseek-v4-flash).
 *
 * 2026-08-17 00:00（北京时间）起采用峰谷定价
 * （高峰 09:00–12:00、14:00–18:00，其余空闲，空闲为高峰一半）。
 * `priceMode`: auto = 按北京时间峰谷时段自动选择; peak / offpeak = 固定档位.
 */
const UsageSettingsSchema = z.object({
	priceMode: z.union(["auto", "peak", "offpeak"]).default("auto"),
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
	ctx.effect(
		() => ctx.webServer.register({
			kind: "exact",
			path: BALANCE_ROUTE,
			handler: async (req, res) => {
				try {
					const now = Date.now();
					if (balanceCache.value !== null && now - balanceCache.at < BALANCE_CACHE_MS) {
						sendJson(res, 200, balanceCache.value);
						return;
					}
					const provider = providerConfig(ctx);
					const hit = await ctx.credentials.resolve(credentialRef(provider.apiKeyEnv));
					if (hit === void 0) {
						sendJson(res, 503, { ok: false, error: "no-api-key", message: `未配置 ${provider.apiKeyEnv}：请在 设置 → 模型 中配置 DeepSeek API Key。` });
						return;
					}
					const response = await fetch(`${provider.baseURL.replace(/\/+$/, "")}/user/balance`, {
						headers: { Authorization: `Bearer ${hit.value}`, Accept: "application/json" },
						signal: AbortSignal.timeout(BALANCE_TIMEOUT_MS)
					});
					const text = await response.text();
					if (!response.ok) {
						sendJson(res, response.status, { ok: false, error: "provider", message: `DeepSeek 接口返回 HTTP ${response.status}` });
						return;
					}
					const body = JSON.parse(text);
					const info = body && Array.isArray(body.balance_infos) ? body.balance_infos[0] : void 0;
					const total = Number(info?.total_balance);
					const granted = Number(info?.granted_balance);
					const toppedUp = Number(info?.topped_up_balance);
					const currency = info?.currency ?? "CNY";
					const todayConsumed = Number.isFinite(total) ? computeTodayConsumed(ctx, total) : null;
					const value = {
						ok: true,
						total: Number.isFinite(total) ? total : null,
						granted: Number.isFinite(granted) ? granted : null,
						toppedUp: Number.isFinite(toppedUp) ? toppedUp : null,
						currency,
						todayConsumed,
						todayConsumedSource: "estimate"
					};
					balanceCache = { at: now, value };
					sendJson(res, 200, value);
				} catch (error) {
					sendJson(res, 502, { ok: false, error: "fetch-failed", message: error instanceof Error ? error.message : String(error) });
				}
			}
		}
	),
	"dsh-client-usage: balance route"
	);
}

/** ---- 余额与今日消费（DeepSeek 官方 /user/balance + 余额差值估算） ---- */
const inject = ["credentials", "webServer"];

const BALANCE_ROUTE = "/api/dsh-client-usage/balance";
const BALANCE_BASE = "https://api.deepseek.com";
const BALANCE_TIMEOUT_MS = 15000;
const BALANCE_CACHE_MS = 10000;
const DAY_STATE_FILE = "dsh-client-usage-day.json";
let balanceCache = { at: 0, value: null };

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store"
};

function sendJson(res, status, body) {
  res.writeHead(status, JSON_HEADERS);
  res.end(JSON.stringify(body));
}

/** 跟随用户在 DSH 中配置的 DeepSeek 供应商（baseURL + apiKeyEnv），零手动配置。 */
function providerConfig(ctx) {
  let apiKeyEnv = "DEEPSEEK_API_KEY";
  let baseURL = process.env.DEEPSEEK_BASE_URL ?? BALANCE_BASE;
  try {
    const settings = ctx.get("settings");
    const ds = settings?.get?.("llm-deepseek");
    if (ds !== null && typeof ds === "object") {
      if (typeof ds.apiKeyEnv === "string" && ds.apiKeyEnv.length > 0) apiKeyEnv = ds.apiKeyEnv;
      if (typeof ds.baseURL === "string" && ds.baseURL.length > 0) baseURL = ds.baseURL;
    }
  } catch {}
  return { apiKeyEnv, baseURL };
}

function localDate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function dayStatePath(ctx) {
  let storages;
  const homeFn = typeof ctx.get === "function" ? ctx.get("dshHomePath") : void 0;
  if (typeof homeFn === "function") {
    storages = homeFn("storages");
  } else if (process.env.DSH_HOME) {
    storages = join(process.env.DSH_HOME, "storages");
  } else {
    storages = join(homedir(), ".dsh", "storages");
  }
  return join(storages, DAY_STATE_FILE);
}

function loadDayState(path) {
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8"));
    if (
      parsed !== null &&
      typeof parsed === "object" &&
      typeof parsed.date === "string" &&
      typeof parsed.opening === "number" &&
      typeof parsed.last === "number"
    ) {
      return parsed;
    }
  } catch {}
  return null;
}

function saveDayState(path, state) {
  try {
    mkdirSync(dirname(path), { recursive: true });
    const tmp = `${path}.tmp`;
    writeFileSync(tmp, JSON.stringify(state), "utf8");
    renameSync(tmp, path);
  } catch {}
}

/** 今日消费估算 = max(0, 当天期初余额 − 当前余额)，按本地日历日持久化。 */
function computeTodayConsumed(ctx, balance) {
  if (!Number.isFinite(balance)) return null;
  const path = dayStatePath(ctx);
  const today = localDate();
  const stored = loadDayState(path);
  const opening = stored !== null && stored.date === today ? stored.opening : (stored !== null ? stored.last : balance);
  saveDayState(path, { date: today, opening, last: balance });
  return Math.max(0, Math.round((opening - balance) * 100) / 100);
}

export { USAGE_NAMESPACE, UsageSettingsSchema, apply, inject };
