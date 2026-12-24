import { Vector } from "@graphif/data-structures";
import { Rectangle } from "@graphif/shapes";

/**
 * 凸包算法合集
 */
export namespace ConvexHull {
  /**
   * 计算给定二维点的凸包（Andrew's Monotone Chain 算法）
   * 时间复杂度 O(n log n)，空间复杂度 O(n)
   * @param points 二维点数组
   * @returns 按逆时针顺序排列的凸包顶点数组（自动去除共线点）
   */
  export function computeConvexHull(points: Vector[]): Vector[] {
    if (points.length <= 1) return [...points];

    // 排序点集：先按 x 坐标，再按 y 坐标
    const sorted = [...points].sort((a, b) => (a.x !== b.x ? a.x - b.x : a.y - b.y));

    // 检查所有点是否共线
    if (isCollinear(sorted)) {
      return [sorted[0], sorted[sorted.length - 1]];
    }

    // 构建下凸包和上凸包
    const lower: Vector[] = [];
    const upper: Vector[] = [];

    for (const point of sorted) {
      buildHull(lower, point, (a, b, c) => cross(a, b, c) <= 0);
    }

    for (const point of sorted.reverse()) {
      buildHull(upper, point, (a, b, c) => cross(a, b, c) <= 0);
    }

    // 合并结果并去除重复点
    const hull = [...lower, ...upper];
    return Array.from(new Set(hull.slice(0, -1))); // 使用 Set 去重
  }

  /** 辅助函数：三点叉积计算 */
  function cross(a: Vector, b: Vector, c: Vector): number {
    return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  }

  /** 辅助函数：构建单边凸包 */
  function buildHull(hull: Vector[], point: Vector, shouldRemove: (a: Vector, b: Vector, c: Vector) => boolean) {
    while (hull.length >= 2) {
      const [b, a] = [hull[hull.length - 1], hull[hull.length - 2]];
      if (shouldRemove(a, b, point)) {
        hull.pop();
      } else {
        break;
      }
    }
    hull.push(point);
  }

  /** 判断所有点是否共线 */
  function isCollinear(points: Vector[]): boolean {
    if (points.length < 3) return true;

    const [a, b] = [points[0], points[1]];
    return points.every((c) => cross(a, b, c) === 0);
  }

  /**
   * 计算带排除区域的凸包边界。
   * 成员点决定基础凸包；位于凸包内部的排除矩形会从最近的凸包边向内切出凹口，
   * 凹口沿排除矩形簇朝向凸包内部的边缘走线，使排除区域落在边界之外。
   */
  export function computeConvexHullWithExclusions(
    memberPoints: Vector[],
    excludedRectangles: Rectangle[],
    memberRectangles: Rectangle[] = [],
  ): Vector[] {
    const hull = computeConvexHull(memberPoints);
    if (hull.length < 3 || excludedRectangles.length === 0) {
      return hull;
    }

    let polygon = normalizeCounterClockwise(insertBoundaryPoints(hull, memberPoints));
    for (const cluster of clusterOverlappingRectangles(excludedRectangles)) {
      const clusterPoints = cluster.flatMap(rectangleCorners);
      const clusterHull = normalizeCounterClockwise(computeConvexHull(clusterPoints));
      if (clusterHull.length < 3) continue;
      const clusterCenter = Vector.averageMultiple(clusterPoints);
      if (!isPointInPolygon(clusterCenter, polygon)) continue;
      polygon = carveBay(polygon, clusterHull, memberPoints, memberRectangles);
    }
    return polygon;
  }

  /**
   * 把位于凸包边上的成员点按顺序插回边中，
   * 避免后续凹口跨过相邻成员节点导致把成员节点切到凸包外。
   */
  function insertBoundaryPoints(hull: Vector[], points: Vector[]): Vector[] {
    const result: Vector[] = [];
    for (let i = 0; i < hull.length; i++) {
      const a = hull[i];
      const b = hull[(i + 1) % hull.length];
      result.push(a);
      const abX = b.x - a.x;
      const abY = b.y - a.y;
      const lengthSquared = abX * abX + abY * abY;
      if (lengthSquared === 0) continue;
      const tolerance = 1e-6 * Math.max(1, Math.sqrt(lengthSquared));
      const onEdge: { point: Vector; t: number }[] = [];
      for (const point of points) {
        const dx = point.x - a.x;
        const dy = point.y - a.y;
        if (Math.abs(abX * dy - abY * dx) > tolerance) continue;
        const t = (dx * abX + dy * abY) / lengthSquared;
        if (t <= 1e-9 || t >= 1 - 1e-9) continue;
        onEdge.push({ point, t });
      }
      onEdge.sort((first, second) => first.t - second.t);
      for (const item of onEdge) {
        const previous = result[result.length - 1];
        if (!previous || Math.abs(previous.x - item.point.x) > 1e-9 || Math.abs(previous.y - item.point.y) > 1e-9) {
          result.push(item.point);
        }
      }
    }
    return removeDuplicateConsecutivePoints(result);
  }

