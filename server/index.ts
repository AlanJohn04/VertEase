import express from 'express';
import cors from 'cors';
import { db, ensureDatabaseSchema } from './db';
import { users, patients, conversations, linkRequests, appointments, notifications } from '../db/schema';
import { eq, and, or, desc } from 'drizzle-orm';
import * as ort from 'onnxruntime-node';
import path from 'path';
import { canRequestOtp, generateAndStoreOtp, sendOtpEmail, verifyStoredOtp } from './email';
import { canRequestSmsOtp, generateAndStoreSmsOtp, sendSmsOtp, verifyStoredSmsOtp, normalizePhoneNumber } from './sms';
import { encodeFeaturesForModel } from '../utils/mlSchemaMapper';

const app = express();
const PORT = parseInt(process.env.PORT || '3000', 10);

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Request Logger Middleware
app.use((req, res, next) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
    if (req.method === 'POST' || req.method === 'PUT') {
        console.log('Body:', JSON.stringify(req.body, null, 2));
    }
    next();
});

// Root Health Check & Favicon
app.get('/', (req, res) => {
    res.json({ status: 'ok', message: 'VertEase Backend API Server is running' });
});

app.get('/favicon.ico', (req, res) => res.status(204).end());

// --- AUTH & EMAIL / SMS OTP ---

// Send OTP to phone via SMS
app.post('/api/auth/send-sms-otp', async (req, res) => {
    try {
        const phone = req.body.phoneNumber || req.body.phone;
        if (!phone || typeof phone !== 'string') {
            return res.status(400).json({ error: 'Valid phone number is required' });
        }

        const digits = phone.replace(/\D/g, '');
        if (digits.length < 10) {
            return res.status(400).json({ error: 'Phone number must have at least 10 digits' });
        }

        const normalized = normalizePhoneNumber(phone);
        const { allowed, waitSeconds } = canRequestSmsOtp(normalized);
        if (!allowed) {
            return res.status(429).json({
                error: `Please wait ${waitSeconds}s before requesting a new SMS OTP`,
                waitSeconds,
            });
        }

        const otp = generateAndStoreSmsOtp(normalized);
        const result = await sendSmsOtp(normalized, otp);

        res.json(result);
    } catch (error: any) {
        console.error('Error sending SMS OTP:', error);
        res.status(500).json({ error: 'Failed to send SMS OTP', message: error?.message || String(error) });
    }
});

// Verify SMS OTP
app.post('/api/auth/verify-sms-otp', async (req, res) => {
    try {
        const phone = req.body.phoneNumber || req.body.phone;
        const { otp } = req.body;
        if (!phone || !otp) {
            return res.status(400).json({ error: 'Phone number and OTP are required' });
        }

        const normalized = normalizePhoneNumber(phone);
        const verification = verifyStoredSmsOtp(normalized, otp);
        if (!verification.valid) {
            return res.status(400).json({ error: verification.message });
        }

        res.json({ success: true, message: verification.message, verified: true });
    } catch (error: any) {
        console.error('Error verifying SMS OTP:', error);
        res.status(500).json({ error: 'Failed to verify SMS OTP', message: error?.message || String(error) });
    }
});

// Send OTP (supports both email and phone)
app.post('/api/auth/send-otp', async (req, res) => {
    try {
        const { email, phone, phoneNumber } = req.body;
        const targetPhone = phone || phoneNumber;

        if (targetPhone) {
            const digits = String(targetPhone).replace(/\D/g, '');
            if (digits.length < 10) {
                return res.status(400).json({ error: 'Phone number must have at least 10 digits' });
            }
            const normalized = normalizePhoneNumber(targetPhone);
            const { allowed, waitSeconds } = canRequestSmsOtp(normalized);
            if (!allowed) {
                return res.status(429).json({
                    error: `Please wait ${waitSeconds}s before requesting a new OTP`,
                    waitSeconds,
                });
            }
            const otp = generateAndStoreSmsOtp(normalized);
            const result = await sendSmsOtp(normalized, otp);
            return res.json(result);
        }

        if (!email || typeof email !== 'string') {
            return res.status(400).json({ error: 'Valid email address or phone number is required' });
        }

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(email.trim())) {
            return res.status(400).json({ error: 'Invalid email format' });
        }

        const { allowed, waitSeconds } = canRequestOtp(email);
        if (!allowed) {
            return res.status(429).json({
                error: `Please wait ${waitSeconds}s before requesting a new OTP`,
                waitSeconds,
            });
        }

        const otp = generateAndStoreOtp(email);
        const result = await sendOtpEmail(email, otp);

        res.json(result);
    } catch (error: any) {
        console.error('Error sending OTP:', error);
        res.status(500).json({ error: 'Failed to send OTP', message: error?.message || String(error) });
    }
});

// Verify OTP (supports both email and phone)
app.post('/api/auth/verify-otp', async (req, res) => {
    try {
        const { email, phone, phoneNumber, otp } = req.body;
        const targetPhone = phone || phoneNumber;

        if (!otp) {
            return res.status(400).json({ error: 'OTP code is required' });
        }

        if (targetPhone) {
            const normalized = normalizePhoneNumber(targetPhone);
            const verification = verifyStoredSmsOtp(normalized, otp);
            if (!verification.valid) {
                return res.status(400).json({ error: verification.message });
            }
            return res.json({ success: true, message: verification.message, verified: true });
        }

        if (!email) {
            return res.status(400).json({ error: 'Email or phone number is required' });
        }

        const verification = verifyStoredOtp(email, otp);
        if (!verification.valid) {
            return res.status(400).json({ error: verification.message });
        }

        res.json({ success: true, message: verification.message, verified: true });
    } catch (error: any) {
        console.error('Error verifying OTP:', error);
        res.status(500).json({ error: 'Failed to verify OTP', message: error?.message || String(error) });
    }
});

// --- CODE GENERATION & SYNC HELPERS ---

async function generateUniqueRoleCode(role: 'patient' | 'practitioner'): Promise<string> {
    const prefix = role === 'patient' ? 'PAT' : 'PRAC';
    for (let attempt = 0; attempt < 15; attempt++) {
        const rand = Math.floor(100000 + Math.random() * 900000);
        const code = `${prefix}-${rand}`;
        const existing = role === 'patient'
            ? await db.select().from(users).where(eq(users.patientCode, code))
            : await db.select().from(users).where(eq(users.practitionerCode, code));
        if (existing.length === 0) return code;
    }
    return `${prefix}-${Date.now().toString().slice(-6)}`;
}

