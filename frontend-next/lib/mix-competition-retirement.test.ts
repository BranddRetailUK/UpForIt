import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { NAV_ITEMS, PRIMARY_NAV_ITEMS } from "./site";

const requireConfig = createRequire(import.meta.url);
const fromFrontend = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));

describe("retired NYE mix competition", () => {
  it("sends old shares directly to the active Bucket draw", async () => {
    const config = requireConfig("../next.config.js");
    expect(await config.redirects()).toContainEqual({
      source: "/music/competition",
      destination: "/events/nye-2026/blackleys-bucket",
      permanent: true
    });
  });

  it("has no public navigation entry, contest page or contest API", () => {
    for (const items of [NAV_ITEMS, PRIMARY_NAV_ITEMS]) {
      expect(items.map(item => item.href)).not.toContain("/music/competition");
    }
    expect(existsSync(fromFrontend("app/music/competition/page.tsx"))).toBe(false);
    for (const route of ["route.ts", "entries/route.ts", "upload/route.ts", "vote/route.ts", "download/[id]/route.ts"]) {
      expect(existsSync(fromFrontend(`app/api/competition/${route}`))).toBe(false);
    }
  });

  it("offers logged-out Bucket visitors a direct ticket link without removing login", () => {
    const page = readFileSync(fromFrontend("app/events/nye-2026/blackleys-bucket/BucketPage.tsx"), "utf8");
    expect(page).toMatch(/state === "signed-out" \? `\/account\/login\?next=/);
    expect(page).toMatch(/state === "signed-out" && \(\s*<div>\s*<Link[^>]+href="\/events\/nye-2026#tickets">Buy an NYE ticket<\/Link>/);
    const selector = readFileSync(fromFrontend("components/TicketSelector.tsx"), "utf8");
    expect(selector).toContain('id="tickets"');
    expect(selector).toContain('Sign in or create an account before buying your ticket.');
    expect(selector).toContain('Continue as guest');
    expect(selector).toContain('We automatically add 1 free ticket for every 3 you buy.');
    expect(page).toContain('Verify your account, buy your ticket while signed in, then enter your DJ name.');
    expect(page).toContain('Enter before 5pm on 31 December');
    expect(page).toContain('No need to buy again.');
  });
});
