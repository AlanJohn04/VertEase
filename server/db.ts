import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import * as schema from '../db/schema';
import * as dotenv from 'dotenv';
import path from 'path';

// Load env vars from root
dotenv.config({ path: path.resolve(__dirname, '../.env') });

if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is missing');
}

export const sql = neon(process.env.DATABASE_URL);
export const db = drizzle(sql, { schema });

export async function ensureDatabaseSchema() {
    try {
        // Ensure new user columns exist
        await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_number TEXT`;
        await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS patient_code TEXT`;
        await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS practitioner_code TEXT`;
        await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS specialty TEXT`;
        await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS age TEXT`;
        await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS sex TEXT`;
        await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS matched_practitioner_uid TEXT`;

        // Ensure patients.patient_uid exists and drop strict FK on practitioner_id if present
        await sql`ALTER TABLE patients ADD COLUMN IF NOT EXISTS patient_uid TEXT`;
        await sql`ALTER TABLE patients DROP CONSTRAINT IF EXISTS patients_practitioner_id_users_uid_fk`;

        // Link requests table
        await sql`
            CREATE TABLE IF NOT EXISTS link_requests (
                id TEXT PRIMARY KEY,
                from_uid TEXT NOT NULL,
                from_role TEXT NOT NULL,
                to_uid TEXT NOT NULL,
                to_role TEXT NOT NULL,
                patient_uid TEXT NOT NULL,
                practitioner_uid TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'pending',
                message TEXT,
                created_at TIMESTAMP DEFAULT NOW(),
                updated_at TIMESTAMP DEFAULT NOW()
            )
        `;

        // Appointments table
        await sql`
            CREATE TABLE IF NOT EXISTS appointments (
                id TEXT PRIMARY KEY,
                patient_uid TEXT NOT NULL,
                practitioner_uid TEXT NOT NULL,
                patient_name TEXT,
                practitioner_name TEXT,
                proposed_by TEXT NOT NULL,
                scheduled_date TEXT NOT NULL,
                scheduled_time TEXT NOT NULL,
                type TEXT DEFAULT 'Follow-up Checkup',
                notes TEXT,
                status TEXT NOT NULL DEFAULT 'pending_practitioner',
                created_at TIMESTAMP DEFAULT NOW(),
                updated_at TIMESTAMP DEFAULT NOW()
            )
        `;

        // Notifications table
        await sql`
            CREATE TABLE IF NOT EXISTS notifications (
                id TEXT PRIMARY KEY,
                user_uid TEXT NOT NULL,
                type TEXT NOT NULL,
                title TEXT NOT NULL,
                body TEXT NOT NULL,
                related_id TEXT,
                actor_uid TEXT,
                actor_name TEXT,
                actor_code TEXT,
                metadata JSONB,
                is_read BOOLEAN DEFAULT FALSE,
                created_at TIMESTAMP DEFAULT NOW()
            )
        `;
        console.log('Database schema verified/migrated successfully.');
    } catch (err) {
        console.error('Error ensuring database schema:', err);
    }
}
