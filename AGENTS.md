# VertEase Agent & Clinical Development Guidelines

## Project Overview
VertEase is a clinical screening, decision support, and subtype classification platform for vestibular disorders.

## Safety & Decision-Support Directives
1. **Clinical Decision Support Only**:
   - The application does NOT provide automated definitive diagnosis.
   - All AI, vision, and rule-based classifier outputs MUST be marked clearly as decision support.
2. **Low-FPS Hardware Gating**:
   - For camera-based Head Impulse Testing (HIT), when true frame delivery is below 120 Hz, an explicit warning must be displayed stating that covert saccades cannot be excluded, and a normal result cannot rule out peripheral vestibulopathy.
3. **Emergency Red Flag Prioritization**:
   - Any "Dangerous D" (dysmetria, diplopia, dysarthria, dysphagia, dysphonia, inability to stand/walk unassisted, sudden thunderclap/neck pain) or normal HIT in acute continuous vertigo triggers an immediate URGENT CENTRAL / STROKE WARNING.
4. **Data Integrity & Traceability**:
   - Raw video metadata, calculated kinematics, and clinician audit logs must be persisted.
   - Clinician overrides must never be silently superseded by algorithmic estimates.

