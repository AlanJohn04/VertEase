import { test, expect, chromium } from '@playwright/test';
import path from 'path';
import fs from 'fs';
import http from 'http';

const normalFixture = path.resolve(__dirname, 'fixtures/normal_impulse.y4m');
const saccadeFixture = path.resolve(__dirname, 'fixtures/saccade_impulse.y4m');

function createTestHarnessServer(fixtureName: string) {
  const html = `
    <!DOCTYPE html>
    <html>
      <head><title>HIT Fake Camera Stream Test Harness</title></head>
      <body style="background: #111; color: #fff; font-family: sans-serif;">
        <h2>Head Impulse Test (HIT) Fake Camera Feed: ${fixtureName}</h2>
        <video id="webcam" autoplay playsinline muted width="640" height="480" style="border: 2px solid #2D9F88;"></video>
        <div id="stats" style="margin-top: 10px; font-family: monospace;"></div>
        <script>
          window.streamStats = { frameCount: 0, achievedFps: 0, mediaTime: 0, width: 0, height: 0, hasRvf: false, error: null };

          async function init() {
            try {
              if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                throw new Error('navigator.mediaDevices.getUserMedia is not available');
              }
              const stream = await navigator.mediaDevices.getUserMedia({
                video: { width: 640, height: 480 }
              });
              const video = document.getElementById('webcam');
              video.srcObject = stream;
              await video.play();

              window.streamStats.width = video.videoWidth || 640;
              window.streamStats.height = video.videoHeight || 480;
              window.streamStats.hasRvf = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;

              let start = performance.now();
              function onFrame(now, metadata) {
                window.streamStats.frameCount++;
                window.streamStats.mediaTime = metadata ? metadata.mediaTime : video.currentTime;
                const elapsedSec = (now - start) / 1000;
                if (elapsedSec > 0) {
                  window.streamStats.achievedFps = window.streamStats.frameCount / elapsedSec;
                }
                document.getElementById('stats').innerText = 
                  'Frames: ' + window.streamStats.frameCount + 
                  ' | FPS: ' + window.streamStats.achievedFps.toFixed(1) + 
                  ' | Res: ' + video.videoWidth + 'x' + video.videoHeight;

                if ('requestVideoFrameCallback' in video) {
                  video.requestVideoFrameCallback(onFrame);
                } else {
                  requestAnimationFrame(() => onFrame(performance.now(), null));
                }
              }

              if ('requestVideoFrameCallback' in video) {
                video.requestVideoFrameCallback(onFrame);
              } else {
                requestAnimationFrame(() => onFrame(performance.now(), null));
              }
            } catch (err) {
              console.error(err);
              document.getElementById('stats').innerText = 'Camera Error: ' + err.message;
              window.streamStats.error = err.message;
            }
          }
          window.addEventListener('load', init);
        </script>
      </body>
    </html>
  `;

  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(html);
  });

  return server;
}

test.describe('VertEase Head Impulse & Subtype Classification E2E Suite', () => {
  test('Camera Stream Acquisition with --use-file-for-fake-video-capture (normal impulse fixture)', async () => {
    expect(fs.existsSync(normalFixture)).toBe(true);

    const server = createTestHarnessServer('Normal Impulse');
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const port = (server.address() as any).port;
    const url = `http://127.0.0.1:${port}`;

    try {
      const browser = await chromium.launch({
        headless: true,
        args: [
          '--use-fake-ui-for-media-stream',
          '--use-fake-device-for-media-stream',
          `--use-file-for-fake-video-capture=${normalFixture}`,
          '--allow-file-access',
        ],
      });

      const context = await browser.newContext({
        permissions: ['camera'],
      });

      const page = await context.newPage();

      page.on('console', (msg) => {
        if (msg.type() === 'error') {
          console.error(`[Browser Error]:`, msg.text());
        }
      });

      await page.goto(url);

      // Wait for frames to stream from the fake video capture file
      await page.waitForFunction(
        () => (window as any).streamStats?.frameCount >= 10 || (window as any).streamStats?.error !== null,
        { timeout: 15000 }
      );

      const stats = await page.evaluate(() => (window as any).streamStats);
      console.log('✓ Normal fixture camera stats:', stats);

      expect(stats.error).toBeNull();
      expect(stats.frameCount).toBeGreaterThanOrEqual(10);
      expect(stats.hasRvf).toBe(true);

      await browser.close();
    } finally {
      server.close();
    }
  });

  test('Dynamic Fixture Switch: Saccade Impulse Fixture Simulation', async () => {
    expect(fs.existsSync(saccadeFixture)).toBe(true);

    const server = createTestHarnessServer('Saccade Impulse');
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const port = (server.address() as any).port;
    const url = `http://127.0.0.1:${port}`;

    try {
      const browser = await chromium.launch({
        headless: true,
        args: [
          '--use-fake-ui-for-media-stream',
          '--use-fake-device-for-media-stream',
          `--use-file-for-fake-video-capture=${saccadeFixture}`,
          '--allow-file-access',
        ],
      });

      const context = await browser.newContext({
        permissions: ['camera'],
      });

      const page = await context.newPage();

      await page.goto(url);

      await page.waitForFunction(
        () => (window as any).streamStats?.frameCount >= 10 || (window as any).streamStats?.error !== null,
        { timeout: 15000 }
      );

      const stats = await page.evaluate(() => (window as any).streamStats);
      console.log('✓ Saccade fixture camera stats:', stats);

      expect(stats.error).toBeNull();
      expect(stats.frameCount).toBeGreaterThanOrEqual(10);

      await browser.close();
    } finally {
      server.close();
    }
  });
});
