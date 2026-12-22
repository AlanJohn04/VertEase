/**
 * 3D Geometry, Pose Decomposition, and Gaze Kinematics
 * for Vestibular Video-Oculography & Head Impulse Testing
 */

export interface Point3D {
  x: number;
  y: number;
  z?: number;
}

export interface EulerAnglesDeg {
  yawDeg: number;   // Horizontal rotation (L/R)
  pitchDeg: number; // Vertical rotation (U/D)
  rollDeg: number;  // Torsional tilt (CW/CCW)
}

/**
 * Extracts Euler angles (yaw, pitch, roll in degrees) from a 4x4 transformation matrix.
 * MediaPipe FaceLandmarker provides a 16-element Float32Array representing a 4x4 column-major matrix.
 * Standard intrinsic Tait-Bryan Y-X-Z convention.
 */
export function extractEulerAnglesFromMatrix(matrix: number[] | Float32Array): EulerAnglesDeg {
  if (!matrix || matrix.length < 16) {
    return { yawDeg: 0, pitchDeg: 0, rollDeg: 0 };
  }

  // MediaPipe column-major 4x4 matrix:
  // [ m0  m4  m8   m12 ]
  // [ m1  m5  m9   m13 ]
  // [ m2  m6  m10  m14 ]
  // [ m3  m7  m11  m15 ]
  const r00 = matrix[0];
  const r10 = matrix[1];
  const r11 = matrix[5];
  const r12 = matrix[9];
  const r02 = matrix[8];
  const r20 = matrix[2];
  const r22 = matrix[10];

  // Pitch (around X axis)
  const pitchRad = Math.asin(Math.max(-1, Math.min(1, -r12)));

  let yawRad: number;
  let rollRad: number;

  if (Math.abs(r12) < 0.99999) {
    yawRad = Math.atan2(r02, r22);   // Yaw (around Y axis)
    rollRad = Math.atan2(r10, r11);  // Roll (around Z axis)
  } else {
    // Gimbal lock fallback
    yawRad = Math.atan2(-r20, r00);
    rollRad = 0;
  }

  const radToDeg = 180 / Math.PI;
  return {
    yawDeg: yawRad * radToDeg,
    pitchDeg: pitchRad * radToDeg,
    rollDeg: rollRad * radToDeg,
  };
}

/**
 * Computes eye-in-orbit iris gaze angle (degrees) and pixel iris diameter.
 *
 * When medial eye corners (`leftInnerCorner`, `rightInnerCorner`) are supplied
 * (MediaPipe landmarks 133 and 362), gaze is projected onto each palpebral
 * orbital fissure vector (`33->133` and `362->263`). This eliminates 3D nose-tip
 * protrusion parallax during head yaw turns so a stiff/impaired VOR does not
 * produce false counter-rotation.
 *
 * Falls back cleanly to nose-tip differential when called with the 6-argument
 * legacy signature.
 */
export function computeNoseSubtractedIrisGaze(
  leftIrisCenter: Point3D,
  rightIrisCenter: Point3D,
  noseTip: Point3D,
  leftOuterCorner: Point3D,
  rightOuterCorner: Point3D,
  imageWidth = 640,
  leftInnerCorner?: Point3D,
  rightInnerCorner?: Point3D,
  leftIrisWidthNorm?: number,
  rightIrisWidthNorm?: number
): { gazeOffsetDeg: number; irisDiameterPx: number } {
  const eyeSpanNorm = Math.hypot(
    (rightOuterCorner.x - leftOuterCorner.x) * imageWidth,
    (rightOuterCorner.y - leftOuterCorner.y) * imageWidth
  );
  const baselineSpanPx = Math.max(1, eyeSpanNorm);

  // Measure true pixel iris diameter if rim landmarks are supplied, else derive from eye span
  let approxIrisPx = baselineSpanPx * (11.7 / 95.0);
  if (
    leftIrisWidthNorm &&
    rightIrisWidthNorm &&
    leftIrisWidthNorm > 0 &&
    rightIrisWidthNorm > 0
  ) {
    approxIrisPx = ((leftIrisWidthNorm + rightIrisWidthNorm) / 2) * imageWidth;
  }

  // Eye-in-orbit socket-normalized binocular gaze (parallax-free)
  if (leftInnerCorner && rightInnerCorner) {
    const projectAlongSocket = (
      cornerStart: Point3D,
      cornerEnd: Point3D,
      iris: Point3D
    ): number | null => {
      const dx = cornerEnd.x - cornerStart.x;
      const dy = cornerEnd.y - cornerStart.y;
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 1e-6) return null;
      const midX = (cornerStart.x + cornerEnd.x) / 2;
      const midY = (cornerStart.y + cornerEnd.y) / 2;
      return ((iris.x - midX) * dx + (iris.y - midY) * dy) / lenSq;
    };

    const leftRatio = projectAlongSocket(leftOuterCorner, leftInnerCorner, leftIrisCenter);
    const rightRatio = projectAlongSocket(rightInnerCorner, rightOuterCorner, rightIrisCenter);

    if (leftRatio !== null && rightRatio !== null) {
      const meanRatio = (leftRatio + rightRatio) / 2;
      // Anatomical ratio: eyeball rotational radius (~12.5mm) / palpebral fissure (~29mm) ≈ 0.43
      const sinTheta = Math.max(-0.98, Math.min(0.98, meanRatio / 0.43));
      const gazeOffsetDeg = (Math.asin(sinTheta) * 180) / Math.PI;
      return {
        gazeOffsetDeg,
        irisDiameterPx: approxIrisPx,
      };
    }
  }

  // Legacy 6-arg fallback
  const eyeMidX = (leftIrisCenter.x + rightIrisCenter.x) / 2;
  const deltaXPx = (eyeMidX - noseTip.x) * imageWidth;
  const approxGazeOffsetDeg = (deltaXPx / baselineSpanPx) * 45;

  return {
    gazeOffsetDeg: approxGazeOffsetDeg,
    irisDiameterPx: approxIrisPx,
  };
}

/**
 * Estimates camera-to-eye metric distance (in cm) based on the 11.7 mm anatomical human iris constant.
 * D = (f_px * iris_mm) / iris_px
 */
export function estimateCameraDistanceCm(
  irisDiameterPx: number,
  focalLengthPx = 500, // Typical nominal webcam focal length at 640px width
  anatomicalDiameterMm = 11.7
): number {
  if (!irisDiameterPx || irisDiameterPx <= 0) return 40; // Nominal fallback 40cm
  const distanceMm = (focalLengthPx * anatomicalDiameterMm) / irisDiameterPx;
  return Math.max(10, Math.min(150, distanceMm / 10)); // return in cm
}

/**
 * Calculates instantaneous angular velocity (deg/sec) from timestamped yaw samples.
 * Uses a finite difference approach over the requested minimum temporal window (10-30 ms).
 */
export function calculateAngularVelocity(
  history: { timestampMs: number; yawDeg: number }[],
  windowMs = 25
): number {
  if (!history || history.length < 2) return 0;

  const latest = history[history.length - 1];
  let pastIdx = history.length - 2;

  while (pastIdx > 0 && latest.timestampMs - history[pastIdx].timestampMs < windowMs) {
    pastIdx--;
  }

  const past = history[pastIdx];
  const dtSec = (latest.timestampMs - past.timestampMs) / 1000;
  if (dtSec <= 0.001) return 0;

  const dYaw = latest.yawDeg - past.yawDeg;
  return dYaw / dtSec; // deg/s
}
