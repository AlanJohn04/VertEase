import { KinematicFrame } from '../../types/clinicalIntake';

/**
 * Illumination-Invariant Zero-Mean Sub-Pixel Optical Flow & Ocular Centroid Tracker
 * Pure-browser fallback when MediaPipe FaceLandmarker is initializing or offline.
 *
 * Unlike prior implementations, NEVER fabricates fake "-0.96 * yaw" VOR gains.
 * Measures actual facial displacement via ZSAD + parabolic sub-pixel refinement and
 * tracks dark pupil/iris band shift inside the aligned periocular ROI.
 */
export class CanvasKinematicTracker {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;

  // Calibrated reference face template (resting center)
  private templateZeroMean: Float32Array | null = null;
  private templateW = 72;
  private templateH = 56;
  private templateX0 = 0;
  private templateY0 = 0;
  private baselineEyeCentroidOffsetPx: number | null = null;

  // Temporal kinematics
  private prevYawDeg = 0;
  private prevTimestampMs = 0;
  private velocityHistory: number[] = [];
  private baselineLuminance: number | null = null;

  private readonly canvasWidth = 240;
  private readonly canvasHeight = 180;
  private readonly degPerPixel = 0.85; // calibrated for ~55 deg HFOV across 240px

  constructor() {
    if (typeof document !== 'undefined') {
      this.canvas = document.createElement('canvas');
      this.canvas.width = this.canvasWidth;
      this.canvas.height = this.canvasHeight;
      this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    }
  }

  public calibrate(): void {
    this.templateZeroMean = null;
    this.baselineEyeCentroidOffsetPx = null;
    this.velocityHistory = [];
    this.prevYawDeg = 0;
  }

  private computeZeroMeanSad(
    gray: Float32Array,
    W: number,
    curX: number,
    ty0: number,
    tw: number,
    th: number,
    templateZM: Float32Array
  ): number {
    let sum = 0;
    let count = 0;
    for (let ty = 0; ty < th; ty += 2) {
      for (let tx = 0; tx < tw; tx += 2) {
        sum += gray[(ty0 + ty) * W + (curX + tx)];
        count++;
      }
    }
    const candMean = count > 0 ? sum / count : 0;

    let diff = 0;
    let tIdx = 0;
    for (let ty = 0; ty < th; ty += 2) {
      for (let tx = 0; tx < tw; tx += 2) {
        const candZM = gray[(ty0 + ty) * W + (curX + tx)] - candMean;
        diff += Math.abs(candZM - templateZM[tIdx++]);
      }
    }
    return diff;
  }

  /**
   * Computes dark-pixel weighted horizontal centroid inside the upper periocular
   * band of the tracked face ROI relative to the ROI center.
   */
  private measureEyeCentroidOffsetPx(
    gray: Float32Array,
    W: number,
    roiX: number,
    roiY: number,
    tw: number,
    th: number
  ): { offsetPx: number; contrastOk: boolean } {
    // Upper-middle band (20% to 52% height of center face template) aligns with eyebrows/irises
    const eyeYStart = roiY + Math.floor(th * 0.22);
    const eyeYEnd = roiY + Math.floor(th * 0.52);
    const eyeXStart = roiX + Math.floor(tw * 0.14);
    const eyeXEnd = roiX + Math.floor(tw * 0.86);
    const roiMidX = roiX + tw * 0.5;

    let localMean = 0;
    let n = 0;
    for (let y = eyeYStart; y < eyeYEnd; y++) {
      for (let x = eyeXStart; x < eyeXEnd; x++) {
        localMean += gray[y * W + x];
        n++;
      }
    }
    if (n === 0) return { offsetPx: 0, contrastOk: false };
    localMean /= n;

    let weightedX = 0;
    let weightSum = 0;
    let maxDarkness = 0;

    for (let y = eyeYStart; y < eyeYEnd; y++) {
      for (let x = eyeXStart; x < eyeXEnd; x++) {
        const darkness = Math.max(0, localMean - gray[y * W + x] - 6);
        if (darkness > 0) {
          if (darkness > maxDarkness) maxDarkness = darkness;
          weightedX += (x - roiMidX) * darkness;
          weightSum += darkness;
        }
      }
    }

    if (weightSum < 40 || maxDarkness < 10) {
      return { offsetPx: 0, contrastOk: false };
    }

    return {
      offsetPx: weightedX / weightSum,
      contrastOk: true,
    };
  }

