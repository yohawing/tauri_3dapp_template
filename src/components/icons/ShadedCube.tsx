import { createLucideIcon } from "lucide-react";

/*
 * ShadedCube: the "lit / shaded" display-mode glyph. Lucide's Box outline on
 * the 24 grid plus a filled top face (currentColor at 0.35), so it reads as
 * the solid counterpart of the plain Box (wireframe). Built through
 * createLucideIcon so size / strokeWidth / absoluteStrokeWidth behave exactly
 * like the stock icons.
 */
export const ShadedCube = createLucideIcon("shaded-cube", [
  [
    "path",
    {
      d: "M11 2.27a2 2 0 0 1 2 0L20.7 7 12 12 3.3 7Z",
      fill: "currentColor",
      fillOpacity: 0.35,
      stroke: "none",
      key: "top-face",
    },
  ],
  [
    "path",
    {
      d: "M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z",
      key: "outline",
    },
  ],
  ["path", { d: "m3.3 7 8.7 5 8.7-5", key: "top-edges" }],
  ["path", { d: "M12 22V12", key: "front-edge" }],
]);
