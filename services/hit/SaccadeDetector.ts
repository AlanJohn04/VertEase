import { HitImpulseData, HitExamResult } from '../../types/clinicalIntake';

export class SaccadeDetector {
  /**
   * Aggregates collected impulses and evaluates overall canal status.
   */
  public static summarizeExam(
    impulses: HitImpulseData[],
    achievedFps: number,
    calibrationBaselineZeroDeg = 0,
    calibratedDistanceCm = 40,
    nystagmusPresent = false,
    nystagmusDirection?: 'left_beating' | 'right_beating' | 'vertical' | 'direction_changing',
    skewDeviationPresent = false
  ): HitExamResult {
    const validLeft = impulses.filter((i) => i.direction === 'left' && i.isValid);
    const validRight = impulses.filter((i) => i.direction === 'right' && i.isValid);

    const calculateSideMetrics = (sideImpulses: HitImpulseData[]) => {
      if (sideImpulses.length === 0) {
        return { gain: 1.0, hasSaccadeCount: 0, status: 'insufficient_data' as const };
      }

      let totalGain = 0;
      let saccadeCount = 0;

      for (const imp of sideImpulses) {
        totalGain += imp.vorGain;
        if (imp.clinicianOverride) {
          if (imp.clinicianOverride === 'No Preserved Fixation / Saccade') saccadeCount++;
        } else if (imp.hasRefixationSaccade) {
          saccadeCount++;
        }
      }

      const avgGain = parseFloat((totalGain / sideImpulses.length).toFixed(2));
      const saccadeFraction = saccadeCount / sideImpulses.length;

      // Impaired if >= 40% of valid impulses show refixation saccades or mean gain < 0.72
      const isImpaired = saccadeFraction >= 0.4 || avgGain < 0.72;

      return {
        gain: avgGain,
        hasSaccadeCount: saccadeCount,
        status: (isImpaired ? 'impaired' : 'normal') as 'normal' | 'impaired' | 'insufficient_data',
      };
    };

    const leftMetrics = calculateSideMetrics(validLeft);
    const rightMetrics = calculateSideMetrics(validRight);

    return {
      examId: `exam-${Date.now()}`,
      timestamp: new Date().toISOString(),
      achievedFps,
      isLowFpsWarning: achievedFps > 0 && achievedFps < 115,
      calibrationBaselineZeroDeg,
      calibratedDistanceCm,
      impulses,
      leftCanalStatus: leftMetrics.status,
      rightCanalStatus: rightMetrics.status,
      overallVorGainLeft: leftMetrics.gain,
      overallVorGainRight: rightMetrics.gain,
      nystagmusPresent,
      nystagmusDirection,
      skewDeviationPresent,
    };
  }
}
