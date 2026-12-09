import { useState } from "react";
import {
  ContextMenu,
  Dialog,
  Menu,
  Menubar,
  Popover,
  Select,
  Tooltip,
  type MenuEntry,
  type MenubarMenu,
} from "../../components/primitives";
import "./PrimitivesSeams.css";

/*
 * Primitives sheet (Seams catalog): every Base UI wrapper in its key states,
 * with fixed fixtures. Not wired into the page until Phase 3 adds the Seams
 * section to ShellComponentsPage.
 */

const noop = () => {};

const FILE_ITEMS: MenuEntry[] = [
  { id: "file.new", label: "New Scene", shortcut: "Ctrl+N", run: noop },
  { id: "file.open", label: "Open…", shortcut: "Ctrl+O", run: noop },
  {
    kind: "submenu",
    id: "file.recent",
    label: "Open Recent",
    items: [
      { id: "recent.1", label: "turntable.glb", run: noop },
      { id: "recent.2", label: "rig-test.glb", run: noop },
      { kind: "separator" },
      { id: "recent.clear", label: "Clear Recent", run: noop },
    ],
  },
  { kind: "separator" },
  { id: "file.save", label: "Save", shortcut: "Ctrl+S", run: noop },
  { id: "file.saveAs", label: "Save As…", shortcut: "Ctrl+Shift+S", enabled: false, run: noop },
  { id: "file.import", label: "Import Asset…", shortcut: "Ctrl+I", run: noop },
];

function useViewItems(): MenuEntry[] {
  const [inspector, setInspector] = useState(true);
  const [consoleOn, setConsoleOn] = useState(false);
  return [
    { id: "view.inspector", label: "Inspector", checked: inspector, run: () => setInspector((v) => !v) },
    { id: "view.console", label: "Console", shortcut: "Ctrl+`", checked: consoleOn, run: () => setConsoleOn((v) => !v) },
    { kind: "separator" },
    { id: "view.settings", label: "Settings…", shortcut: "Ctrl+,", run: noop },
    { id: "view.reset", label: "Reset Layout", run: noop },
  ];
}

const OUTLINER_ITEMS: MenuEntry[] = [
  { id: "node.rename", label: "Rename", shortcut: "F2", run: noop },
  { id: "node.duplicate", label: "Duplicate", shortcut: "Ctrl+D", run: noop },
  { id: "node.visible", label: "Visible", checked: true, run: noop },
  { kind: "separator" },
  { id: "node.delete", label: "Delete", shortcut: "Del", enabled: false, run: noop },
];

const TONEMAPS = [
  { value: "aces", label: "ACES" },
  { value: "agx", label: "AgX" },
  { value: "reinhard", label: "Reinhard" },
  { value: "none", label: "None" },
  { value: "filmic", label: "Filmic (unavailable)", disabled: true },
];

export function PrimitivesSeams() {
  const viewItems = useViewItems();
  const menus: MenubarMenu[] = [
    { id: "file", label: "File", items: FILE_ITEMS },
    { id: "view", label: "View", items: viewItems },
    { id: "renderer", label: "Renderer", items: [], disabled: true },
  ];
  const [tonemap, setTonemap] = useState("aces");
  const [projection, setProjection] = useState("perspective");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [edgeOpen, setEdgeOpen] = useState(false);
  const [boundary, setBoundary] = useState<HTMLDivElement | null>(null);

  return (
    <div className="prim-seams">
      <section className="prim-seams__section">
        <h3 className="prim-seams__title">Menubar</h3>
        <p className="prim-seams__note">
          Arrows move between triggers; Down opens; Esc returns focus. Open trigger = layer-3.
          Renderer is disabled; Save As… is a disabled row; Open Recent is a submenu.
        </p>
        <div className="prim-seams__bar">
          <Menubar menus={menus} ariaLabel="Application menu" />
        </div>
      </section>

      <section className="prim-seams__section">
        <h3 className="prim-seams__title">Menu and ContextMenu</h3>
        <div className="prim-seams__row">
          <Menu
            trigger={<button type="button" className="prim-seams__button">Outliner actions</button>}
            items={OUTLINER_ITEMS}
            ariaLabel="Outliner actions"
          />
          <ContextMenu items={OUTLINER_ITEMS} ariaLabel="Node actions">
            <div className="prim-seams__context">Right-click here</div>
          </ContextMenu>
        </div>
      </section>

      <section className="prim-seams__section">
        <h3 className="prim-seams__title">Select</h3>
        <div className="prim-seams__row">
          <Select ariaLabel="Tonemap" value={tonemap} onValueChange={setTonemap} options={TONEMAPS} />
          <Select
            ariaLabel="Projection"
            size="md"
            value={projection}
            onValueChange={setProjection}
            options={[
              { value: "perspective", label: "Perspective" },
              { value: "orthographic", label: "Orthographic" },
            ]}
          />
          <Select ariaLabel="Disabled select" disabled value="aces" onValueChange={noop} options={TONEMAPS} />
        </div>
      </section>

      <section className="prim-seams__section">
        <h3 className="prim-seams__title">Tooltip</h3>
        <div className="prim-seams__row">
          <Tooltip content="Move" shortcut="W">
            <button type="button" className="prim-seams__button">Hover (500ms)</button>
          </Tooltip>
          <Tooltip content="Show grid" side="right" delay={0}>
            <button type="button" className="prim-seams__button">No shortcut, no delay</button>
          </Tooltip>
        </div>
      </section>

      <section className="prim-seams__section">
        <h3 className="prim-seams__title">Popover</h3>
        <div className="prim-seams__row">
          <Popover
            trigger={<button type="button" className="prim-seams__button">Lighting</button>}
            ariaLabel="Lighting"
          >
            <div className="prim-seams__form">
              <span className="prim-seams__label">Tonemap</span>
              <Select ariaLabel="Popover tonemap" value={tonemap} onValueChange={setTonemap} options={TONEMAPS} />
            </div>
          </Popover>
        </div>
        <p className="prim-seams__note">
          The box below is the collision boundary. The trigger sits on its bottom edge and asks
          for side=bottom, so the popover flips to the top.
        </p>
        <div ref={setBoundary} className="prim-seams__boundary">
          <Popover
            trigger={<button type="button" className="prim-seams__button prim-seams__edge">Near the edge</button>}
            open={edgeOpen}
            onOpenChange={setEdgeOpen}
            side="bottom"
            align="end"
            collisionBoundary={boundary}
            viewportUi
            ariaLabel="Edge popover"
          >
            <p className="prim-seams__copy">Flipped above the trigger to stay inside the box.</p>
          </Popover>
        </div>
      </section>

      <section className="prim-seams__section">
        <h3 className="prim-seams__title">Dialog</h3>
        <button type="button" className="prim-seams__button" onClick={() => setDialogOpen(true)}>
          Open dialog
        </button>
        <Dialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          title="Settings"
          closeLabel="Close settings"
          footer={
            <button type="button" className="prim-seams__button" onClick={() => setDialogOpen(false)}>
              Done
            </button>
          }
        >
          <div className="prim-seams__form">
            <span className="prim-seams__label">Projection</span>
            <Select
              ariaLabel="Dialog projection"
              value={projection}
              onValueChange={setProjection}
              options={[
                { value: "perspective", label: "Perspective" },
                { value: "orthographic", label: "Orthographic" },
              ]}
            />
          </div>
        </Dialog>
      </section>
    </div>
  );
}
