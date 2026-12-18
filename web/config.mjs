// Fictional timing and wall-meter illustrations. Each time is one complete job, in seconds.
export const limits = {bytes: 2 * 1024 * 1024, rows: 500, runs: 20000, label: 2048};
export const examples = [
  {
    id: 'render', label: 'Render a frame', job: 'Studio scene · frame 42',
    a: {settings: 'CPU · 8 threads · 1080p', times: [11.9, 12.2, 11.9], watts: 80},
    b: {settings: 'CPU · 8 threads · 1080p', times: [8.1, 8, 7.9], watts: 150}
  },
  {
    id: 'encode', label: 'Encode a clip', job: '30-second clip · H.264',
    a: {settings: 'CPU · 4 threads · medium', times: [21, 19, 20], watts: 90},
    b: {settings: 'CPU · 4 threads · medium', times: [14.5, 15.2, 15.3], watts: 100}
  },
  {
    id: 'threads', label: 'Thread mismatch', job: 'Studio scene · frame 42',
    a: {settings: 'CPU · 8 threads · 1080p', times: [11.9, 12.2, 11.9], watts: 80},
    b: {settings: 'CPU · 16 threads · 1080p', times: [6.5, 6.7, 6.3], watts: 170}
  }
];