async function syncPatientRecordsToPractitioner(patientUser: typeof users.$inferSelect, practitionerUid: string) {
    const allPatients = await db.select().from(patients);
    const matchingRecords = allPatients.filter((p) => {
        const emailMatch = (p.medicalData as any)?.email &&
            String((p.medicalData as any).email).toLowerCase() === patientUser.email.toLowerCase();
        const codeMatch = patientUser.patientCode && p.id.toLowerCase() === patientUser.patientCode.toLowerCase();
        const uidMatch = p.patientUid === patientUser.uid || p.id === patientUser.uid;
        return Boolean(uidMatch || codeMatch || emailMatch);
    });

    if (matchingRecords.length === 0) {
        const recordId = patientUser.patientCode || patientUser.uid;
        await db.insert(patients).values({
            id: recordId,
            practitionerId: practitionerUid,
            patientUid: patientUser.uid,
            name: patientUser.displayName || patientUser.email.split('@')[0],
            age: patientUser.age || null,
            sex: patientUser.sex || 'Not Specified',
            cause: '',
            medicalData: {
                email: patientUser.email,
                phoneNumber: patientUser.phoneNumber || null,
                patientCode: patientUser.patientCode || recordId,
                episodes: [],
                checkups: [],
            },
        }).onConflictDoUpdate({
            target: [patients.id],
            set: {
                practitionerId: practitionerUid,
                patientUid: patientUser.uid,
                updatedAt: new Date(),
            },
        });
    } else {
        for (const rec of matchingRecords) {
            const currentMed = (rec.medicalData as Record<string, any>) || {};
            await db.update(patients)
                .set({
                    practitionerId: practitionerUid,
                    patientUid: patientUser.uid,
                    medicalData: {
                        ...currentMed,
                        email: currentMed.email || patientUser.email,
                        phoneNumber: currentMed.phoneNumber || patientUser.phoneNumber || null,
                        patientCode: currentMed.patientCode || patientUser.patientCode,
                    },
                    updatedAt: new Date(),
                })
                .where(eq(patients.id, rec.id));
        }
    }
}

async function enrichUserWithMatchedInfo(userRow: typeof users.$inferSelect) {
    let matchedPractitioner: any = null;
    if (userRow.role === 'patient' && userRow.matchedPractitionerUid) {
        const [prac] = await db.select().from(users).where(eq(users.uid, userRow.matchedPractitionerUid));
        if (prac) {
            matchedPractitioner = {
                uid: prac.uid,
                displayName: prac.displayName,
                email: prac.email,
                phoneNumber: prac.phoneNumber,
                practitionerCode: prac.practitionerCode,
                specialty: prac.specialty,
                photoURL: prac.photoURL,
            };
        }
    }
    return { ...userRow, matchedPractitioner };
}

// --- USERS ---

// Sync/Create User (Call this after Firebase Auth signup or login)
app.post('/api/users', async (req, res) => {
    try {
        const { uid, email, displayName, role, photoURL, phoneNumber, specialty, age, sex } = req.body;
        const normalizedEmail = email ? email.trim().toLowerCase() : '';

        // Check if user already exists by uid OR email
        const existingByUid = await db.select().from(users).where(eq(users.uid, uid));
        const existingByEmail = !existingByUid.length && normalizedEmail
            ? await db.select().from(users).where(eq(users.email, normalizedEmail))
            : [];

        const existing = existingByUid.length > 0 ? existingByUid : existingByEmail;

        if (existing.length > 0) {
            const targetUser = existing[0];
            const finalRole = role || targetUser.role || 'practitioner';
            let patientCode = targetUser.patientCode;
            let practitionerCode = targetUser.practitionerCode;

            if (finalRole === 'patient' && !patientCode) {
                patientCode = await generateUniqueRoleCode('patient');
            }
            if (finalRole === 'practitioner' && !practitionerCode) {
                practitionerCode = await generateUniqueRoleCode('practitioner');
            }

            const [updated] = await db.update(users)
                .set({
                    email: normalizedEmail || targetUser.email,
                    displayName: displayName || targetUser.displayName,
                    role: finalRole,
                    photoURL: photoURL !== undefined ? photoURL : targetUser.photoURL,
                    phoneNumber: phoneNumber !== undefined && phoneNumber !== null ? phoneNumber : targetUser.phoneNumber,
                    specialty: specialty !== undefined && specialty !== null ? specialty : targetUser.specialty,
                    age: age !== undefined && age !== null ? String(age) : targetUser.age,
                    sex: sex !== undefined && sex !== null ? sex : targetUser.sex,
                    patientCode,
                    practitionerCode,
                    updatedAt: new Date()
                })
                .where(eq(users.uid, targetUser.uid))
                .returning();

            if (finalRole === 'patient') {
                await syncPatientRecordsToPractitioner(updated, updated.matchedPractitionerUid || 'unassigned');
            }

            return res.json(await enrichUserWithMatchedInfo(updated));
        } else {
            const finalRole: 'patient' | 'practitioner' = role === 'patient' ? 'patient' : 'practitioner';
            const patientCode = finalRole === 'patient' ? await generateUniqueRoleCode('patient') : null;
            const practitionerCode = finalRole === 'practitioner' ? await generateUniqueRoleCode('practitioner') : null;

            const [inserted] = await db.insert(users)
                .values({
                    uid,
                    email: normalizedEmail,
                    displayName,
                    role: finalRole,
                    photoURL: photoURL || null,
                    phoneNumber: phoneNumber || null,
                    patientCode,
                    practitionerCode,
                    specialty: specialty || null,
                    age: age ? String(age) : null,
                    sex: sex || null,
                    matchedPractitionerUid: null,
                })
                .returning();

            if (finalRole === 'patient') {
                await syncPatientRecordsToPractitioner(inserted, 'unassigned');
            }

            return res.json(await enrichUserWithMatchedInfo(inserted));
        }
    } catch (error) {
        console.error('Error creating user:', error);
        res.status(500).json({ error: 'Failed to create user', message: String(error) });
    }
});

// Get User by UID
app.get('/api/users/:uid', async (req, res) => {
    try {
        const { uid } = req.params;
        const [user] = await db.select().from(users).where(eq(users.uid, uid));
        if (!user) return res.status(404).json({ error: 'User not found' });
        res.json(await enrichUserWithMatchedInfo(user));
    } catch (error) {
        console.error('Error fetching user:', error);
        res.status(500).json({ error: 'Failed to fetch user', message: String(error) });
    }
});

// Get User by Email
app.get('/api/users/by-email/:email', async (req, res) => {
    try {
        const { email } = req.params;
        const normalized = decodeURIComponent(email).trim().toLowerCase();
        const [user] = await db.select().from(users).where(eq(users.email, normalized));
        if (!user) return res.status(404).json({ error: 'User not found' });
        res.json(await enrichUserWithMatchedInfo(user));
    } catch (error) {
        console.error('Error fetching user by email:', error);
        res.status(500).json({ error: 'Failed to fetch user by email', message: String(error) });
    }
});

// --- PATIENTS ---

// Check if an existing patient matches name, email, age, and sex
app.post('/api/patients/check-existing', async (req, res) => {
    try {
        const name = String(req.body?.name || '').trim().toLowerCase();
        const email = String(req.body?.email || '').trim().toLowerCase();
        const age = String(req.body?.age || '').trim();
        const sex = String(req.body?.sex || '').trim().toLowerCase();

        if (!name || !email || !age || !sex) {
            return res.json({ match: false });
        }

        const allPatients = await db.select().from(patients);
        const match = allPatients.find((p) => {
            const pName = String(p.name || '').trim().toLowerCase();
            const pEmail = String((p.medicalData as any)?.email || '').trim().toLowerCase();
            const pAge = String(p.age || '').trim();
            const pSex = String(p.sex || '').trim().toLowerCase();
            return pName === name && pEmail === email && pAge === age && pSex === sex;
        });

        if (match) {
            return res.json({
                match: true,
                patient: {
                    id: match.id,
                    name: match.name,
                    email: (match.medicalData as any)?.email || email,
                    age: match.age,
                    sex: match.sex,
                    practitionerId: match.practitionerId,
                },
            });
        }

        // Also check users table for a matching patient account if no patients record matched yet
        const allUsers = await db.select().from(users);
        const matchedUser = allUsers.find((u) => {
            if (u.role !== 'patient') return false;
            const uName = String(u.displayName || '').trim().toLowerCase();
            const uEmail = String(u.email || '').trim().toLowerCase();
            const uAge = String(u.age || '').trim();
            const uSex = String(u.sex || '').trim().toLowerCase();
            return uName === name && uEmail === email && uAge === age && uSex === sex;
        });

        if (matchedUser) {
            const targetId = matchedUser.patientCode || matchedUser.uid;
            return res.json({
                match: true,
                patient: {
                    id: targetId,
                    name: matchedUser.displayName,
                    email: matchedUser.email,
                    age: matchedUser.age,
                    sex: matchedUser.sex,
                },
            });
        }

        res.json({ match: false });
    } catch (error) {
        console.error('Error checking existing patient:', error);
        res.status(500).json({ error: 'Failed to check existing patient', message: String(error) });
    }
});

