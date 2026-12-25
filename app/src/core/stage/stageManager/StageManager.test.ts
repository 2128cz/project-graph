import { describe, expect, it, vi } from "vitest";
import { Vector } from "@graphif/data-structures";
import { Rectangle } from "@graphif/shapes";

vi.mock("@/core/Project", () => ({
  Project: class Project {},
  ProjectState: { Saved: "saved", Unsaved: "unsaved" },
  service: (id: string) => (target: { id?: string }) => {
    target.id = id;
    return target;
  },
}));
vi.mock("@/core/render/canvas2d/renderer", () => ({
  Renderer: { FONT_SIZE: 24, NODE_PADDING: 10 },
}));
vi.mock("@/core/service/Settings", () => ({ Settings: { watch: vi.fn() } }));
vi.mock("@/utils/platform", () => ({
  isWeb: true,
  isMobile: false,
  isDesktop: true,
  isMac: false,
  isWindows: false,
  isLinux: false,
  isIpad: false,
  isFrame: false,
  isTest: true,
}));
vi.mock("@/core/service/feedbackService/SoundService", () => ({ SoundService: {} }));
vi.mock("@/utils/font", () => ({
  getMultiLineTextSize: () => new Vector(20, 20),
  getTextSize: () => new Vector(20, 20),
}));
vi.mock("sonner", () => ({ toast: vi.fn() }));
vi.mock("@/sub/SettingsWindow", () => ({ default: class SettingsWindow {} }));

import { StageManager } from "./StageManager";
import { DeleteManager } from "./concreteMethods/StageDeleteManager";
import { ConnectableEntity } from "@/core/stage/stageObject/abstract/ConnectableEntity";
import { Entity } from "@/core/stage/stageObject/abstract/StageEntity";
import { CollisionBox } from "@/core/stage/stageObject/collisionBox/collisionBox";
import { LineEdge } from "@/core/stage/stageObject/association/LineEdge";
import { MultiTargetUndirectedEdge } from "@/core/stage/stageObject/association/MutiTargetUndirectedEdge";
import { ImageNode } from "@/core/stage/stageObject/entity/ImageNode";
import { PenStroke } from "@/core/stage/stageObject/entity/PenStroke";
import { Section } from "@/core/stage/stageObject/entity/Section";
import { TextNode } from "@/core/stage/stageObject/entity/TextNode";

function createStageManager(stage: object[]) {
  return new StageManager({ stage } as never);
}

function textNode(uuid: string, x = 0, y = 0): TextNode {
  return Object.assign(Object.create(TextNode.prototype), {
    uuid,
    collisionBox: new CollisionBox([new Rectangle(new Vector(x, y), new Vector(100, 80))]),
    unknown: false,
  }) as TextNode;
}

/** 反序列化过程中尚未加载的占位节点：uuid 已知、unknown 为 true */
function unknownEntity(uuid: string): TextNode {
  return Object.assign(Object.create(TextNode.prototype), {
    uuid,
    collisionBox: new CollisionBox([new Rectangle(new Vector(0, 0), new Vector(100, 80))]),
    unknown: true,
  }) as TextNode;
}

function section(uuid: string, children: Entity[]): Section {
  const collisionBox = new CollisionBox([new Rectangle(new Vector(0, 0), new Vector(300, 200))]);
  return Object.assign(Object.create(Section.prototype), {
    uuid,
    text: "",
    children,
    isCollapsed: false,
    locked: false,
    unknown: false,
    // Section.collisionBox 是 getter，读取这两个内部字段
    _collisionBoxNormal: collisionBox,
    _collisionBoxWhenCollapsed: collisionBox,
    adjustLocationAndSize: () => {},
    adjustChildrenStateByCollapse: () => {},
  }) as Section;
}

function lineEdge(associationList: ConnectableEntity[], uuid = crypto.randomUUID()): LineEdge {
  return new LineEdge({} as never, { associationList, uuid });
}

