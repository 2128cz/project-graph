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
  export function computeConvexHullWithExclusions(memberPoints: Vector[], excludedRectangles: Rectangle[]): Vector[] {
    const hull = computeConvexHull(memberPoints);
    if (hull.length < 3 || excludedRectangles.length === 0) {
      return hull;
    }

    let polygon = normalizeCounterClockwise(hull);
    for (const cluster of clusterOverlappingRectangles(excludedRectangles)) {
      const clusterPoints = cluster.flatMap(rectangleCorners);
      const clusterHull = normalizeCounterClockwise(computeConvexHull(clusterPoints));
      if (clusterHull.length < 3) continue;
      const clusterCenter = Vector.averageMultiple(clusterPoints);
      if (!isPointInPolygon(clusterCenter, polygon)) continue;
      polygon = carveBay(polygon, clusterHull);
    }
    return polygon;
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

  function carveBay(polygon: Vector[], clusterHull: Vector[]): Vector[] {
    let best:
      | {
          edgeIndex: number;
          entryPoint: Vector;
          distanceSquared: number;
        }
      | undefined;

    for (let edgeIndex = 0; edgeIndex < polygon.length; edgeIndex++) {
      const a = polygon[edgeIndex];
      const b = polygon[(edgeIndex + 1) % polygon.length];
      for (const clusterPoint of clusterHull) {
        const closest = closestPointOnSegment(clusterPoint, a, b);
        if (!best || closest.distanceSquared < best.distanceSquared) {
          best = {
            edgeIndex,
            entryPoint: closest.point,
            distanceSquared: closest.distanceSquared,
          };
        }
      }
    }
    if (!best) return polygon;

    const edgeStart = polygon[best.edgeIndex];
    const edgeEnd = polygon[(best.edgeIndex + 1) % polygon.length];
    const edgeX = edgeEnd.x - edgeStart.x;
    const edgeY = edgeEnd.y - edgeStart.y;
    const edgeLength = Math.hypot(edgeX, edgeY);
    if (edgeLength === 0) return polygon;

    const directionX = edgeX / edgeLength;
    const directionY = edgeY / edgeLength;
    const entryT = best.entryPoint.subtract(edgeStart).dot(new Vector(directionX, directionY)) / edgeLength;
    const entryX = edgeStart.x + directionX * entryT * edgeLength;
    const entryY = edgeStart.y + directionY * entryT * edgeLength;

    const clusterBounds = Rectangle.getBoundingRectangle(
      clusterHull.map((point) => new Rectangle(point, Vector.getZero())),
    );
    const mouthHalfWidth = Math.min(edgeLength * 0.2, clusterBounds.size.x * 0.2, clusterBounds.size.y * 0.2);
    const mouthOffset = mouthHalfWidth / edgeLength;
    const startT = Math.max(0, entryT - mouthOffset);
    const endT = Math.min(1, entryT + mouthOffset);
    const mouthPointA = new Vector(
      edgeStart.x + directionX * startT * edgeLength,
      edgeStart.y + directionY * startT * edgeLength,
    );
    const mouthPointB = new Vector(
      edgeStart.x + directionX * endT * edgeLength,
      edgeStart.y + directionY * endT * edgeLength,
    );
    const entryPoint = new Vector(entryX, entryY);

    const nearestVertexIndex = (target: Vector, excludedIndex?: number): number => {
      let bestIndex = -1;
      let bestDistanceSquared = Infinity;
      for (let i = 0; i < clusterHull.length; i++) {
        if (i === excludedIndex) continue;
        const dx = clusterHull[i].x - target.x;
        const dy = clusterHull[i].y - target.y;
        const distanceSquared = dx * dx + dy * dy;
        if (distanceSquared < bestDistanceSquared) {
          bestDistanceSquared = distanceSquared;
          bestIndex = i;
        }
      }
      return bestIndex;
    };

    const firstIndex = nearestVertexIndex(mouthPointA);
    const secondIndex = nearestVertexIndex(mouthPointB, firstIndex === -1 ? undefined : firstIndex);
    if (firstIndex === -1 || secondIndex === -1) return polygon;

    const forwardPath = buildClusterPath(clusterHull, firstIndex, secondIndex, 1);
    const backwardPath = buildClusterPath(clusterHull, firstIndex, secondIndex, -1);
    const path =
      averageDistanceToPoint(forwardPath, entryPoint) >= averageDistanceToPoint(backwardPath, entryPoint)
        ? forwardPath
        : backwardPath;

    const result: Vector[] = [];
    for (let i = 0; i <= best.edgeIndex; i++) {
      result.push(polygon[i]);
    }
    result.push(mouthPointA, ...path, mouthPointB);
    for (let i = best.edgeIndex + 1; i < polygon.length; i++) {
      result.push(polygon[i]);
    }
    return removeDuplicateConsecutivePoints(result);
  }

  function buildClusterPath(clusterHull: Vector[], startIndex: number, endIndex: number, step: 1 | -1): Vector[] {
    const path: Vector[] = [];
    let index = startIndex;
    path.push(clusterHull[index]);
    while (index !== endIndex) {
      index = (index + step + clusterHull.length) % clusterHull.length;
      path.push(clusterHull[index]);
    }
    return path;
  }

  function averageDistanceToPoint(points: Vector[], point: Vector): number {
    if (points.length === 0) return 0;
    let total = 0;
    for (const item of points) {
      total += item.distance(point);
    }
    return total / points.length;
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
