/* ------------------------------ state ------------------------------ */
const $ = (id) => document.getElementById(id);
const box = $('box');
const size = $('size');
const bg = $('bg');
const canvas = $('canvas');
const ctx = canvas.getContext('2d');
const toolbar = $('toolbar');
const textInput = $('textInput');
const shade = $('shade');
const shadeCtx = shade.getContext('2d');

const MIN_SIZE = 10;
const STROKES = { 1: 2, 2: 4, 3: 7 };
const FONTS = { 1: 16, 2: 22, 3: 30 };
const TOOL_KEYS = { v: 'move', r: 'rect', e: 'ellipse', l: 'line', a: 'arrow', p: 'pen', t: 'text', m: 'mosaic' };

let start = null;
let rect = null;
let editing = false;
let tool = 'move';
let color = '#ef4444';
let level = 2;
let scale = 1;
let mosaic = null;
let shapes = [];
let current = null;
let textAt = null;
let resizing = null;
let moving = null;
let src = null;
let hasBackground = false;
let pinMode = false;
let frame = 0;

const SHADE = 'rgba(0, 0, 0, .35)';

const schedule = (fn) => {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(fn);
};

const drawShade = () => {
  shadeCtx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  shadeCtx.clearRect(0, 0, innerWidth, innerHeight);
  if (editing) return;
  shadeCtx.fillStyle = SHADE;
  shadeCtx.fillRect(0, 0, innerWidth, innerHeight);
  if (rect) shadeCtx.clearRect(rect.x, rect.y, rect.width, rect.height);
};

const layer = (width, height) => Object.assign(document.createElement('canvas'), { width, height });

const place = (el, { x, y, width, height }) =>
  Object.assign(el.style, { left: `${x}px`, top: `${y}px`, ...(width !== undefined && { width: `${width}px`, height: `${height}px` }) });

const showSize = () => {
  size.textContent = `${Math.round(rect.width * devicePixelRatio)} × ${Math.round(rect.height * devicePixelRatio)}`;
};

/* ------------------------------ selection ------------------------------ */
const drawSelection = (e) => {
  rect = {
    x: Math.min(start.x, e.clientX),
    y: Math.min(start.y, e.clientY),
    width: Math.abs(e.clientX - start.x),
    height: Math.abs(e.clientY - start.y),
  };
  schedule(() => {
    place(box, rect);
    showSize();
    drawShade();
  });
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
    rect = null;
    box.classList.add('d-none');
    document.body.classList.remove('region--selecting');
    schedule(drawShade);
    return;
  }

  if (hasBackground && pinMode) pinSelection();
  else if (hasBackground) startEditing();
  else api.regionDone({ rect });
});

/* ------------------------------ pin ------------------------------ */
const pinSelection = () => {
  const ratio = bg.width / innerWidth;
  const crop = layer(Math.round(rect.width * ratio), Math.round(rect.height * ratio));
  crop.getContext('2d').drawImage(bg, rect.x * ratio, rect.y * ratio, crop.width, crop.height, 0, 0, crop.width, crop.height);
  api.regionDone({ rect, image: crop.toDataURL('image/png') });
};

/* ------------------------------ editor ------------------------------ */
const startEditing = () => {
  editing = true;
  src = { ...rect };
  document.body.classList.add('region--editing');
  scale = bg.width / innerWidth;

  const block = Math.max(6, Math.round(10 * scale));
  const small = layer(Math.ceil(bg.width / block), Math.ceil(bg.height / block));
  small.getContext('2d').drawImage(bg, 0, 0, small.width, small.height);
  mosaic = layer(bg.width, bg.height);
  const mctx = mosaic.getContext('2d');
  mctx.imageSmoothingEnabled = false;
  mctx.drawImage(small, 0, 0, mosaic.width, mosaic.height);

  canvas.classList.remove('d-none');
  toolbar.classList.remove('d-none');
  toolbar.classList.add('d-flex');
  layout();
};

const offset = () => ({ x: rect.x - src.x, y: rect.y - src.y });

const layout = () => {
  src = { ...src, width: rect.width, height: rect.height };
  drawShade();
  place(box, rect);
  place(canvas, rect);
  canvas.width = Math.round(rect.width * scale);
  canvas.height = Math.round(rect.height * scale);
  showSize();
  placeToolbar();
  render();
};

