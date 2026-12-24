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
  for (const node of options.associationList) {
    pushRectanglePoints(memberPoints, node.collisionBox.getRectangle().expandFromCenter(options.padding));
  }
  if (options.textRectangle) {
    pushRectanglePoints(memberPoints, options.textRectangle.expandFromCenter(options.padding));
  }
  const excludedRectangles = (options.excludedAssociationList ?? []).map((node) =>
    node.collisionBox.getRectangle().expandFromCenter(options.padding),
  );
  return ConvexHull.computeConvexHullWithExclusions(memberPoints, excludedRectangles);
}

function pushRectanglePoints(points: Vector[], rectangle: Rectangle): void {
  points.push(rectangle.leftTop, rectangle.rightTop, rectangle.rightBottom, rectangle.leftBottom);
}