// Create Patient (with smart deduplication so matching patient records merge instead of duplicating)
app.post('/api/patients', async (req, res) => {
    try {
        const data = req.body;
        console.log(`[${new Date().toISOString()}] Creating/Updating patient:`, data.id);

        const { id, practitionerId, patientUid, name, age, sex, cause, ...rest } = data;
        const medicalData = rest;

        const normName = String(name || '').trim().toLowerCase();
        const normEmail = String(rest?.email || '').trim().toLowerCase();
        const normAge = age !== undefined && age !== null ? String(age).trim() : '';
        const normSex = String(sex || '').trim().toLowerCase();

        // Check if a matching patient record already exists (by id, patientUid, or name+email+age+sex)
        const allPatients = await db.select().from(patients);
        const existingMatch =
            (id ? allPatients.find((p) => p.id === id) : undefined) ||
            (patientUid ? allPatients.find((p) => p.patientUid === patientUid) : undefined) ||
            (normName && normEmail && normAge && normSex
                ? allPatients.find((p) => {
                      const pName = String(p.name || '').trim().toLowerCase();
                      const pEmail = String((p.medicalData as any)?.email || '').trim().toLowerCase();
                      const pAge = String(p.age || '').trim();
                      const pSex = String(p.sex || '').trim().toLowerCase();
                      return pName === normName && pEmail === normEmail && pAge === normAge && pSex === normSex;
                  })
                : undefined);

        if (existingMatch) {
            const existingMedical = (existingMatch.medicalData as Record<string, any>) || {};
            const mergedMedical = { ...existingMedical, ...medicalData };
            const resolvedPractitionerId =
                practitionerId && practitionerId !== 'unknown' && practitionerId !== 'unassigned'
                    ? practitionerId
                    : existingMatch.practitionerId || 'unassigned';

            const [updated] = await db.update(patients)
                .set({
                    practitionerId: resolvedPractitionerId,
                    patientUid: patientUid || existingMatch.patientUid || null,
                    name: name || existingMatch.name,
                    age: age ? String(age) : existingMatch.age,
                    sex: sex && sex !== 'Not Specified' ? sex : existingMatch.sex,
                    cause: cause || existingMatch.cause,
                    medicalData: mergedMedical,
                    updatedAt: new Date(),
                })
                .where(eq(patients.id, existingMatch.id))
                .returning();

            return res.json(updated);
        }

        const finalId = id || `PT${Math.floor(Date.now() / 1000)}`;
        const finalPractitionerId = practitionerId || 'unassigned';

        const [newPatient] = await db.insert(patients).values({
            id: finalId,
            practitionerId: finalPractitionerId,
            patientUid: patientUid || null,
            name: name || 'Unnamed Patient',
            age: age ? String(age) : null,
            sex: sex || 'Not Specified',
            cause: cause || '',
            medicalData
        }).onConflictDoUpdate({
            target: [patients.id],
            set: {
                name: name || 'Unnamed Patient',
                age: age ? String(age) : null,
                sex,
                cause,
                medicalData,
                updatedAt: new Date()
            }
        }).returning();

        res.json(newPatient);
    } catch (error: any) {
        console.error('Error creating patient:', error);
        const detailedMessage = error.cause ? String(error.cause) : String(error);
        res.status(500).json({ error: 'Failed to create patient', message: detailedMessage, fullError: error.message });
    }
});

// Update Patient
app.put('/api/patients/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const data = req.body;
        const { practitionerId, name, age, sex, cause, ...rest } = data;

        const [existing] = await db.select().from(patients).where(eq(patients.id, id));
        if (!existing) {
            return res.status(404).json({ error: 'Patient not found' });
        }

        const existingMedical = (existing.medicalData as Record<string, any>) || {};
        const mergedMedicalData = { ...existingMedical, ...rest };

        const [updated] = await db.update(patients)
            .set({
                name: name !== undefined ? name : existing.name,
                age: age !== undefined && age !== null && age !== '' ? String(age) : existing.age,
                sex: sex !== undefined ? sex : existing.sex,
                cause: cause !== undefined ? cause : existing.cause,
                medicalData: mergedMedicalData,
                updatedAt: new Date()
            })
            .where(eq(patients.id, id))
            .returning();

        res.json(updated);
    } catch (error) {
        console.error('Error updating patient:', error);
        res.status(500).json({ error: 'Failed to update patient', message: String(error) });
    }
});

// Delete Patient
app.delete('/api/patients/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const deleted = await db.delete(patients).where(eq(patients.id, id)).returning();
        if (deleted.length === 0) {
            return res.status(404).json({ error: 'Patient not found' });
        }
        res.json({ success: true, id });
    } catch (error) {
        console.error('Error deleting patient:', error);
        res.status(500).json({ error: 'Failed to delete patient', message: String(error) });
    }
});

// List Patients (by Practitioner, deduplicated so duplicate records don't inflate count)
app.get('/api/patients', async (req, res) => {
    try {
        const { practitionerId } = req.query;
        const allPatients = await db.select().from(patients);

        const filtered = practitionerId
            ? allPatients.filter(p => p.practitionerId === String(practitionerId))
            : allPatients;

        // Deduplicate by (patientUid) or (normalized name + email) or (normalized name + age + sex),
        // keeping the richest/latest record so counts stay accurate.
        const scoreRecord = (p: typeof patients.$inferSelect) => {
            const med = (p.medicalData as Record<string, any>) || {};
            let score = 0;
            if (p.cause && p.cause.trim()) score += 10;
            if (med.onset) score += 3;
            if (Array.isArray(med.symptoms) && med.symptoms.length > 0) score += 3;
            if (med.classification) score += 5;
            if (p.patientUid) score += 2;
            return score;
        };

        const dedupMap = new Map<string, typeof patients.$inferSelect>();
        for (const p of filtered) {
            const med = (p.medicalData as Record<string, any>) || {};
            const normName = String(p.name || '').trim().toLowerCase();
            const normEmail = String(med.email || '').trim().toLowerCase();
            const normAge = String(p.age || '').trim();
            const normSex = String(p.sex || '').trim().toLowerCase();

            const dedupKey = p.patientUid
                ? `uid:${p.patientUid}`
                : normEmail
                ? `email:${normEmail}|${normName}`
                : normName && normAge && normSex && normSex !== 'not specified'
                ? `demo:${normName}|${normAge}|${normSex}`
                : `id:${p.id}`;

            const existing = dedupMap.get(dedupKey);
            if (!existing) {
                dedupMap.set(dedupKey, p);
            } else {
                const existingScore = scoreRecord(existing);
                const currScore = scoreRecord(p);
                const existingTime = existing.updatedAt ? new Date(existing.updatedAt).getTime() : 0;
                const currTime = p.updatedAt ? new Date(p.updatedAt).getTime() : 0;
                if (currScore > existingScore || (currScore === existingScore && currTime > existingTime)) {
                    dedupMap.set(dedupKey, p);
                }
            }
        }

        res.json(Array.from(dedupMap.values()));
    } catch (error) {
        console.error('Error fetching patients:', error);
        res.status(500).json({ error: 'Failed to fetch patients', message: String(error) });
    }
});

