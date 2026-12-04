/* ------------------------------ state ------------------------------ */
const $ = (id) => document.getElementById(id);
const box = $('box');
const size = $('size');
const bg = $('bg');
const canvas = $('canvas');
const ctx = canvas.getContext('2d');
const toolbar = $('toolbar');
const textInput = $('textInput');

const MIN_SIZE = 10;
const STROKES = { 1: 2, 2: 4, 3: 7 };
const FONTS = { 1: 16, 2: 22, 3: 30 };
const TOOL_KEYS = { r: 'rect', e: 'ellipse', a: 'arrow', p: 'pen', t: 'text', m: 'mosaic' };

let start = null;
let rect = null;
let editing = false;
let tool = 'rect';
let color = '#ef4444';
let level = 2;
let scale = 1;
let base = null;
let mosaic = null;
let shapes = [];
let current = null;
let textAt = null;

const layer = (width, height) => Object.assign(document.createElement('canvas'), { width, height });

const place = (el, { x, y, width, height }) =>
  Object.assign(el.style, { left: `${x}px`, top: `${y}px`, ...(width !== undefined && { width: `${width}px`, height: `${height}px` }) });

/* ------------------------------ selection ------------------------------ */
const drawSelection = (e) => {
  rect = {
    x: Math.min(start.x, e.clientX),
    y: Math.min(start.y, e.clientY),
    width: Math.abs(e.clientX - start.x),
    height: Math.abs(e.clientY - start.y),
  };
  place(box, rect);
  size.textContent = `${Math.round(rect.width * devicePixelRatio)} × ${Math.round(rect.height * devicePixelRatio)}`;
};

document.addEventListener('mousedown', (e) => {
  if (editing || e.button !== 0) return;
  start = { x: e.clientX, y: e.clientY };
  box.classList.remove('d-none');
  document.body.classList.add('region--selecting');
  drawSelection(e);
});

document.addEventListener('mousemove', (e) => start && drawSelection(e));

document.addEventListener('mouseup', () => {
  if (!start) return;
  start = null;

  if (rect.width < MIN_SIZE || rect.height < MIN_SIZE) {
    box.classList.add('d-none');
    document.body.classList.remove('region--selecting');
    return;
  }

  if (bg.getAttribute('src')) startEditing();
  else api.regionDone({ rect });
});

/* ------------------------------ editor ------------------------------ */
const startEditing = () => {
  editing = true;
  document.body.classList.add('region--editing');
  scale = bg.naturalWidth / innerWidth;

  const w = Math.round(rect.width * scale);
  const h = Math.round(rect.height * scale);
  canvas.width = w;
  canvas.height = h;
  place(canvas, rect);
  canvas.classList.remove('d-none');

  base = layer(w, h);
  base.getContext('2d').drawImage(bg, rect.x * scale, rect.y * scale, w, h, 0, 0, w, h);

  const block = Math.max(6, Math.round(10 * scale));
  const small = layer(Math.ceil(w / block), Math.ceil(h / block));
  small.getContext('2d').drawImage(base, 0, 0, small.width, small.height);
  mosaic = layer(w, h);
  const mctx = mosaic.getContext('2d');
  mctx.imageSmoothingEnabled = false;
  mctx.drawImage(small, 0, 0, w, h);

  toolbar.classList.remove('d-none');
  toolbar.classList.add('d-flex');
  placeToolbar();
  render();
};

const placeToolbar = () => {
  const { offsetWidth: tw, offsetHeight: th } = toolbar;
  let top = rect.y + rect.height + 8;
  if (top + th > innerHeight - 8) top = rect.y - th - 8;
  if (top < 8) top = rect.y + rect.height - th - 8;
  const left = Math.min(Math.max(8, rect.x + rect.width - tw), innerWidth - tw - 8);
  place(toolbar, { x: left, y: top });
};

const normalize = (s) => ({
  x: Math.min(s.x1, s.x2),
  y: Math.min(s.y1, s.y2),
  w: Math.abs(s.x2 - s.x1),
  h: Math.abs(s.y2 - s.y1),
});

const drawArrow = (s) => {
  const angle = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
  const head = s.width * 3 + 8;
  ctx.beginPath();
  ctx.moveTo(s.x1, s.y1);
  ctx.lineTo(s.x2 - Math.cos(angle) * head * 0.6, s.y2 - Math.sin(angle) * head * 0.6);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(s.x2, s.y2);
  ctx.lineTo(s.x2 - head * Math.cos(angle - Math.PI / 7), s.y2 - head * Math.sin(angle - Math.PI / 7));
  ctx.lineTo(s.x2 - head * Math.cos(angle + Math.PI / 7), s.y2 - head * Math.sin(angle + Math.PI / 7));
  ctx.closePath();
  ctx.fill();
};

