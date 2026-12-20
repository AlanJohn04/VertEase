const fs = require('fs');
const path = require('path');

/**
 * Generates synthetic Y4M (YUV4MPEG2) video fixtures for Chromium fake webcam testing.
 * Y4M is an uncompressed ASCII-header format supported natively by Chromium --use-file-for-fake-video-capture.
 */
function createSyntheticY4m(outputPath, width = 640, height = 480, fps = 30, frameCount = 60) {
  const header = `YUV4MPEG2 W${width} H${height} F${fps}:1 Ip A1:1 C420\n`;
  const frameHeader = Buffer.from('FRAME\n');

  const ySize = width * height;
  const uvSize = (width / 2) * (height / 2);
  const frameSize = ySize + 2 * uvSize;

  const yPlane = Buffer.alloc(ySize);
  const uPlane = Buffer.alloc(uvSize);
  const vPlane = Buffer.alloc(uvSize);

  const fd = fs.openSync(outputPath, 'w');
  fs.writeSync(fd, Buffer.from(header));

  for (let f = 0; f < frameCount; f++) {
    // Generate simple face-like luminance pattern
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const dx = x - width / 2;
        const dy = y - height / 2;
        const dist = Math.sqrt(dx * dx + dy * dy);
        // Circular bright region (face target) moving back and forth
        const shiftX = Math.sin((f / frameCount) * Math.PI * 4) * 20;
        const shiftedDist = Math.sqrt((dx - shiftX) * (dx - shiftX) + dy * dy);

        const lum = shiftedDist < 120 ? 180 : 40;
        yPlane[y * width + x] = lum;
      }
    }

    uPlane.fill(128); // Neutral chroma
    vPlane.fill(128);

    fs.writeSync(fd, frameHeader);
    fs.writeSync(fd, yPlane);
    fs.writeSync(fd, uPlane);
    fs.writeSync(fd, vPlane);
  }

  fs.closeSync(fd);
  console.log(`✓ Generated synthetic Y4M fixture: ${outputPath} (${frameCount} frames)`);
}

const fixturesDir = path.resolve(__dirname, '../tests/e2e/fixtures');
if (!fs.existsSync(fixturesDir)) {
  fs.mkdirSync(fixturesDir, { recursive: true });
}

createSyntheticY4m(path.join(fixturesDir, 'normal_impulse.y4m'), 640, 480, 30, 90);
createSyntheticY4m(path.join(fixturesDir, 'saccade_impulse.y4m'), 640, 480, 30, 90);

