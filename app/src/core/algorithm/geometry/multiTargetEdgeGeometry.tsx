import { Vector } from "@graphif/data-structures";
import { Rectangle } from "@graphif/shapes";
import { ConvexHull } from "./convexHull";

interface RectangleProvider {
  collisionBox: {
    getRectangle(): Rectangle;
  };
}

export interface MultiTargetEdgeConvexBoundaryOptions {
  associationList: RectangleProvider[];
  textRectangle: Rectangle | null;
  padding: number;
  excludedAssociationList?: RectangleProvider[];
}

export function computeMultiTargetEdgeConvexBoundary(options: MultiTargetEdgeConvexBoundaryOptions): Vector[] {
  const memberPoints: Vector[] = [];
  const memberRectangles: Rectangle[] = [];
  for (const node of options.associationList) {
    const rectangle = node.collisionBox.getRectangle().expandFromCenter(options.padding);
    memberRectangles.push(rectangle);
    pushRectanglePoints(memberPoints, rectangle);
  }
  if (options.textRectangle) {
    const rectangle = options.textRectangle.expandFromCenter(options.padding);
    memberRectangles.push(rectangle);
    pushRectanglePoints(memberPoints, rectangle);
  }
  const excludedRectangles = (options.excludedAssociationList ?? []).map((node) =>
    node.collisionBox.getRectangle().expandFromCenter(options.padding),
  );
  return ConvexHull.computeConvexHullWithExclusions(memberPoints, excludedRectangles, memberRectangles);
}

function pushRectanglePoints(points: Vector[], rectangle: Rectangle): void {
  points.push(rectangle.leftTop, rectangle.rightTop, rectangle.rightBottom, rectangle.leftBottom);
}
