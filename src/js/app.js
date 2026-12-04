import { createRecorder } from './recorder.js';

/* ------------------------------ state ------------------------------ */
const rec = { status: 'idle', recorder: null, crop: null, elapsed: 0, resumedAt: 0, countdown: 0 };
let settings = {};
let selectedSource = '';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const even = (n) => Math.max(2, Math.floor(n / 2) * 2);

/* ------------------------------ ui helpers ------------------------------ */
const toast = (text, type = 'success') => {
  $('#toast').attr('class', `toast align-items-center border-0 text-bg-${type}`);
  $('#toastText').text(text);
  bootstrap.Toast.getOrCreateInstance('#toast').show();
};

const formatSize = (bytes) => (bytes > 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`);
const formatTime = (ms) => new Date(ms).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
const fileUrl = (file) => encodeURI(`file:///${file.replace(/\\/g, '/').replace(/^\/+/, '')}`);

const TYPE_ICONS = { mp4: 'bi-camera-video', mp3: 'bi-music-note-beamed' };

/* ------------------------------ history ------------------------------ */
const renderHistory = async () => {
  const items = await api.listHistory();
  $('#historyEmpty').toggleClass('d-none', items.length > 0);
  $('#history')
    .empty()
    .append(
      items.map((item) => {
        const $thumb =
          item.type === 'png'
            ? $('<img class="app__thumb rounded" alt="" loading="lazy">').attr('src', fileUrl(item.file))
            : $('<span class="app__thumb rounded d-flex align-items-center justify-content-center bg-success-subtle text-success fs-5">').append(
                $('<i aria-hidden="true">').addClass(`bi ${TYPE_ICONS[item.type]}`),
              );

        const $open = $('<button type="button" class="btn text-start p-0 border-0 flex-grow-1 overflow-hidden d-flex align-items-center gap-2">')
          .attr({ 'data-open': item.file, title: 'Mở file' })
          .append(
            $thumb,
            $('<span class="overflow-hidden">').append(
              $('<span class="d-block small fw-semibold text-truncate">').text(item.name),
              $('<span class="d-block small text-body-secondary">').text(`${formatSize(item.size)} · ${formatTime(item.mtime)}`),
            ),
          );

        const $actions = $('<div class="btn-group btn-group-sm flex-shrink-0">').append(
          $('<button type="button" class="btn btn-outline-secondary border-0">')
            .attr({ 'data-reveal': item.file, 'aria-label': 'Mở thư mục chứa file', title: 'Mở thư mục' })
            .append('<i class="bi bi-folder2" aria-hidden="true"></i>'),
          $('<button type="button" class="btn btn-outline-danger border-0">')
            .attr({ 'data-trash': item.file, 'aria-label': 'Xoá file', title: 'Xoá' })
            .append('<i class="bi bi-trash" aria-hidden="true"></i>'),
        );

        return $('<div class="list-group-item d-flex align-items-center gap-2">').append($open, $actions);
      }),
    );
};

/* ------------------------------ sources ------------------------------ */
const renderSources = async () => {
  const sources = await api.listSources();
  if (!sources.some((s) => s.id === selectedSource)) selectedSource = sources[0]?.id || '';

  $('#sources')
    .empty()
    .append(
      sources.map((source) =>
        $('<div class="col">').append(
          $('<button type="button" class="btn p-1 w-100 border app__source">')
            .toggleClass('app__source--active border-success', source.id === selectedSource)
            .attr({ 'data-source': source.id, title: source.name, 'aria-pressed': source.id === selectedSource })
            .append(
              $('<img class="w-100 rounded app__source-img" alt="">').attr('src', source.thumbnail),
              $('<span class="d-block small text-truncate mt-1">').text(source.name),
            ),
        ),
      ),
    );
};

const renderDisplays = async () => {
  const displays = await api.listDisplays();
  $('#displaySelect')
    .empty()
    .append(displays.map((d) => new Option(d.label, d.id, d.primary, d.primary)))
    .toggleClass('d-none', displays.length < 2 || $('[name="mode"]:checked').val() !== 'screen');
};

const renderMics = async () => {
  const mics = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
  $('#micSelect')
    .empty()
    .append(mics.map((m, i) => new Option(m.label || `Micro ${i + 1}`, m.deviceId)))
    .val(settings.micId)
    .toggleClass('d-none', !settings.mic);
};

const updateMode = () => {
  const mode = $('[name="mode"]:checked').val();
  $('#windowPicker').toggleClass('d-none', mode !== 'window');
  renderDisplays();
  if (mode === 'window') renderSources();
};

/* ------------------------------ recording ------------------------------ */
const setState = (status, extra = {}) => {
  rec.status = status;
  Object.assign(rec, extra);
  api.setRecordState({ status, elapsed: rec.elapsed, resumedAt: rec.resumedAt, countdown: rec.countdown });
};

const cropFor = (prep, videoSize) => {
  const scale = videoSize.width / prep.size.width;
  const x = even(prep.rect.x * scale);
  const y = even(prep.rect.y * scale);
  return {
    x,
    y,
    width: Math.min(even(prep.rect.width * scale), even(videoSize.width - x)),
    height: Math.min(even(prep.rect.height * scale), even(videoSize.height - y)),
  };
};

const startRecording = async () => {
  if (rec.status !== 'idle') return;
  rec.status = 'preparing';

  try {
    const prep = await api.prepareRecord({
      mode: $('[name="mode"]:checked').val(),
      sourceId: selectedSource,
      displayId: Number($('#displaySelect').val()),
    });

    if (!prep) {
      rec.status = 'idle';
      api.recordCancelled();
      return;
    }

    rec.recorder = await createRecorder({ ...prep, fps: settings.fps, systemAudio: settings.systemAudio, mic: settings.mic, micId: settings.micId });
    rec.crop = prep.rect ? cropFor(prep, rec.recorder.videoSize) : null;
    rec.recorder.onEnded(stopRecording);
  } catch (e) {
    rec.status = 'idle';
    api.recordCancelled();
    toast(`Không quay được: ${e.message}`, 'danger');
    return;
  }

  if (settings.countdown) {
    for (let n = 3; n > 0; n -= 1) {
      setState('countdown', { countdown: n });
      await wait(1000);
      if (rec.status !== 'countdown') return;
    }
  }

  rec.recorder.start();
  setState('recording', { elapsed: 0, resumedAt: Date.now(), countdown: 0 });
};

const togglePause = () => {
  if (rec.status === 'recording') {
    rec.recorder.pause();
    setState('paused', { elapsed: rec.elapsed + Date.now() - rec.resumedAt });
  } else if (rec.status === 'paused') {
    rec.recorder.resume();
    setState('recording', { resumedAt: Date.now() });
  }
};

const cancelRecording = () => {
  if (!['countdown', 'recording', 'paused'].includes(rec.status)) return;
  rec.recorder.cancel();
  setState('idle');
  api.recordCancelled();
  toast('Đã huỷ bản quay.', 'secondary');
};

const stopRecording = async () => {
  if (rec.status === 'countdown') {
    cancelRecording();
    return;
  }
  if (!['recording', 'paused'].includes(rec.status)) return;

  setState('idle');
  $('#processing').removeClass('d-none');

  try {
    const buffer = await rec.recorder.stop();
    const files = await api.saveRecord({ buffer, crop: rec.crop, hasAudio: rec.recorder.hasAudio });
    toast(`Đã lưu ${files.length > 1 ? 'MP4 + MP3' : 'video MP4'}.`);
  } catch (e) {
    toast(`Xuất video lỗi: ${e.message}`, 'danger');
  }

  $('#processing').addClass('d-none');
  renderHistory();
};

const COMMANDS = {
  toggle: () => (rec.status === 'idle' ? startRecording() : stopRecording()),
  stop: stopRecording,
  pause: togglePause,
  cancel: cancelRecording,
  sync: () => setState(rec.status),
};

/* ------------------------------ settings ------------------------------ */
const darkQuery = matchMedia('(prefers-color-scheme: dark)');

const applyTheme = () => {
  const dark = settings.theme === 'dark' || (settings.theme === 'system' && darkQuery.matches);
  document.documentElement.dataset.bsTheme = dark ? 'dark' : 'light';
};

const applySettings = () => {
  applyTheme();
  $('#systemAudio').prop('checked', settings.systemAudio);
  $('#mic').prop('checked', settings.mic);
  $('#outputDir').val(settings.outputDir);
  $('[data-setting]').each((_, el) => {
    if (el.type === 'checkbox') el.checked = Boolean(settings[el.dataset.setting]);
    else $(el).val(String(settings[el.dataset.setting]));
  });
};

const updateSettings = async (patch) => {
  settings = await api.setSettings(patch);
};

/* ------------------------------ events ------------------------------ */
$('[name="mode"]').on('change', updateMode);
$('#refreshSources').on('click', renderSources);
$('#sources').on('click', '[data-source]', (e) => {
  selectedSource = e.currentTarget.dataset.source;
  $('#sources [data-source]').removeClass('app__source--active border-success').attr('aria-pressed', false);
  $(e.currentTarget).addClass('app__source--active border-success').attr('aria-pressed', true);
});

$('#systemAudio').on('change', (e) => updateSettings({ systemAudio: e.target.checked }));
$('#mic').on('change', async (e) => {
  await updateSettings({ mic: e.target.checked });
  renderMics();
});
$('#micSelect').on('change', (e) => updateSettings({ micId: e.target.value }));

$('#recordBtn').on('click', startRecording);
$('[data-shot]').on('click', async (e) => {
  const file = await api.takeShot(e.currentTarget.dataset.shot);
  if (file) toast('Đã chụp và copy ảnh vào clipboard.');
});

$('#history')
  .on('click', '[data-open]', (e) => api.openFile(e.currentTarget.dataset.open))
  .on('click', '[data-reveal]', (e) => api.revealFile(e.currentTarget.dataset.reveal))
  .on('click', '[data-trash]', async (e) => {
    await api.trashFile(e.currentTarget.dataset.trash);
    renderHistory();
  });

$('#refreshHistory').on('click', renderHistory);
$('#openFolder').on('click', () => api.openFolder());

$('#chooseFolder').on('click', async () => {
  settings = await api.chooseFolder();
  applySettings();
  renderHistory();
});

$('[data-setting]').on('change', (e) => {
  const el = e.currentTarget;
  const value = el.type === 'checkbox' ? el.checked : el.dataset.number !== undefined ? Number(el.value) : el.value;
  updateSettings({ [el.dataset.setting]: value }).then(applyTheme);
});

darkQuery.addEventListener('change', applyTheme);

api.onCommand((command) => COMMANDS[command]?.());
api.onHistoryChanged(renderHistory);

/* ------------------------------ init ------------------------------ */
(async () => {
  settings = await api.getSettings();
  applySettings();
  updateMode();
  renderMics();
  renderHistory();
})();