const placeToolbar = () => {
  const { offsetWidth: tw, offsetHeight: th } = toolbar;
  let top = rect.y + rect.height + 12;
  if (top + th > innerHeight - 8) top = rect.y - th - 12;
  if (top < 8) top = rect.y + rect.height - th - 12;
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

  if (s.type === 'line') {
    ctx.beginPath();
    ctx.moveTo(s.x1, s.y1);
    ctx.lineTo(s.x2, s.y2);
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
    ctx.drawImage(mosaic, -src.x * scale, -src.y * scale);
  }

  ctx.restore();
};

const render = () => {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(bg, src.x * scale, src.y * scale, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale, -src.x * scale, -src.y * scale);
  [...shapes, current].filter(Boolean).forEach(drawShape);
};

/* ------------------------------ resize selection ------------------------------ */
box.addEventListener('pointerdown', (e) => {
  const dir = e.target.dataset.handle;
  if (!dir) return;
  e.stopPropagation();
  commitText();
  resizing = { dir, from: { ...rect }, off: offset(), x: e.clientX, y: e.clientY };
  e.target.setPointerCapture(e.pointerId);
});

box.addEventListener('pointermove', (e) => {
  if (!resizing) return;
  const { dir, from, off } = resizing;
  const dx = e.clientX - resizing.x;
  const dy = e.clientY - resizing.y;
  let left = from.x;
  let top = from.y;
  let right = from.x + from.width;
  let bottom = from.y + from.height;

  if (dir.includes('w')) left = Math.min(Math.max(0, off.x, left + dx), right - MIN_SIZE);
  if (dir.includes('e')) right = Math.max(Math.min(innerWidth, innerWidth + off.x, right + dx), left + MIN_SIZE);
  if (dir.includes('n')) top = Math.min(Math.max(0, off.y, top + dy), bottom - MIN_SIZE);
  if (dir.includes('s')) bottom = Math.max(Math.min(innerHeight, innerHeight + off.y, bottom + dy), top + MIN_SIZE);

  rect = { x: left, y: top, width: right - left, height: bottom - top };
  src = { x: left - off.x, y: top - off.y };
  schedule(layout);
});

box.addEventListener('pointerup', () => {
  resizing = null;
});

/* ------------------------------ text ------------------------------ */
const openText = (x, y) => {
  textAt = { x, y };
  textInput.value = '';
  Object.assign(textInput.style, { color, fontSize: `${FONTS[level]}px` });
  place(textInput, { x: x + offset().x, y: y + offset().y });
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

  if (tool === 'move') {
    moving = { x: e.clientX - rect.x, y: e.clientY - rect.y };
    toolbar.classList.add('invisible');
    canvas.setPointerCapture(e.pointerId);
    return;
  }

  const x = e.clientX - offset().x;
  const y = e.clientY - offset().y;

  if (tool === 'text') {
    e.preventDefault();
    openText(x, y);
    return;
  }

  current = { type: tool, color, width: STROKES[level], x1: x, y1: y, x2: x, y2: y, points: [[x, y]] };
  canvas.setPointerCapture(e.pointerId);
});

canvas.addEventListener('pointermove', (e) => {
  if (moving) {
    rect = {
      ...rect,
      x: Math.min(Math.max(0, e.clientX - moving.x), innerWidth - rect.width),
      y: Math.min(Math.max(0, e.clientY - moving.y), innerHeight - rect.height),
    };
    schedule(layout);
    return;
  }

  if (!current) return;
  const { x, y } = offset();
  current.x2 = e.clientX - x;
  current.y2 = e.clientY - y;
  if (current.type === 'pen') current.points.push([current.x2, current.y2]);
  schedule(render);
});

canvas.addEventListener('pointerup', () => {
  if (moving) {
    moving = null;
    placeToolbar();
    toolbar.classList.remove('invisible');
  }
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

api.onRegionInit(({ background, border, mode }) => {
  pinMode = mode === 'pin';
  document.body.classList.toggle('region--no-border', border === false);
  shade.width = Math.round(innerWidth * devicePixelRatio);
  shade.height = Math.round(innerHeight * devicePixelRatio);
  drawShade();

  if (background) {
    const { width, height, bitmap } = background;
    const pixels = new Uint8ClampedArray(bitmap.buffer, bitmap.byteOffset, bitmap.byteLength);
    for (let i = 0; i < pixels.length; i += 4) [pixels[i], pixels[i + 2]] = [pixels[i + 2], pixels[i]];
    Object.assign(bg, { width, height });
    bg.getContext('2d').putImageData(new ImageData(pixels, width, height), 0, 0);
    bg.classList.remove('d-none');
    hasBackground = true;
    $('hint').textContent = 'Kéo chuột để chọn vùng chụp · Esc để huỷ';
  }

  requestAnimationFrame(() => api.regionReady());
});

setTool('move');