describe("StageManager.updateReferences", () => {
  it("replaces unknown edge endpoints with the real entities on stage", () => {
    const source = textNode("source-uuid", 0, 0);
    const target = textNode("target-uuid", 300, 0);
    const edge = lineEdge([unknownEntity("source-uuid"), unknownEntity("target-uuid")]);
    const manager = createStageManager([source, target, edge]);

    manager.updateReferences();

    expect(edge.source).toBe(source);
    expect(edge.target).toBe(target);
    expect(edge.source.unknown).toBe(false);
  });

  it("only replaces the endpoint that is still unknown", () => {
    const source = textNode("source-uuid");
    const edge = lineEdge([source, unknownEntity("target-uuid")]);
    const target = textNode("target-uuid");
    const manager = createStageManager([source, target, edge]);

    manager.updateReferences();

    expect(edge.source).toBe(source);
    expect(edge.target).toBe(target);
  });

  it("keeps unknown endpoints whose uuid is not on stage", () => {
    const edge = lineEdge([unknownEntity("source-uuid"), unknownEntity("missing-uuid")]);
    const manager = createStageManager([textNode("source-uuid"), edge]);

    manager.updateReferences();

    expect(edge.source.unknown).toBe(false);
    expect(edge.target.unknown).toBe(true);
  });

  it("does not resolve endpoints against entities that cannot be connected", () => {
    // PenStroke 是 Entity 但不是 ConnectableEntity，不能作为 Edge 端点
    const penStroke = Object.assign(Object.create(PenStroke.prototype), {
      uuid: "pen-uuid",
      collisionBox: new CollisionBox([new Rectangle(new Vector(0, 0), new Vector(100, 80))]),
    }) as PenStroke;
    const edge = lineEdge([unknownEntity("pen-uuid"), unknownEntity("other-uuid")]);
    const manager = createStageManager([penStroke, edge]);

    manager.updateReferences();

    expect(edge.source.unknown).toBe(true);
  });

  it("rebuilds the section runtime tree", () => {
    const node = textNode("node-uuid", 10, 10);
    const sectionObject = section("section-uuid", [node]);
    const manager = createStageManager([sectionObject, node]);

    manager.updateReferences();

    expect(sectionObject.children).toEqual([node]);
    expect(node.parentSection).toBe(sectionObject);
    expect(manager.getRootSections()).toEqual([sectionObject]);
    expect(manager.getTopLevelEntities()).toEqual([sectionObject]);
    expect(node.sectionDepth).toBe(1);
  });

  it("assigns symmetric shifting indexes to multi-edges of the same geometry group", () => {
    const source = textNode("a", 0, 0);
    const target = textNode("b", 300, 0);
    const first = lineEdge([source, target], "11111111-1111-1111-1111-111111111111");
    const second = lineEdge([target, source], "22222222-2222-2222-2222-222222222222");
    const selfLoop = lineEdge([source, source], "33333333-3333-3333-3333-333333333333");
    const manager = createStageManager([source, target, first, second, selfLoop]);

    manager.updateReferences();

    expect([first.shiftingIndex, second.shiftingIndex].sort()).toEqual([-1, 1]);
    expect(selfLoop.shiftingIndex).toBe(0);
  });

  it("finds selected background images without making them normal selectable entities", () => {
    const background = Object.assign(Object.create(ImageNode.prototype), {
      uuid: "background-image",
      collisionBox: new CollisionBox([new Rectangle(new Vector(0, 0), new Vector(200, 150))]),
      isBackground: true,
      _isSelected: true,
    }) as ImageNode;
    const foreground = Object.assign(Object.create(ImageNode.prototype), {
      uuid: "foreground-image",
      collisionBox: new CollisionBox([new Rectangle(new Vector(300, 0), new Vector(100, 100))]),
      isBackground: false,
      _isSelected: false,
    }) as ImageNode;
    const manager = createStageManager([background, foreground]);

    expect(manager.findEntityByLocation(new Vector(10, 10))).toBeNull();
    expect(manager.findBackgroundImageByLocation(new Vector(10, 10))).toBe(background);
    expect(manager.getSelectedImageNodes()).toEqual([background]);
    expect(manager.getSelectedEntities()).toEqual([]);
    expect(manager.getSelectedStageObjectsRaw()).toEqual([background]);
  });

  it("scans the association list once regardless of entity count", () => {
    // 回归护栏：修复前每个实体都会触发一次全量关系扫描，调用次数随实体数线性增长（O(N*E)）
    const stage: object[] = [];
    for (let i = 0; i < 200; i++) {
      const node = textNode(`node-${i}`, i, 0);
      stage.push(node, lineEdge([node, node]));
    }
    const manager = createStageManager(stage);
    const associationsSpy = vi.spyOn(StageManager.prototype, "getAssociations");

    manager.updateReferences();

    expect(associationsSpy).toHaveBeenCalledOnce();
    associationsSpy.mockRestore();
  });

  it("blocks deletions from a read-only collaborator", () => {
    const node = textNode("node-uuid");
    const deleteEntities = vi.fn();
    const recordStep = vi.fn();
    const manager = new StageManager({
      stage: [node],
      collaboration: { ensureLocalEditAllowed: () => false },
      deleteManager: { deleteEntities },
      historyManager: { recordStep },
    } as never);

    manager.deleteEntities([node]);

    expect(deleteEntities).not.toHaveBeenCalled();
    expect(recordStep).not.toHaveBeenCalled();
  });
});

