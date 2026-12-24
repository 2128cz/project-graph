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
    expect(isPointInPolygon(new Vector(50, 50), hull)).toBe(false);
    for (const corner of memberPoints) {
      expect(isPointInPolygon(corner, hull)).toBe(true);
    }
    for (const interiorPoint of [new Vector(10, 10), new Vector(90, 10), new Vector(90, 90), new Vector(10, 90)]) {
      expect(isPointInPolygon(interiorPoint, hull)).toBe(true);
    }
  });

  it("groups overlapping excluded rectangles into one bay", () => {
    const excludedA = new Rectangle(new Vector(35, 40), new Vector(20, 20));
    const excludedB = new Rectangle(new Vector(50, 40), new Vector(20, 20));
    const hull = ConvexHull.computeConvexHullWithExclusions(memberPoints, [excludedA, excludedB]);
    expect(signedArea(hull)).toBeGreaterThan(0);
    expect(isPointInPolygon(new Vector(45, 50), hull)).toBe(false);
    expect(isPointInPolygon(new Vector(60, 50), hull)).toBe(false);
    for (const corner of memberPoints) {
      expect(isPointInPolygon(corner, hull)).toBe(true);
    }
    for (const interiorPoint of [new Vector(10, 10), new Vector(90, 10), new Vector(90, 90), new Vector(10, 90)]) {
      expect(isPointInPolygon(interiorPoint, hull)).toBe(true);
    }
  });
});
