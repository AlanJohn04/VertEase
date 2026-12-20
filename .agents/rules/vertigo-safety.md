---
trigger: always_on
description: Clinical safety guardrails for VertEase Vertigo Screening and Subtype Classification
---

# VertEase Clinical Safety & Decision-Support Guardrails

## 1. Decision-Support Only / Non-Diagnostic Disclaimer
- All classification outputs, test metrics, and subtype evaluations produced by this system are strictly for **clinical decision support** and do not constitute a definitive medical diagnosis.
- The UI MUST prominently display the non-diagnostic disclaimer in all examination and classification views:
  > *"Decision Support Only — This tool is intended for clinician assistance and does not replace comprehensive medical judgment or neuro-otologic consultation."*

## 2. Low-FPS Safety Guard (< 120 Hz)
- High-velocity Head Impulse Testing requires temporal resolution adequate to differentiate normal compensatory VOR from rapid refixation saccades.
- If the camera stream achieves $< 120\text{ Hz}$ true frame delivery:
  1. A persistent, non-dismissible amber warning MUST be displayed:
     > *"⚠️ Low-FPS Hardware Warning (<120 Hz): Covert saccades (<100 ms) and fine slow-phase nystagmus velocity cannot be reliably excluded. Normal test results at low frame rates CANNOT be used to rule out peripheral vestibulopathy."*
  2. The classifier MUST NOT label any low-FPS test as ruling out peripheral vestibulopathy.

## 3. Urgent Central / Stroke Warning Priority (HINTS to INFARCT)
- In patients presenting with continuous Acute Vestibular Syndrome (AVS), a **NORMAL Head Impulse Test** (preserved fixation) is a strong paradoxical indicator of a potential **central cerebellar/brainstem stroke (PICA/AICA infarction)** sparing the peripheral reflex arch.
- If ANY "Dangerous D" red flag (dysmetria, diplopia, dysarthria, dysphagia, dysphonia, inability to stand/walk unassisted, sudden/severe occipital/neck pain) or central ocular motor sign (direction-changing nystagmus, vertical skew deviation) is present, the system MUST immediately trigger the **URGENT CENTRAL / STROKE WARNING** overriding peripheral considerations.

## 4. Raw Trace Persistence & Zero Silent Overrides
- Raw eye-in-head gaze offsets, head angular velocity time series, and frame timestamps MUST be persisted in `patient.medical_data.hitData` alongside any clinician annotations.
- Automated classifications MUST NEVER silently discard or overwrite clinician overrides. Any manual override by the clinician (`Preserved Fixation`, `Refixation Saccade`, `Artifact`) must be logged with an immutable clinician audit timestamp and rationale.

