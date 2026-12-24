import { makeToy } from "./assemble.js";
import { layoutPages } from "./pages.js";
import { picture } from "./picture.js";
import { toPdf } from "./pdf.js";
import { toSvg } from "./svg.js";

export function build(recipe, options) {
  const toy = makeToy(recipe, options);
  return { toy, layout: layoutPages(toy) };
}
export const pdfOf = ({ toy, layout }) => toPdf({ pages: [...layout.guide, ...layout.sheets], paper: toy.paper, title: toy.name });
export const pictureSvg = (toy, w = 120, h = 100, options = {}) => toSvg([picture(toy, { width: w, height: h, ...options })], w, h, options);
