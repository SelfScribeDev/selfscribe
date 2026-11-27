/**
 * Plugin settings as text (D73): `set plugin-NAME on|off` and `set plugin-NAME-KEY VALUE`
 * in the host's preferences file. Pure functions; the host owns the file.
 */

import type { PluginInfo, PluginSetting, PluginSettings } from "./types.js";

/** `plugin-NAME` (the enabled switch) or `plugin-NAME-KEY` (a setting). */
export function settingKey(plugin: string, key?: string): string {
  return key ? `plugin-${plugin}-${key}` : `plugin-${plugin}`;
}

const truthy = /^(on|true|yes|1)$/i;
const falsy = /^(off|false|no|0)$/i;

/** Parses one written value; `undefined` when invalid (the default then applies). */
export function parseSetting(setting: PluginSetting, raw: string): string | boolean | string[] | undefined {
  const v = raw.trim();
  switch (setting.kind) {
    case "bool":
      return truthy.test(v) ? true : falsy.test(v) ? false : undefined;
    case "list":
      return v === "" || v === "-" ? [] : v.split(/[\s,]+/).filter(Boolean);
    case "choice":
      return setting.choices?.includes(v) ? v : undefined;
    case "text":
      return v;
  }
}

/** Writes one value back as text (`list` space-separated, `-` for an empty list). */
export function formatSetting(setting: PluginSetting, value: string | boolean | string[]): string {
  if (setting.kind === "bool") return value === true ? "on" : "off";
  if (Array.isArray(value)) return value.length === 0 ? "-" : value.join(" ");
  return String(value);
}

/**
 * The enabled state and settings of `info`, read through `get(key)` (the raw value of
 * `set KEY VALUE`, or `null`).
 */
export function readPlugin(info: PluginInfo, get: (key: string) => string | null): { enabled: boolean; settings: PluginSettings } {
  const raw = get(settingKey(info.name));
  const enabled = raw === null ? info.enabledByDefault : truthy.test(raw.trim()) ? true : falsy.test(raw.trim()) ? false : info.enabledByDefault;
  const settings: PluginSettings = {};
  for (const s of info.settings) {
    const written = get(settingKey(info.name, s.key));
    const parsed = written === null ? undefined : parseSetting(s, written);
    settings[s.key] = parsed ?? (Array.isArray(s.default) ? [...s.default] : s.default);
  }
  return { enabled, settings };
}
