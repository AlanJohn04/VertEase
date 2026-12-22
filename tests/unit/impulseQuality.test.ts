import { ImpulseQualityGate } from '../../services/hit/ImpulseQualityGate';
import { SaccadeDetector } from '../../services/hit/SaccadeDetector';
import { KinematicFrame, HitImpulseData } from '../../types/clinicalIntake';

function createMockFrame(overrides: Partial<KinematicFrame>): KinematicFrame {
  return {
    timestampMs: 1000,
    headYawDeg: 0,
    headPitchDeg: 0,
    headRollDeg: 0,
    headYawVelocityDegPerSec: 0,
    gazeOffsetDeg: 0,
    gazeVelocityDegPerSec: 0,
    irisDiameterPx: 25,
    estimatedDistanceCm: 35,
    blinkScore: 0.05,
    isCovered: false,
    landmarkConfidence: 0.95,
    ...overrides,
  };
}

describe('Impulse Quality Gate & Saccade Detection Suite', () => {
  const gate = new ImpulseQualityGate();

  test('Rejects impulse with peak velocity below 150 deg/s', () => {
    const samples = [
      createMockFrame({ timestampMs: 1000, headYawDeg: 0, headYawVelocityDegPerSec: 100 }),
      createMockFrame({ timestampMs: 1050, headYawDeg: 8, headYawVelocityDegPerSec: 120 }),
      createMockFrame({ timestampMs: 1100, headYawDeg: 12, headYawVelocityDegPerSec: 20 }),
    ];

    const result = gate.evaluateImpulse(samples, 'right', 'horizontal', 120);
    expect(result.isValid).toBe(false);
    expect(result.rejectionReason).toContain('Velocity too slow');
  });

  test('Rejects impulse with excursion greater than 20 degrees', () => {
    const samples = [
      createMockFrame({ timestampMs: 1000, headYawDeg: 0, headYawVelocityDegPerSec: 180 }),
      createMockFrame({ timestampMs: 1100, headYawDeg: 25, headYawVelocityDegPerSec: 20 }),
    ];

    const result = gate.evaluateImpulse(samples, 'right', 'horizontal', 200);
    expect(result.isValid).toBe(false);
    expect(result.rejectionReason).toContain('Head turn too large');
  });

  test('Rejects impulse with blink artifact (blink score > 0.5)', () => {
    const samples = [
      createMockFrame({ timestampMs: 1000, headYawDeg: 0, blinkScore: 0.1 }),
      createMockFrame({ timestampMs: 1050, headYawDeg: 10, blinkScore: 0.8 }), // Blink spike!
      createMockFrame({ timestampMs: 1100, headYawDeg: 12, blinkScore: 0.1 }),
    ];

    const result = gate.evaluateImpulse(samples, 'left', 'horizontal', 180);
    expect(result.isValid).toBe(false);
    expect(result.rejectionReason).toContain('Blink artifact');
  });

  test('Accepts valid impulse with Preserved Fixation (Normal VOR, panel b)', () => {
    // 10 degree head turn, 10 degree gaze counter-rotation -> Gain ~ 1.0
    const samples = [
      createMockFrame({ timestampMs: 1000, headYawDeg: 0, gazeOffsetDeg: 0 }),
      createMockFrame({ timestampMs: 1050, headYawDeg: 5, gazeOffsetDeg: 4.8 }),
      createMockFrame({ timestampMs: 1100, headYawDeg: 10, gazeOffsetDeg: 9.8 }),
    ];

    const result = gate.evaluateImpulse(samples, 'left', 'horizontal', 180);
    expect(result.isValid).toBe(true);
    expect(result.vorGain).toBeCloseTo(0.98, 0.1);
    expect(result.hasRefixationSaccade).toBe(false);
  });

  test('Detects Refixation Saccade on Impaired Canal (panel d)', () => {
    // 10 degree head turn, but only 2 degree gaze counter-rotation (eyes drift with head) -> Gain ~ 0.2
    const samples = [
      createMockFrame({ timestampMs: 1000, headYawDeg: 0, gazeOffsetDeg: 0 }),
      createMockFrame({ timestampMs: 1050, headYawDeg: 5, gazeOffsetDeg: 1.0 }),
      createMockFrame({ timestampMs: 1100, headYawDeg: 10, gazeOffsetDeg: 2.0 }),
    ];

    const result = gate.evaluateImpulse(samples, 'right', 'horizontal', 190);
    expect(result.isValid).toBe(true);
    expect(result.vorGain).toBeLessThan(0.72);
    expect(result.hasRefixationSaccade).toBe(true);
  });

  test('SaccadeDetector flags low-FPS hardware guard when FPS < 120 Hz', () => {
    const mockImpulse: HitImpulseData = {
      id: 'imp-1',
      plane: 'horizontal',
      direction: 'left',
      peakVelocityDegPerSec: 180,
      totalExcursionDeg: 10,
      isValid: true,
      vorGain: 0.95,
      hasRefixationSaccade: false,
      samples: [],
    };

    // Case A: 60 FPS (low) -> must flag warning
    const examLowFps = SaccadeDetector.summarizeExam([mockImpulse, mockImpulse, mockImpulse], 60);
    expect(examLowFps.isLowFpsWarning).toBe(true);

    // Case B: 120 FPS (adequate) -> no warning
    const examHighFps = SaccadeDetector.summarizeExam([mockImpulse, mockImpulse, mockImpulse], 125);
    expect(examHighFps.isLowFpsWarning).toBe(false);
  });

  test('Isolates active impulse window inside a 3s guided buffer where head returns to center', () => {
    const frames: KinematicFrame[] = [
      createMockFrame({ timestampMs: 1000, headYawDeg: 0, headYawVelocityDegPerSec: 0, gazeOffsetDeg: 0 }),
      createMockFrame({ timestampMs: 1066, headYawDeg: 0, headYawVelocityDegPerSec: 2, gazeOffsetDeg: 0 }),
      createMockFrame({ timestampMs: 1133, headYawDeg: -6, headYawVelocityDegPerSec: -140, gazeOffsetDeg: 5.7 }),
      createMockFrame({ timestampMs: 1200, headYawDeg: -13, headYawVelocityDegPerSec: -155, gazeOffsetDeg: 12.4 }),
      createMockFrame({ timestampMs: 1266, headYawDeg: -13.2, headYawVelocityDegPerSec: -10, gazeOffsetDeg: 12.6 }),
      // Subject returns head back to 0 deg before 3s timer finishes
      createMockFrame({ timestampMs: 1500, headYawDeg: -4, headYawVelocityDegPerSec: 45, gazeOffsetDeg: 3.8 }),
      createMockFrame({ timestampMs: 2000, headYawDeg: 0, headYawVelocityDegPerSec: 0, gazeOffsetDeg: 0 }),
    ];

    const result = gate.evaluateImpulse(frames, 'left', 'horizontal', 155);
    expect(result.isValid).toBe(true);
    expect(result.totalExcursionDeg).toBeCloseTo(13.2, 0.5);
    expect(result.vorGain).toBeGreaterThan(0.9);
    expect(result.hasRefixationSaccade).toBe(false);
  });

  test('SaccadeDetector scores bilateral canals with single valid guided impulses (1 left + 1 right)', () => {
    const leftImp: HitImpulseData = {
      id: 'l-1',
      plane: 'horizontal',
      direction: 'left',
      peakVelocityDegPerSec: 160,
      totalExcursionDeg: 11,
      isValid: true,
      vorGain: 0.94,
      hasRefixationSaccade: false,
      samples: [],
    };
    const rightImp: HitImpulseData = {
      id: 'r-1',
      plane: 'horizontal',
      direction: 'right',
      peakVelocityDegPerSec: 165,
      totalExcursionDeg: 12,
      isValid: true,
      vorGain: 0.42,
      hasRefixationSaccade: true,
      samples: [],
    };

    const summary = SaccadeDetector.summarizeExam([leftImp, rightImp], 30);
    expect(summary.leftCanalStatus).toBe('normal');
    expect(summary.rightCanalStatus).toBe('impaired');
  });
});

