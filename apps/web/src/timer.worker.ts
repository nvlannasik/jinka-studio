addEventListener('message', ({ data: [id, ms] }: MessageEvent<[number, number]>) =>
  setTimeout(() => postMessage(id), ms),
);
