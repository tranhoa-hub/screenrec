/* ------------------------------ state ------------------------------ */
const box = document.getElementById('box');
const size = document.getElementById('size');
let start = null;
let rect = null;

const MIN_SIZE = 10;

/* ------------------------------ drawing ------------------------------ */
const draw = (e) => {
  rect = {
    x: Math.min(start.x, e.clientX),
    y: Math.min(start.y, e.clientY),
    width: Math.abs(e.clientX - start.x),
    height: Math.abs(e.clientY - start.y),
  };
  Object.assign(box.style, { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.width}px`, height: `${rect.height}px` });
  size.textContent = `${Math.round(rect.width * devicePixelRatio)} × ${Math.round(rect.height * devicePixelRatio)}`;
};

/* ------------------------------ events ------------------------------ */
document.addEventListener('mousedown', (e) => {
  start = { x: e.clientX, y: e.clientY };
  box.classList.remove('d-none');
  document.body.classList.add('region--selecting');
  draw(e);
});

document.addEventListener('mousemove', (e) => start && draw(e));

document.addEventListener('mouseup', () => {
  if (!start) return;
  start = null;
  api.regionDone(rect.width >= MIN_SIZE && rect.height >= MIN_SIZE ? rect : null);
});

document.addEventListener('keydown', (e) => e.key === 'Escape' && api.regionDone(null));

api.onRegionInit(({ background }) => {
  if (!background) return;
  const bg = document.getElementById('bg');
  bg.src = background;
  bg.classList.remove('d-none');
});