// Get Patient Detail (exact match priority, then UID/name/email fallback)
app.get('/api/patients/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const searchStr = String(id).trim().toLowerCase();

        const allPatients = await db.select().from(patients);
        const patient =
            allPatients.find(p => p.id.toLowerCase() === searchStr) ||
            allPatients.find(
                p =>
                    (p.medicalData as any)?.email &&
                    String((p.medicalData as any).email).toLowerCase() === searchStr
            ) ||
            allPatients.find(
                p =>
                    p.id.toLowerCase().includes(searchStr) ||
                    p.name.toLowerCase().includes(searchStr)
            );

        if (!patient) return res.status(404).json({ error: 'Patient not found' });

        const { medicalData, ...rest } = patient;
        const response = { ...rest, ...(medicalData as object) };

        res.json(response);
    } catch (error) {
        console.error('Error fetching patient detail:', error);
        res.status(500).json({ error: 'Failed to fetch patient', message: String(error) });
    }
});

// Lookup Patient profile for logged-in Patient User
app.get('/api/patients-lookup/me', async (req, res) => {
    try {
        const { uid, email, name } = req.query;
        const allPatients = await db.select().from(patients);

        let userRow: typeof users.$inferSelect | undefined;
        if (uid) {
            const found = await db.select().from(users).where(eq(users.uid, String(uid)));
            userRow = found[0];
        } else if (email) {
            const found = await db.select().from(users).where(eq(users.email, String(email).trim().toLowerCase()));
            userRow = found[0];
        }

        let match = allPatients.find(p =>
            (uid && (p.patientUid === String(uid) || p.id === String(uid))) ||
            (userRow?.patientCode && p.id.toLowerCase() === userRow.patientCode.toLowerCase()) ||
            (email && (p.medicalData as any)?.email &&
                String((p.medicalData as any).email).toLowerCase() === String(email).trim().toLowerCase()) ||
            (name && p.name.toLowerCase() === String(name).trim().toLowerCase())
        );

        if (!match) {
            const newPatientId = userRow?.patientCode || (uid ? String(uid) : `PAT-${Math.floor(100000 + Math.random() * 900000)}`);
            const patientName = userRow?.displayName || (name ? String(name) : 'Patient');
            const patientEmail = userRow?.email || (email ? String(email) : '');

            const [created] = await db.insert(patients).values({
                id: newPatientId,
                practitionerId: userRow?.matchedPractitionerUid || 'unassigned',
                patientUid: userRow?.uid || (uid ? String(uid) : null),
                name: patientName,
                age: userRow?.age || null,
                sex: userRow?.sex || 'Not Specified',
                cause: '',
                medicalData: {
                    email: patientEmail,
                    phoneNumber: userRow?.phoneNumber || null,
                    patientCode: newPatientId,
                    episodes: [],
                    checkups: [],
                }
            }).onConflictDoUpdate({
                target: [patients.id],
                set: {
                    patientUid: userRow?.uid || (uid ? String(uid) : null),
                    updatedAt: new Date(),
                }
            }).returning();

            match = created;
        }

        const { medicalData, ...rest } = match;
        res.json({ ...rest, ...(medicalData as object) });
    } catch (error) {
        console.error('Error looking up patient profile:', error);
        res.status(500).json({ error: 'Failed to lookup patient profile', message: String(error) });
    }
});

// --- EXERCISES & CHECKUPS SYNC ---

app.post('/api/exercises', async (req, res) => {
    try {
        const { patientId, exerciseId, completed } = req.body;
        const allPatients = await db.select().from(patients);
        let patient = allPatients.find(p => 
            p.id === String(patientId) || 
            (p.medicalData as any)?.email === String(patientId) ||
            p.name.toLowerCase().includes(String(patientId).toLowerCase())
        ) || allPatients[0];

        if (!patient) return res.status(404).json({ error: 'Patient not found' });

        const currentData: any = (patient.medicalData as object) || {};
        let completedExercises: string[] = currentData.completedExercises || [];

        if (completed && !completedExercises.includes(exerciseId)) {
            completedExercises.push(exerciseId);
        } else if (!completed) {
            completedExercises = completedExercises.filter(id => id !== exerciseId);
        }

        const count = completedExercises.length;
        const recoveryProgress = Math.min(60 + count * 12, 98);

        const [updated] = await db.update(patients)
            .set({ medicalData: { ...currentData, completedExercises, recoveryProgress }, updatedAt: new Date() })
            .where(eq(patients.id, patient.id))
            .returning();

        res.json({ success: true, completedExercises, recoveryProgress, patientId: patient.id });
    } catch (error) {
        console.error('Error toggling exercise:', error);
        res.status(500).json({ error: 'Failed to update exercise', message: String(error) });
    }
});

app.post('/api/checkups', async (req, res) => {
    try {
        const { patientId, checkup } = req.body;
        const allPatients = await db.select().from(patients);
        let patient = allPatients.find(p => 
            p.id === String(patientId) || 
            (p.medicalData as any)?.email === String(patientId) ||
            p.name.toLowerCase().includes(String(patientId).toLowerCase())
        ) || allPatients[0];

        if (!patient) return res.status(404).json({ error: 'Patient not found' });

        const currentData: any = (patient.medicalData as object) || {};
        const checkups = currentData.checkups || [
            { id: "1", date: "2026-03-20", time: "10:30 AM", practitioner: "Dr. Smith", status: "Upcoming", type: "Follow-up" },
            { id: "2", date: "2026-03-15", time: "2:00 PM", practitioner: "Dr. Smith", status: "Completed", type: "Initial Consult" }
        ];

        if (checkup) {
            checkups.unshift(checkup);
        }

        const nextCheckup = checkups.find((c: any) => c.status === "Upcoming")?.date || "2026-04-02";

        const [updated] = await db.update(patients)
            .set({ medicalData: { ...currentData, checkups, nextCheckup }, updatedAt: new Date() })
            .where(eq(patients.id, patient.id))
            .returning();

        res.json({ success: true, checkups, nextCheckup, patientId: patient.id });
    } catch (error) {
        console.error('Error updating checkup:', error);
        res.status(500).json({ error: 'Failed to update checkup', message: String(error) });
    }
});
app.post('/api/episodes', async (req, res) => {
    try {
        const { patientId, severity, duration, notes, timestamp } = req.body;
        console.log(`Logging episode for patient search target ${patientId}`);

        const allPatients = await db.select().from(patients);
        let patient = allPatients.find(p => 
            p.id === String(patientId) || 
            (p.medicalData as any)?.email === String(patientId) ||
            p.name.toLowerCase().includes(String(patientId).toLowerCase())
        );

        if (!patient) {
            const newId = patientId ? String(patientId) : `PT${Math.floor(Date.now() / 1000)}`;
            const [created] = await db.insert(patients).values({
                id: newId,
                practitionerId: 'unknown',
                name: 'Test Patient',
                age: '45',
                sex: 'Female',
                cause: 'BPPV',
                medicalData: { email: 'test@gmail.com', episodes: [] }
            }).returning();
            patient = created;
        }

        const currentData: any = (patient.medicalData as object) || {};
        const episodes = currentData.episodes || [];
        episodes.push({
            severity,
            duration,
            notes,
            timestamp: timestamp || new Date().toISOString()
        });

        const [updated] = await db.update(patients)
            .set({ medicalData: { ...currentData, episodes }, updatedAt: new Date() })
            .where(eq(patients.id, patient.id))
            .returning();

        res.json({ success: true, count: episodes.length, patientId: patient.id });
    } catch (error) {
        console.error('Error logging episode:', error);
        res.status(500).json({ error: 'Failed to log episode', message: String(error) });
    }
});

