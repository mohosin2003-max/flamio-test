import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const source = readFileSync(
  new URL("../components/burger-boost/renderers/mascot.ts", import.meta.url),
  "utf8",
);

describe("FLAMIO superhero cat mascot", () => {
  test("uses the cat head, branded cape and front-held burger", () => {
    expect(source).toContain("function catHead");
    expect(source).toContain("function drawCape");
    expect(source).toContain('ctx.fillText("FLAMIO"');
    expect(source).toContain("burger(ctx, 1, -55");
  });

  test("does not regress to the motorcycle rider or rear delivery box", () => {
    expect(source).not.toContain("function rearTyre");
    expect(source).not.toContain("function spokes");
    expect(source).not.toContain("riderGrads");
    expect(source).not.toContain("motorcycle front");
  });

  test("victory scene is animated from the shared victory timeline", () => {
    expect(source).toContain("victoryPose(t, loss)");
    expect(source).toContain("drawCape(ctx, t / 180, true)");
    expect(source).toContain("catHead(ctx, headY");
  });
});
