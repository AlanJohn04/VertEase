import {
  extractEulerAnglesFromMatrix,
  computeNoseSubtractedIrisGaze,
  estimateCameraDistanceCm,
  calculateAngularVelocity,
} from '../../utils/math3d';
import { KinematicFrame } from '../../types/clinicalIntake';
import { CanvasKinematicTracker } from './CanvasKinematicTracker';

export type FaceLandmarkerResult = any;

export interface VisionDetectionListener {
  (frame: KinematicFrame, rawResult: FaceLandmarkerResult): void;
}

/**
 * Loads MediaPipe Vision bundle safely.
 * Tries local same-origin bundle first to avoid CORS / CSP / nosniff blocks,
 * with graceful fallback to CanvasKinematicTracker if unavailable.
 */
async function loadMediaPipeVision(): Promise<any> {
  if (typeof window === 'undefined') return null;
  if ((window as any).Vision) return (window as any).Vision;

  const scriptId = 'mediapipe-vision-bundle';
  const existingScript = document.getElementById(scriptId) as HTMLScriptElement | null;
  if (existingScript) {
    if ((window as any).Vision) return (window as any).Vision;
    return new Promise((resolve) => {
      existingScript.addEventListener('load', () => resolve((window as any).Vision || null));
      existingScript.addEventListener('error', () => resolve(null));
      setTimeout(() => resolve((window as any).Vision || null), 2000);
    });
  }

  const scriptSources = [
    '/mediapipe/vision_bundle.js',
    'https://unpkg.com/@mediapipe/tasks-vision@0.10.14/vision_bundle.js',
  ];

  for (const src of scriptSources) {
    const loaded = await new Promise<any>((resolve) => {
      const script = document.createElement('script');
      script.id = scriptId;
      script.src = src;
      script.async = true;
      script.crossOrigin = 'anonymous';
      script.onload = () => resolve((window as any).Vision || null);
      script.onerror = () => {
        script.remove();
        resolve(null);
      };
      setTimeout(() => resolve(null), 2500);
      document.head.appendChild(script);
    });

    if (loaded) return loaded;
  }

  return null;
}

export class FaceLandmarkerService {
  private static sharedLandmarker: any = null;
  private static sharedInitPromise: Promise<any> | null = null;

  private landmarker: any = null;
  private isInitializing = false;
  private isReady = false;
  private canvasTracker = new CanvasKinematicTracker();
  private yawHistory: { timestampMs: number; yawDeg: number }[] = [];
  private listeners: Set<VisionDetectionListener> = new Set();
  private lastProcessedTimestampMs = -1;

  // Baseline zeroing calibrated during center fixation countdown
  private baselineYawDeg = 0;
  private baselinePitchDeg = 0;
  private baselineRollDeg = 0;
  private baselineGazeOffsetDeg = 0;
  private latestRawYawDeg = 0;
  private latestRawPitchDeg = 0;
  private latestRawRollDeg = 0;
  private latestRawGazeDeg = 0;
  private hasRawSample = false;

  public static prewarm(): void {
    if (typeof window === 'undefined') return;
    if (FaceLandmarkerService.sharedLandmarker || FaceLandmarkerService.sharedInitPromise) return;

    try {
      const runner = new FaceLandmarkerService();
      runner.initialize().catch(() => {
        // Quiet fallback
      });
    } catch {
      // Ignore background prewarm errors
    }
  }

  public isInitialized(): boolean {
    return this.isReady;
  }