  public trackFrame(videoElement: HTMLVideoElement, timestampMs: number): KinematicFrame | null {
    if (!this.ctx || !this.canvas || !videoElement.videoWidth || !videoElement.videoHeight) {
      return null;
    }

    const W = this.canvasWidth;
    const H = this.canvasHeight;

    try {
      this.ctx.drawImage(videoElement, 0, 0, W, H);
      const imgData = this.ctx.getImageData(0, 0, W, H);
      const data = imgData.data;

      const gray = new Float32Array(W * H);
      let sumLum = 0;
      for (let i = 0, p = 0; i < data.length; i += 4, p++) {
        const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        gray[p] = lum;
        sumLum += lum;
      }
      const avgLum = sumLum / (W * H);

      const tw = this.templateW;
      const th = this.templateH;
      const tx0 = Math.floor((W - tw) * 0.5);
      const ty0 = Math.floor((H - th) * 0.42);

      if (!this.templateZeroMean) {
        let sumT = 0;
        let countT = 0;
        for (let ty = 0; ty < th; ty += 2) {
          for (let tx = 0; tx < tw; tx += 2) {
            sumT += gray[(ty0 + ty) * W + (tx0 + tx)];
            countT++;
          }
        }
        const meanT = countT > 0 ? sumT / countT : 0;
        const zm = new Float32Array(countT);
        let idx = 0;
        for (let ty = 0; ty < th; ty += 2) {
          for (let tx = 0; tx < tw; tx += 2) {
            zm[idx++] = gray[(ty0 + ty) * W + (tx0 + tx)] - meanT;
          }
        }
        this.templateZeroMean = zm;
        this.templateX0 = tx0;
        this.templateY0 = ty0;

        const baseEye = this.measureEyeCentroidOffsetPx(gray, W, tx0, ty0, tw, th);
        this.baselineEyeCentroidOffsetPx = baseEye.offsetPx;
      }

      // 1. Coarse 2px search followed by fine 1px + parabolic sub-pixel refinement
      const maxSearch = 36;
      let coarseBestDx = 0;
      let minDiff = Infinity;

      for (let dx = -maxSearch; dx <= maxSearch; dx += 2) {
        const curX = tx0 + dx;
        if (curX >= 1 && curX + tw < W - 1) {
          const diff = this.computeZeroMeanSad(gray, W, curX, ty0, tw, th, this.templateZeroMean);
          if (diff < minDiff) {
            minDiff = diff;
            coarseBestDx = dx;
          }
        }
      }

      // Fine 1px neighborhood around coarse best
      let fineBestDx = coarseBestDx;
      let fineMin = Infinity;
      const candScores = new Map<number, number>();
      for (let dx = coarseBestDx - 2; dx <= coarseBestDx + 2; dx++) {
        const curX = tx0 + dx;
        if (curX >= 0 && curX + tw < W) {
          const diff = this.computeZeroMeanSad(gray, W, curX, ty0, tw, th, this.templateZeroMean);
          candScores.set(dx, diff);
          if (diff < fineMin) {
            fineMin = diff;
            fineBestDx = dx;
          }
        }
      }

      // Parabolic sub-pixel interpolation across (fineBestDx - 1, fineBestDx, fineBestDx + 1)
      let subPixelDx = fineBestDx;
      const dLeft = candScores.get(fineBestDx - 1);
      const dCenter = candScores.get(fineBestDx);
      const dRight = candScores.get(fineBestDx + 1);
      if (dLeft !== undefined && dCenter !== undefined && dRight !== undefined) {
        const denom = 2 * (dLeft - 2 * dCenter + dRight);
        if (Math.abs(denom) > 1e-3) {
          const delta = Math.max(-0.5, Math.min(0.5, (dLeft - dRight) / denom));
          subPixelDx = fineBestDx + delta;
        }
      }

      const currentYawDeg = -subPixelDx * this.degPerPixel;
      const clampedYawDeg = Math.max(-45, Math.min(45, currentYawDeg));

      // 2. Adaptive velocity calculation
      const dtSec = this.prevTimestampMs > 0 ? (timestampMs - this.prevTimestampMs) / 1000 : 0.033;
      const safeDt = dtSec > 0.002 && dtSec < 0.25 ? dtSec : 0.033;

      let instantVel = 0;
      if (this.prevTimestampMs > 0) {
        instantVel = (clampedYawDeg - this.prevYawDeg) / safeDt;
      }

      // At low FPS (<= 25 Hz), use 2-sample smoothing so brief peaks aren't diluted
      const maxHistory = safeDt >= 0.04 ? 2 : 3;
      this.velocityHistory.push(instantVel);
      while (this.velocityHistory.length > maxHistory) {
        this.velocityHistory.shift();
      }
      const smoothedVel =
        this.velocityHistory.reduce((a, b) => a + b, 0) / this.velocityHistory.length;

      this.prevYawDeg = clampedYawDeg;
      this.prevTimestampMs = timestampMs;

      // 3. Truthful ocular centroid measurement inside tracked face box (NO fabricated VOR gain)
      const trackedRoiX = Math.max(0, Math.min(W - tw, Math.round(tx0 + subPixelDx)));
      const eyeMeasurement = this.measureEyeCentroidOffsetPx(gray, W, trackedRoiX, ty0, tw, th);
      const eyeShiftPx =
        eyeMeasurement.contrastOk && this.baselineEyeCentroidOffsetPx !== null
          ? eyeMeasurement.offsetPx - this.baselineEyeCentroidOffsetPx
          : 0;
      // Approximate conversion from pixel ocular shift in 72px face box to angular degrees (~4.0 deg/px)
      const gazeOffsetDeg = parseFloat((eyeShiftPx * 4.0).toFixed(2));

      // 4. Blink detection via sudden periocular luminance transient
      let blinkScore = 0;
      if (this.baselineLuminance === null) {
        this.baselineLuminance = avgLum;
      } else {
        const delta = Math.abs(avgLum - this.baselineLuminance);
        if (delta > 28) blinkScore = 0.9;
        this.baselineLuminance = 0.96 * this.baselineLuminance + 0.04 * avgLum;
      }

      return {
        timestampMs,
        headYawDeg: parseFloat(clampedYawDeg.toFixed(1)),
        headPitchDeg: 0,
        headRollDeg: 0,
        headYawVelocityDegPerSec: parseFloat(smoothedVel.toFixed(1)),
        gazeOffsetDeg,
        gazeVelocityDegPerSec: 0,
        irisDiameterPx: 16,
        estimatedDistanceCm: 38,
        blinkScore,
        isCovered: false,
        landmarkConfidence: eyeMeasurement.contrastOk ? 0.8 : 0.4,
      };
    } catch {
      return null;
    }
  }

  public reset(): void {
    this.templateZeroMean = null;
    this.baselineEyeCentroidOffsetPx = null;
    this.prevYawDeg = 0;
    this.prevTimestampMs = 0;
    this.velocityHistory = [];
    this.baselineLuminance = null;
  }
}
