export const RECOMMENDED_SITES = [
  { pattern: /(?:^|\.)mail\.google\.com$/i, label: "Gmail", tone: "formal" },
  { pattern: /(?:^|\.)outlook\.(?:live|office|office365)\.com$/i, label: "Outlook", tone: "formal" },
  { pattern: /(?:^|\.)docs\.google\.com$/i, label: "Google Docs", tone: "formal" },
  { pattern: /(?:^|\.)notion\.so$/i, label: "Notion", tone: "formal" },
  { pattern: /(?:^|\.)medium\.com$/i, label: "Medium", tone: "formal" },
  { pattern: /(?:^|\.)substack\.com$/i, label: "Substack", tone: "formal" },
  { pattern: /(?:^|\.)linkedin\.com$/i, label: "LinkedIn", tone: "formal" },
  { pattern: /(?:^|\.)web\.whatsapp\.com$/i, label: "WhatsApp Web", tone: "neutral" },
  { pattern: /(?:^|\.)app\.slack\.com$/i, label: "Slack", tone: "neutral" },
  { pattern: /(?:^|\.)discord\.com$/i, label: "Discord", tone: "neutral" },
  { pattern: /(?:^|\.)teams\.microsoft\.com$/i, label: "Microsoft Teams", tone: "formal" },
  { pattern: /(?:^|\.)github\.com$/i, label: "GitHub", tone: "tech" },
  { pattern: /(?:^|\.)gitlab\.com$/i, label: "GitLab", tone: "tech" },
  { pattern: /(?:^|\.)linear\.app$/i, label: "Linear", tone: "tech" },
  { pattern: /(?:^|\.)atlassian\.net$/i, label: "Jira / Confluence", tone: "tech" },
  { pattern: /(?:^|\.)stackoverflow\.com$/i, label: "Stack Overflow", tone: "tech" },
  { pattern: /(?:^|\.)chatgpt\.com$/i, label: "ChatGPT", tone: "neutral" },
  { pattern: /(?:^|\.)claude\.ai$/i, label: "Claude", tone: "neutral" },
  { pattern: /(?:^|\.)gemini\.google\.com$/i, label: "Gemini", tone: "neutral" },
  { pattern: /(?:^|\.)perplexity\.ai$/i, label: "Perplexity", tone: "neutral" },
];

export const EXCLUDED_HOSTS = [
  /(?:^|\.)vscode\.dev$/i,
  /(?:^|\.)github\.dev$/i,
  /(?:^|\.)codepen\.io$/i,
  /(?:^|\.)replit\.com$/i,
  /(?:^|\.)codesandbox\.io$/i,
  /(?:^|\.)stackblitz\.com$/i,
  /(?:^|\.)jsfiddle\.net$/i,
];

export const DEFAULT_CONFIG = {
  configVersion: 3,
  enabled: true,
  siteMode: "all", // "all" | "recommended"
  tone: "auto",    // "auto" | "neutral" | "formal" | "tech" | "academic"
  theme: "auto",   // "auto" | "light" | "dark"
  minChars: 2,     // 1 | 2 | 3
  acceptKey: "tab",// "tab" | "tab_enter"
  enableFuzzy: true,
  pausedSites: [],
  snoozeUntil: 0,
};

export function normalizeHost(host = "") {
  return String(host).trim().toLowerCase().replace(/^www\./, "");
}

export function evaluateSite(hostname, cfg = DEFAULT_CONFIG) {
  const host = normalizeHost(hostname);
  if (!host) return { allowed: false, reason: "unsupported", label: "Browser Page", tone: "neutral" };
  if (!cfg.enabled) return { allowed: false, reason: "disabled", label: "Global Off", tone: "neutral" };
  if (cfg.snoozeUntil && Date.now() < cfg.snoozeUntil) {
    return { allowed: false, reason: "snoozed", label: "Snoozed", tone: "neutral" };
  }
  if (Array.isArray(cfg.pausedSites) && cfg.pausedSites.some((d) => normalizeHost(d) === host)) {
    return { allowed: false, reason: "paused_site", label: "Paused Here", tone: "neutral" };
  }
  if (EXCLUDED_HOSTS.some((rx) => rx.test(host))) {
    return { allowed: false, reason: "code_editor", label: "Code Editor (Excluded)", tone: "tech" };
  }

  const matched = RECOMMENDED_SITES.find((s) => s.pattern.test(host));
  const autoTone = matched ? matched.tone : "neutral";
  const effectiveTone = cfg.tone && cfg.tone !== "auto" ? cfg.tone : autoTone;

  if (cfg.siteMode === "recommended" && !matched && host !== "localhost" && host !== "127.0.0.1") {
    return { allowed: false, reason: "not_in_recommended", label: "Outside Writing Sites", tone: effectiveTone };
  }

  return {
    allowed: true,
    reason: matched ? "recommended" : "all_sites",
    label: matched ? matched.label : host,
    tone: effectiveTone,
  };
}
