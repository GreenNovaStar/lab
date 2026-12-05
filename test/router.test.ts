import { describe, expect, it } from "vitest";
import { experimentHref, parseRoute } from "../src/router";

describe("parseRoute", () => {
  it.each(["", "#", "#/", "#//"])("treats %j as the gallery", (hash) => {
    expect(parseRoute(hash)).toEqual({ view: "gallery" });
  });

  it("extracts the experiment slug", () => {
    expect(parseRoute("#/clock-of-clocks")).toEqual({
      view: "experiment",
      slug: "clock-of-clocks",
    });
    expect(parseRoute("#/dot-field/")).toEqual({
      view: "experiment",
      slug: "dot-field",
    });
  });

  it("round-trips with experimentHref", () => {
    expect(parseRoute(experimentHref("a b"))).toEqual({
      view: "experiment",
      slug: "a b",
    });
  });
});
