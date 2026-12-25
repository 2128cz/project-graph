import type { ConnectableEntity } from "@/core/stage/stageObject/abstract/ConnectableEntity";
import type { MultiTargetUndirectedEdge } from "./MutiTargetUndirectedEdge";

function containsEntityByUuid(list: ConnectableEntity[], entity: ConnectableEntity): boolean {
  return list.some((item) => item.uuid === entity.uuid);
}

export function isEntityInMTUEdgeMembers(edge: MultiTargetUndirectedEdge, entity: ConnectableEntity): boolean {
  return containsEntityByUuid(edge.associationList, entity);
}

export function isEntityInMTUEdgeExcluded(edge: MultiTargetUndirectedEdge, entity: ConnectableEntity): boolean {
  return containsEntityByUuid(edge.excludedAssociationList ?? [], entity);
}

export function canAddSelectedEntitiesToMTUEdge(
  edges: MultiTargetUndirectedEdge[],
  entities: ConnectableEntity[],
): boolean {
  return edges.some((edge) =>
    entities.some((entity) => !isEntityInMTUEdgeMembers(edge, entity) && !isEntityInMTUEdgeExcluded(edge, entity)),
  );
}

export function getRemovableEntitiesFromMTUEdge(edge: MultiTargetUndirectedEdge, entities: ConnectableEntity[]) {
  const selectedMembers = entities.filter((entity) => isEntityInMTUEdgeMembers(edge, entity));
  const selectedExcluded = entities.filter((entity) => isEntityInMTUEdgeExcluded(edge, entity));
  const remainingMembers = edge.associationList.length - selectedMembers.length;
  const canRemoveMembers = selectedMembers.length > 0 && remainingMembers >= 2;
  return {
    memberEntities: canRemoveMembers ? selectedMembers : [],
    excludedEntities: selectedExcluded,
    blockedMemberCount: canRemoveMembers ? 0 : selectedMembers.length,
  };
}

export function canRemoveSelectedEntitiesFromMTUEdge(
  edges: MultiTargetUndirectedEdge[],
  entities: ConnectableEntity[],
): boolean {
  return edges.some((edge) => {
    const { memberEntities, excludedEntities } = getRemovableEntitiesFromMTUEdge(edge, entities);
    return memberEntities.length > 0 || excludedEntities.length > 0;
  });
}
