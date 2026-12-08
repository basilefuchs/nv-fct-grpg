// Les tables telles que le groupeur les reçoit : tables.json et le référentiel officiel des CMA.
import { readFileSync } from "node:fs";

export const lire = (chemin) => JSON.parse(readFileSync(new URL(chemin, import.meta.url), "utf8"));

export const tables = { ...lire("../tables.json"), referentielCma: lire("../referentiels/cma_exclusions.json") };
