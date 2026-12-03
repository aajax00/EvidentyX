import { describe, expect, it } from "vitest";
import { chainLayout } from "./AttackChain";
import type { Hop } from "../api";

const hop = (s: string, d: string, t: number): Hop => ({
  sourceIp: s,
  destinationIp: d,
  action: "a",
  host: null,
  firstUs: t,
  lastUs: t,
  events: 1,
});

describe("chainLayout", () => {
  it("place chaque machine une colonne après celle qui l'a atteinte et numérote les étapes", () => {
    const { nodes, edges } = chainLayout("x", [hop("x", "w", 1), hop("x", "a", 2), hop("x", "w", 3), hop("a", "f", 4)]);
    const col = Object.fromEntries(nodes.map((n) => [n.ip, [n.col, n.row]]));
    expect(col).toEqual({ x: [0, 0], w: [1, 0], a: [1, 1], f: [2, 0] });
    expect(edges.find((e) => e.to === "w")?.steps).toEqual([1, 3]);
  });
});