const drawShape = (s) => {
  ctx.save();
  ctx.strokeStyle = s.color;
  ctx.fillStyle = s.color;
  ctx.lineWidth = s.width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const { x, y, w, h } = normalize(s);

  if (s.type === 'rect') ctx.strokeRect(x, y, w, h);

  if (s.type === 'ellipse') {
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (s.type === 'arrow') drawArrow(s);

  if (s.type === 'pen') {
    ctx.beginPath();
    s.points.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.stroke();
  }

  if (s.type === 'text') {
    ctx.font = `600 ${s.font}px "Segoe UI", system-ui, sans-serif`;
    ctx.textBaseline = 'top';
    ctx.fillText(s.text, s.x1, s.y1);
  }

  if (s.type === 'mosaic') {
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(mosaic, 0, 0);
  }

  ctx.restore();
};

const render = () => {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(base, 0, 0);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  [...shapes, current].filter(Boolean).forEach(drawShape);
};

/* ------------------------------ text ------------------------------ */
const openText = (x, y) => {
  textAt = { x, y };
  textInput.value = '';
  Object.assign(textInput.style, { color, fontSize: `${FONTS[level]}px` });
  place(textInput, { x: rect.x + x, y: rect.y + y });
  textInput.classList.remove('d-none');
  requestAnimationFrame(() => textInput.focus());
};

const commitText = () => {
  if (!textAt) return;
  const text = textInput.value.trim();
  if (text) shapes.push({ type: 'text', text, color, font: FONTS[level], x1: textAt.x, y1: textAt.y, x2: textAt.x, y2: textAt.y });
  textAt = null;
  textInput.classList.add('d-none');
  render();
};

textInput.addEventListener('keydown', (e) => {
  e.stopPropagation();
  if (e.key === 'Enter') commitText();
  if (e.key === 'Escape') {
    textAt = null;
    textInput.classList.add('d-none');
  }
});
textInput.addEventListener('blur', commitText);

/* ------------------------------ drawing ------------------------------ */
canvas.addEventListener('pointerdown', (e) => {
  if (textAt) return;
  const x = e.offsetX;
  const y = e.offsetY;

  if (tool === 'text') {
    e.preventDefault();
    openText(x, y);
    return;
  }

  current = { type: tool, color, width: STROKES[level], x1: x, y1: y, x2: x, y2: y, points: [[x, y]] };
  canvas.setPointerCapture(e.pointerId);
});

canvas.addEventListener('pointermove', (e) => {
  if (!current) return;
  current.x2 = e.offsetX;
  current.y2 = e.offsetY;
  if (current.type === 'pen') current.points.push([e.offsetX, e.offsetY]);
  render();
});

canvas.addEventListener('pointerup', () => {
  if (!current) return;
  const moved = Math.abs(current.x2 - current.x1) + Math.abs(current.y2 - current.y1) > 3;
  if (moved) shapes.push(current);
  current = null;
  render();
});

/* ------------------------------ toolbar ------------------------------ */
const activate = (attr, value) => {
  toolbar.querySelectorAll(`[${attr}]`).forEach((btn) => {
    const on = btn.getAttribute(attr) === String(value);
    btn.classList.toggle('region__btn--active', on);
    btn.setAttribute('aria-pressed', on);
  });
};

const setTool = (next) => {
  tool = next;
  activate('data-tool', next);
  canvas.dataset.tool = next;
};

const undo = () => {
  shapes.pop();
  render();
};

const finish = () => {
  commitText();
  api.regionDone({ rect, image: canvas.toDataURL('image/png') });
};

toolbar.addEventListener('mousedown', (e) => e.stopPropagation());
toolbar.addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  if (btn.dataset.tool) setTool(btn.dataset.tool);
  if (btn.dataset.color) {
    color = btn.dataset.color;
    activate('data-color', color);
  }
  if (btn.dataset.size) {
    level = Number(btn.dataset.size);
    activate('data-size', level);
  }
});

$('undo').addEventListener('click', undo);
$('cancel').addEventListener('click', () => api.regionDone(null));
$('done').addEventListener('click', finish);

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') api.regionDone(null);
  if (!editing) return;
  if (e.key === 'Enter' || (e.ctrlKey && e.key.toLowerCase() === 'c')) finish();
  if (e.ctrlKey && e.key.toLowerCase() === 'z') undo();
  if (!e.ctrlKey && TOOL_KEYS[e.key.toLowerCase()]) setTool(TOOL_KEYS[e.key.toLowerCase()]);
});

api.onRegionInit(({ background }) => {
  if (!background) return;
  bg.src = background;
  bg.classList.remove('d-none');
  $('hint').textContent = 'Kéo chuột để chọn vùng chụp · Esc để huỷ';
});

setTool('rect');
