import assert from "node:assert/strict";
import test from "node:test";

type FakeNode = { ariaHidden: string | null; inert: boolean; name: string };

type DialogModalStackModule = {
  createDialogModalStack?: <Node>(environment: {
    getAriaHidden: (node: Node) => string | null;
    getBodyChildren: () => Node[];
    getBodyOverflow: () => string;
    getInert: (node: Node) => boolean;
    setAriaHidden: (node: Node, value: string | null) => void;
    setBodyOverflow: (value: string) => void;
    setInert: (node: Node, value: boolean) => void;
  }) => { add: (portalRoot: Node) => () => void };
};

async function loadDialogModalStack(): Promise<DialogModalStackModule> {
  try {
    return await import("./dialog-modal-stack") as DialogModalStackModule;
  } catch {
    return {};
  }
}

function setup() {
  const app: FakeNode = { ariaHidden: null, inert: false, name: "app" };
  const preserved: FakeNode = { ariaHidden: "legacy", inert: true, name: "preserved" };
  const parent: FakeNode = { ariaHidden: null, inert: false, name: "parent" };
  const child: FakeNode = { ariaHidden: null, inert: false, name: "child" };
  const children = [app, preserved, parent];
  let overflow = "clip";
  const environment = {
    getAriaHidden: (node: FakeNode) => node.ariaHidden,
    getBodyChildren: () => children,
    getBodyOverflow: () => overflow,
    getInert: (node: FakeNode) => node.inert,
    setAriaHidden: (node: FakeNode, value: string | null) => { node.ariaHidden = value; },
    setBodyOverflow: (value: string) => { overflow = value; },
    setInert: (node: FakeNode, value: boolean) => { node.inert = value; },
  };
  return { app, child, children, environment, getOverflow: () => overflow, parent, preserved };
}

test("nested modal stack keeps only the top layer interactive and restores the parent after child close", async () => {
  const { createDialogModalStack } = await loadDialogModalStack();
  assert.equal(typeof createDialogModalStack, "function");
  const state = setup();
  const stack = createDialogModalStack?.(state.environment);

  const closeParent = stack?.add(state.parent);
  assert.equal(state.getOverflow(), "hidden");
  assert.deepEqual({ inert: state.app.inert, ariaHidden: state.app.ariaHidden }, { inert: true, ariaHidden: "true" });
  assert.deepEqual({ inert: state.parent.inert, ariaHidden: state.parent.ariaHidden }, { inert: false, ariaHidden: null });

  state.children.push(state.child);
  const closeChild = stack?.add(state.child);
  assert.deepEqual({ inert: state.parent.inert, ariaHidden: state.parent.ariaHidden }, { inert: true, ariaHidden: "true" });
  assert.deepEqual({ inert: state.child.inert, ariaHidden: state.child.ariaHidden }, { inert: false, ariaHidden: null });

  closeChild?.();
  assert.equal(state.getOverflow(), "hidden");
  assert.deepEqual({ inert: state.parent.inert, ariaHidden: state.parent.ariaHidden }, { inert: false, ariaHidden: null });
  assert.deepEqual({ inert: state.app.inert, ariaHidden: state.app.ariaHidden }, { inert: true, ariaHidden: "true" });

  closeParent?.();
  assert.equal(state.getOverflow(), "clip");
  assert.deepEqual({ inert: state.app.inert, ariaHidden: state.app.ariaHidden }, { inert: false, ariaHidden: null });
  assert.deepEqual({ inert: state.preserved.inert, ariaHidden: state.preserved.ariaHidden }, { inert: true, ariaHidden: "legacy" });
});

test("modal stack restores the first baseline when parent and child close in the opposite cleanup order", async () => {
  const { createDialogModalStack } = await loadDialogModalStack();
  assert.equal(typeof createDialogModalStack, "function");
  const state = setup();
  const stack = createDialogModalStack?.(state.environment);
  const closeParent = stack?.add(state.parent);
  state.children.push(state.child);
  const closeChild = stack?.add(state.child);

  closeParent?.();
  assert.equal(state.getOverflow(), "hidden");
  assert.deepEqual({ inert: state.child.inert, ariaHidden: state.child.ariaHidden }, { inert: false, ariaHidden: null });
  assert.deepEqual({ inert: state.app.inert, ariaHidden: state.app.ariaHidden }, { inert: true, ariaHidden: "true" });

  closeChild?.();
  assert.equal(state.getOverflow(), "clip");
  assert.deepEqual({ inert: state.app.inert, ariaHidden: state.app.ariaHidden }, { inert: false, ariaHidden: null });
  assert.deepEqual({ inert: state.parent.inert, ariaHidden: state.parent.ariaHidden }, { inert: false, ariaHidden: null });
  assert.deepEqual({ inert: state.child.inert, ariaHidden: state.child.ariaHidden }, { inert: false, ariaHidden: null });
  assert.deepEqual({ inert: state.preserved.inert, ariaHidden: state.preserved.ariaHidden }, { inert: true, ariaHidden: "legacy" });
});
