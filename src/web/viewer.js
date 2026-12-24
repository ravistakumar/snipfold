// The 3D view: printed sheets lie on a cutting mat, the pieces lift off, fold up and fly
// together. Plain WebGL 2, no libraries. World units are millimetres.
import { add, sub, mul, dot, cross, norm, apply, rotate, compose, aboutAxis, IDENTITY } from "../core/vec.js";
import { foldMoves } from "../core/unfold.js";
import { paint } from "./canvas.js";

const VS = `#version 300 es
layout(location=0) in vec3 pos; layout(location=1) in vec3 nor; layout(location=2) in vec2 uv;
uniform mat4 cam, sun; out vec3 n, w; out vec2 t; out vec4 s;
void main(){ n=nor; w=pos; t=uv; s=sun*vec4(pos,1.); gl_Position=cam*vec4(pos,1.); }`;
const FS = `#version 300 es
precision highp float; in vec3 n, w; in vec2 t; in vec4 s; out vec4 o;
uniform sampler2D page; uniform highp sampler2DShadow shade; uniform vec3 toSun, eye; uniform int kind; uniform float alpha, far;
float lit(float slope){ vec3 p=s.xyz/s.w*.5+.5; if(p.x<0.||p.x>1.||p.y<0.||p.y>1.) return 1.; float r=0.; float b=.0006+.0022*slope;
  for(int x=-2;x<=2;x++) for(int y=-2;y<=2;y++) r+=texture(shade,vec3(p.xy+vec2(x,y)*.75/2048.,p.z-b)); return r/25.; }
float rule(vec2 p,float step,float width){ vec2 g=abs(fract(p/step-.5)-.5)*step; vec2 a=fwidth(p); vec2 l=1.-smoothstep(vec2(width),vec2(width)+a*1.2,g); float fade=clamp(1.-max(a.x,a.y)*3./step,0.,1.); return max(l.x,l.y)*fade; }
void main(){
  vec3 v=normalize(eye-w), m=normalize(n); vec3 c; float a=1.;
  if(kind==0){ m=vec3(0.,1.,0.); c=vec3(.055,.36,.33);
    c=mix(c,vec3(.36,.66,.6),rule(w.xz,10.,.10)*.28); c=mix(c,vec3(.62,.84,.76),rule(w.xz,50.,.2)*.42);
    float d=length(w.xz)/far; c*=1.-smoothstep(.25,1.,d)*.42; }
  else { bool front=dot(m,v)>0.; if(!front) m=-m; c=gl_FrontFacing?texture(page,t).rgb:vec3(.95,.945,.93); a=alpha; }
  float k=max(dot(m,toSun),0.); float sh=lit(1.-k); float sky=.5+.5*m.y;
  vec3 light=vec3(.47,.49,.53)*(.62+.5*sky)+vec3(.74,.70,.63)*k*sh+vec3(.12)*max(dot(m,v),0.);
  o=vec4(c*light,1.)*a; }`;
const SVS = `#version 300 es
layout(location=0) in vec3 pos; uniform mat4 sun; void main(){ gl_Position=sun*vec4(pos,1.); }`;
const SFS = `#version 300 es
precision mediump float; void main(){}`;

