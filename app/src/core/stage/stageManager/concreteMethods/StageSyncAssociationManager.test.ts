import { beforeEach, describe, expect, it, vi } from "vitest";
import { Vector } from "@graphif/data-structures";

const settings = vi.hoisted(() => ({
  historyManagerMode: "timeEfficient",
  historySize: 100,
  showDebug: false,
  isEnableEntityCollision: false,
  watch: vi.fn(() => vi.fn()),
}));

vi.mock("@/core/Project", () => ({
  Project: class Project {},
  ProjectState: { Saved: "saved", Unsaved: "unsaved" },
  service: (id: string) => (target: { id?: string }) => {
    target.id = id;
    return target;
  },
}));
vi.mock("@/core/service/Settings", () => ({ Settings: settings }));
vi.mock("@/core/render/canvas2d/renderer", () => ({
  Renderer: { FONT_SIZE: 24, NODE_PADDING: 10, NODE_ROUNDED_RADIUS: 8 },
}));
vi.mock("@/utils/font", () => ({
  getMultiLineTextSize: () => new Vector(20, 20),
  getTextSize: () => new Vector(20, 20),
}));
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
const toast = vi.hoisted(() => ({
  error: vi.fn(),
  success: vi.fn(),
  message: vi.fn(),
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/sub/SettingsWindow", () => ({ default: class SettingsWindow {} }));

import { StageManager } from "../StageManager";
import { HistoryManager } from "../StageHistoryManager";
import { StageSyncAssociationManager } from "./StageSyncAssociationManager";
import { SyncAssociation } from "@/core/stage/stageObject/association/SyncAssociation";
import { TextNode } from "@/core/stage/stageObject/entity/TextNode";

function createProject() {
  const project = {
    stage: [] as unknown[],
    projectState: "saved",
    collaboration: undefined,
    textRenderer: { measureMultiLineTextSize: () => new Vector(20, 20) },
    effects: { addMoveShadow: vi.fn() },
    loop: vi.fn(),
    emit: vi.fn(),
  };
  const stageManager = new StageManager(project as never);
  const historyManager = new HistoryManager(project as never);
  const syncAssociationManager = new StageSyncAssociationManager(project as never);
  Object.assign(project, { stageManager, historyManager, syncAssociationManager });
  return project as typeof project & {
    stageManager: StageManager;
    historyManager: HistoryManager;
    syncAssociationManager: StageSyncAssociationManager;
  };
}

function addNode(project: ReturnType<typeof createProject>, text: string, x = 0): TextNode {
  const node = new TextNode(project as never, { text });
  node.moveTo(new Vector(x, 0));
  project.stageManager.add(node);
  return node;
}

function associations(project: ReturnType<typeof createProject>): SyncAssociation[] {
  return project.stageManager
    .getAssociations()
    .filter((association): association is SyncAssociation => association instanceof SyncAssociation);
}

describe("StageSyncAssociationManager", () => {
  beforeEach(() => {
    settings.watch.mockClear();
    settings.historyManagerMode = "timeEfficient";
    toast.error.mockClear();
    toast.success.mockClear();
    toast.message.mockClear();
  });

  it("undoes twin creation without dropping existing twin relations in memoryEfficient mode", () => {
    settings.historyManagerMode = "memoryEfficient";
    const project = createProject();

    const a = addNode(project, "A");
    project.stageManager.clearSelectAll();
    a.isSelected = true;
    project.syncAssociationManager.createTwinsFromSelectedEntities();
    expect(associations(project)).toHaveLength(1);

    const b = addNode(project, "B", 300);
    project.stageManager.clearSelectAll();
    b.isSelected = true;
    project.syncAssociationManager.createTwinsFromSelectedEntities();
    expect(associations(project)).toHaveLength(2);

    const firstCard = project.stageManager.getTextNodes()[0];
    project.stageManager.clearSelectAll();
    firstCard.isSelected = true;
    project.syncAssociationManager.createTwinsFromSelectedEntities();
    expect(associations(project)).toHaveLength(2);
    expect(
      associations(project).find((item) => item.associationList.includes(firstCard))?.associationList,
    ).toHaveLength(3);

    project.historyManager.undo();

    const remaining = associations(project);
    expect(remaining).toHaveLength(2);
    for (const association of remaining) {
      expect(association.associationList).toHaveLength(2);
    }
  });

  it("undoes twin creation without dropping existing twin relations", () => {
    const project = createProject();

    const a = addNode(project, "A");
    a.isSelected = true;
    project.stageManager.clearSelectAll();
    a.isSelected = true;
    project.syncAssociationManager.createTwinsFromSelectedEntities();
    expect(associations(project)).toHaveLength(1);
    expect(associations(project)[0].associationList).toHaveLength(2);

    const b = addNode(project, "B", 300);
    project.stageManager.clearSelectAll();
    b.isSelected = true;
    project.syncAssociationManager.createTwinsFromSelectedEntities();
    const secondAssociation = associations(project).find((item) => item.associationList.includes(b));
    expect(secondAssociation?.associationList).toHaveLength(2);

    const firstCard = project.stageManager.getTextNodes()[0];
    project.stageManager.clearSelectAll();
    firstCard.isSelected = true;
    project.syncAssociationManager.createTwinsFromSelectedEntities();
    expect(associations(project)).toHaveLength(2);
    expect(
      associations(project).find((item) => item.associationList.includes(firstCard))?.associationList,
    ).toHaveLength(3);

    project.historyManager.undo();

    const remaining = associations(project);
    expect(remaining).toHaveLength(2);
    for (const association of remaining) {
      expect(association.associationList).toHaveLength(2);
    }
    const restoredNodes = project.stageManager.getTextNodes();
    expect(restoredNodes).toHaveLength(4);
    const restoredA = restoredNodes.find((node) => node.text === "A")!;
    const restoredTwin = remaining
      .find((association) => association.associationList.some((member) => member.uuid === restoredA.uuid))!
      .associationList.find((member) => member.uuid !== restoredA.uuid) as TextNode;
    restoredA.rename("A-edited");
    expect(restoredTwin.text).toBe("A-edited");
  });

  it("merges selected text nodes with identical content into a twin association", () => {
    const project = createProject();
    const a = addNode(project, "same");
    const b = addNode(project, "same", 300);
    project.stageManager.clearSelectAll();
    a.isSelected = true;
    b.isSelected = true;

    project.syncAssociationManager.mergeSelectedTextNodesIntoTwin();

    const list = associations(project);
    expect(list).toHaveLength(1);
    expect(list[0].associationList).toEqual([a, b]);
    a.rename("changed");
    expect(b.text).toBe("changed");
    expect(toast.success).toHaveBeenCalled();
  });

  it("rejects selected text nodes with different content", () => {
    const project = createProject();
    const a = addNode(project, "A");
    const b = addNode(project, "B", 300);
    project.stageManager.clearSelectAll();
    a.isSelected = true;
    b.isSelected = true;

    project.syncAssociationManager.mergeSelectedTextNodesIntoTwin();

    expect(associations(project)).toHaveLength(0);
    expect(toast.error).toHaveBeenCalled();
  });

  it("rejects when fewer than two text nodes are selected", () => {
    const project = createProject();
    const a = addNode(project, "A");
    project.stageManager.clearSelectAll();
    a.isSelected = true;

    project.syncAssociationManager.mergeSelectedTextNodesIntoTwin();

    expect(associations(project)).toHaveLength(0);
    expect(toast.error).toHaveBeenCalled();
  });

  it("merges existing twin groups when selected nodes belong to different groups", () => {
    const project = createProject();
    const a = addNode(project, "same");
    project.stageManager.clearSelectAll();
    a.isSelected = true;
    project.syncAssociationManager.createTwinsFromSelectedEntities();
    const b = addNode(project, "same", 300);
    project.stageManager.clearSelectAll();
    b.isSelected = true;
    project.syncAssociationManager.createTwinsFromSelectedEntities();
    expect(associations(project)).toHaveLength(2);

    project.stageManager.clearSelectAll();
    a.isSelected = true;
    b.isSelected = true;
    project.syncAssociationManager.mergeSelectedTextNodesIntoTwin();

    const list = associations(project);
    expect(list).toHaveLength(1);
    expect(list[0].associationList).toHaveLength(4);
    expect(list[0].associationList).toEqual(expect.arrayContaining([a, b]));
    a.rename("changed");
    for (const member of list[0].associationList) {
      expect((member as TextNode).text).toBe("changed");
    }
    expect(toast.success).toHaveBeenCalled();
  });
});
