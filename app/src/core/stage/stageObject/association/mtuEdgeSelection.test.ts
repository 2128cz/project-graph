import { describe, expect, it } from "vitest";
import type { ConnectableEntity } from "@/core/stage/stageObject/abstract/ConnectableEntity";
import type { MultiTargetUndirectedEdge } from "./MutiTargetUndirectedEdge";
import {
  canAddSelectedEntitiesToMTUEdge,
  canRemoveSelectedEntitiesFromMTUEdge,
  getRemovableEntitiesFromMTUEdge,
} from "./mtuEdgeSelection";

function node(uuid: string) {
  return { uuid } as ConnectableEntity;
}

function edge(members: string[], excluded: string[] = []) {
  return {
    associationList: members.map(node),
    excludedAssociationList: excluded.map(node),
  } as unknown as MultiTargetUndirectedEdge;
}

describe("mtuEdgeSelection", () => {
  it("only allows adding entities that are neither members nor excluded", () => {
    const target = edge(["a", "b"], ["c"]);
    expect(canAddSelectedEntitiesToMTUEdge([target], [node("a")])).toBe(false);
    expect(canAddSelectedEntitiesToMTUEdge([target], [node("c")])).toBe(false);
    expect(canAddSelectedEntitiesToMTUEdge([target], [node("d")])).toBe(true);
  });

  it("requires leaving at least two members when removing members", () => {
    const target = edge(["a", "b", "c"]);
    const removable = getRemovableEntitiesFromMTUEdge(target, [node("a")]);
    expect(removable.memberEntities.map((entity) => entity.uuid)).toEqual(["a"]);
    expect(removable.blockedMemberCount).toBe(0);
    expect(canRemoveSelectedEntitiesFromMTUEdge([target], [node("a")])).toBe(true);

    const twoMembers = edge(["a", "b"]);
    const blocked = getRemovableEntitiesFromMTUEdge(twoMembers, [node("a")]);
    expect(blocked.memberEntities).toEqual([]);
    expect(blocked.blockedMemberCount).toBe(1);
    expect(canRemoveSelectedEntitiesFromMTUEdge([twoMembers], [node("a")])).toBe(false);

    const removingTwo = getRemovableEntitiesFromMTUEdge(target, [node("a"), node("b")]);
    expect(removingTwo.memberEntities).toEqual([]);
    expect(removingTwo.blockedMemberCount).toBe(2);

    const fourMembers = edge(["a", "b", "c", "d"]);
    expect(canRemoveSelectedEntitiesFromMTUEdge([fourMembers], [node("a"), node("b")])).toBe(true);
  });

  it("allows removing excluded entities regardless of member count", () => {
    const target = edge(["a", "b"], ["c"]);
    const removable = getRemovableEntitiesFromMTUEdge(target, [node("c")]);
    expect(removable.excludedEntities.map((entity) => entity.uuid)).toEqual(["c"]);
    expect(removable.memberEntities).toEqual([]);
    expect(canRemoveSelectedEntitiesFromMTUEdge([target], [node("c")])).toBe(true);
  });
});
