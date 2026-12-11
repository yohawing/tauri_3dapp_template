import { ICON_NAMES, Icon, type IconSize } from "../../components/icons";
import "./IconSheet.css";

/*
 * Icon sheet (Seams catalog): every key at 16 / 14 / 12 on the two surfaces
 * icons sit on, with its key underneath. Not wired into the page until
 * Phase 3 adds the Seams section to ShellComponentsPage.
 */

const SIZES: readonly IconSize[] = [16, 14, 12];
const SURFACES = ["panel", "raised"] as const;

export function IconSheet() {
  return (
    <div className="icon-sheet">
      {SURFACES.map((surface) => (
        <section key={surface} className={`icon-sheet__surface icon-sheet__surface--${surface}`}>
          <h3 className="icon-sheet__surface-name">{surface}</h3>
          <ul className="icon-sheet__grid">
            {ICON_NAMES.map((name) => (
              <li key={name} className="icon-sheet__cell">
                <span className="icon-sheet__glyphs">
                  {SIZES.map((size) => (
                    <Icon key={size} name={name} size={size} />
                  ))}
                </span>
                <span className="icon-sheet__key">{name}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