  function rectangleCorners(rectangle: Rectangle): Vector[] {
    return [rectangle.leftTop, rectangle.rightTop, rectangle.rightBottom, rectangle.leftBottom];
  }

  function signedArea(points: Vector[]): number {
    let area = 0;
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      area += a.x * b.y - b.x * a.y;
    }
    return area / 2;
  }

  function normalizeCounterClockwise(points: Vector[]): Vector[] {
    return signedArea(points) < 0 ? [...points].reverse() : [...points];
  }

  function clusterOverlappingRectangles(rectangles: Rectangle[]): Rectangle[][] {
    const parent = rectangles.map((_, index) => index);
    const find = (index: number): number => {
      if (parent[index] !== index) {
        parent[index] = find(parent[index]);
      }
      return parent[index];
    };
    const union = (a: number, b: number) => {
      const rootA = find(a);
      const rootB = find(b);
      if (rootA !== rootB) parent[rootA] = rootB;
    };
    for (let i = 0; i < rectangles.length; i++) {
      for (let j = i + 1; j < rectangles.length; j++) {
        const a = rectangles[i];
        const b = rectangles[j];
        if (a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom) {
          union(i, j);
        }
      }
    }
    const groups = new Map<number, Rectangle[]>();
    for (let i = 0; i < rectangles.length; i++) {
      const root = find(i);
      const group = groups.get(root);
      if (group) {
        group.push(rectangles[i]);
      } else {
        groups.set(root, [rectangles[i]]);
      }
    }
    return [...groups.values()];
  }

  function isPointInPolygon(point: Vector, polygon: Vector[]): boolean {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const a = polygon[i];
      const b = polygon[j];
      if (isPointOnSegment(point, a, b)) return true;
      const intersects =
        a.y > point.y !== b.y > point.y && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x;
      if (intersects) inside = !inside;
    }
    return inside;
  }

  function isPointOnSegment(point: Vector, a: Vector, b: Vector): boolean {
    const tolerance = 1e-9;
    const crossValue = cross(a, b, point);
    if (Math.abs(crossValue) > tolerance) return false;
    const dotValue = (point.x - a.x) * (point.x - b.x) + (point.y - a.y) * (point.y - b.y);
    return dotValue <= tolerance;
  }

  interface ClosestOnSegmentResult {
    point: Vector;
    distanceSquared: number;
    t: number;
  }

  function closestPointOnSegment(point: Vector, a: Vector, b: Vector): ClosestOnSegmentResult {
    const abX = b.x - a.x;
    const abY = b.y - a.y;
    const lengthSquared = abX * abX + abY * abY;
    if (lengthSquared === 0) {
      const dx = point.x - a.x;
      const dy = point.y - a.y;
      return { point: a.clone(), distanceSquared: dx * dx + dy * dy, t: 0 };
    }
    const rawT = ((point.x - a.x) * abX + (point.y - a.y) * abY) / lengthSquared;
    const t = Math.max(0, Math.min(1, rawT));
    const projected = new Vector(a.x + abX * t, a.y + abY * t);
    const dx = point.x - projected.x;
    const dy = point.y - projected.y;
    return { point: projected, distanceSquared: dx * dx + dy * dy, t };
  }

  function carveBay(
    polygon: Vector[],
    clusterHull: Vector[],
    memberPoints: Vector[],
    memberRectangles: Rectangle[],
  ): Vector[] {
    const clusterCenter = Vector.averageMultiple(clusterHull);
    const candidates: { edgeIndex: number; distanceSquared: number; interiorSide: boolean }[] = [];

    for (let edgeIndex = 0; edgeIndex < polygon.length; edgeIndex++) {
      const a = polygon[edgeIndex];
      const b = polygon[(edgeIndex + 1) % polygon.length];
      const interiorSide = cross(a, b, clusterCenter) >= -1e-9;
      let edgeDistanceSquared = Infinity;
      for (const clusterPoint of clusterHull) {
        const closest = closestPointOnSegment(clusterPoint, a, b);
        if (closest.distanceSquared < edgeDistanceSquared) {
          edgeDistanceSquared = closest.distanceSquared;
        }
      }
      candidates.push({ edgeIndex, distanceSquared: edgeDistanceSquared, interiorSide });
    }
    candidates.sort((first, second) => {
      if (first.interiorSide !== second.interiorSide) return first.interiorSide ? -1 : 1;
      return first.distanceSquared - second.distanceSquared;
    });

    for (const candidate of candidates) {
      const carved = tryCarveBayAtEdge(polygon, candidate.edgeIndex, clusterHull, memberRectangles);
      if (!carved) continue;
      const candidateCenter = Vector.averageMultiple(clusterHull);
      if (isPointInPolygon(candidateCenter, carved)) continue;
      if (memberPoints.every((point) => isPointInPolygon(point, carved))) {
        return carved;
      }
    }
    return polygon;
  }

  function tryCarveBayAtEdge(
    polygon: Vector[],
    edgeIndex: number,
    clusterHull: Vector[],
    memberRectangles: Rectangle[],
  ): Vector[] | null {
    const edgeStart = polygon[edgeIndex];
    const edgeEnd = polygon[(edgeIndex + 1) % polygon.length];
    const firstTangentIndex = findTangentIndex(edgeStart, clusterHull, "outgoing");
    const secondTangentIndex = findTangentIndex(edgeEnd, clusterHull, "incoming");
    if (firstTangentIndex === -1 || secondTangentIndex === -1) return null;

    const path: Vector[] = [];
    let index = firstTangentIndex;
    path.push(clusterHull[index]);
    while (index !== secondTangentIndex) {
      index = (index - 1 + clusterHull.length) % clusterHull.length;
      path.push(clusterHull[index]);
    }

    const newSegments: [Vector, Vector][] = [[edgeStart, path[0]]];
    for (let i = 0; i < path.length - 1; i++) {
      newSegments.push([path[i], path[i + 1]]);
    }
    newSegments.push([path[path.length - 1], edgeEnd]);
    if (
      memberRectangles.some((rectangle) =>
        newSegments.some(([start, end]) => segmentIntersectsRectangleInterior(start, end, rectangle)),
      )
    ) {
      return null;
    }

    const result: Vector[] = [];
    for (let i = 0; i <= edgeIndex; i++) {
      result.push(polygon[i]);
    }
    result.push(...path);
    for (let i = edgeIndex + 1; i < polygon.length; i++) {
      result.push(polygon[i]);
    }
    const cleaned = removeDuplicateConsecutivePoints(result);
    if (cleaned.length < 3 || signedArea(cleaned) <= 0) return null;
    return cleaned;
  }

  function segmentIntersectsRectangleInterior(start: Vector, end: Vector, rectangle: Rectangle): boolean {
    const eps = 1e-6;
    const left = rectangle.left + eps;
    const right = rectangle.right - eps;
    const top = rectangle.top + eps;
    const bottom = rectangle.bottom - eps;
    if (left >= right || top >= bottom) return false;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    let t0 = 0;
    let t1 = 1;
    const p = [-dx, dx, -dy, dy];
    const q = [start.x - left, right - start.x, start.y - top, bottom - start.y];
    for (let i = 0; i < 4; i++) {
      if (Math.abs(p[i]) < 1e-12) {
        if (q[i] < 0) return false;
        continue;
      }
      const ratio = q[i] / p[i];
      if (p[i] < 0) {
        if (ratio > t1) return false;
        if (ratio > t0) t0 = ratio;
      } else {
        if (ratio < t0) return false;
        if (ratio < t1) t1 = ratio;
      }
    }
    return t0 < t1;
  }

  /**
   * 找到簇顶点中与锚点构成切线的那一个，保证簇位于边界的凸包外侧（右侧）。
   * outgoing: 边界方向为 anchor -> q；incoming: 边界方向为 q -> anchor。
   */
  function findTangentIndex(anchor: Vector, clusterHull: Vector[], mode: "outgoing" | "incoming"): number {
    const tolerance = 1e-6;
    let fallbackIndex = -1;
    let fallbackDistanceSquared = Infinity;
    for (let i = 0; i < clusterHull.length; i++) {
      const candidate = clusterHull[i];
      const dx = candidate.x - anchor.x;
      const dy = candidate.y - anchor.y;
      const distanceSquared = dx * dx + dy * dy;
      if (distanceSquared < fallbackDistanceSquared) {
        fallbackDistanceSquared = distanceSquared;
        fallbackIndex = i;
      }
      const isTangent = clusterHull.every((point) =>
        mode === "outgoing"
          ? cross(anchor, candidate, point) <= tolerance
          : cross(candidate, anchor, point) <= tolerance,
      );
      if (isTangent) return i;
    }
    return fallbackIndex;
  }

  function removeDuplicateConsecutivePoints(points: Vector[]): Vector[] {
    const result: Vector[] = [];
    for (const point of points) {
      const previous = result[result.length - 1];
      if (!previous || Math.abs(previous.x - point.x) > 1e-9 || Math.abs(previous.y - point.y) > 1e-9) {
        result.push(point);
      }
    }
    return result;
  }
}
