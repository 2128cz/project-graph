import { describe, expect, it } from "vitest";
import { Vector } from "@graphif/data-structures";
import { Rectangle } from "@graphif/shapes";
import { ConvexHull } from "./convexHull";

function signedArea(points: Vector[]): number {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area / 2;
}

function isPointOnSegment(point: Vector, a: Vector, b: Vector): boolean {
  const cross = (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x);
  if (Math.abs(cross) > 1e-9) return false;
  const dot = (point.x - a.x) * (point.x - b.x) + (point.y - a.y) * (point.y - b.y);
  return dot <= 1e-9;
}

function isPointInPolygon(point: Vector, polygon: Vector[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if (isPointOnSegment(point, a, b)) return true;
    const intersects = a.y > point.y !== b.y > point.y && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x;
    if (intersects) inside = !inside;
  }
  return inside;
}

function squareCorners(left: number, top: number, size: number): Vector[] {
  return [
    new Vector(left, top),
    new Vector(left + size, top),
    new Vector(left + size, top + size),
    new Vector(left, top + size),
  ];
}

function segmentsCross(a: Vector, b: Vector, c: Vector, d: Vector): boolean {
  const orientation = (p: Vector, q: Vector, r: Vector) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const o1 = orientation(a, b, c);
  const o2 = orientation(a, b, d);
  const o3 = orientation(c, d, a);
  const o4 = orientation(c, d, b);
  return o1 * o2 < 0 && o3 * o4 < 0;
}

function hasSelfIntersection(polygon: Vector[]): boolean {
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    for (let j = i + 1; j < polygon.length; j++) {
      if (j === i || (j + 1) % polygon.length === i) continue;
      const c = polygon[j];
      const d = polygon[(j + 1) % polygon.length];
      if (segmentsCross(a, b, c, d)) return true;
    }
  }
  return false;
}

describe("ConvexHull.computeConvexHullWithExclusions", () => {
  const memberPoints = squareCorners(0, 0, 100);

  it("keeps the plain hull when no excluded rectangles are provided", () => {
    const hull = ConvexHull.computeConvexHullWithExclusions(memberPoints, []);
    expect(hull).toHaveLength(4);
    expect(signedArea(hull)).toBeCloseTo(10000);
  });

  it("ignores excluded rectangles outside the hull", () => {
    const excluded = new Rectangle(new Vector(200, 200), new Vector(10, 10));
    const hull = ConvexHull.computeConvexHullWithExclusions(memberPoints, [excluded]);
    expect(hull).toHaveLength(4);
    expect(signedArea(hull)).toBeCloseTo(10000);
  });

  it("carves a bay around an excluded rectangle inside the hull", () => {
    const excluded = new Rectangle(new Vector(45, 45), new Vector(10, 10));
    const hull = ConvexHull.computeConvexHullWithExclusions(memberPoints, [excluded]);
    expect(hull.length).toBeGreaterThan(4);
    expect(signedArea(hull)).toBeGreaterThan(0);
    expect(signedArea(hull)).toBeLessThan(10000);
    expect(hasSelfIntersection(hull)).toBe(false);
    expect(isPointInPolygon(new Vector(50, 50), hull)).toBe(false);
    for (const corner of memberPoints) {
      expect(isPointInPolygon(corner, hull)).toBe(true);
    }
  });

  it("connects the nearest hull corners to the excluded rectangle's inner boundary with a wide bay", () => {
    const excluded = new Rectangle(new Vector(45, 45), new Vector(10, 10));
    const hull = ConvexHull.computeConvexHullWithExclusions(memberPoints, [excluded]);
    expect(hasSelfIntersection(hull)).toBe(false);
    // 整条最近的凸包边都被凹口替代，而不是只开一个窄口
    expect(isPointInPolygon(new Vector(50, 0), hull)).toBe(false);
    expect(isPointInPolygon(new Vector(10, 0), hull)).toBe(false);
    expect(isPointInPolygon(new Vector(90, 0), hull)).toBe(false);
    // 排除对象完全位于边界之外
    for (const innerPoint of [new Vector(48, 48), new Vector(52, 48), new Vector(52, 52), new Vector(48, 52)]) {
      expect(isPointInPolygon(innerPoint, hull)).toBe(false);
    }
    // 凹口直接连到排除对象内侧最外侧的两个转角
    expect(hull.some((point) => point.x === 45 && point.y === 55)).toBe(true);
    expect(hull.some((point) => point.x === 55 && point.y === 55)).toBe(true);
  });

  it("groups overlapping excluded rectangles into one bay", () => {
    const excludedA = new Rectangle(new Vector(35, 40), new Vector(20, 20));
    const excludedB = new Rectangle(new Vector(50, 40), new Vector(20, 20));
    const hull = ConvexHull.computeConvexHullWithExclusions(memberPoints, [excludedA, excludedB]);
    expect(signedArea(hull)).toBeGreaterThan(0);
    expect(hasSelfIntersection(hull)).toBe(false);
    expect(isPointInPolygon(new Vector(45, 50), hull)).toBe(false);
    expect(isPointInPolygon(new Vector(60, 50), hull)).toBe(false);
    for (const corner of memberPoints) {
      expect(isPointInPolygon(corner, hull)).toBe(true);
    }
  });

  it("keeps intermediate member corners on the hull edge inside the bay boundary", () => {
    const pointsWithBoundaryCorners = [
      new Vector(0, 0),
      new Vector(10, 0),
      new Vector(20, 0),
      new Vector(80, 0),
      new Vector(90, 0),
      new Vector(100, 0),
      new Vector(100, 100),
      new Vector(0, 100),
    ];
    const excluded = new Rectangle(new Vector(45, 45), new Vector(10, 10));
    const hull = ConvexHull.computeConvexHullWithExclusions(pointsWithBoundaryCorners, [excluded]);
    expect(hasSelfIntersection(hull)).toBe(false);
    expect(isPointInPolygon(new Vector(50, 50), hull)).toBe(false);
    // 凹口停在相邻成员拐角之间，不会把其他成员拐角切到凸包外
    expect(isPointInPolygon(new Vector(10, 0), hull)).toBe(true);
    expect(isPointInPolygon(new Vector(90, 0), hull)).toBe(true);
    expect(isPointInPolygon(new Vector(20, 0), hull)).toBe(true);
    expect(isPointInPolygon(new Vector(80, 0), hull)).toBe(true);
    for (const corner of pointsWithBoundaryCorners) {
      expect(isPointInPolygon(corner, hull)).toBe(true);
    }
  });

  it("avoids carving a bay through member rectangles", () => {
    const memberRectangles = [new Rectangle(new Vector(0, 0), new Vector(30, 30))];
    const excluded = new Rectangle(new Vector(50, 5), new Vector(10, 10));
    const hull = ConvexHull.computeConvexHullWithExclusions(memberPoints, [excluded], memberRectangles);
    expect(hasSelfIntersection(hull)).toBe(false);
    expect(isPointInPolygon(new Vector(55, 10), hull)).toBe(false);
    for (const point of [
      ...memberPoints,
      new Vector(15, 2),
      new Vector(15, 15),
      new Vector(28, 28),
      new Vector(5, 25),
    ]) {
      expect(isPointInPolygon(point, hull)).toBe(true);
    }
  });
});
