import { expect, it } from "vitest";
import { getReturnPercentage } from "./trade-return";

it.each([[60,20], [120,30], [180,40], [360,50], [600,60], [1200,70], [3600,80]])(
  "uses the %is payout on the ticket and the order",
  (duration, percent) => {
    expect(getReturnPercentage(duration)).toBe(percent);
    expect(25 * getReturnPercentage(duration) / 100).toBeCloseTo(percent / 4);
  }
);
