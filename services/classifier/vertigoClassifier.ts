import {
  ClinicalIntakeRecord,
  TiTrATEVariables,
  HitExamResult,
  VertigoClassificationResult,
} from '../../types/clinicalIntake';

export class VertigoClassifier {
  /**
   * Evaluates patient intake, TiTrATE triage variables, and Head Impulse findings
   * into an evidence-based clinical decision-support recommendation.
   */
  public static classify(
    intake: ClinicalIntakeRecord,
    titrate: TiTrATEVariables,
    hit?: HitExamResult
  ): VertigoClassificationResult {
    const reasons: string[] = [];
    const recommendedActions: string[] = [];

    // 1. Audit "Dangerous D" & Systemic Red Flags
    const dangerousDs: string[] = [];
    if (titrate.diplopia) dangerousDs.push('Diplopia (Double Vision)');
    if (titrate.dysarthria) dangerousDs.push('Dysarthria (Slurred Speech)');
    if (titrate.dysphagia) dangerousDs.push('Dysphagia (Difficulty Swallowing)');
    if (titrate.dysphonia) dangerousDs.push('Dysphonia (Voice Changes)');
    if (titrate.dysmetria) dangerousDs.push('Limb Dysmetria (Coordination Deficit)');
    if (titrate.inabilityToStandWalkUnassisted) {
      dangerousDs.push('Severe Truncal Ataxia (Inability to stand/walk unassisted)');
    }
    if (titrate.suddenSeverePosteriorNeckPain) {
      dangerousDs.push('Sudden Severe Occipital/Neck Pain (Cervical Dissection Suspect)');
    }
    if (titrate.alteredMentalStatus) dangerousDs.push('Altered Mental Status / Confusion');
    if (titrate.syncopeOrNearSyncope) dangerousDs.push('Syncope or Loss of Consciousness');

    const hasDangerousDs = dangerousDs.length > 0;

    // 2. Audit HINTS Signs (Head Impulse, Nystagmus, Test of Skew) in Acute Vestibular Syndrome (AVS)
    const isCvs = titrate.timingCategory === 'CVS';
    const isAvs =
      !isCvs &&
      (titrate.timingCategory === 'AVS' ||
        titrate.continuousMoreThan24h ||
        (intake.episodicOrPersistent === 'Persistent' && intake.onset !== 'Gradual'));

    const isLowFps = Boolean(
      hit && (hit.isLowFpsWarning || (hit.achievedFps > 0 && hit.achievedFps < 115))
    );

    const hitNormalBilateral = Boolean(
      hit && hit.leftCanalStatus === 'normal' && hit.rightCanalStatus === 'normal'
    );
    const hitBilateralImpaired = Boolean(
      hit && hit.leftCanalStatus === 'impaired' && hit.rightCanalStatus === 'impaired'
    );
    const hitUnilateralImpaired = Boolean(
      hit &&
        ((hit.leftCanalStatus === 'impaired' && hit.rightCanalStatus === 'normal') ||
          (hit.rightCanalStatus === 'impaired' && hit.leftCanalStatus === 'normal') ||
          (hit.leftCanalStatus === 'impaired' && hit.rightCanalStatus === 'insufficient_data') ||
          (hit.rightCanalStatus === 'impaired' && hit.leftCanalStatus === 'insufficient_data'))
    );

    const centralNystagmus =
      hit?.nystagmusDirection === 'direction_changing' ||
      hit?.nystagmusDirection === 'vertical';

    const skewPresent = Boolean(hit?.skewDeviationPresent);

    // HINTS Stroke Pattern = Normal HIT OR Direction-Changing/Vertical Nystagmus OR Skew Deviation
    const hintsIsCentral = (isAvs && hitNormalBilateral) || centralNystagmus || skewPresent;

    if (isLowFps) {
      reasons.push(
        `Low-FPS Hardware Caveat (${hit?.achievedFps} Hz < 120 Hz): Covert saccades (<100 ms) and fine slow-phase nystagmus velocity cannot be reliably excluded; normal low-FPS findings do NOT exclude peripheral vestibulopathy.`
      );
    }

    // =========================================================================
    // CATEGORY 1: URGENT CENTRAL / STROKE WARNING (Highest Priority)
    // =========================================================================
    if (hasDangerousDs || hintsIsCentral) {
      if (hasDangerousDs) {
        reasons.push(`Emergency Neurological Red Flags Identified: ${dangerousDs.join(', ')}.`);
      }
      if (isAvs && hitNormalBilateral) {
        reasons.push(
          'HINTS to INFARCT Alert: Patient presents with continuous acute vertigo and a paradoxical Normal Head Impulse Test (Preserved Fixation), indicating intact peripheral VOR arch but suspected central brainstem/cerebellar stroke (PICA/AICA territory infarction).'
        );
      }
      if (centralNystagmus) {
        reasons.push(`Central Nystagmus Pattern noted (${hit?.nystagmusDirection}).`);
      }
      if (skewPresent) {
        reasons.push('Vertical Skew Deviation detected on Alternate-Cover exam.');
      }
      if (titrate.age60OrOlder || titrate.hypertension || titrate.diabetes) {
        reasons.push(
          'Elevated vascular risk profile (ABCD2 criteria: age ≥ 60, vascular comorbidities).'
        );
      }

      recommendedActions.push('STAT Emergency Department Evaluation / Code Stroke Triage.');
      recommendedActions.push('Urgent Brain MRI with Diffusion-Weighted Imaging (DWI) and MRA head/neck.');
      recommendedActions.push('Immediate neurological consultation; avoid vestibular suppressant discharge.');

      const headImpulseSummary = hitNormalBilateral
        ? isLowFps
          ? `Overt Fixation Preserved at Low FPS (${hit?.achievedFps} Hz — Covert saccades not excluded; Stroke Flag in AVS)`
          : 'Normal Bilateral (Stroke Flag in AVS)'
        : hitUnilateralImpaired
        ? 'Unilateral Impaired'
        : 'Not Tested';

      return {
        primarySubtype: 'URGENT_CENTRAL_STROKE',
        confidenceScore: 0.95,
        warningPriority: 'EMERGENCY',
        isCentralRedFlagTriggered: true,
        summaryTitle: '🚨 URGENT CENTRAL / STROKE WARNING',
        clinicalReasoning: reasons,
        titrateSummary: {
          timing: isAvs ? 'Acute Vestibular Syndrome (Continuous)' : 'Episodic with Central Red Flags',
          triggers: titrate.spontaneousNoTrigger ? 'Spontaneous' : 'Mixed',
          targetedExam: 'HINTS Central Pattern / Dangerous Ds Present',
        },
        hintsResultsSummary: {
          headImpulse: headImpulseSummary,
          nystagmus: hit?.nystagmusDirection || (hit?.nystagmusPresent ? 'Present' : 'None'),
          testOfSkew: skewPresent ? 'Abnormal (Skew Deviation)' : 'Normal',
          interpretation: 'HIGH STROKE SUSPICION',
        },
        recommendedActions,
        disclaimer:
          'DECISION SUPPORT ONLY: This algorithmic warning indicates potential posterior circulation ischemia or central pathology requiring immediate emergency medical evaluation.',
        generatedAt: new Date().toISOString(),
      };
    }

    // =========================================================================
    // NON-VERTIGINOUS / PRESYNCOPE CHECK (Step 3: isTrueVertigo === 'No')
    // =========================================================================
    if (intake.isTrueVertigo === 'No') {
      reasons.push(
        `Patient reported sensation of ${intake.nonVertigoSymptom || 'non-spinning dizziness'}, indicating non-vestibular lightheadedness or disequilibrium.`
      );
      recommendedActions.push('Orthostatic vitals check (supine and standing blood pressure/heart rate).');
      recommendedActions.push('Review cardiovascular, medication side-effects, and metabolic contributors.');

      return {
        primarySubtype: 'NON_VESTIBULAR_PRESYNCOPE',
        confidenceScore: 0.85,
        warningPriority: 'ADVISORY',
        isCentralRedFlagTriggered: false,
        summaryTitle: 'Non-Vestibular Dizziness / Presyncope',
        clinicalReasoning: reasons,
        titrateSummary: {
          timing: 'Non-Rotary / Postural',
          triggers: 'Orthostatic / Systemic',
          targetedExam: 'Hemodynamic & Cardiovascular Assessment',
        },
        recommendedActions,
        disclaimer: 'DECISION SUPPORT ONLY: True rotary vestibular pathology not identified.',
        generatedAt: new Date().toISOString(),
      };
    }

    // =========================================================================
    // CATEGORY 2: ACUTE PERIPHERAL VESTIBULOPATHY (Neuritis vs Labyrinthitis)
    // =========================================================================
    if (isAvs && (hitUnilateralImpaired || !hit || (hit.leftCanalStatus === 'insufficient_data' && hit.rightCanalStatus === 'insufficient_data'))) {
      const isLabyrinthitis =
        titrate.acuteUnilateralHearingLoss || intake.earSymptoms.includes('Hearing loss');
      const affectedSide =
        hit?.leftCanalStatus === 'impaired'
          ? 'Left'
          : hit?.rightCanalStatus === 'impaired'
          ? 'Right'
          : 'Unilateral';

      reasons.push(
        `Acute continuous spontaneous vertigo consistent with Acute Peripheral Vestibulopathy (${affectedSide} canal).`
      );
      if (hitUnilateralImpaired) {
        reasons.push(
          `Unilateral Impaired Head Impulse Test (Refixation Saccade on ${affectedSide} head impulse, panel d) confirms peripheral vestibular hypofunction.`
        );
      } else if (hit && isLowFps) {
        reasons.push(
          `vHIT scan did not yield diagnostic high-speed bilateral acceptance (${hit.achievedFps} Hz); cannot rule out peripheral vestibulopathy.`
        );
      }
      if (isLabyrinthitis) {
        reasons.push('Associated acute unilateral sensorineural hearing loss and ear fullness identifies Acute Labyrinthitis.');
      } else {
        reasons.push('Hearing preservation indicates Acute Vestibular Neuritis.');
      }

      recommendedActions.push('Vestibular suppressant therapy limited to acute 48-72 hour window.');
      recommendedActions.push('Early mobilization and Vestibular Rehabilitation Therapy (VRT).');
      if (isLabyrinthitis) recommendedActions.push('Urgent ENT/Audiology consultation for sudden hearing loss.');

      return {
        primarySubtype: isLabyrinthitis ? 'ACUTE_PERIPHERAL_LABYRINTHITIS' : 'ACUTE_PERIPHERAL_NEURITIS',
        confidenceScore: hitUnilateralImpaired ? 0.90 : 0.72,
        warningPriority: 'URGENT',
        isCentralRedFlagTriggered: false,
        summaryTitle: isLabyrinthitis ? 'Acute Labyrinthitis' : 'Acute Vestibular Neuritis',
        clinicalReasoning: reasons,
        titrateSummary: {
          timing: 'Acute Vestibular Syndrome (Continuous > 24h)',
          triggers: 'Spontaneous Onset (No Positional Trigger)',
          targetedExam: hitUnilateralImpaired ? `Unilateral VOR Deficit (${affectedSide} HIT Abnormal)` : 'High-FPS vHIT / HINTS Recommended',
        },
        hintsResultsSummary: {
          headImpulse: hitUnilateralImpaired
            ? `Abnormal Saccade (${affectedSide})`
            : isLowFps
            ? 'Inconclusive / Low-FPS Hardware (<120 Hz)'
            : 'Pending',
          nystagmus: hit?.nystagmusDirection || 'Unidirectional Horizontal',
          testOfSkew: 'Negative',
          interpretation: hitUnilateralImpaired ? 'PERIPHERAL PATTERN' : 'UNCONFIRMED PERIPHERAL (EXAM NEEDED)',
        },
        recommendedActions,
        disclaimer:
          'DECISION SUPPORT ONLY: Re-evaluate immediately if new cranial neuropathies, gait inability, or headache develop.',
        generatedAt: new Date().toISOString(),
      };
    }

    // =========================================================================
    // CATEGORY 3: POSITIONAL VERTIGO SCREEN (BPPV)
    // =========================================================================
    const epDays = parseFloat(intake.episodeDuration?.days || '0') || 0;
    const epHours = parseFloat(intake.episodeDuration?.hours || '0') || 0;
    const epMin = parseFloat(intake.episodeDuration?.minutes || '0') || 0;
    const epSec = parseFloat(intake.episodeDuration?.seconds || '0') || 0;
    const totalEpMin = epDays * 1440 + epHours * 60 + epMin + epSec / 60;

    const isPositionalTriggered =
      titrate.positionalRollingInBed ||
      titrate.positionalLyingDownOrLookingUp ||
      (intake.triggers.includes('Head movements') && intake.headMovementEffect === 'Triggered');

    const isBriefSpellDuration =
      titrate.briefTransientUnder1Min ||
      (intake.episodicOrPersistent === 'Episodic' &&
        (totalEpMin === 0 || totalEpMin <= 5) &&
        intake.headMovementEffect !== 'Aggravated');

    if (isPositionalTriggered && isBriefSpellDuration) {
      reasons.push(
        'Brief, transient vertigo episodes (< 1-2 minutes) triggered specifically by positional head changes (rolling in bed, lying down, looking up).'
      );
      if (hitNormalBilateral) {
        reasons.push(
          isLowFps
            ? 'Overt Head Impulse Test fixation preserved; perform formal Dix-Hallpike (low FPS cannot exclude covert saccades).'
            : 'Normal interictal Head Impulse Test (Preserved Fixation, panel b) supports canalithiasis without persistent canal paresis.'
        );
      }

      recommendedActions.push('Perform diagnostic Dix-Hallpike maneuver (posterior canal) and Supine Roll test (horizontal canal).');
      recommendedActions.push('If paroxysmal torsional upbeating nystagmus with latency is observed, treat with Epley canalith repositioning maneuver.');

      return {
        primarySubtype: 'BPPV_CANALITHIASIS',
        confidenceScore: 0.88,
        warningPriority: 'ROUTINE',
        isCentralRedFlagTriggered: false,
        summaryTitle: 'Benign Paroxysmal Positional Vertigo (BPPV)',
        clinicalReasoning: reasons,
        titrateSummary: {
          timing: 'Episodic Vestibular Syndrome (Brief < 1 min)',
          triggers: 'Positional Head Changes',
          targetedExam: 'Interictal HIT Normal -> Dix-Hallpike Maneuver Indicated',
        },
        hintsResultsSummary: {
          headImpulse: hitNormalBilateral ? 'Normal (Expected Interictally)' : 'Normal/Pending',
          nystagmus: 'Positional Latent (Dix-Hallpike Needed)',
          testOfSkew: 'Negative',
          interpretation: 'PROBABLE CANALITHIASIS',
        },
        recommendedActions,
        disclaimer: 'DECISION SUPPORT ONLY: Confirm diagnosis with positional provocative testing.',
        generatedAt: new Date().toISOString(),
      };
    }

    // =========================================================================
    // CATEGORY 4: EPISODIC SYNDROMES (Ménière's vs Vestibular Migraine)
    // =========================================================================
    if (intake.episodicOrPersistent === 'Episodic') {
      const hasMenieresFeatures =
        titrate.fluctuatingHearingLoss ||
        titrate.tinnitusOrAuralFullness ||
        intake.earSymptoms.includes('Hearing loss') ||
        intake.earSymptoms.includes('Tinnitus') ||
        intake.earSymptoms.includes('Aural fullness');

      const hasMigraineFeatures =
        titrate.personalMigraineHistory ||
        intake.comorbidities.includes('Migraine') ||
        intake.symptoms.some((s) => s.toLowerCase().includes('photophobia')) ||
        titrate.visualAuraPresent;

      if (hasMenieresFeatures && (!hasMigraineFeatures || titrate.fluctuatingHearingLoss)) {
        reasons.push(
          'Recurrent episodic vertigo lasting minutes to hours associated with unilateral fluctuating otologic symptoms (hearing loss, tinnitus, aural fullness).'
        );
        recommendedActions.push('Comprehensive audiometry evaluation (low-frequency sensorineural loss).');
        recommendedActions.push('Low-sodium diet, hydration management, and ENT referral.');

        return {
          primarySubtype: 'MENIERES_DISEASE',
          confidenceScore: 0.84,
          warningPriority: 'ROUTINE',
          isCentralRedFlagTriggered: false,
          summaryTitle: "Ménière's Disease Pattern",
          clinicalReasoning: reasons,
          titrateSummary: {
            timing: 'Episodic Vestibular Syndrome (Minutes to Hours)',
            triggers: 'Spontaneous Recurrent',
            targetedExam: 'Fluctuating Cochleovestibular Profile',
          },
          recommendedActions,
          disclaimer: 'DECISION SUPPORT ONLY: Requires formal diagnostic audiogram.',
          generatedAt: new Date().toISOString(),
        };
      }

      if (hasMigraineFeatures) {
        reasons.push(
          'Recurrent episodic vertigo associated with personal migraine history, headache, photophobia, or visual aura.'
        );
        recommendedActions.push('Trial of vestibular migraine lifestyle modifications and prophylactic therapy.');
        recommendedActions.push('Exclude cerebrovascular risk before initiating triptans or vasoconstrictive agents.');

        return {
          primarySubtype: 'VESTIBULAR_MIGRAINE',
          confidenceScore: 0.82,
          warningPriority: 'ROUTINE',
          isCentralRedFlagTriggered: false,
          summaryTitle: 'Vestibular Migraine Pattern',
          clinicalReasoning: reasons,
          titrateSummary: {
            timing: 'Episodic Vestibular Syndrome (Minutes to Hours)',
            triggers: 'Visual Motion / Stress / Migraine Precipitants',
            targetedExam: 'Migraine Co-Features / Interictal HIT Normal',
          },
          recommendedActions,
          disclaimer: 'DECISION SUPPORT ONLY: Formal diagnosis per Barany Society vestibular migraine criteria.',
          generatedAt: new Date().toISOString(),
        };
      }
    }

    // =========================================================================
    // CATEGORY 5: CHRONIC VESTIBULAR / BILATERAL / INCONCLUSIVE WORKUP
    // =========================================================================
    if (hitBilateralImpaired) {
      reasons.push(
        'Bilateral impaired Head Impulse Test (bilateral refixation saccades) suggests Bilateral Vestibulopathy or systemic ototoxicity.'
      );
      recommendedActions.push('Review exposure to aminoglycosides / platinum / loop diuretics (ototoxic agents).');
      recommendedActions.push('Order quantitative vHIT, rotational chair testing, and falls-prevention VRT.');
    } else if (isCvs) {
      reasons.push(
        'Chronic gradual persistent symptoms (>= 1 month) suggest Chronic Vestibular Syndrome (e.g., PPPD or chronic bilateral hypofunction) rather than acute vestibular syndrome.'
      );
      recommendedActions.push('Screen for PPPD visual/postural triggers, anxiety comorbidities, and formal VNG/posturography.');
    } else {
      reasons.push('Clinical profile presents overlapping or incomplete vestibular criteria.');
      recommendedActions.push('Complete formal videonystagmography (VNG) and vestibular evoked myogenic potentials (VEMP).');
      recommendedActions.push('Re-evaluate during an acute symptomatic episode.');
    }

    return {
      primarySubtype: 'INCONCLUSIVE_FURTHER_WORKUP',
      confidenceScore: hitBilateralImpaired ? 0.76 : 0.55,
      warningPriority: 'ADVISORY',
      isCentralRedFlagTriggered: false,
      summaryTitle: hitBilateralImpaired
        ? 'Bilateral Vestibular Hypofunction — Workup Indicated'
        : isCvs
        ? 'Chronic Vestibular Syndrome Pattern (PPPD / Workup)'
        : 'Inconclusive / Further Workup Indicated',
      clinicalReasoning: reasons,
      titrateSummary: {
        timing: isCvs ? 'Chronic Vestibular Syndrome (> 1 month)' : 'Indeterminate',
        triggers: intake.triggers.length > 0 ? intake.triggers.join(', ') : 'Unclear',
        targetedExam: 'Comprehensive Neuro-Otology Battery',
      },
      recommendedActions,
      disclaimer: 'DECISION SUPPORT ONLY: Algorithmic screening requires specialist neuro-otologic correlation.',
      generatedAt: new Date().toISOString(),
    };
  }
}
