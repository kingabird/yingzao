export type DialogModalEnvironment<Node> = {
  getAriaHidden: (node: Node) => string | null;
  getBodyChildren: () => Node[];
  getBodyOverflow: () => string;
  getInert: (node: Node) => boolean;
  setAriaHidden: (node: Node, value: string | null) => void;
  setBodyOverflow: (value: string) => void;
  setInert: (node: Node, value: boolean) => void;
};

type NodeBaseline = { ariaHidden: string | null; inert: boolean };

export function createDialogModalStack<Node>(environment: DialogModalEnvironment<Node>) {
  const layers: Node[] = [];
  const nodeBaselines = new Map<Node, NodeBaseline>();
  let bodyOverflowBaseline = "";
  let hasBodyBaseline = false;

  function remember(nodes: Node[]) {
    for (const node of nodes) {
      if (nodeBaselines.has(node)) continue;
      nodeBaselines.set(node, {
        ariaHidden: environment.getAriaHidden(node),
        inert: environment.getInert(node),
      });
    }
  }

  function restoreNode(node: Node, baseline: NodeBaseline) {
    environment.setInert(node, baseline.inert);
    environment.setAriaHidden(node, baseline.ariaHidden);
  }

  function synchronize() {
    if (!layers.length) {
      if (hasBodyBaseline) environment.setBodyOverflow(bodyOverflowBaseline);
      for (const [node, baseline] of nodeBaselines) restoreNode(node, baseline);
      nodeBaselines.clear();
      hasBodyBaseline = false;
      return;
    }

    const bodyChildren = environment.getBodyChildren();
    remember(bodyChildren);
    environment.setBodyOverflow("hidden");
    const topLayer = layers.at(-1);

    for (const node of bodyChildren) {
      if (node === topLayer) {
        environment.setInert(node, false);
        environment.setAriaHidden(node, null);
      } else {
        environment.setInert(node, true);
        environment.setAriaHidden(node, "true");
      }
    }
  }

  return {
    add(portalRoot: Node) {
      if (!layers.length) {
        bodyOverflowBaseline = environment.getBodyOverflow();
        hasBodyBaseline = true;
      }
      layers.push(portalRoot);
      synchronize();
      let active = true;
      return () => {
        if (!active) return;
        active = false;
        const layerIndex = layers.lastIndexOf(portalRoot);
        if (layerIndex !== -1) layers.splice(layerIndex, 1);
        synchronize();
      };
    },
  };
}
