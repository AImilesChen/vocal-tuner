import {automated, mayReport, privacySignal, track} from "./shipsite-events";

const campaignKeys = ["utm_source", "utm_medium", "utm_campaign", "utm_id", "utm_term", "utm_content"];
const campaignValue = /^[a-z0-9][a-z0-9._-]{0,79}$/i;

export function analyticsLanding(href: string, referrer: string) {
  const page = new URL(href);
  const clean = new URL(page.pathname, page.origin);
  if (page.searchParams.getAll("utm_source").length === 1 && campaignValue.test(page.searchParams.get("utm_source") ?? "")) {
    for (const key of campaignKeys) {
      const [value, duplicate] = page.searchParams.getAll(key);
      if (duplicate === undefined && value && campaignValue.test(value)) clean.searchParams.set(key, value);
    }
  }
  let referrerOrigin = "";
  try {
    const source = new URL(referrer);
    if (source.origin !== page.origin && /^https?:$/.test(source.protocol)) referrerOrigin = source.origin + "/";
  } catch { /* Direct visit. */ }
  return {page_location: clean.href, page_referrer: referrerOrigin};
}

type Tool = "phrase-monitor" | "vocal-range-test" | "pitch-matching-test";
type Action = "mic_click" | "mic_ready" | "mic_error" | "pitch_detected" | "demo_start" | "compare_complete" | "range_complete" | "matching_complete";
type Source = "microphone" | "demo" | "manual";

export function trackVocalAction(name: Action, tool: Tool, source: Source) {
  const props = {tool, source};
  if (mayReport()) {
    track(name, props);
  } else if (process.env.NEXT_PUBLIC_BUILD_ENV === "production" && !privacySignal() && !automated()) {
    // Google Analytics and first-party counts are separate consent choices.
    const client = window as Window & {vocalAnalytics?: (name: string, props: object) => void};
    client.vocalAnalytics?.(name, props);
  }
}
