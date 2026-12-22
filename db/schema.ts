import { pgTable, text, timestamp, boolean, jsonb } from 'drizzle-orm/pg-core';

// Users table (mirroring Firebase Auth + Neon clinical identity)
export const users = pgTable('users', {
  uid: text('uid').primaryKey(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  role: text('role').$type<'patient' | 'practitioner'>(),
  photoURL: text('photo_url'),
  phoneNumber: text('phone_number'),
  patientCode: text('patient_code'),
  practitionerCode: text('practitioner_code'),
  specialty: text('specialty'),
  age: text('age'),
  sex: text('sex'),
  matchedPractitionerUid: text('matched_practitioner_uid'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// Patients clinical records table
export const patients = pgTable('patients', {
  id: text('id').primaryKey(),
  practitionerId: text('practitioner_id'),
  patientUid: text('patient_uid'),
  name: text('name').notNull(),
  age: text('age'),
  sex: text('sex'),
  cause: text('cause'),
  medicalData: jsonb('medical_data'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// Two-way Patient <-> Practitioner link requests
export const linkRequests = pgTable('link_requests', {
  id: text('id').primaryKey(),
  fromUid: text('from_uid').notNull(),
  fromRole: text('from_role').$type<'patient' | 'practitioner'>().notNull(),
  toUid: text('to_uid').notNull(),
  toRole: text('to_role').$type<'patient' | 'practitioner'>().notNull(),
  patientUid: text('patient_uid').notNull(),
  practitionerUid: text('practitioner_uid').notNull(),
  status: text('status').$type<'pending' | 'approved' | 'rejected'>().notNull().default('pending'),
  message: text('message'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// Synced Appointments / Checkups between matched Patient & Practitioner
export const appointments = pgTable('appointments', {
  id: text('id').primaryKey(),
  patientUid: text('patient_uid').notNull(),
  practitionerUid: text('practitioner_uid').notNull(),
  patientName: text('patient_name'),
  practitionerName: text('practitioner_name'),
  proposedBy: text('proposed_by').$type<'patient' | 'practitioner'>().notNull(),
  scheduledDate: text('scheduled_date').notNull(),
  scheduledTime: text('scheduled_time').notNull(),
  type: text('type').default('Follow-up Checkup'),
  notes: text('notes'),
  status: text('status')
    .$type<'pending_practitioner' | 'pending_patient' | 'approved' | 'cancelled' | 'completed'>()
    .notNull()
    .default('pending_practitioner'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// Notifications table for link requests, approvals, and appointment sync
export const notifications = pgTable('notifications', {
  id: text('id').primaryKey(),
  userUid: text('user_uid').notNull(),
  type: text('type').notNull(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  relatedId: text('related_id'),
  actorUid: text('actor_uid'),
  actorName: text('actor_name'),
  actorCode: text('actor_code'),
  metadata: jsonb('metadata'),
  isRead: boolean('is_read').default(false),
  createdAt: timestamp('created_at').defaultNow(),
});

// Conversations table for ChatBot history
export const conversations = pgTable('conversations', {
  userId: text('user_id').primaryKey().references(() => users.uid),
  messages: jsonb('messages').default([]),
  updatedAt: timestamp('updated_at').defaultNow(),
});
