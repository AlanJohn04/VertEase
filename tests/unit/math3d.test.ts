import {
  extractEulerAnglesFromMatrix,
  computeNoseSubtractedIrisGaze,
  estimateCameraDistanceCm,
  calculateAngularVelocity,
} from '../../utils/math3d';

describe('3D Math & Gaze Kinematics Suite', () => {
  test('extractEulerAnglesFromMatrix decomposes identity matrix to 0,0,0 degrees', () => {
    // Identity 4x4 matrix
    const identity = [
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      0, 0, 0, 1,
    ];
    const euler = extractEulerAnglesFromMatrix(identity);
    expect(euler.yawDeg).toBeCloseTo(0, 1);
    expect(euler.pitchDeg).toBeCloseTo(0, 1);
    expect(euler.rollDeg).toBeCloseTo(0, 1);
  });

  test('extractEulerAnglesFromMatrix extracts 30 degree yaw rotation', () => {
    const angleRad = (30 * Math.PI) / 180;
    const cosA = Math.cos(angleRad);
    const sinA = Math.sin(angleRad);

    // Column-major rotation about Y (yaw):
    // [ cosA, 0, sinA, 0,   0, 1, 0, 0,   -sinA, 0, cosA, 0,   0, 0, 0, 1 ]
    const yawMatrix = [
      cosA, 0, -sinA, 0,
      0, 1, 0, 0,
      sinA, 0, cosA, 0,
      0, 0, 0, 1,
    ];

    const euler = extractEulerAnglesFromMatrix(yawMatrix);
    expect(Math.abs(euler.yawDeg)).toBeCloseTo(30, 0.5);
  });

  test('computeNoseSubtractedIrisGaze separates eye displacement from nose tip', () => {
    const noseTip = { x: 0.5, y: 0.5 };
    const leftIris = { x: 0.45, y: 0.4 };
    const rightIris = { x: 0.55, y: 0.4 };
    const leftOuter = { x: 0.35, y: 0.4 };
    const rightOuter = { x: 0.65, y: 0.4 };

    // Neutral centered gaze
    const neutral = computeNoseSubtractedIrisGaze(leftIris, rightIris, noseTip, leftOuter, rightOuter, 640);
    expect(neutral.gazeOffsetDeg).toBeCloseTo(0, 1);

    // Leftward gaze deviation relative to nose
    const shiftedLeftIris = { x: 0.40, y: 0.4 };
    const shiftedRightIris = { x: 0.50, y: 0.4 };
    const shifted = computeNoseSubtractedIrisGaze(shiftedLeftIris, shiftedRightIris, noseTip, leftOuter, rightOuter, 640);
    expect(shifted.gazeOffsetDeg).toBeLessThan(0);
  });

  test('estimateCameraDistanceCm derives distance using 11.7mm iris anatomical constant', () => {
    // Large pixel iris (close) vs small pixel iris (far)
    const distClose = estimateCameraDistanceCm(30, 500, 11.7);
    const distFar = estimateCameraDistanceCm(15, 500, 11.7);

    expect(distClose).toBeLessThan(distFar);
    expect(distClose).toBeGreaterThan(15);
    expect(distFar).toBeLessThan(60);
  });

  test('calculateAngularVelocity calculates correct velocity in deg/sec', () => {
    // 10 degrees in 50ms = 200 deg/s
    const history = [
      { timestampMs: 1000, yawDeg: 0 },
      { timestampMs: 1050, yawDeg: 10 },
    ];
    const velocity = calculateAngularVelocity(history, 25);
    expect(velocity).toBeCloseTo(200, 1);
  });

  test('computeNoseSubtractedIrisGaze with inner corners measures true eye-in-orbit rotation without nose parallax', () => {
    // Nose tip protrudes and shifts sideways relative to eye mid, while eyes stay rigidly centered in sockets
    const leftOuter = { x: 0.35, y: 0.4 };
    const leftInner = { x: 0.43, y: 0.4 };
    const rightInner = { x: 0.57, y: 0.4 };
    const rightOuter = { x: 0.65, y: 0.4 };
    const leftIrisCentered = { x: 0.39, y: 0.4 };
    const rightIrisCentered = { x: 0.61, y: 0.4 };
    const shiftedNose = { x: 0.54, y: 0.5 }; // Strong nose-tip parallax shift

    const stiffVor = computeNoseSubtractedIrisGaze(
      leftIrisCentered,
      rightIrisCentered,
      shiftedNose,
      leftOuter,
      rightOuter,
      640,
      leftInner,
      rightInner
    );
    expect(stiffVor.gazeOffsetDeg).toBeCloseTo(0, 1);

    // Real eye counter-rotation inside sockets produces strong angular gaze delta
    const leftIrisTurned = { x: 0.38, y: 0.4 };
    const rightIrisTurned = { x: 0.60, y: 0.4 };
    const counterRotated = computeNoseSubtractedIrisGaze(
      leftIrisTurned,
      rightIrisTurned,
      shiftedNose,
      leftOuter,
      rightOuter,
      640,
      leftInner,
      rightInner
    );
    expect(counterRotated.gazeOffsetDeg).toBeLessThan(-10);
  });
});