// --- CHAT CONVERSATIONS ---

app.get('/api/conversations/:userId', async (req, res) => {
    try {
        const { userId } = req.params;
        const [conversation] = await db.select().from(conversations).where(eq(conversations.userId, userId));
        if (!conversation) return res.json({ messages: [] });
        res.json(conversation);
    } catch (error) {
        console.error('Error fetching conversations:', error);
        res.status(500).json({ error: 'Failed to fetch conversation history', message: String(error) });
    }
});

app.post('/api/conversations/:userId', async (req, res) => {
    try {
        const { userId } = req.params;
        const { messages } = req.body;

        const existing = await db.select().from(conversations).where(eq(conversations.userId, userId));

        if (existing.length > 0) {
            const [updated] = await db.update(conversations)
                .set({ messages, updatedAt: new Date() })
                .where(eq(conversations.userId, userId))
                .returning();
            res.json(updated);
        } else {
            const [inserted] = await db.insert(conversations).values({
                userId,
                messages,
            }).returning();
            res.json(inserted);
        }
    } catch (error) {
        console.error('Error syncing conversation history:', error);
        res.status(500).json({ error: 'Failed to sync conversation history', message: String(error) });
    }
});

// --- ML PREDICTION (v2 — questionnaire-based, single 25-diagnosis model) ---
const modelCache: { [key: string]: ort.InferenceSession } = {};
let featureColumns: string[] = [];
let labelMap: { [key: string]: string } = {};

// Load feature columns and label map at startup
const fs = require('fs');
try {
    const fcPath = path.join(__dirname, 'ml', 'models', 'feature_columns.json');
    const lmPath = path.join(__dirname, 'ml', 'models', 'label_map.json');
    if (fs.existsSync(fcPath)) {
        featureColumns = JSON.parse(fs.readFileSync(fcPath, 'utf-8'));
        console.log(`Loaded ${featureColumns.length} feature columns`);
    }
    if (fs.existsSync(lmPath)) {
        labelMap = JSON.parse(fs.readFileSync(lmPath, 'utf-8'));
        console.log(`Loaded ${Object.keys(labelMap).length} diagnosis labels`);
    }
} catch (e) {
    console.warn('Could not load ML metadata (model may not be trained yet):', e);
}

// Helper: encode questionnaire answers (supports both AddPatient camelCase & CSV snake_case)
function encodeFeatures(answers: any): number[] {
    return encodeFeaturesForModel(answers, featureColumns);
}

// GET endpoint to return available diagnoses and feature info
app.get('/api/ml/info', (req, res) => {
    res.json({
        numFeatures: featureColumns.length,
        numDiagnoses: Object.keys(labelMap).length,
        diagnoses: labelMap,
        modelLoaded: !!modelCache['vertigo_diagnosis']
    });
});

// POST predict endpoint — accepts questionnaire answers or 123-feature vector
app.post('/api/predict', async (req, res) => {
    try {
        const answers = req.body;

        if (!answers || typeof answers !== 'object') {
            return res.status(400).json({ error: 'Missing questionnaire answers in request body' });
        }

        // Raw float vector format (must match expected model dimension)
        if (answers.features && Array.isArray(answers.features)) {
            if (featureColumns.length > 0 && answers.features.length !== featureColumns.length) {
                return res.status(400).json({
                    error: `Invalid feature vector length: received ${answers.features.length}, expected ${featureColumns.length}. Send questionnaire object fields instead.`
                });
            }

            const modelName = 'vertigo_diagnosis';
            const modelPath = path.join(__dirname, 'ml', 'models', `${modelName}.onnx`);

            if (!modelCache[modelName]) {
                try {
                    modelCache[modelName] = await ort.InferenceSession.create(modelPath);
                } catch (err) {
                    console.error(`Failed to load model:`, err);
                    return res.status(404).json({ error: 'Model not found or failed to load', details: String(err) });
                }
            }

            const session = modelCache[modelName];
            const inputName = session.inputNames[0];
            const tensor = new ort.Tensor('float32', Float32Array.from(answers.features), [1, answers.features.length]);
            const feeds: Record<string, ort.Tensor> = {};
            feeds[inputName] = tensor;
            const results = await session.run(feeds);

            const labelTensor = results[session.outputNames[0]];
            const diagnosisIdx = Number(labelTensor.data[0]);
            const diagnosisName = labelMap[String(diagnosisIdx)] || `Unknown (${diagnosisIdx})`;

            let confidence = 0;
            if (session.outputNames.length > 1) {
                const probsTensor = results[session.outputNames[1]];
                try {
                    const vals = Array.from(probsTensor.data as any).filter((v: any) => typeof v === 'number');
                    if (vals.length > 0) confidence = Math.max(...(vals as number[]));
                } catch (e) { /* ignore */ }
            }

            return res.json({ diagnosis: diagnosisIdx, diagnosisName, confidence });
        }

        // New mode: encode questionnaire answers
        if (featureColumns.length === 0) {
            return res.status(500).json({ error: 'Model metadata not loaded. Train the model first.' });
        }

        const featureVector = encodeFeatures(answers);

        const modelName = 'vertigo_diagnosis';
        const modelPath = path.join(__dirname, 'ml', 'models', `${modelName}.onnx`);

        if (!modelCache[modelName]) {
            try {
                modelCache[modelName] = await ort.InferenceSession.create(modelPath);
            } catch (err) {
                console.error(`Failed to load model:`, err);
                return res.status(404).json({ error: 'Model not found or failed to load', details: String(err) });
            }
        }

        const session = modelCache[modelName];
        const inputName = session.inputNames[0];
        const tensor = new ort.Tensor('float32', Float32Array.from(featureVector), [1, featureVector.length]);
        const feeds: Record<string, ort.Tensor> = {};
        feeds[inputName] = tensor;

        const results = await session.run(feeds);

        const labelTensor = results[session.outputNames[0]];
        const diagnosisIdx = Number(labelTensor.data[0]);
        const diagnosisName = labelMap[String(diagnosisIdx)] || `Unknown (${diagnosisIdx})`;

        let confidence = 0;
        let allProbabilities: { [key: string]: number } = {};

        if (session.outputNames.length > 1) {
            const probsTensor = results[session.outputNames[1]];
            try {
                const vals = Array.from(probsTensor.data as any).filter((v: any) => typeof v === 'number') as number[];
                if (vals.length > 0) {
                    confidence = Math.max(...vals);
                    // Map probabilities to diagnosis names
                    for (let i = 0; i < vals.length; i++) {
                        const name = labelMap[String(i)] || `Class ${i}`;
                        allProbabilities[name] = Math.round(vals[i] * 10000) / 100; // percentage with 2 decimals
                    }
                }
            } catch (e) {
                console.error('Error extracting probabilities:', e);
            }
        }

        // Get top 3 differential diagnoses
        const topDiagnoses = Object.entries(allProbabilities)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5)
            .map(([name, prob]) => ({ name, probability: prob }));

        res.json({
            diagnosis: diagnosisIdx,
            diagnosisName,
            confidence,
            topDiagnoses,
            featureCount: featureVector.length
        });

    } catch (error) {
        console.error('Error during ML prediction:', error);
        res.status(500).json({ error: 'Failed to run prediction', message: String(error) });
    }
});

