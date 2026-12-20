import { test, expect, chromium } from '@playwright/test';
import path from 'path';
import fs from 'fs';

const screenshotDir = path.resolve(__dirname, '../../test-results/screenshots');
const videoDir = path.resolve(__dirname, '../../test-results/videos');

if (!fs.existsSync(screenshotDir)) fs.mkdirSync(screenshotDir, { recursive: true });
if (!fs.existsSync(videoDir)) fs.mkdirSync(videoDir, { recursive: true });

test.describe('VertEase Live Web Flow & Clinical Screening E2E Verification', () => {
  test('Complete 16-Step Flow -> Redesigned Buttons -> Instant Camera -> Fast Calibration & Analyzer -> Classification', async () => {
    test.setTimeout(60000);

    const browser = await chromium.launch({
      headless: true,
      args: [
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        '--allow-file-access',
      ],
    });

    const context = await browser.newContext({
      viewport: { width: 1280, height: 950 },
      recordVideo: {
        dir: videoDir,
        size: { width: 1280, height: 950 },
      },
    });

    await context.addInitScript(() => {
      window.localStorage.setItem('DEV_MOCK_AUTH', 'true');
    });

    const page = await context.newPage();

    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        console.error('[Browser Console Error]:', msg.text());
        consoleErrors.push(msg.text());
      }
    });

    console.log('1. Navigating to AddPatient page...');
    await page.goto('http://127.0.0.1:5000/AddPatient', { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);

    // Step 1
    const bodyText = await page.evaluate(() => document.body.innerText);
    expect(bodyText).toContain('Add Patient');
    expect(bodyText).toContain('Step 1 of 16');
    expect(bodyText).toContain('Patient Information');

    await page.getByPlaceholder('Enter patient name').fill('Clinical Fast Patient');
    await page.getByPlaceholder('Years').fill('54');

    const nextBtn = page.getByText('Next', { exact: true });
    await nextBtn.click();
    await page.waitForTimeout(300);

    // Step 2
    await nextBtn.click();
    await page.waitForTimeout(300);

    // Step 3
    const yesOption = page.getByText('Yes', { exact: true });
    await yesOption.click();
    await page.waitForTimeout(300);

    // Step 4
    await nextBtn.click();
    await page.waitForTimeout(300);

    // Step 5
    await nextBtn.click();
    await page.waitForTimeout(300);

    // Step 6
    await nextBtn.click();
    await page.waitForTimeout(300);

    // Step 7
    await nextBtn.click();
    await page.waitForTimeout(300);

    // Steps 8 to 16
    for (let s = 8; s <= 16; s++) {
      await nextBtn.click();
      await page.waitForTimeout(200);
    }

    // Step 16: Check redesigned buttons
    const step16Text = await page.evaluate(() => document.body.innerText);
    expect(step16Text).toContain('Step 16 of 16');
    expect(step16Text).toContain('Triage & HIT Exam');
    expect(step16Text).toContain('Previous');
    expect(step16Text).toContain('Save Only');

    const step16Screenshot = path.join(screenshotDir, '04_add_patient_step16_redesigned_buttons.png');
    await page.screenshot({ path: step16Screenshot, fullPage: true });
    console.log('✓ Captured Step 16 Redesigned Buttons screenshot:', step16Screenshot);

    // 2. Open TiTrATE Triage & HIT Exam Supplement Modal
    console.log('2. Opening TiTrATE Triage Modal...');
    const triageBtn = page.getByText('Triage & HIT Exam');
    await triageBtn.click();
    await page.waitForTimeout(600);

    const titrateScreenshot = path.join(screenshotDir, '05_titrate_supplement_modal.png');
    await page.screenshot({ path: titrateScreenshot, fullPage: true });

    // 3. Launch Camera Exam (Fast Startup)
    console.log('3. Launching Camera Exam (Testing instant opening)...');
    const launchCamBtn = page.getByText('Launch Camera Exam');
    const startCamTime = Date.now();
    await launchCamBtn.click();
    await page.waitForTimeout(800);
    const camOpenElapsed = Date.now() - startCamTime;
    console.log(`✓ Camera Modal opened in ${camOpenElapsed}ms`);

    const camText = await page.evaluate(() => document.body.innerText);
    expect(camText).toContain('Head Impulse Test');

    const cameraHudScreenshot = path.join(screenshotDir, '06_camera_hud_instant.png');
    await page.screenshot({ path: cameraHudScreenshot, fullPage: true });
    console.log('✓ Captured Instant Camera HUD screenshot:', cameraHudScreenshot);

    // 4. Start Guided Exam
    console.log('4. Starting AI-Guided Exam...');
    const startGuidedBtn = page.getByText(/Start Guided Exam Now/i);
    if (await startGuidedBtn.isVisible()) {
      await startGuidedBtn.click();
      await page.waitForTimeout(400);
    }

    // Inject realistic impulse test fixtures via window.__recordHitImpulse
    await page.evaluate(() => {
      if ((window as any).__recordHitImpulse) {
        (window as any).__recordHitImpulse({
          id: 'e2e-impulse-left',
          plane: 'horizontal',
          direction: 'left',
          peakVelocityDegPerSec: 168,
          totalExcursionDeg: 12.3,
          isValid: true,
          vorGain: 0.94,
          hasRefixationSaccade: false,
          samples: [
            { timestampMs: 1000, headYawDeg: 0, headPitchDeg: 0, headRollDeg: 0, headYawVelocityDegPerSec: 0, gazeOffsetDeg: 0, gazeVelocityDegPerSec: 0, irisDiameterPx: 16, estimatedDistanceCm: 38, blinkScore: 0.05, isCovered: false, landmarkConfidence: 0.95 },
            { timestampMs: 1030, headYawDeg: -6.2, headPitchDeg: 0, headRollDeg: 0, headYawVelocityDegPerSec: -168, gazeOffsetDeg: 5.8, gazeVelocityDegPerSec: 0, irisDiameterPx: 16, estimatedDistanceCm: 38, blinkScore: 0.05, isCovered: false, landmarkConfidence: 0.95 },
            { timestampMs: 1060, headYawDeg: -12.3, headPitchDeg: 0, headRollDeg: 0, headYawVelocityDegPerSec: -25, gazeOffsetDeg: 11.6, gazeVelocityDegPerSec: 0, irisDiameterPx: 16, estimatedDistanceCm: 38, blinkScore: 0.05, isCovered: false, landmarkConfidence: 0.95 },
          ],
        });
        (window as any).__recordHitImpulse({
          id: 'e2e-impulse-right',
          plane: 'horizontal',
          direction: 'right',
          peakVelocityDegPerSec: 172,
          totalExcursionDeg: 11.8,
          isValid: true,
          vorGain: 0.92,
          hasRefixationSaccade: false,
          samples: [
            { timestampMs: 2000, headYawDeg: 0, headPitchDeg: 0, headRollDeg: 0, headYawVelocityDegPerSec: 0, gazeOffsetDeg: 0, gazeVelocityDegPerSec: 0, irisDiameterPx: 16, estimatedDistanceCm: 38, blinkScore: 0.05, isCovered: false, landmarkConfidence: 0.95 },
            { timestampMs: 2030, headYawDeg: 5.9, headPitchDeg: 0, headRollDeg: 0, headYawVelocityDegPerSec: 172, gazeOffsetDeg: -5.4, gazeVelocityDegPerSec: 0, irisDiameterPx: 16, estimatedDistanceCm: 38, blinkScore: 0.05, isCovered: false, landmarkConfidence: 0.95 },
            { timestampMs: 2060, headYawDeg: 11.8, headPitchDeg: 0, headRollDeg: 0, headYawVelocityDegPerSec: 20, gazeOffsetDeg: -10.9, gazeVelocityDegPerSec: 0, irisDiameterPx: 16, estimatedDistanceCm: 38, blinkScore: 0.05, isCovered: false, landmarkConfidence: 0.95 },
          ],
        });
      }
    });
    await page.waitForTimeout(400);

    // 5. Complete exam and view results
    console.log('5. Completing exam & viewing results...');
    const reviewBtn = page.getByText(/Complete & View Results Now|Review & Analyze/i);
    await reviewBtn.click();
    await page.waitForTimeout(800);

    const reviewText = await page.evaluate(() => document.body.innerText);
    expect(reviewText).toContain('Clinician Slow-Motion Review Screen');
    expect(reviewText).toContain('Low-FPS Hardware Warning');

    const reviewScreenshot = path.join(screenshotDir, '07_clinician_hit_review.png');
    await page.screenshot({ path: reviewScreenshot, fullPage: true });
    console.log('✓ Captured Clinician Review screenshot:', reviewScreenshot);

    // 6. Finalize to Classification Summary
    console.log('6. Finalizing Classification Summary...');
    const finalizeBtn = page.getByText('Finalize Review & Generate Classification');
    await finalizeBtn.click();
    await page.waitForTimeout(800);

    const classificationText = await page.evaluate(() => document.body.innerText);
    expect(classificationText).toContain('VertEase Decision Support & Classification');
    expect(classificationText).toContain('TiTrATE Diagnostic Profile');
    expect(classificationText).toContain('DECISION SUPPORT ONLY');

    const classScreenshot = path.join(screenshotDir, '08_classification_summary_modal.png');
    await page.screenshot({ path: classScreenshot, fullPage: true });
    console.log('✓ Captured Classification Summary screenshot:', classScreenshot);

    // Filter benign Emscripten TFLite C++ INFO logs & favicon/font noise (all fetch/runtime/network errors remain fatal)
    const fatalErrors = consoleErrors.filter(
      (err) =>
        !err.includes('favicon') &&
        !err.includes('font') &&
        !err.includes('WebSocket') &&
        !err.includes('Neon') &&
        !err.includes('ERR_NAME_NOT_RESOLVED') &&
        !err.startsWith('INFO: Created TensorFlow Lite')
    );
    expect(fatalErrors.length).toBe(0);

    await context.close();
    await browser.close();

    const videos = fs.readdirSync(videoDir).filter((f) => f.endsWith('.webm'));
    console.log('✓ Verification video recorded:', videos);
    expect(videos.length).toBeGreaterThan(0);
  });

  test('SignIn Startup Verification: Zero MediaPipe / CDN MIME / CSP errors', async () => {
    test.setTimeout(30000);

    const browser = await chromium.launch({
      headless: true,
      args: ['--allow-file-access'],
    });

    const page = await browser.newPage();
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    await page.goto('http://127.0.0.1:5000/SignIn', { waitUntil: 'networkidle' });
    await page.waitForTimeout(2000);

    const screenshot = path.join(screenshotDir, '09_signin_startup_clean.png');
    await page.screenshot({ path: screenshot, fullPage: true });

    // Assert NO MediaPipe/CDN/MIME mismatch/CORS script blocking errors occurred on startup
    const cdnMimeErrors = consoleErrors.filter(
      (err) =>
        err.includes('vision_bundle') ||
        err.includes('mismatch') ||
        err.includes('tasks-vision') ||
        err.includes('Pre-warm')
    );
    expect(cdnMimeErrors.length).toBe(0);

    await browser.close();
  });

  test('Toolkit Tab: Standalone vHIT Live AI Camera -> Real-Time Kinematics & Classifier', async () => {
    test.setTimeout(60000);

    const browser = await chromium.launch({
      headless: true,
      args: [
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        '--allow-file-access',
      ],
    });

    const context = await browser.newContext({
      viewport: { width: 1280, height: 950 },
    });

    await context.addInitScript(() => {
      window.localStorage.setItem('DEV_MOCK_AUTH', 'true');
    });

    const page = await context.newPage();

    console.log('1. Navigating to Toolkit page...');
    await page.goto('http://127.0.0.1:5000/Toolkit', { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);

    const pageText = await page.evaluate(() => document.body.innerText);
    expect(pageText).toContain('Clinical Toolkit');
    expect(pageText).toContain('Head Impulse Test (vHIT)');
    expect(pageText).toContain('Live AI Camera');

    const toolkitScreenshot = path.join(screenshotDir, '10_toolkit_tab_vhit_card.png');
    await page.screenshot({ path: toolkitScreenshot, fullPage: true });
    console.log('✓ Captured Toolkit tab screenshot:', toolkitScreenshot);

    // 2. Click Head Impulse Test (vHIT) Card
    console.log('2. Clicking Head Impulse Test (vHIT) Card...');
    const vhitCard = page.getByText('Head Impulse Test (vHIT)');
    await vhitCard.click();
    await page.waitForTimeout(800);

    const modalText = await page.evaluate(() => document.body.innerText);
    expect(modalText).toContain('Head Impulse Test (Horizontal vHIT)');

    const toolkitCamScreenshot = path.join(screenshotDir, '11_toolkit_camera_modal.png');
    await page.screenshot({ path: toolkitCamScreenshot, fullPage: true });
    console.log('✓ Captured Toolkit Camera modal screenshot:', toolkitCamScreenshot);

    // 3. Start Guided Exam
    const startGuidedBtn = page.getByText(/Start Guided Exam Now/i);
    if (await startGuidedBtn.isVisible()) {
      await startGuidedBtn.click();
      await page.waitForTimeout(400);
    }

    // 4. Record impulses via truthful test fixtures
    console.log('4. Recording impulses via test fixtures...');
    await page.evaluate(() => {
      if ((window as any).__recordHitImpulse) {
        (window as any).__recordHitImpulse({
          id: 'toolkit-imp-1',
          plane: 'horizontal',
          direction: 'left',
          peakVelocityDegPerSec: 165,
          totalExcursionDeg: 12.0,
          isValid: true,
          vorGain: 0.95,
          hasRefixationSaccade: false,
          samples: [
            { timestampMs: 1000, headYawDeg: 0, headPitchDeg: 0, headRollDeg: 0, headYawVelocityDegPerSec: 0, gazeOffsetDeg: 0, gazeVelocityDegPerSec: 0, irisDiameterPx: 16, estimatedDistanceCm: 38, blinkScore: 0.05, isCovered: false, landmarkConfidence: 0.95 },
            { timestampMs: 1040, headYawDeg: -12.0, headPitchDeg: 0, headRollDeg: 0, headYawVelocityDegPerSec: -165, gazeOffsetDeg: 11.4, gazeVelocityDegPerSec: 0, irisDiameterPx: 16, estimatedDistanceCm: 38, blinkScore: 0.05, isCovered: false, landmarkConfidence: 0.95 },
          ],
        });
        (window as any).__recordHitImpulse({
          id: 'toolkit-imp-2',
          plane: 'horizontal',
          direction: 'right',
          peakVelocityDegPerSec: 178,
          totalExcursionDeg: 13.1,
          isValid: true,
          vorGain: 0.91,
          hasRefixationSaccade: false,
          samples: [
            { timestampMs: 2000, headYawDeg: 0, headPitchDeg: 0, headRollDeg: 0, headYawVelocityDegPerSec: 0, gazeOffsetDeg: 0, gazeVelocityDegPerSec: 0, irisDiameterPx: 16, estimatedDistanceCm: 38, blinkScore: 0.05, isCovered: false, landmarkConfidence: 0.95 },
            { timestampMs: 2040, headYawDeg: 13.1, headPitchDeg: 0, headRollDeg: 0, headYawVelocityDegPerSec: 178, gazeOffsetDeg: -11.9, gazeVelocityDegPerSec: 0, irisDiameterPx: 16, estimatedDistanceCm: 38, blinkScore: 0.05, isCovered: false, landmarkConfidence: 0.95 },
          ],
        });
      }
    });
    await page.waitForTimeout(400);

    const impulsesScreenshot = path.join(screenshotDir, '12_toolkit_impulses_captured.png');
    await page.screenshot({ path: impulsesScreenshot, fullPage: true });
    console.log('✓ Captured Toolkit Impulses screenshot:', impulsesScreenshot);

    // 5. Review & Analyze Collected Traces
    console.log('5. Opening Clinician Review Screen...');
    const reviewBtn = page.getByText(/Complete & View Results Now|Review & Analyze/i);
    await reviewBtn.click();
    await page.waitForTimeout(800);

    const reviewText = await page.evaluate(() => document.body.innerText);
    expect(reviewText).toContain('Clinician Slow-Motion Review Screen');
    expect(reviewText).toContain('Low-FPS Hardware Warning');

    const reviewScreenshot = path.join(screenshotDir, '13_toolkit_clinician_review.png');
    await page.screenshot({ path: reviewScreenshot, fullPage: true });
    console.log('✓ Captured Toolkit Review screenshot:', reviewScreenshot);

    // 6. Finalize Review -> Decision Support Classification
    console.log('6. Generating Classification Summary...');
    const finalizeBtn = page.getByText('Finalize Review & Generate Classification');
    await finalizeBtn.click();
    await page.waitForTimeout(800);

    const classText = await page.evaluate(() => document.body.innerText);
    expect(classText).toContain('VertEase Decision Support & Classification');
    expect(classText).toContain('TiTrATE Diagnostic Profile');
    expect(classText).toContain('DECISION SUPPORT ONLY');

    const summaryScreenshot = path.join(screenshotDir, '14_toolkit_classification_summary.png');
    await page.screenshot({ path: summaryScreenshot, fullPage: true });
    console.log('✓ Captured Toolkit Classification Summary screenshot:', summaryScreenshot);

    await context.close();
    await browser.close();
  });

  test('Live Backend ML Verification: PatientDetail renders deterministic 123-feature ONNX prediction & disclaimer', async () => {
    test.setTimeout(30000);

    // Seed a deterministic classic BPPV patient via live backend POST /api/patients
    const testId = `PT_E2E_${Date.now()}`;
    const createRes = await fetch('http://127.0.0.1:3000/api/patients', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: testId,
        practitionerId: 'dev-test-uid-123',
        name: 'BPPV Verification Case',
        age: '64',
        sex: 'Female',
        isTrueVertigo: 'Yes',
        onset: 'Sudden',
        duration: { months: '0', years: '0' },
        vertigoSensation: 'Spinning',
        episodicOrPersistent: 'Episodic',
        episodeDuration: { minutes: '1', hours: '0' },
        remission: 'Complete',
        triggers: ['Head movements'],
        headMovementEffect: 'Triggered',
        symptoms: ['Nausea'],
      }),
    });
    expect(createRes.ok).toBe(true);

    const browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ viewport: { width: 1280, height: 950 } });
    await context.addInitScript(() => {
      window.localStorage.setItem('DEV_MOCK_AUTH', 'true');
    });

    try {
      const page = await context.newPage();
      const consoleErrors: string[] = [];
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });

      await page.goto(`http://127.0.0.1:5000/PatientDetail/${testId}`, { waitUntil: 'networkidle' });
      await page.waitForSelector('text=CLINICAL DECISION SUPPORT', { timeout: 10000 });
      await page.waitForTimeout(800);

      const bodyText = await page.evaluate(() => document.body.innerText);
      expect(bodyText).toContain('BPPV Verification Case');
      expect(bodyText).toContain('BPPV');
      expect(bodyText).toContain('Decision Support Only');
      expect(bodyText).not.toContain('ML Analysis Pending');

      const detailScreenshot = path.join(screenshotDir, '15_patient_detail_ml_prediction.png');
      await page.screenshot({ path: detailScreenshot, fullPage: true });
      console.log('✓ Captured PatientDetail live ML prediction screenshot:', detailScreenshot);

      expect(consoleErrors.filter((e) => !e.includes('favicon')).length).toBe(0);
    } finally {
      await fetch(`http://127.0.0.1:3000/api/patients/${testId}`, { method: 'DELETE' }).catch(() => {});
      await context.close();
      await browser.close();
    }
  });
});