describe("StageManager.addSelectedEntitiesToMTUEdge", () => {
  it("appends selected connectable entities to selected multi-target edges", () => {
    const a = textNode("a", 0, 0);
    const b = textNode("b", 100, 0);
    const c = textNode("c", 50, 50);
    const edge = new MultiTargetUndirectedEdge({} as never, { associationList: [a, b], padding: 10 });
    a.isSelected = false;
    b.isSelected = false;
    c.isSelected = true;
    edge.isSelected = true;
    const manager = createStageManager([a, b, c, edge]);

    expect(manager.addSelectedEntitiesToMTUEdge()).toBe(1);
    expect(edge.associationList).toContain(c);
    expect(edge.rectRates).toHaveLength(3);
    expect(manager.addSelectedEntitiesToMTUEdge()).toBe(0);
    expect(edge.associationList).toHaveLength(3);
  });

  it("skips excluded entities so they stay excluded", () => {
    const a = textNode("a", 0, 0);
    const b = textNode("b", 100, 0);
    const c = textNode("c", 50, 50);
    const edge = new MultiTargetUndirectedEdge({} as never, {
      associationList: [a, b],
      excludedAssociationList: [c],
      padding: 10,
    });
    a.isSelected = false;
    b.isSelected = false;
    c.isSelected = true;
    edge.isSelected = true;
    const manager = createStageManager([a, b, c, edge]);

    expect(manager.addSelectedEntitiesToMTUEdge()).toBe(0);
    expect(edge.associationList.map((node) => node.uuid)).toEqual(["a", "b"]);
    expect(edge.excludedAssociationList.map((node) => node.uuid)).toEqual(["c"]);
  });
});

describe("StageManager.removeSelectedEntitiesFromMTUEdge", () => {
  it("removes selected members and keeps rectRates in sync", () => {
    const a = textNode("a", 0, 0);
    const b = textNode("b", 100, 0);
    const c = textNode("c", 50, 50);
    const edge = new MultiTargetUndirectedEdge({} as never, { associationList: [a, b, c], padding: 10 });
    a.isSelected = true;
    b.isSelected = false;
    c.isSelected = false;
    edge.isSelected = true;
    const manager = createStageManager([a, b, c, edge]);

    expect(manager.removeSelectedEntitiesFromMTUEdge()).toEqual({ removedCount: 1, blockedByMinMembers: false });
    expect(edge.associationList.map((node) => node.uuid)).toEqual(["b", "c"]);
    expect(edge.rectRates).toHaveLength(2);
  });

  it("blocks member removal when fewer than two members would remain", () => {
    const a = textNode("a", 0, 0);
    const b = textNode("b", 100, 0);
    const edge = new MultiTargetUndirectedEdge({} as never, { associationList: [a, b], padding: 10 });
    a.isSelected = true;
    b.isSelected = false;
    edge.isSelected = true;
    const manager = createStageManager([a, b, edge]);

    expect(manager.removeSelectedEntitiesFromMTUEdge()).toEqual({ removedCount: 0, blockedByMinMembers: true });
    expect(edge.associationList.map((node) => node.uuid)).toEqual(["a", "b"]);
    expect(edge.rectRates).toHaveLength(2);
  });

  it("removes excluded nodes without changing members", () => {
    const a = textNode("a", 0, 0);
    const b = textNode("b", 100, 0);
    const c = textNode("c", 50, 50);
    const edge = new MultiTargetUndirectedEdge({} as never, {
      associationList: [a, b],
      excludedAssociationList: [c],
      padding: 10,
    });
    a.isSelected = false;
    b.isSelected = false;
    c.isSelected = true;
    edge.isSelected = true;
    const manager = createStageManager([a, b, c, edge]);

    expect(manager.removeSelectedEntitiesFromMTUEdge()).toEqual({ removedCount: 1, blockedByMinMembers: false });
    expect(edge.associationList.map((node) => node.uuid)).toEqual(["a", "b"]);
    expect(edge.excludedAssociationList).toEqual([]);
  });
});