  public async initialize(): Promise<void> {
    if (this.isReady) return;

    if (FaceLandmarkerService.sharedLandmarker) {
      this.landmarker = FaceLandmarkerService.sharedLandmarker;
      this.isReady = true;
      return;
    }

    if (FaceLandmarkerService.sharedInitPromise) {
      this.landmarker = await FaceLandmarkerService.sharedInitPromise;
      this.isReady = true;
      return;
    }

    if (this.isInitializing) return;
    this.isInitializing = true;

    FaceLandmarkerService.sharedInitPromise = (async () => {
      try {
        const Vision = await loadMediaPipeVision();
        if (!Vision || !Vision.FilesetResolver || !Vision.FaceLandmarker) {
          console.log('⚡ Active mode: Pure-browser Canvas Kinematic Tracker');
          return null;
        }

        const wasmPath =
          typeof window !== 'undefined' && window.location.origin
            ? `${window.location.origin}/mediapipe/wasm`
            : 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';

        const vision = await Vision.FilesetResolver.forVisionTasks(wasmPath).catch(() => null);
        if (!vision) {
          console.log('⚡ Wasm resolver deferred; using Canvas Kinematic Tracker');
          return null;
        }

        const landmarkerInstance = await Vision.FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
            delegate: 'GPU',
          },
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true,
          runningMode: 'VIDEO',
          numFaces: 1,
          minFaceDetectionConfidence: 0.5,
          minFacePresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        }).catch(async () => {
          return Vision.FaceLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath:
                'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
              delegate: 'CPU',
            },
            outputFaceBlendshapes: true,
            outputFacialTransformationMatrixes: true,
            runningMode: 'VIDEO',
            numFaces: 1,
          }).catch(() => null);
        });

        if (landmarkerInstance) {
          FaceLandmarkerService.sharedLandmarker = landmarkerInstance;
          console.log('✓ MediaPipe FaceLandmarker online in synchronous VIDEO mode');
          return landmarkerInstance;
        }
      } catch (err) {
        console.log('⚡ Vision pipeline using high-speed Canvas Kinematic Tracker');
      }
      return null;
    })();

    try {
      this.landmarker = await FaceLandmarkerService.sharedInitPromise;
    } finally {
      this.isInitializing = false;
      this.isReady = true;
    }
  }

  public processVideoFrame(videoElement: HTMLVideoElement, timestampMs: number): KinematicFrame | null {
    if (!this.isReady) {
      this.isReady = true;
    }

    const safeTimestamp =
      timestampMs > this.lastProcessedTimestampMs ? timestampMs : this.lastProcessedTimestampMs + 1;
    this.lastProcessedTimestampMs = safeTimestamp;

    // 1. Try MediaPipe FaceLandmarker if loaded
    if (this.landmarker) {
      try {
        const result = this.landmarker.detectForVideo(videoElement, safeTimestamp);
        if (result && result.faceLandmarks && result.faceLandmarks.length > 0) {
          const landmarks = result.faceLandmarks[0];

          // 3D Head Pose
          let rawYawDeg = 0;
          let rawPitchDeg = 0;
          let rawRollDeg = 0;

          if (result.facialTransformationMatrixes && result.facialTransformationMatrixes.length > 0) {
            const euler = extractEulerAnglesFromMatrix(result.facialTransformationMatrixes[0].data);
            rawYawDeg = euler.yawDeg;
            rawPitchDeg = euler.pitchDeg;
            rawRollDeg = euler.rollDeg;
          }

          // Iris Centers, Orbital Corners & Iris Rim Diameters
          const leftIris = landmarks[468] || landmarks[159] || { x: 0.4, y: 0.4 };
          const rightIris = landmarks[473] || landmarks[386] || { x: 0.6, y: 0.4 };
          const noseTip = landmarks[4] || { x: 0.5, y: 0.5 };
          const leftOuter = landmarks[33] || { x: 0.35, y: 0.4 };
          const leftInner = landmarks[133];
          const rightInner = landmarks[362];
          const rightOuter = landmarks[263] || { x: 0.65, y: 0.4 };

          const leftIrisWidthNorm =
            landmarks[469] && landmarks[471]
              ? Math.hypot(landmarks[469].x - landmarks[471].x, landmarks[469].y - landmarks[471].y)
              : undefined;
          const rightIrisWidthNorm =
            landmarks[474] && landmarks[476]
              ? Math.hypot(landmarks[474].x - landmarks[476].x, landmarks[474].y - landmarks[476].y)
              : undefined;

          const { gazeOffsetDeg: rawGazeDeg, irisDiameterPx } = computeNoseSubtractedIrisGaze(
            leftIris,
            rightIris,
            noseTip,
            leftOuter,
            rightOuter,
            videoElement.videoWidth || 640,
            leftInner,
            rightInner,
            leftIrisWidthNorm,
            rightIrisWidthNorm
          );

          // Store latest raw angles so calibrate() can zero to the patient's resting neutral pose
          this.latestRawYawDeg = rawYawDeg;
          this.latestRawPitchDeg = rawPitchDeg;
          this.latestRawRollDeg = rawRollDeg;
          this.latestRawGazeDeg = rawGazeDeg;
          this.hasRawSample = true;

          const headYawDeg = rawYawDeg - this.baselineYawDeg;
          const headPitchDeg = rawPitchDeg - this.baselinePitchDeg;
          const headRollDeg = rawRollDeg - this.baselineRollDeg;
          const gazeOffsetDeg = rawGazeDeg - this.baselineGazeOffsetDeg;

          // Head Yaw Velocity
          this.yawHistory.push({ timestampMs: safeTimestamp, yawDeg: headYawDeg });
          if (this.yawHistory.length > 30) this.yawHistory.shift();
          const headYawVelocityDegPerSec = calculateAngularVelocity(this.yawHistory, 25);

          // Nominal focal length ~ 0.92 * videoWidth for typical 55-deg HFOV webcams
          const vidW = videoElement.videoWidth || 640;
          const estimatedDistanceCm = estimateCameraDistanceCm(irisDiameterPx, vidW * 0.92);

          let blinkScore = 0;
          if (result.faceBlendshapes && result.faceBlendshapes.length > 0) {
            const categories = result.faceBlendshapes[0].categories;
            const blinkLeft = categories.find((c: any) => c.categoryName === 'eyeBlinkLeft')?.score || 0;
            const blinkRight = categories.find((c: any) => c.categoryName === 'eyeBlinkRight')?.score || 0;
            blinkScore = Math.max(blinkLeft, blinkRight);
          }

          const frame: KinematicFrame = {
            timestampMs: safeTimestamp,
            headYawDeg: parseFloat(headYawDeg.toFixed(2)),
            headPitchDeg: parseFloat(headPitchDeg.toFixed(2)),
            headRollDeg: parseFloat(headRollDeg.toFixed(2)),
            headYawVelocityDegPerSec: parseFloat(headYawVelocityDegPerSec.toFixed(1)),
            gazeOffsetDeg: parseFloat(gazeOffsetDeg.toFixed(2)),
            gazeVelocityDegPerSec: 0,
            irisDiameterPx: parseFloat(irisDiameterPx.toFixed(1)),
            estimatedDistanceCm: parseFloat(estimatedDistanceCm.toFixed(1)),
            blinkScore,
            isCovered: blinkScore > 0.85,
            landmarkConfidence: 0.95,
          };

          this.notifyListeners(frame, result);
          return frame;
        }
      } catch (e) {
        // Fall through to CanvasKinematicTracker
      }
    }

    // 2. High-speed Canvas Kinematic Optical Flow Fallback
    const fallbackFrame = this.canvasTracker.trackFrame(videoElement, safeTimestamp);
    if (fallbackFrame) {
      this.notifyListeners(fallbackFrame, null);
      return fallbackFrame;
    }

    return null;
  }

  private notifyListeners(frame: KinematicFrame, result: FaceLandmarkerResult): void {
    for (const listener of this.listeners) {
      try {
        listener(frame, result);
      } catch (err) {
        // Ignore listener error
      }
    }
  }

  public addDetectionListener(listener: VisionDetectionListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public calibrate(): void {
    if (this.hasRawSample) {
      this.baselineYawDeg = this.latestRawYawDeg;
      this.baselinePitchDeg = this.latestRawPitchDeg;
      this.baselineRollDeg = this.latestRawRollDeg;
      this.baselineGazeOffsetDeg = this.latestRawGazeDeg;
      this.yawHistory = [];
    }
    this.canvasTracker.calibrate();
  }

  public reset(): void {
    this.yawHistory = [];
    this.lastProcessedTimestampMs = -1;
    this.baselineYawDeg = 0;
    this.baselinePitchDeg = 0;
    this.baselineRollDeg = 0;
    this.baselineGazeOffsetDeg = 0;
    this.hasRawSample = false;
    this.canvasTracker.reset();
  }

  public close(): void {
    this.isReady = false;
    this.listeners.clear();
    this.canvasTracker.reset();
  }
}
