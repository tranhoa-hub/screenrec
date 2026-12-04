/* ------------------------------ state ------------------------------ */
let state = { status: 'idle', elapsed: 0, resumedAt: 0, countdown: 0 };

const $ = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(2, '0');

const render = () => {
  const paused = state.status === 'paused';
  const ms = state.elapsed + (state.status === 'recording' ? Date.now() - state.resumedAt : 0);
  const seconds = Math.floor(ms / 1000);

  $('time').textContent =
    state.status === 'countdown' ? `Bắt đầu sau ${state.countdown}...` : `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}${paused ? ' · Tạm dừng' : ''}`;
  document.body.dataset.status = state.status;
  $('pause').querySelector('i').className = paused ? 'bi bi-play-fill' : 'bi bi-pause-fill';
  $('pause').setAttribute('aria-label', paused ? 'Tiếp tục' : 'Tạm dừng');
  $('pause').title = paused ? 'Tiếp tục' : 'Tạm dừng';
  $('pause').disabled = state.status === 'countdown';

  requestAnimationFrame(render);
};

/* ------------------------------ events ------------------------------ */
$('pause').addEventListener('click', () => api.barCommand('pause'));
$('stop').addEventListener('click', () => api.barCommand('stop'));
$('cancel').addEventListener('click', () => api.barCommand('cancel'));

api.onBarState((next) => {
  state = next;
});
api.barReady();
render();