describe("StageManager.setSelectedMTUEdgeRenderType", () => {
  it("sets the render type for selected multi-target edges once", () => {
    const a = textNode("a", 0, 0);
    const b = textNode("b", 100, 0);
    const selectedEdge = new MultiTargetUndirectedEdge({} as never, { associationList: [a, b], padding: 10 });
    const unselectedEdge = new MultiTargetUndirectedEdge({} as never, { associationList: [a, b], padding: 10 });
    selectedEdge.isSelected = true;
    unselectedEdge.isSelected = false;
    const manager = createStageManager([a, b, selectedEdge, unselectedEdge]);

    expect(manager.setSelectedMTUEdgeRenderType("convex")).toBe(1);
    expect(selectedEdge.renderType).toBe("convex");
    expect(unselectedEdge.renderType).toBe("line");
    expect(manager.setSelectedMTUEdgeRenderType("convex")).toBe(0);
    expect(manager.setSelectedMTUEdgeRenderType("circle")).toBe(1);
    expect(selectedEdge.renderType).toBe("circle");
  });
});

describe("DeleteManager multi-target edge cleanup", () => {
  function createDeleteManager(stage: object[]) {
    const stageManager = createStageManager(stage);
    const project = {
      stageManager,
      syncAssociationManager: { onStageObjectDeleted: vi.fn() },
    };
    const deleteManager = new DeleteManager(project as never);
    const removeNode = (node: ConnectableEntity) => {
      stageManager.delete(node);
      (
        deleteManager as unknown as { deleteEntityAfterClearAssociation(entity: ConnectableEntity): void }
      ).deleteEntityAfterClearAssociation(node);
    };
    return { stage, stageManager, removeNode };
  }

  it("keeps an unselected multi-target edge and removes the deleted node from it", () => {
    const a = textNode("a", 0, 0);
    const b = textNode("b", 100, 0);
    const c = textNode("c", 50, 50);
    const edge = new MultiTargetUndirectedEdge({} as never, { associationList: [a, b, c], padding: 10 });
    const { stage, removeNode } = createDeleteManager([a, b, c, edge]);

    removeNode(a);

    expect(stage).toContain(edge);
    expect(edge.associationList.map((node) => node.uuid)).toEqual(["b", "c"]);
    expect(edge.rectRates).toHaveLength(2);
  });

  it("deletes a selected multi-target edge together with the deleted node", () => {
    const a = textNode("a", 0, 0);
    const b = textNode("b", 100, 0);
    const edge = new MultiTargetUndirectedEdge({} as never, { associationList: [a, b], padding: 10 });
    edge.isSelected = true;
    const { stage, removeNode } = createDeleteManager([a, b, edge]);

    removeNode(a);

    expect(stage).not.toContain(edge);
  });

  it("removes excluded-only nodes from an unselected edge without deleting the edge", () => {
    const a = textNode("a", 0, 0);
    const b = textNode("b", 100, 0);
    const c = textNode("c", 50, 50);
    const edge = new MultiTargetUndirectedEdge({} as never, {
      associationList: [a, b],
      excludedAssociationList: [c],
      padding: 10,
    });
    const { stage, removeNode } = createDeleteManager([a, b, c, edge]);

    removeNode(c);

    expect(stage).toContain(edge);
    expect(edge.associationList.map((node) => node.uuid)).toEqual(["a", "b"]);
    expect(edge.excludedAssociationList).toEqual([]);
  });

  it("deletes a multi-target edge once no members remain", () => {
    const a = textNode("a", 0, 0);
    const edge = new MultiTargetUndirectedEdge({} as never, { associationList: [a], padding: 10 });
    const { stage, removeNode } = createDeleteManager([a, edge]);

    removeNode(a);

    expect(stage).not.toContain(edge);
  });
});
