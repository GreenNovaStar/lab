import type { Experiment, RegisteredExperiment } from "./types";

type ExperimentModules = Record<string, { default?: Experiment }>;

export function buildRegistry(
  modules: ExperimentModules,
): RegisteredExperiment[] {
  const list = Object.entries(modules).map(([path, mod]) => {
    const match = /\/experiments\/([^/]+)\/index\.ts$/.exec(path);
    if (!match) throw new Error(`Unexpected experiment path: ${path}`);
    const exp = mod.default;
    if (!exp || typeof exp.mount !== "function" || !exp.meta) {
      throw new Error(`${path} must default-export an Experiment`);
    }
    return { ...exp, slug: match[1] };
  });
  return list.sort(
    (a, b) =>
      b.meta.created.localeCompare(a.meta.created) ||
      a.meta.title.localeCompare(b.meta.title),
  );
}

export const experiments = buildRegistry(
  import.meta.glob<{ default: Experiment }>("./experiments/*/index.ts", {
    eager: true,
  }),
);

export function findExperiment(slug: string): RegisteredExperiment | undefined {
  return experiments.find((e) => e.slug === slug);
}