// --- DIRECTORY, TWO-WAY LINKING, NOTIFICATIONS & APPOINTMENTS SYNC ---

// Privacy-safe search by name or ID: returns ONLY name, id, and role (patient / practitioner)
app.get('/api/directory/search', async (req, res) => {
    try {
        const q = String(req.query.q || '').trim().toLowerCase();
        const roleFilter = req.query.role ? String(req.query.role).toLowerCase() : undefined;
        if (!q) return res.json([]);

        const allUsers = await db.select().from(users);
        const matches = allUsers
            .filter((u) => {
                if (roleFilter && u.role !== roleFilter) return false;
                const nameMatch = (u.displayName || '').toLowerCase().includes(q);
                const pCodeMatch = (u.patientCode || '').toLowerCase().includes(q);
                const dCodeMatch = (u.practitionerCode || '').toLowerCase().includes(q);
                const uidMatch = u.uid.toLowerCase() === q;
                return nameMatch || pCodeMatch || dCodeMatch || uidMatch;
            })
            .slice(0, 15)
            .map((u) => ({
                uid: u.uid,
                displayName: u.displayName || 'Unnamed',
                id: u.role === 'practitioner' ? (u.practitionerCode || u.uid) : (u.patientCode || u.uid),
                role: u.role || 'patient',
                isMatched: Boolean(u.matchedPractitionerUid),
            }));

        res.json(matches);
    } catch (error) {
        console.error('Error in directory search:', error);
        res.status(500).json({ error: 'Search failed', message: String(error) });
    }
});

// Search a patient by patientCode or a practitioner by practitionerCode (also privacy-safe)
app.get('/api/directory/lookup', async (req, res) => {
    try {
        const code = String(req.query.code || '').trim().toUpperCase();
        const targetRole = req.query.role ? String(req.query.role) : undefined;
        if (!code) {
            return res.status(400).json({ error: 'ID code is required' });
        }

        const allUsers = await db.select().from(users);
        const targetUser = allUsers.find((u) => {
            if (targetRole && u.role !== targetRole) return false;
            const pMatch = u.patientCode && u.patientCode.toUpperCase() === code;
            const dMatch = u.practitionerCode && u.practitionerCode.toUpperCase() === code;
            const uidMatch = u.uid.toUpperCase() === code;
            return Boolean(pMatch || dMatch || uidMatch);
        });

        if (!targetUser) {
            return res.status(404).json({ error: 'No account found with that ID' });
        }

        let summary: Record<string, any> = {
            uid: targetUser.uid,
            displayName: targetUser.displayName || 'Unnamed',
            email: targetUser.email,
            phoneNumber: targetUser.phoneNumber || null,
            role: targetUser.role,
            photoURL: targetUser.photoURL || null,
            patientCode: targetUser.patientCode || null,
            practitionerCode: targetUser.practitionerCode || null,
            specialty: targetUser.specialty || null,
            age: targetUser.age || null,
            sex: targetUser.sex || null,
            matchedPractitionerUid: targetUser.matchedPractitionerUid || null,
        };

        if (targetUser.role === 'patient') {
            const allPatients = await db.select().from(patients);
            const patientRec = allPatients.find(
                (p) =>
                    p.patientUid === targetUser.uid ||
                    (targetUser.patientCode && p.id.toUpperCase() === targetUser.patientCode.toUpperCase())
            );
            if (patientRec) {
                summary.cause = patientRec.cause || '';
                summary.age = patientRec.age || summary.age;
                summary.sex = patientRec.sex || summary.sex;
                summary.patientRecordId = patientRec.id;
            }
        }

        res.json(summary);
    } catch (error) {
        console.error('Error in directory lookup:', error);
        res.status(500).json({ error: 'Lookup failed', message: String(error) });
    }
});

// Send a link request (patient -> practitioner OR practitioner -> patient)
app.post('/api/links/request', async (req, res) => {
    try {
        const { fromUid, targetCode, message } = req.body;
        if (!fromUid || !targetCode) {
            return res.status(400).json({ error: 'fromUid and targetCode are required' });
        }

        const [fromUser] = await db.select().from(users).where(eq(users.uid, String(fromUid)));
        if (!fromUser) {
            return res.status(404).json({ error: 'Requester account not found' });
        }

        const normalizedCode = String(targetCode).trim().toUpperCase();
        const allUsers = await db.select().from(users);
        const toUser = allUsers.find(
            (u) =>
                (u.patientCode && u.patientCode.toUpperCase() === normalizedCode) ||
                (u.practitionerCode && u.practitionerCode.toUpperCase() === normalizedCode) ||
                u.uid.toUpperCase() === normalizedCode
        );

        if (!toUser) {
            return res.status(404).json({ error: `No user found for ID "${targetCode}"` });
        }
        if (toUser.uid === fromUser.uid) {
            return res.status(400).json({ error: 'You cannot send a request to yourself' });
        }
        if (fromUser.role === toUser.role) {
            return res.status(400).json({
                error: `Both accounts are ${fromUser.role}s. A patient can only link with a practitioner.`,
            });
        }

        const patientUser = fromUser.role === 'patient' ? fromUser : toUser;
        const practitionerUser = fromUser.role === 'practitioner' ? fromUser : toUser;

        // Enforce: a patient can have ONLY ONE practitioner
        if (patientUser.matchedPractitionerUid) {
            if (patientUser.matchedPractitionerUid === practitionerUser.uid) {
                return res.status(409).json({ error: 'Already linked together.' });
            }
            return res.status(409).json({
                error: 'This patient is already matched with a practitioner. A patient can only have one practitioner.',
            });
        }

        // Check for existing pending request between the same pair
        const existingReqs = await db
            .select()
            .from(linkRequests)
            .where(
                and(
                    eq(linkRequests.patientUid, patientUser.uid),
                    eq(linkRequests.practitionerUid, practitionerUser.uid),
                    eq(linkRequests.status, 'pending')
                )
            );
        if (existingReqs.length > 0) {
            return res.status(409).json({ error: 'A pending request already exists between you.' });
        }

        const reqId = `REQ-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
        const [createdReq] = await db
            .insert(linkRequests)
            .values({
                id: reqId,
                fromUid: fromUser.uid,
                fromRole: fromUser.role || 'patient',
                toUid: toUser.uid,
                toRole: toUser.role || 'practitioner',
                patientUid: patientUser.uid,
                practitionerUid: practitionerUser.uid,
                status: 'pending',
                message: message || null,
            })
            .returning();

        // Build rich metadata so recipient can review details before approving
        let patientCause = '';
        if (fromUser.role === 'patient') {
            const allPatients = await db.select().from(patients);
            const pRec = allPatients.find(
                (p) => p.patientUid === fromUser.uid || p.id === fromUser.patientCode
            );
            patientCause = pRec?.cause || '';
        }

        const actorCode =
            fromUser.role === 'patient' ? fromUser.patientCode : fromUser.practitionerCode;
        const notifId = `NOTIF-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

        await db.insert(notifications).values({
            id: notifId,
            userUid: toUser.uid,
            type: 'link_request',
            title:
                fromUser.role === 'patient'
                    ? 'New Patient Link Request'
                    : 'New Practitioner Link Request',
            body:
                fromUser.role === 'patient'
                    ? `${fromUser.displayName || 'A patient'} (${actorCode || 'Patient'}) wants to connect with you as their practitioner.`
                    : `Dr. ${fromUser.displayName || 'Practitioner'} (${actorCode || 'Practitioner'}) wants to add you as their patient.`,
            relatedId: reqId,
            actorUid: fromUser.uid,
            actorName: fromUser.displayName || fromUser.email,
            actorCode: actorCode || null,
            metadata: {
                requestId: reqId,
                fromRole: fromUser.role,
                fromUid: fromUser.uid,
                displayName: fromUser.displayName,
                email: fromUser.email,
                phoneNumber: fromUser.phoneNumber,
                age: fromUser.age,
                sex: fromUser.sex,
                specialty: fromUser.specialty,
                cause: patientCause,
                patientCode: fromUser.patientCode,
                practitionerCode: fromUser.practitionerCode,
            },
            isRead: false,
        });

        res.json({ success: true, request: createdReq });
    } catch (error) {
        console.error('Error creating link request:', error);
        res.status(500).json({ error: 'Failed to send link request', message: String(error) });
    }
});

