import { describe, expect, it, vi } from "vitest";
import { Vector } from "@graphif/data-structures";
import { Rectangle } from "@graphif/shapes";

vi.mock("@/core/Project", () => ({ Project: class {}, service: () => (value: unknown) => value }));
vi.mock("@/core/render/canvas2d/renderer", () => ({ Renderer: { FONT_SIZE: 24 } }));
vi.mock("@/utils/font", () => ({
  getMultiLineTextSize: () => new Vector(20, 20),
}));

import { MultiTargetUndirectedEdge } from "./MutiTargetUndirectedEdge";

function node(uuid: string, x: number, y: number) {
  return {
    uuid,
    collisionBox: { getRectangle: () => new Rectangle(new Vector(x, y), new Vector(20, 20)) },
  } as never;
}

describe("MultiTargetUndirectedEdge exclusion", () => {
  it("moves members between included and excluded lists", () => {
    const a = node("a", 0, 0);
    const b = node("b", 100, 0);
    const c = node("c", 0, 100);
    const edge = new MultiTargetUndirectedEdge({} as never, { associationList: [a, b, c], padding: 10 });

    expect(edge.toggleExcludedAssociation(a)).toBe(true);
    expect(edge.associationList.map((item) => item.uuid)).toEqual(["b", "c"]);
    expect(edge.excludedAssociationList.map((item) => item.uuid)).toEqual(["a"]);
    expect(edge.rectRates).toHaveLength(2);

    expect(edge.toggleExcludedAssociation(a)).toBe(true);
    expect(edge.associationList.map((item) => item.uuid)).toEqual(["b", "c", "a"]);
    expect(edge.excludedAssociationList).toEqual([]);
    expect(edge.rectRates).toHaveLength(3);
  });

  it("keeps at least two members when excluding", () => {
    const a = node("a", 0, 0);
    const b = node("b", 100, 0);
    const edge = new MultiTargetUndirectedEdge({} as never, { associationList: [a, b], padding: 10 });

    expect(edge.toggleExcludedAssociation(a)).toBe(false);
    expect(edge.associationList.map((item) => item.uuid)).toEqual(["a", "b"]);
    expect(edge.excludedAssociationList).toEqual([]);
  });

  it("adds an unrelated node to the excluded list and toggles it back into the members", () => {
    const a = node("a", 0, 0);
    const b = node("b", 100, 0);
    const c = node("c", 50, 50);
    const edge = new MultiTargetUndirectedEdge({} as never, { associationList: [a, b], padding: 10 });

    edge.toggleExcludedAssociation(c);
    expect(edge.excludedAssociationList.map((item) => item.uuid)).toEqual(["c"]);

    edge.toggleExcludedAssociation(c);
    expect(edge.excludedAssociationList).toEqual([]);
    expect(edge.associationList.map((item) => item.uuid)).toEqual(["a", "b", "c"]);
  });
});
