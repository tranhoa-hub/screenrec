/* ------------------------------ recorder ------------------------------ */
const MIME_TYPES = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];

export const createRecorder = async ({ sourceId, maxSize, fps, systemAudio, mic, micId }) => {
  const desktop = { chromeMediaSource: 'desktop' };
  const screenStream = await navigator.mediaDevices.getUserMedia({
    audio: systemAudio ? { mandatory: desktop } : false,
    video: {
      mandatory: { ...desktop, chromeMediaSourceId: sourceId, maxWidth: maxSize.width, maxHeight: maxSize.height, maxFrameRate: fps },
    },
  });

  const micStream = mic
    ? await navigator.mediaDevices.getUserMedia({ audio: micId && micId !== 'default' ? { deviceId: { exact: micId } } : true })
    : null;

  const audioTracks = [...screenStream.getAudioTracks(), ...(micStream?.getAudioTracks() || [])];
  const tracks = [...screenStream.getVideoTracks()];
  const audioCtx = audioTracks.length ? new AudioContext() : null;

  if (audioCtx) {
    const mixer = audioCtx.createMediaStreamDestination();
    audioTracks.forEach((track) => audioCtx.createMediaStreamSource(new MediaStream([track])).connect(mixer));
    tracks.push(...mixer.stream.getAudioTracks());
  }

  const mimeType = MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
  const recorder = new MediaRecorder(new MediaStream(tracks), { mimeType, videoBitsPerSecond: 8_000_000 });
  const chunks = [];
  const stopped = new Promise((resolve) => {
    recorder.onstop = resolve;
  });
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);

  const release = () => {
    [screenStream, micStream].forEach((stream) => stream?.getTracks().forEach((track) => track.stop()));
    audioCtx?.close();
  };

  return {
    videoSize: screenStream.getVideoTracks()[0].getSettings(),
    hasAudio: audioTracks.length > 0,
    start: () => recorder.start(1000),
    pause: () => recorder.pause(),
    resume: () => recorder.resume(),
    stop: async () => {
      recorder.stop();
      await stopped;
      release();
      return new Blob(chunks, { type: mimeType }).arrayBuffer();
    },
    cancel: () => {
      if (recorder.state !== 'inactive') recorder.stop();
      release();
    },
    onEnded: (callback) => screenStream.getVideoTracks()[0].addEventListener('ended', callback),
  };
};
