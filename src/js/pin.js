/* ------------------------------ state ------------------------------ */
const $ = (id) => document.getElementById(id);
const img = $('img');
const ruler = $('ruler');
const ctx = ruler.getContext('2d');
const measure = $('measure');

const COLOR = '#ef4444';
let moving = null;
let line = null;

const px = (n) => Math.round(n * devicePixelRatio);

/* ------------------------------ ruler ------------------------------ */
const drawRuler = () => {
  ruler.width = px(innerWidth);
  ruler.height = px(innerHeight);
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  if (!line) return;

  const { x1, y1, x2, y2 } = line;
  const angle = Math.atan2(y2 - y1, x2 - x1) + Math.PI / 2;
  const tick = (x, y) => {
    ctx.moveTo(x - Math.cos(angle) * 6, y - Math.sin(angle) * 6);
    ctx.lineTo(x + Math.cos(angle) * 6, y + Math.sin(angle) * 6);
  };

  ctx.strokeStyle = COLOR;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  tick(x1, y1);
  tick(x2, y2);
  ctx.stroke();

  const dx = px(Math.abs(x2 - x1));
  const dy = px(Math.abs(y2 - y1));
  measure.textContent = dx && dy ? `${Math.round(Math.hypot(dx, dy))} px  (${dx} × ${dy})` : `${dx || dy} px`;
  measure.classList.remove('d-none');
  Object.assign(measure.style, { left: `${Math.min((x1 + x2) / 2 + 8, innerWidth - measure.offsetWidth - 4)}px`, top: `${(y1 + y2) / 2 - 28 < 4 ? (y1 + y2) / 2 + 10 : (y1 + y2) / 2 - 28}px` });
};

/* ------------------------------ events ------------------------------ */
document.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || e.target.closest('#close')) return;
  document.body.setPointerCapture(e.pointerId);

  if (e.ctrlKey) {
    line = { x1: e.clientX, y1: e.clientY, x2: e.clientX, y2: e.clientY };
    drawRuler();
    return;
  }

  line = null;
  measure.classList.add('d-none');
  drawRuler();
  moving = { x: e.screenX - window.screenX, y: e.screenY - window.screenY };
});

document.addEventListener('pointermove', (e) => {
  if (moving) {
    api.pinMove({ x: e.screenX - moving.x, y: e.screenY - moving.y });
    return;
  }
  if (!line || !document.body.hasPointerCapture(e.pointerId)) return;

  line.x2 = e.clientX;
  line.y2 = e.clientY;
  if (e.shiftKey) {
    if (Math.abs(line.x2 - line.x1) > Math.abs(line.y2 - line.y1)) line.y2 = line.y1;
    else line.x2 = line.x1;
  }
  drawRuler();
});

document.addEventListener('pointerup', () => {
  moving = null;
});

const setMeasuring = (e) => document.body.classList.toggle('pin--measuring', e.ctrlKey);
document.addEventListener('keydown', (e) => {
  setMeasuring(e);
  if (e.key === 'Escape') api.pinClose();
});
document.addEventListener('keyup', setMeasuring);
document.addEventListener('dblclick', () => api.pinClose());
$('close').addEventListener('click', () => api.pinClose());

api.onPinInit((image) => {
  img.src = image;
  img.decode().then(() => {
    $('size').textContent = `${img.naturalWidth} × ${img.naturalHeight} px`;
  });
  drawRuler();
});