const mat4 = (a, b) => { const r = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; r[i * 4 + j] = s; } return r; };
function lookAt(eye, at, up) {
  const z = norm(sub(eye, at)), x = norm(cross(up, z)), y = cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
}
const perspective = (f, aspect, n, r) => new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (r + n) / (n - r), -1, 0, 0, (2 * r * n) / (n - r), 0]);
const ortho = (s, n, f) => new Float32Array([1 / s, 0, 0, 0, 0, 1 / s, 0, 0, 0, 0, -2 / (f - n), 0, 0, 0, -(f + n) / (f - n), 1]);
const basis = (x, y, z, t) => ({ r: [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]], t });
const ease = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * x * (x * (x * 6 - 15) + 10); };
const span = (p, a, b) => ease((p - a) / (b - a));
const inverse = (m) => { const r = [m.r[0], m.r[3], m.r[6], m.r[1], m.r[4], m.r[7], m.r[2], m.r[5], m.r[8]]; return { r, t: mul(rotate({ r }, m.t), -1) }; };
// Part of the way from one pose to another: a single turn about one axis, plus a slide.
function between(a, b, k, middle) {
  const turn = compose(b, inverse(a)).r, cos = Math.max(-1, Math.min(1, (turn[0] + turn[4] + turn[8] - 1) / 2)), angle = Math.acos(cos);
  let axis = [turn[7] - turn[5], turn[2] - turn[6], turn[3] - turn[1]];
  if (Math.PI - angle < 1e-3) { const i = [turn[0], turn[4], turn[8]].indexOf(Math.max(turn[0], turn[4], turn[8])); axis = [turn[i], turn[3 + i], turn[6 + i]]; axis[i] += 1; }
  const r = angle < 1e-6 ? a.r : compose({ r: aboutAxis([0, 0, 0], axis, angle * k).r, t: [0, 0, 0] }, { r: a.r, t: [0, 0, 0] }).r;
  const from = apply(a, middle), to = apply(b, middle), here = add(from, mul(sub(to, from), k));
  return { r, t: sub(here, rotate({ r }, middle)) };
}