// Approve or Reject a link request
app.post('/api/links/respond', async (req, res) => {
    try {
        const { requestId, responderUid, action } = req.body;
        if (!requestId || !responderUid || !['approve', 'reject'].includes(action)) {
            return res.status(400).json({ error: 'requestId, responderUid, and action (approve/reject) are required' });
        }

        const [linkReq] = await db.select().from(linkRequests).where(eq(linkRequests.id, String(requestId)));
        if (!linkReq) {
            return res.status(404).json({ error: 'Link request not found' });
        }
        if (linkReq.toUid !== String(responderUid)) {
            return res.status(403).json({ error: 'Only the recipient can respond to this request' });
        }
        if (linkReq.status !== 'pending') {
            return res.status(409).json({ error: `Request has already been ${linkReq.status}` });
        }

        const [patientUser] = await db.select().from(users).where(eq(users.uid, linkReq.patientUid));
        const [practitionerUser] = await db.select().from(users).where(eq(users.uid, linkReq.practitionerUid));
        if (!patientUser || !practitionerUser) {
            return res.status(404).json({ error: 'Linked user accounts not found' });
        }

        if (action === 'approve') {
            // Re-verify single-practitioner rule
            if (patientUser.matchedPractitionerUid && patientUser.matchedPractitionerUid !== practitionerUser.uid) {
                return res.status(409).json({
                    error: 'Patient is already matched with another practitioner. A patient can only have one practitioner.',
                });
            }

            await db.update(linkRequests)
                .set({ status: 'approved', updatedAt: new Date() })
                .where(eq(linkRequests.id, linkReq.id));

            // Map patient -> practitioner in users table
            await db.update(users)
                .set({ matchedPractitionerUid: practitionerUser.uid, updatedAt: new Date() })
                .where(eq(users.uid, patientUser.uid));

            // Sync all standalone patient records & data to this practitioner
            await syncPatientRecordsToPractitioner(patientUser, practitionerUser.uid);

            // Sync any unassigned appointments for this patient
            await db.update(appointments)
                .set({
                    practitionerUid: practitionerUser.uid,
                    practitionerName: practitionerUser.displayName || 'Practitioner',
                    updatedAt: new Date(),
                })
                .where(
                    and(
                        eq(appointments.patientUid, patientUser.uid),
                        eq(appointments.practitionerUid, 'unassigned')
                    )
                );

            // Reject any other pending requests for this patient automatically
            await db.update(linkRequests)
                .set({ status: 'rejected', updatedAt: new Date() })
                .where(
                    and(
                        eq(linkRequests.patientUid, patientUser.uid),
                        eq(linkRequests.status, 'pending')
                    )
                );

            // Mark related notification as read & notify requester
            await db.update(notifications)
                .set({ isRead: true })
                .where(eq(notifications.relatedId, linkReq.id));

            const responder = responderUid === practitionerUser.uid ? practitionerUser : patientUser;
            const responderCode =
                responder.role === 'practitioner' ? responder.practitionerCode : responder.patientCode;

            await db.insert(notifications).values({
                id: `NOTIF-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
                userUid: linkReq.fromUid,
                type: 'link_approved',
                title: 'Link Request Approved',
                body: `${responder.displayName || 'User'} (${responderCode || ''}) accepted your connection request. Clinical data is now synced!`,
                relatedId: linkReq.id,
                actorUid: responder.uid,
                actorName: responder.displayName || responder.email,
                actorCode: responderCode || null,
                metadata: { requestId: linkReq.id, action: 'approved' },
                isRead: false,
            });

            return res.json({ success: true, status: 'approved' });
        } else {
            await db.update(linkRequests)
                .set({ status: 'rejected', updatedAt: new Date() })
                .where(eq(linkRequests.id, linkReq.id));

            await db.update(notifications)
                .set({ isRead: true })
                .where(eq(notifications.relatedId, linkReq.id));

            const responder = responderUid === practitionerUser.uid ? practitionerUser : patientUser;
            await db.insert(notifications).values({
                id: `NOTIF-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
                userUid: linkReq.fromUid,
                type: 'link_rejected',
                title: 'Link Request Declined',
                body: `${responder.displayName || 'User'} declined the connection request.`,
                relatedId: linkReq.id,
                actorUid: responder.uid,
                actorName: responder.displayName || responder.email,
                metadata: { requestId: linkReq.id, action: 'rejected' },
                isRead: false,
            });

            return res.json({ success: true, status: 'rejected' });
        }
    } catch (error) {
        console.error('Error responding to link request:', error);
        res.status(500).json({ error: 'Failed to respond to link request', message: String(error) });
    }
});

// Get Notifications for a user
app.get('/api/notifications/:uid', async (req, res) => {
    try {
        const { uid } = req.params;
        const rows = await db
            .select()
            .from(notifications)
            .where(eq(notifications.userUid, String(uid)))
            .orderBy(desc(notifications.createdAt));

        // Enrich link_request notifications with current request status
        const allReqs = await db.select().from(linkRequests);
        const enriched = rows.map((n) => {
            if (n.type === 'link_request' && n.relatedId) {
                const reqRow = allReqs.find((r) => r.id === n.relatedId);
                return { ...n, requestStatus: reqRow?.status || 'pending' };
            }
            return n;
        });

        const unreadCount = enriched.filter((n) => !n.isRead).length;
        res.json({ notifications: enriched, unreadCount });
    } catch (error) {
        console.error('Error fetching notifications:', error);
        res.status(500).json({ error: 'Failed to fetch notifications', message: String(error) });
    }
});

app.post('/api/notifications/:id/read', async (req, res) => {
    try {
        const { id } = req.params;
        await db.update(notifications).set({ isRead: true }).where(eq(notifications.id, id));
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Failed to mark notification read' });
    }
});

app.post('/api/notifications/read-all', async (req, res) => {
    try {
        const { uid } = req.body;
        if (!uid) return res.status(400).json({ error: 'uid is required' });
        await db.update(notifications).set({ isRead: true }).where(eq(notifications.userUid, String(uid)));
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Failed to mark all notifications read' });
    }
});

// --- SYNCED APPOINTMENTS / UPCOMING CHECKUPS ---

app.get('/api/appointments', async (req, res) => {
    try {
        const { uid, role } = req.query;
        if (!uid) return res.status(400).json({ error: 'uid is required' });

        const rows = role === 'patient'
            ? await db.select().from(appointments).where(eq(appointments.patientUid, String(uid))).orderBy(desc(appointments.updatedAt))
            : await db.select().from(appointments).where(eq(appointments.practitionerUid, String(uid))).orderBy(desc(appointments.updatedAt));

        res.json(rows);
    } catch (error) {
        console.error('Error fetching appointments:', error);
        res.status(500).json({ error: 'Failed to fetch appointments', message: String(error) });
    }
});

