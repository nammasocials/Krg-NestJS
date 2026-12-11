import { describe, expect, it } from "vitest";
import { timeAgo } from "./time-ago";

const now = new Date("2026-11-10T12:00:00Z");
const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();

describe("timeAgo", () => {
  it.each([
    [10_000, "just now"],
    [5 * 60_000, "5 min ago"],
    [3 * 3_600_000, "3 h ago"],
    [24 * 3_600_000, "1 day ago"],
    [3 * 24 * 3_600_000, "3 days ago"],
  ])("%s ms", (ms, text) => expect(timeAgo(ago(ms), now)).toBe(text));
  it("a future time is just now", () => expect(timeAgo(new Date(now.getTime() + 5000).toISOString(), now)).toBe("just now"));
  it("junk gives empty text", () => expect(timeAgo("x", now)).toBe(""));
  it("older than a week shows the date", () => expect(timeAgo(ago(30 * 24 * 3_600_000), now)).toMatch(/2026/));
});
