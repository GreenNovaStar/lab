import { describe, expect, it } from "vitest";
import { buildRegistry, experiments } from "../src/registry";
import type { Experiment } from "../src/types";

const fake = (title: string, created: string): { default: Experiment } => ({
  default: {
    meta: { title, description: "", tags: [], created },
    mount: () => () => {},
  },
});

describe("buildRegistry", () => {
  it("derives slugs from folder names and sorts newest first", () => {
    const list = buildRegistry({
      "./experiments/old/index.ts": fake("Old", "2025-01-01"),
      "./experiments/new/index.ts": fake("New", "2026-06-01"),
    });
    expect(list.map((e) => e.slug)).toEqual(["new", "old"]);
  });

  it("rejects modules without a default Experiment export", () => {
    expect(() => buildRegistry({ "./experiments/bad/index.ts": {} })).toThrow(
      /default-export/,
    );
  });
});

describe("real experiments", () => {
  it("are discovered", () => {
    expect(experiments.length).toBeGreaterThanOrEqual(3);
  });

  it.each(experiments.map((e) => [e.slug, e] as const))(
    "%s has complete metadata",
    (_, exp) => {
      expect(exp.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(exp.meta.title).not.toBe("");
      expect(exp.meta.description).not.toBe("");
      expect(exp.meta.tags.length).toBeGreaterThan(0);
      expect(exp.meta.created).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    },
  );
});