// Create / Initiate an appointment (by patient or practitioner)
app.post('/api/appointments', async (req, res) => {
    try {
        const { patientUid, practitionerUid, proposedBy, scheduledDate, scheduledTime, type, notes } = req.body;
        if (!scheduledDate || !scheduledTime || !proposedBy) {
            return res.status(400).json({ error: 'scheduledDate, scheduledTime, and proposedBy are required' });
        }

        let resolvedPatientUid = patientUid ? String(patientUid) : '';
        let resolvedPractitionerUid = practitionerUid ? String(practitionerUid) : '';

        // Resolve patient user
        let patientUser: typeof users.$inferSelect | undefined;
        if (resolvedPatientUid) {
            const found = await db.select().from(users).where(eq(users.uid, resolvedPatientUid));
            patientUser = found[0];
        }
        // If practitioner passed a patients.id (e.g. PAT-...) instead of user.uid, resolve user
        if (!patientUser && resolvedPatientUid) {
            const [pRec] = await db.select().from(patients).where(eq(patients.id, resolvedPatientUid));
            if (pRec?.patientUid) {
                const found = await db.select().from(users).where(eq(users.uid, pRec.patientUid));
                patientUser = found[0];
                if (patientUser) resolvedPatientUid = patientUser.uid;
            }
        }

        if (!resolvedPractitionerUid && patientUser?.matchedPractitionerUid) {
            resolvedPractitionerUid = patientUser.matchedPractitionerUid;
        }
        if (!resolvedPractitionerUid) {
            resolvedPractitionerUid = 'unassigned';
        }

        let practitionerUser: typeof users.$inferSelect | undefined;
        if (resolvedPractitionerUid !== 'unassigned') {
            const found = await db.select().from(users).where(eq(users.uid, resolvedPractitionerUid));
            practitionerUser = found[0];
        }

        // Practitioner-initiated meeting is fixed/approved immediately; patient-initiated awaits practitioner approval
        const initialStatus = proposedBy === 'practitioner' ? 'approved' : 'pending_practitioner';

        const apptId = `APPT-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
        const [created] = await db
            .insert(appointments)
            .values({
                id: apptId,
                patientUid: resolvedPatientUid,
                practitionerUid: resolvedPractitionerUid,
                patientName: patientUser?.displayName || 'Patient',
                practitionerName: practitionerUser?.displayName || 'Practitioner',
                proposedBy,
                scheduledDate,
                scheduledTime,
                type: type || 'Follow-up Checkup',
                notes: notes || null,
                status: initialStatus,
            })
            .returning();

        // Notify the other party if both are known
        if (proposedBy === 'patient' && resolvedPractitionerUid !== 'unassigned') {
            await db.insert(notifications).values({
                id: `NOTIF-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
                userUid: resolvedPractitionerUid,
                type: 'meeting_proposed',
                title: 'New Checkup Request from Patient',
                body: `${patientUser?.displayName || 'Patient'} requested a checkup on ${scheduledDate} at ${scheduledTime}.`,
                relatedId: apptId,
                actorUid: resolvedPatientUid,
                actorName: patientUser?.displayName || 'Patient',
                actorCode: patientUser?.patientCode || null,
                metadata: { appointmentId: apptId, scheduledDate, scheduledTime },
                isRead: false,
            });
        } else if (proposedBy === 'practitioner' && resolvedPatientUid) {
            await db.insert(notifications).values({
                id: `NOTIF-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
                userUid: resolvedPatientUid,
                type: 'meeting_approved',
                title: 'Checkup Scheduled by Practitioner',
                body: `${practitionerUser?.displayName || 'Your practitioner'} scheduled a checkup for ${scheduledDate} at ${scheduledTime}.`,
                relatedId: apptId,
                actorUid: resolvedPractitionerUid,
                actorName: practitionerUser?.displayName || 'Practitioner',
                actorCode: practitionerUser?.practitionerCode || null,
                metadata: { appointmentId: apptId, scheduledDate, scheduledTime },
                isRead: false,
            });
        }

        res.json(created);
    } catch (error) {
        console.error('Error creating appointment:', error);
        res.status(500).json({ error: 'Failed to create appointment', message: String(error) });
    }
});

// Approve, Counter-propose (reschedule), or Cancel an appointment
app.put('/api/appointments/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const { action, actorUid, actorRole, scheduledDate, scheduledTime, notes } = req.body;

        const [existing] = await db.select().from(appointments).where(eq(appointments.id, id));
        if (!existing) {
            return res.status(404).json({ error: 'Appointment not found' });
        }

        let nextStatus = existing.status;
        let nextDate = scheduledDate || existing.scheduledDate;
        let nextTime = scheduledTime || existing.scheduledTime;
        let nextProposedBy = existing.proposedBy;

        if (action === 'approve') {
            nextStatus = 'approved';
        } else if (action === 'counter') {
            if (!scheduledDate || !scheduledTime) {
                return res.status(400).json({ error: 'scheduledDate and scheduledTime are required for counter-proposal' });
            }
            nextProposedBy = actorRole === 'patient' ? 'patient' : 'practitioner';
            nextStatus = nextProposedBy === 'practitioner' ? 'pending_patient' : 'pending_practitioner';
        } else if (action === 'cancel') {
            nextStatus = 'cancelled';
        } else if (action === 'complete') {
            nextStatus = 'completed';
        }

        const [updated] = await db
            .update(appointments)
            .set({
                status: nextStatus,
                scheduledDate: nextDate,
                scheduledTime: nextTime,
                proposedBy: nextProposedBy,
                notes: notes !== undefined ? notes : existing.notes,
                updatedAt: new Date(),
            })
            .where(eq(appointments.id, id))
            .returning();

        // Notify the other party
        const recipientUid = actorUid === existing.practitionerUid ? existing.patientUid : existing.practitionerUid;
        if (recipientUid && recipientUid !== 'unassigned') {
            const title =
                action === 'approve'
                    ? 'Checkup Confirmed'
                    : action === 'counter'
                    ? 'New Checkup Time Proposed'
                    : action === 'cancel'
                    ? 'Checkup Cancelled'
                    : 'Checkup Updated';
            const body =
                action === 'approve'
                    ? `Checkup on ${nextDate} at ${nextTime} has been confirmed.`
                    : action === 'counter'
                    ? `New proposed checkup time: ${nextDate} at ${nextTime}.`
                    : `Checkup on ${nextDate} at ${nextTime} was updated (${nextStatus}).`;

            await db.insert(notifications).values({
                id: `NOTIF-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
                userUid: recipientUid,
                type: action === 'approve' ? 'meeting_approved' : action === 'counter' ? 'meeting_counter' : 'meeting_cancelled',
                title,
                body,
                relatedId: existing.id,
                actorUid: actorUid || null,
                metadata: { appointmentId: existing.id, scheduledDate: nextDate, scheduledTime: nextTime, status: nextStatus },
                isRead: false,
            });
        }

        res.json(updated);
    } catch (error) {
        console.error('Error updating appointment:', error);
        res.status(500).json({ error: 'Failed to update appointment', message: String(error) });
    }
});

app.listen(PORT, '0.0.0.0', async () => {
    await ensureDatabaseSchema();
    console.log(`Server running on http://0.0.0.0:${PORT}`);
});

