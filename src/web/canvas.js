// Draws the print operations on a 2D canvas (used for the paper textures in the 3D view).
import { textWidth } from "../core/font.js";
export function paint(ctx, items) {
  const trace = (d) => { ctx.beginPath(); for (const [c, ...p] of d) c === "M" ? ctx.moveTo(...p) : c === "L" ? ctx.lineTo(...p) : c === "C" ? ctx.bezierCurveTo(...p) : ctx.closePath(); };
  for (const o of items) {
    ctx.save();
    if (o.t === "group") {
      ctx.transform(...o.m);
      if (o.clip) { trace(o.clip); ctx.clip(); }
      paint(ctx, o.items);
    } else if (o.t === "text") {
      ctx.transform(1, 0, 0, -1, o.x - (o.anchor === "middle" ? textWidth(o.text, o.size, o.bold) / 2 : 0), o.y);
      ctx.fillStyle = o.fill;
      ctx.scale(o.size / 20, o.size / 20); // tiny font sizes are rounded by some browsers
      ctx.font = `${o.bold ? "700 " : ""}20px Helvetica, Arial, sans-serif`;
      ctx.fillText(o.text, 0, 0);
    } else {
      trace(o.d);
      if (o.fill) { ctx.globalAlpha = o.alpha ?? 1; ctx.fillStyle = o.fill; ctx.fill(); }
      if (o.stroke) { ctx.globalAlpha = o.strokeAlpha ?? 1; ctx.strokeStyle = o.stroke; ctx.lineWidth = o.w; ctx.lineJoin = "round"; ctx.setLineDash(o.dash ?? []); ctx.stroke(); }
    }
    ctx.restore();
  }
}