export function createViewer(canvas) {
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: false, preserveDrawingBuffer: true });
  if (!gl) return null;
  const program = (v, f) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const { name } = gl.getActiveUniform(p, i); u[name] = gl.getUniformLocation(p, name); }
    return { p, u };
  };
  const main = program(VS, FS), deep = program(SVS, SFS);
  const vao = gl.createVertexArray(), buf = gl.createBuffer();
  gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  [[0, 3, 0], [1, 3, 12], [2, 2, 24]].forEach(([i, n, o]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 32, o); });
  const S = 2048, depthTex = gl.createTexture(), fbo = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, depthTex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, S, S);
  for (const [k, v] of [[gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depthTex, 0);
  gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const aniso = gl.getExtension("EXT_texture_filter_anisotropic");

  let scene = null, textures = [];
  const state = { progress: 1, yaw: -0.5, pitch: 0.34, zoom: 1, inset: { left: 0, right: 0, top: 0, bottom: 0 }, dirty: true };

  function load({ toy, layout }) {
    textures.forEach((t) => gl.deleteTexture(t));
    const { paper } = layout, px = Math.min(8, gl.getParameter(gl.MAX_TEXTURE_SIZE) / paper.h);
    textures = layout.sheets.map((s) => {
      const c = document.createElement("canvas"); c.width = Math.round(paper.w * px); c.height = Math.round(paper.h * px);
      const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
      ctx.setTransform(px, 0, 0, -px, 0, c.height); paint(ctx, s.items);
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      return t;
    });
    const n = layout.sheets.length, cols = n <= 3 ? n : Math.ceil(Math.sqrt(n * 1.6)), rows = Math.ceil(n / cols), gap = 14;
    const sheetPose = (i) => {
      const r = Math.floor(i / cols), inRow = r === rows - 1 ? n - r * cols : cols, x = (i % cols) - (inRow - 1) / 2;
      return basis([1, 0, 0], [0, 0, -1], [0, 1, 0], [x * (paper.w + gap) - paper.w / 2, 0.4, (r - (rows - 1) / 2) * (paper.h + gap) + paper.h / 2]);
    };
    const all = toy.parts.flatMap((p) => p.verts), lo = [0, 1, 2].map((k) => Math.min(...all.map((v) => v[k]))), hi = [0, 1, 2].map((k) => Math.max(...all.map((v) => v[k])));
    const home = [-(lo[0] + hi[0]) / 2, -lo[1] + 0.3, -(lo[2] + hi[2]) / 2];
    const depth = (p) => (p.on ? 1 + depth(toy.parts.find((q) => q.name === p.on)) : 0), deepest = Math.max(1, ...toy.parts.map(depth));
    const pieces = layout.pieces.map((p, i) => {
      const [a, b, c, d, e, f] = p.place, start = compose(sheetPose(p.sheet), basis([a, b, 0], [c, d, 0], [0, 0, 1], [e, f, 0.4]));
      let end;
      if (p.flat) end = basis(mul(p.part.side, p.sign), p.part.grow, mul(p.part.face, p.sign), add(add(p.part.spot, home), add(mul(p.part.face, 0.12 * p.sign), mul(p.part.grow, 0.2))));
      else { const r = p.part.faces[p.root]; end = basis(r.right, r.up, r.normal, add(r.origin, home)); }
      const middle = p.flat ? [0, p.part.size[1] / 2, 0] : apply(inverse(end), add(p.part.center, home));
      const uv = ([x, y]) => [(a * x + c * y + e) / paper.w, (b * x + d * y + f) / paper.h];
      return { ...p, start, end, middle, uv, order: i / Math.max(1, layout.pieces.length - 1), stage: depth(p.part) / deepest, away: p.part.on ? { top: [0, 1, 0], bottom: [0, -0.4, 0], front: [0, 0.2, 1], back: [0, 0.2, -1], left: [-1, 0.2, 0], right: [1, 0.2, 0] }[p.part.at] : [0, 1, 0] };
    });
    const size = sub(hi, lo);
    scene = { pieces, sheets: Array.from({ length: n }, (_, i) => sheetPose(i)), paper, size, height: size[1], radius: Math.hypot(...size) / 2, table: Math.hypot(cols * (paper.w + gap), rows * (paper.h + gap)) / 2, tableW: cols * (paper.w + gap), tableH: rows * (paper.h + gap) };
    state.dirty = true;
  }

  function mesh(p) {
    const groups = scene.sheets.map(() => []), sheets = scene.sheets.map(() => []);
    const push = (out, pts, m, uvs) => {
      const w = pts.map((q) => apply(m, q)), n = rotate(m, [0, 0, 1]);
      for (let i = 1; i + 1 < pts.length; i++) for (const k of [0, i, i + 1]) out.push(...w[k], ...n, ...uvs[k]);
    };
    const { w, h } = scene.paper;
    scene.sheets.forEach((m, i) => push(sheets[i], [[0, 0, 0], [w, 0, 0], [w, h, 0], [0, h, 0]], m, [[0, 0], [1, 0], [1, 1], [0, 1]]));
    for (const q of scene.pieces) {
      const s = q.order * 0.1, lift = span(p, 0.03 + s, 0.2 + s), fold = span(p, 0.14 + s, 0.5 + s), go = span(p, 0.42 + q.stage * 0.28, 0.72 + q.stage * 0.28);
      const pose = between(q.start, q.end, go, q.middle);
      const high = Math.max(18, scene.height * 0.35) * lift * (1 - go);
      pose.t = add(pose.t, add([0, high, 0], mul(q.away, Math.sin(Math.PI * go) * scene.radius * 0.45)));
      const out = groups[q.sheet];
      if (q.flat) {
        // Stars and hearts have dents, so they are filled from the middle.
        const o = q.outline, mid = [0, 1].map((k) => o.reduce((sum, v) => sum + v[k], 0) / o.length);
        o.forEach((v, i) => { const t = [mid, v, o[(i + 1) % o.length]]; push(out, t.map(([x, y]) => [x, y, 0]), pose, t.map(q.uv)); });
        const m = compose(pose, aboutAxis([0, 0, 0], [1, 0, 0], (-Math.PI / 2) * fold));
        push(out, q.tabPoly.map(([x, y]) => [x, y, 0]), m, q.tabPoly.map(q.uv));
      } else {
        const m = foldMoves(q.net, fold, 0.06);
        q.net.placed.forEach((f, i) => q.net.piece[i] === q.id && push(out, f.map(([x, y]) => [x, y, 0]), compose(pose, m.faces[i]), f.map(q.uv)));
        q.net.tabs.forEach((t, i) => q.net.piece[t.face] === q.id && push(out, t.poly.map(([x, y]) => [x, y, 0]), compose(pose, m.tabs[i]), t.poly.map(q.uv)));
      }
    }
    return { groups, sheets };
  }

  function frame() {
    state.dirty = false;
    const dpr = Math.min(window.devicePixelRatio || 1, 2), W = Math.round(canvas.clientWidth * dpr), H = Math.round(canvas.clientHeight * dpr);
    if (!W || !H || !scene) return;
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const p = state.progress, g = mesh(p), open = 1 - span(p, 0.35, 0.95), fade = 1 - span(p, 0.1, 0.3);
    const { left, right, top, bottom } = state.inset, vw = Math.max(80, canvas.clientWidth - left - right), vh = Math.max(80, canvas.clientHeight - top - bottom);
    // Fit the sheets at the start and the toy at the end inside the uncovered part of the screen.
    const f = 3.2, view = canvas.clientHeight, fitToy = Math.max((scene.radius * 2.15) / vh, (scene.radius * 2.0) / vw) * view * (f / 2);
    const fitTable = Math.max((scene.tableH * 0.98) / vh, (scene.tableW * 1.12) / vw) * view * (f / 2);
    const dist = (fitToy + (fitTable - fitToy) * open) / state.zoom, pitch = state.pitch + (1.12 - state.pitch) * open, yaw = state.yaw * (1 - open * 0.75);
    const at = [0, scene.height * 0.48 * (1 - open), 0];
    const eye = add(at, mul([Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)], dist));
    const far = dist * 4 + scene.table * 2, proj = perspective(f, W / H, dist * 0.05, far);
    proj[8] = -(left - right) / canvas.clientWidth; proj[9] = (bottom - top) / canvas.clientHeight * -1; // shift the centre into the free area
    const cam = mat4(proj, lookAt(eye, at, [0, 1, 0]));
    const toSun = norm([-0.6, 1.05, 0.95]), reach = Math.max(scene.radius * 2.2, scene.table * 1.05 * Math.max(open, fade));
    const sun = mat4(ortho(reach, 1, reach * 6), lookAt(add(at, mul(toSun, reach * 3)), at, [0, 0, -1]));
    const G = Math.max(scene.table * 5, dist * 6), ground = [[-G, 0, G], [G, 0, G], [G, 0, -G], [-G, 0, G], [G, 0, -G], [-G, 0, -G]].flatMap((v) => [...v, 0, 1, 0, 0, 0]);
    const runs = [], data = [];
    const run = (kind, i, list) => { runs.push({ kind, i, first: data.length / 8, count: list.length / 8 }); for (const x of list) data.push(x); };
    run("ground", 0, ground); g.groups.forEach((l, i) => run("piece", i, l)); g.sheets.forEach((l, i) => run("sheet", i, l));
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, S, S); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(deep.p); gl.uniformMatrix4fv(deep.u.sun, false, sun);
    for (const r of runs) if (r.kind === "piece" || (r.kind === "sheet" && fade > 0.98)) gl.drawArrays(gl.TRIANGLES, r.first, r.count);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.clearColor(0.03, 0.22, 0.2, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(main.p); const u = main.u;
    gl.uniformMatrix4fv(u.cam, false, cam); gl.uniformMatrix4fv(u.sun, false, sun);
    gl.uniform3fv(u.toSun, toSun); gl.uniform3fv(u.eye, eye); gl.uniform1i(u.page, 0); gl.uniform1i(u.shade, 1); gl.uniform1f(u.far, dist * 2.2);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, depthTex); gl.activeTexture(gl.TEXTURE0);
    for (const r of runs) {
      if (r.kind === "sheet" && fade < 0.004) continue;
      gl.uniform1i(u.kind, r.kind === "ground" ? 0 : 1); gl.uniform1f(u.alpha, r.kind === "sheet" ? fade : 1);
      if (r.kind !== "ground") gl.bindTexture(gl.TEXTURE_2D, textures[r.i]);
      if (r.kind === "sheet") { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); }
      gl.drawArrays(gl.TRIANGLES, r.first, r.count);
      if (r.kind === "sheet") { gl.disable(gl.BLEND); gl.depthMask(true); }
    }
  }
  return { load, frame, state };
}
