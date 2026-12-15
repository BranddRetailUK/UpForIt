import { describe, expect, it } from "vitest";
import { checkoutAdmissions, stepAdmissions, ticketPrice, ticketPriceLines } from "./ticket-pricing";

describe("NYE admissions and group pricing", () => {
  it.each([[0,0,0],[1,1000,0],[2,2000,0],[3,3000,0],[4,3000,1],[5,4000,1],[6,5000,1],[7,6000,1],[8,6000,2],[9,7000,2],[10,8000,2],[12,9000,3]])(
    "%i admissions cost %i with %i free", (quantity, totalMinor, freeQuantity) => {
      const price = ticketPrice("nye-2026", 1000, quantity);
      expect(price.totalMinor).toBe(totalMinor);
      expect(price.freeQuantity).toBe(freeQuantity);
      const lines = ticketPriceLines("nye-2026", "General admission", 1000, quantity);
      expect(lines.reduce((sum, line) => sum + line.quantity, 0)).toBe(quantity);
      expect(lines.reduce((sum, line) => sum + line.quantity * line.unitPriceMinor, 0)).toBe(totalMinor);
    }
  );
  it("does not discount another event", () => expect(ticketPrice("summer-roundup-2026", 500, 4).totalMinor).toBe(2000));
  it("rejects a stale NYE price", () => expect(() => ticketPrice("nye-2026", 500, 4)).toThrow("£10"));
  it.each([-1, 1.5, NaN, Infinity])("rejects invalid quantity %s", quantity => expect(() => ticketPrice("nye-2026", 1000, quantity)).toThrow());
});

describe("automatic NYE group offer", () => {
  it("includes every free admission exactly once without increasing the charge", () => {
    for (let requested = 0; requested <= 10; requested++) {
      const issued = checkoutAdmissions("nye-2026", requested, 10);
      expect(issued).toBe([0,1,2,4,4,5,6,8,8,9,10][requested]);
      expect(checkoutAdmissions("nye-2026", issued, 10)).toBe(issued);
      expect(ticketPrice("nye-2026", 1000, issued).totalMinor)
        .toBe(ticketPrice("nye-2026", 1000, requested).totalMinor);
    }
  });
  it("steps both ways without getting stuck or exceeding the limit", () => {
    const steps = [0,1,2,4,5,6,8,9,10];
    steps.forEach((n,i) => {
      expect(ticketPrice("nye-2026", 1000, n).paidQuantity).toBe(i);
      expect(stepAdmissions("nye-2026", n, 10, 1)).toBe(steps[i+1] ?? 10);
      expect(stepAdmissions("nye-2026", n, 10, -1)).toBe(steps[i-1] ?? 0);
    });
    expect(checkoutAdmissions("nye-2026", 3, 3)).toBe(3);
    expect(checkoutAdmissions("other", 3, 10)).toBe(3);
  });
});
