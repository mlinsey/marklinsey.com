// Pixel-art paintings, one per project: 96x72 canvases used as signs and plaques.
window.Paintings = (() => {
  'use strict';
  const { canvasOf, rect, disc } = window.Play.kit;
  const bands = (g, colors) => colors.forEach((color, i) => rect(g, color, 0, Math.floor((i * 72) / colors.length), 96, Math.ceil(72 / colors.length)));
  const rows = (g, color, x, y, w, count, gap = 3) => {
    for (let i = 0; i < count; i++) rect(g, color, x, y + i * gap, w - ((i * 5) % 7), 1);
  };
  const line = (g, color, x0, y0, x1, y1, w = 1) => {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let i = 0; i <= steps; i++) rect(g, color, x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, w, w);
  };
  const ART = {
    beanmap(g) {
      bands(g, ['#7eb7a3', '#689e86', '#945938']);
      disc(g, '#52382c', 46, 58, 31, .21);
      for (let i = 0; i < 11; i++) rect(g, '#b13927', 68 + i, 12 + i, 21 - 2*i, 2);
      disc(g, '#b13927', 78, 12, 10); disc(g, '#fff0cd', 78, 12, 5);
      disc(g, '#fff0cd', 67, 37, 11); disc(g, '#689e86', 67, 37, 6);
      disc(g, '#ffe6b6', 44, 32, 22); rect(g, '#ffe6b6', 22, 26, 44, 10);
      disc(g, '#fff7da', 44, 26, 22, .42); disc(g, '#794327', 44, 26, 18, .36);
      for (const x of [34, 43, 52]) {
        line(g, '#fff2cd', x, 15, x + 3, 10, 2); line(g, '#fff2cd', x + 3, 10, x, 5, 2);
      }
    },
    tsukiland(g) {
      bands(g, ['#377eaf', '#92cee4', '#7fa247']);
      disc(g, '#ffde80', 74, 16, 10);
      for (const x of [30, 66]) {
        disc(g, '#514949', x, 24, 9, 1.7); disc(g, '#c68879', x, 24, 5, 1.8);
      }
      disc(g, '#756565', 48, 41, 26, .85);
      for (const x of [35, 61]) {
        disc(g, '#201c1c', x, 39, 5); disc(g, '#fff2cd', x - 1, 37, 2);
        disc(g, '#443936', x < 48 ? 42 : 54, 50, 9);
      }
      disc(g, '#171821', 48, 46, 6, .6);
    },
    blog(g) {
      bands(g, ['#f7dfae', '#f3d49a', '#eec98a']);
      rect(g, '#8fd0f5', 62, 6, 26, 22); rect(g, '#fff6dc', 62, 16, 26, 2); rect(g, '#fff6dc', 74, 6, 2, 22);
      rect(g, '#8a5a3a', 0, 52, 96, 20); rect(g, '#a36d45', 0, 52, 96, 3);
      rect(g, '#5a3a2a', 17, 32, 52, 24); rect(g, '#fffaf0', 19, 30, 24, 24); rect(g, '#f4ecd8', 43, 30, 24, 24);
      rows(g, '#9a8f86', 22, 34, 18, 6); rows(g, '#9a8f86', 46, 34, 18, 4);
      disc(g, '#513834', 53, 47, 4, .7);
      for (const [x,y] of [[48,44],[51,42],[55,42],[58,44]]) disc(g, '#513834', x, y, 1);
      line(g, '#3b6fd6', 60, 46, 80, 22, 2); rect(g, '#e2433f', 78, 18, 5, 7);
      disc(g, '#2a2440', 82, 54, 5); rect(g, '#2a2440', 79, 46, 6, 4);
    },
    'lantern-reader'(g) {
      bands(g, ['#1d2350', '#252b62', '#2e3676', '#3a418c']);
      disc(g, '#4a4a92', 48, 36, 26); disc(g, '#7a6a96', 48, 36, 18); disc(g, '#c9a27a', 48, 36, 12);
      rect(g, '#2a1e1e', 39, 20, 18, 4); rect(g, '#2a1e1e', 45, 14, 6, 7); rect(g, '#ffd66e', 41, 24, 14, 20);
      rect(g, '#fff3b8', 45, 28, 6, 12); rect(g, '#2a1e1e', 39, 44, 18, 4); rect(g, '#2a1e1e', 47, 24, 2, 20);
      rows(g, '#e9e2f5', 6, 12, 22, 5, 4); rows(g, '#e9e2f5', 70, 44, 20, 5, 4);
      rect(g, '#ffd66e', 6, 8, 12, 2); rect(g, '#ffd66e', 70, 40, 12, 2);
    },
    'lantern-podcasts'(g) {
      bands(g, ['#3b1f5e', '#4c2572', '#5f2c88', '#7b3aa0']);
      for (const r of [30, 23]) { disc(g, '#9a5cc0', 48, 30, r); disc(g, r === 30 ? '#5f2c88' : '#4c2572', 48, 30, r - 2); }
      rect(g, '#3b1f5e', 0, 44, 96, 28);
      disc(g, '#f0ecf8', 48, 28, 10, 1.4); rect(g, '#b9b0cc', 39, 22, 18, 1); rect(g, '#b9b0cc', 39, 27, 18, 1); rect(g, '#b9b0cc', 39, 32, 18, 1);
      rect(g, '#ffd15c', 34, 30, 2, 12); rect(g, '#ffd15c', 60, 30, 2, 12); rect(g, '#ffd15c', 34, 42, 28, 2);
      rect(g, '#ffd15c', 47, 44, 2, 12); rect(g, '#ffd15c', 38, 56, 20, 3);
    },
    mockfinch(g) {
      bands(g, ['#25454a', '#2e585b', '#41716c', '#c88b52']);
      for (const r of [24, 17]) { disc(g, '#e6b86a', 31, 30, r); disc(g, '#2e585b', 31, 30, r - 2); }
      rect(g, '#25454a', 0, 48, 96, 24);
      // Studio condenser mic on the left.
      disc(g, '#fff3d2', 31, 27, 8, 1.35);
      for (const y of [22, 26, 30]) rect(g, '#6a7c80', 24, y, 14, 1);
      rect(g, '#e6b86a', 20, 27, 2, 11); rect(g, '#e6b86a', 40, 27, 2, 11);
      rect(g, '#e6b86a', 20, 38, 22, 2); rect(g, '#e6b86a', 30, 40, 2, 15);
      rect(g, '#e6b86a', 22, 55, 18, 3);
      // Songbird finch perched to the right of the mic.
      rect(g, '#80543e', 52, 52, 34, 4);
      disc(g, '#d07443', 66, 40, 12, .9);
      disc(g, '#fff2d0', 61, 41, 7, .9);
      disc(g, '#39576d', 71, 30, 8);
      disc(g, '#39576d', 75, 42, 7, .7);
      disc(g, '#fff8e2', 68, 28, 2);
      line(g, '#ffd068', 63, 29, 55, 31, 3);
      line(g, '#39576d', 77, 45, 89, 50, 4);
      // Scored panel debrief badge.
      rect(g, '#fff3d2', 64, 8, 24, 14);
      line(g, '#248056', 69, 15, 73, 19, 2); line(g, '#248056', 73, 19, 82, 11, 2);
    },
    likeso(g) {
      bands(g, ['#1b3b44', '#264e5a', '#356a78']);
      // Split live-preview frame: dark before on left, warm prototype on right.
      rect(g, '#162c34', 10, 10, 76, 52);
      rect(g, '#2b5968', 13, 13, 35, 46);
      rect(g, '#fff2d0', 48, 13, 35, 46);
      rect(g, '#7cc6cc', 17, 18, 24, 6);
      rect(g, '#4c8696', 53, 18, 24, 6);
      rect(g, '#52939e', 17, 29, 22, 18);
      rect(g, '#d07443', 53, 29, 24, 18);
      // Golden before/after comparison slider bar down the seam.
      rect(g, '#ffd068', 47, 11, 2, 50);
      disc(g, '#ffd068', 48, 36, 5); disc(g, '#1b3b44', 48, 36, 2);
      // Brass loupe circling a detail + star badge.
      line(g, '#e6b86a', 73, 47, 86, 60, 4);
      disc(g, '#162c34', 65, 39, 13);
      disc(g, '#ffd068', 65, 39, 11);
      disc(g, '#bfeef2', 65, 39, 8);
      disc(g, '#c84a3c', 65, 39, 4);
      for (let i = 0; i < 4; i++) rect(g, '#ffd068', 54 + i * 6, 52, 4, 4);
    },
    ownthread(g) {
      bands(g, ['#ffd9de', '#ffc8d0', '#f9b3c0']);
      line(g, '#5a3a2a', 48, 10, 34, 22); line(g, '#5a3a2a', 48, 10, 62, 22); rect(g, '#5a3a2a', 47, 6, 2, 5);
      rect(g, '#3b6fd6', 34, 22, 28, 34); rect(g, '#3b6fd6', 24, 22, 10, 12); rect(g, '#3b6fd6', 62, 22, 10, 12);
      disc(g, '#ffc8d0', 48, 21, 6); rect(g, '#2f58b0', 34, 50, 28, 6);
      for (let i = 0; i < 9; i++) rect(g, '#e2433f', 12 + i * 3, 60 + Math.round(3 * Math.sin(i)), 2, 1);
      line(g, '#fffaf0', 70, 44, 86, 60, 2); rect(g, '#e2433f', 70, 44, 1, 1);
      rect(g, '#f0ac43', 49, 30, 10, 10); rect(g, '#ffdd97', 48, 29, 12, 2);
      for (let i = 0; i < 3; i++) rect(g, '#fffaf0', 50 + i * 3, 38, 2, 1);
    },
    ebb(g) {
      bands(g, ['#ffbd7b', '#ffdeb0', '#8fcecd', '#0e8fa3', '#146579']);
      disc(g, '#fff3c6', 71, 18, 11);
      for (const [x,y] of [[7,45],[21,33],[35,41],[49,26],[63,30],[77,19],[90,28]]) {
        line(g, '#fff5db', x, y+4, x, 60);
        disc(g, '#194859', x, y, 5);
        disc(g, y < 42-x*.22 ? '#e8603c' : '#1e9e62', x, y, 3);
      }
      line(g, '#153d4a', 0, 46, 95, 21, 5);
      line(g, '#9fffe3', 0, 47, 95, 22, 2);
    },
    launchmas(g) {
      bands(g, ['#153d38', '#235348', '#246852', '#fff0cd']);
      for (let i=0; i<18; i++) rect(g, '#ffe7a7', (17*i)%94, (13*i)%52, 2, 2);
      for (const [x,y,col] of [[8,33,'#d58237'],[53,28,'#419489'],[29,19,'#bb3933']]) {
        rect(g, col, x, y+12, 36, 29);
        rect(g, '#692a2b', x, y+15, 36, 2);
        rect(g, col, x-2, y+7, 40, 8);
        rect(g, '#ffce69', x+15, y+7, 6, 34);
        for (const s of [-1,1]) {
          disc(g, '#ffce69', x+18+s*6, y+4, 6);
          disc(g, '#8f4737', x+18+s*6, y+4, 3);
        }
      }
    },
    github(g) {
      bands(g, ['#161b2e', '#1b2238', '#202944', '#252e52']);
      rect(g, '#7ee787', 29, 8, 2, 56); line(g, '#79c0ff', 30, 22, 58, 34, 2); rect(g, '#79c0ff', 58, 34, 2, 12); line(g, '#79c0ff', 58, 46, 30, 56, 2);
      line(g, '#ff9bce', 58, 34, 76, 26, 2);
      for (const [x, y, c] of [[30, 12, '#7ee787'], [30, 22, '#7ee787'], [30, 40, '#7ee787'], [30, 56, '#7ee787'], [59, 34, '#79c0ff'], [59, 46, '#79c0ff'], [76, 26, '#ff9bce']]) { disc(g, c, x, y, 4); disc(g, '#161b2e', x, y, 2); }
      rows(g, '#4a567a', 66, 44, 22, 5, 4);
    },
    crossboard(g) {
      bands(g, ['#5a3a2a', '#6a4632']);
      for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) rect(g, (x + y) % 2 ? '#6fae5a' : '#f6ecd0', 21 + x * 6, 9 + y * 6, 6, 6);
      const knight = (x, y, c, d) => { rect(g, c, x, y + 4, 5, 2); rect(g, c, x + 1, y, 3, 4); rect(g, c, x + (d > 0 ? 3 : -1), y + 1, 2, 2); };
      knight(27, 51, '#2a2440', 1); knight(39, 51, '#2a2440', 1); knight(57, 45, '#2a2440', -1);
      for (const [x, y] of [[33, 9], [51, 9], [63, 15], [45, 21]]) { rect(g, '#e2433f', 22 + x - 21, y + 1, 4, 4); rect(g, '#fffaf0', 23 + x - 21, y + 2, 2, 2); }
      for (const [x, y] of [[36, 36], [48, 30]]) { disc(g, '#c83422', x, y, 2.5); disc(g, '#ffd15c', x, y, 1.2); }
    },
    commander(g) {
      bands(g, ['#85c4e3', '#bae1e2', '#91ac66']);
      rect(g, '#324351', 46, 10, 4, 12); disc(g, '#eb694c', 48, 10, 5);
      rect(g, '#344c5a', 23, 29, 50, 13); rect(g, '#f1b848', 28, 18, 40, 30);
      rect(g, '#253446', 32, 24, 32, 17);
      for (const x of [40, 56]) {
        disc(g, '#78ffe0', x, 32, 4); rect(g, '#334656', x - 6, 49, 12, 12);
      }
      for (const side of [-1, 1]) for (let i = 0; i < 3; i++)
        rect(g, '#285466', 47 + side * (30 + i * 5), 28 - i * 3, 3, 12 + i * 6);
      rect(g, '#e18c3f', 33, 44, 30, 11); rect(g, '#fff1b1', 42, 46, 12, 4);
    },
    crash(g) {
      bands(g, ['#8fd0f5', '#aadcf6', '#c9e9f7', '#e8f4e0']);
      rect(g, '#6fbf4a', 0, 58, 96, 14); rect(g, '#d9534a', 28, 32, 40, 28);
      for (let i = 0; i < 12; i++) rect(g, '#7a3a3a', 26 + i * 2, 32 - i, 44 - i * 4, 1);
      rect(g, '#fff6dc', 44, 10, 8, 12); rect(g, '#7a3a3a', 42, 8, 12, 3); disc(g, '#ffd15c', 48, 16, 2);
      rect(g, '#5a3a2a', 44, 46, 8, 14); rect(g, '#bfe6ff', 32, 40, 8, 8); rect(g, '#bfe6ff', 56, 40, 8, 8);
      rect(g, '#2a2440', 72, 22, 16, 3); rect(g, '#2a2440', 76, 25, 8, 4); rect(g, '#ffd15c', 86, 24, 1, 8);
    },
    bench(g) {
      bands(g, ['#204449', '#2c595b', '#33746d']);
      for (const x of [10, 51]) {
        rect(g, '#1b373d', x + 3, 13, 35, 51);
        rect(g, '#fff1ce', x, 10, 35, 51);
        rect(g, '#d9a258', x + 10, 7, 15, 6);
        rows(g, '#59706b', x + 5, 18, 25, 4, 4);
      }
      line(g, '#248056', 16, 44, 23, 51, 4); line(g, '#248056', 23, 51, 35, 36, 4);
      for (const y of [36, 51]) line(g, '#c33e38', 59, y, 74, 87 - y, 4);
    },
    orbit(g) {
      bands(g, ['#141433', '#1a1a42', '#202052', '#262660']);
      for (let i = 0; i < 26; i++) rect(g, i % 4 ? '#8f8fd0' : '#ffffff', (i * 37) % 96, (i * 23) % 72, 1, 1);
      for (let a = 0; a < 80; a++) { const t = (a / 80) * Math.PI * 2; if (Math.sin(t) < -0.15) rect(g, '#ffe9a8', 48 + 32 * Math.cos(t), 36 + 10 * Math.sin(t), 2, 1); }
      disc(g, '#ff9f5a', 48, 36, 14); disc(g, '#ffbf7a', 44, 31, 7); rect(g, '#e0763a', 38, 40, 20, 2);
      for (let a = 0; a < 80; a++) { const t = (a / 80) * Math.PI * 2; if (Math.sin(t) >= -0.15) rect(g, '#ffe9a8', 48 + 32 * Math.cos(t), 36 + 10 * Math.sin(t), 2, 1); }
      disc(g, '#79c0ff', 77, 41, 4); disc(g, '#ff9bce', 20, 33, 3);
    },
    menubar(g) {
      bands(g, ['#5a7de0', '#6d88e6', '#8a94ea', '#a7a0f0']);
      rect(g, '#f4f4fa', 0, 0, 96, 9); rect(g, '#2a2440', 4, 3, 4, 4);
      for (let i = 0; i < 5; i++) rect(g, i === 2 ? '#e2433f' : '#4a4a66', 60 + i * 7, 3, 4, 4);
      rect(g, '#2a2440', 51, 12, 36, 40); rect(g, '#ffffff', 50, 10, 36, 40);
      rect(g, '#ffd15c', 54, 14, 28, 9); rect(g, '#2a2440', 57, 17, 3, 3); rect(g, '#2a2440', 62, 17, 3, 3); rect(g, '#2a2440', 70, 17, 3, 3); rect(g, '#2a2440', 75, 17, 3, 3);
      rows(g, '#b8b8cc', 54, 28, 26, 6, 4); disc(g, '#ffe9a8', 20, 50, 9); rect(g, '#c8d0ff', 6, 26, 24, 2);
    },
    lens(g) {
      bands(g, ['#18313e', '#214651', '#235a5a']);
      for (const y of [6, 27, 48]) {
        rect(g, '#557579', 7, y, 24, 16);
        rows(g, '#78908a', 35, y + 3, 53, 3, 4);
      }
      line(g, '#14242d', 59, 43, 80, 61, 10);
      line(g, '#e0a549', 59, 43, 80, 61, 6);
      disc(g, '#122733', 46, 31, 26);
      disc(g, '#ffc664', 46, 31, 23);
      disc(g, '#fff2cc', 46, 31, 19);
      rect(g, '#d63832', 31, 21, 30, 20);
      for (let i = 0; i < 11; i++) rect(g, '#fffefa', 42 + i, 24 + i * .6, 1, 14 - i * 1.2);
    },
    tunnel(g) {
      ['#1a1030', '#2c1850', '#472470', '#6a3590', '#9a55b0', '#d98ac0', '#ffd27a'].forEach((c, i) => rect(g, c, i * 7, i * 5, 96 - i * 14, 72 - i * 10));
      rect(g, '#fff6dc', 44, 32, 8, 8); line(g, '#1a1030', 0, 71, 42, 40); line(g, '#1a1030', 95, 71, 53, 40);
      rect(g, '#e2433f', 43, 30, 10, 2);
    },
    lanternos(g) {
      bands(g, ['#f5bf79', '#fed997', '#578e80']);
      disc(g, '#fff5c3', 67, 35, 15);
      rect(g, '#244055', 18, 5, 37, 60);
      rect(g, '#394b69', 21, 10, 31, 48);
      disc(g, '#ffecb5', 36, 28, 11); disc(g, '#394b69', 41, 24, 10);
      rect(g, '#abcaca', 31, 60, 11, 2);
      rect(g, '#b66d49', 46, 45, 38, 22);
      rect(g, '#fff0ca', 44, 42, 38, 22);
      for (const x of [44, 80]) line(g, '#ad7655', x, 42, 62, 55, 2);
      disc(g, '#cc5041', 63, 55, 4);
    },
    crabs(g) {
      bands(g, ['#1d2350', '#252b62', '#2e3676', '#3a418c']);
      disc(g, '#fff3c8', 76, 16, 9); disc(g, '#252b62', 80, 13, 8);
      for (let i = 0; i < 14; i++) rect(g, '#cfd6ff', (i * 29) % 96, (i * 17) % 40, 1, 1);
      rect(g, '#5a3a2a', 6, 54, 84, 5); rect(g, '#6fae5a', 4, 50, 10, 5); rect(g, '#6fae5a', 80, 56, 12, 5);
      for (const [x, c, d] of [[36, '#b97a4a', '#8a5a3a'], [60, '#9a8fb0', '#6f6488']]) {
        disc(g, c, x, 40, 11, 1.25); rect(g, c, x - 10, 26, 4, 5); rect(g, c, x + 6, 26, 4, 5); disc(g, d, x, 46, 6, 1.1);
        disc(g, '#fffaf0', x - 5, 36, 5); disc(g, '#fffaf0', x + 5, 36, 5); disc(g, '#2a2440', x - 5, 36, 2); disc(g, '#2a2440', x + 5, 36, 2);
        rect(g, '#ffd15c', x - 1, 39, 3, 4); rect(g, '#ffd15c', x - 6, 53, 4, 2); rect(g, '#ffd15c', x + 3, 53, 4, 2);
      }
    },
    wrecks(g) {
      bands(g, ['#f1c5a0', '#e6ae94', '#d4958c', '#b97a80']);
      disc(g, '#fff0c0', 72, 30, 11); rect(g, '#8f6a6a', 0, 56, 96, 16); rect(g, '#a57d76', 0, 56, 96, 2);
      for (const [x, h] of [[14, 38], [30, 22], [48, 30], [66, 12]]) { rect(g, '#f2eadc', x, 58 - h, 10, h); rect(g, '#d4c8b4', x + 7, 58 - h, 3, h); rect(g, '#f2eadc', x - 2, 58 - h - 3, 14, 3); rect(g, '#d4c8b4', x + 3, 58 - h + 2, 1, h - 2); }
      rect(g, '#f2eadc', 74, 60, 16, 6); rect(g, '#d4c8b4', 78, 66, 8, 4); rect(g, '#6fae5a', 12, 54, 8, 3); rect(g, '#6fae5a', 46, 26, 6, 2);
    },
    fossils(g) {
      bands(g, ['#d6e8c8', '#c6dcb6', '#b6d0a4']);
      rect(g, '#7fae6a', 0, 54, 96, 18); rect(g, '#9ac67e', 0, 54, 96, 2);
      for (const [x, w, h] of [[14, 14, 34], [38, 18, 44], [66, 13, 28]]) { disc(g, '#9a9aa8', x + w / 2, 56 - h + w / 2, w / 2); rect(g, '#9a9aa8', x, 56 - h + w / 2, w, h - w / 2); rect(g, '#7c7c8c', x + w - 4, 56 - h + w / 2, 4, h - w / 2); rect(g, '#6fae5a', x + 1, 56 - h + 2, w - 5, 2); }
      rect(g, '#5c5c6c', 44, 26, 2, 16); rect(g, '#5c5c6c', 49, 26, 2, 8); line(g, '#5c5c6c', 50, 34, 45, 38, 2); disc(g, '#5c5c6c', 45, 25, 2); disc(g, '#5c5c6c', 50, 25, 2);
    },
  };
  function painting(mark) {
    const [c, g] = canvasOf(96, 72);
    (ART[mark.id] || ((ctx) => bands(ctx, ['#888', '#aaa'])))(g);
    if (mark.status === 'lab') {
      // Still on the easel: one corner is bare canvas with the pencil lines showing.
      for (let y = 0; y < 30; y++) rect(g, '#f8f0dc', 96 - y, 42 + y, y, 1);
      for (let i = 0; i < 4; i++) line(g, '#b9ae98', 72 + i * 6, 71, 95, 48 + i * 6);
    } else if (mark.status === 'wreck') {
      const img = g.getImageData(0, 0, 96, 72);
      for (let i = 0; i < img.data.length; i += 4) {
        const grey = (img.data[i] + img.data[i + 1] + img.data[i + 2]) / 3;
        for (let k = 0; k < 3; k++) img.data[i + k] = Math.round(img.data[i + k] * 0.45 + grey * 0.5 + 12);
      }
      g.putImageData(img, 0, 0);
    }
    return c;
  }
  return { painting, bands, rows, line };
})();
