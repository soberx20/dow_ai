-- Enable the pgcrypto extension for encryption functions
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------
-- Doctors Table
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS doctors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    specialty TEXT NOT NULL, -- e.g., 'gastric', 'cardiology'
    available_days TEXT[] NOT NULL, -- e.g., {'Monday', 'Wednesday'}
    shift_start_time TIME NOT NULL,
    shift_end_time TIME NOT NULL
);

-- Enable RLS
ALTER TABLE doctors ENABLE ROW LEVEL SECURITY;

-- Policies for Doctors
-- Allow public (anon/authenticated) to read doctor information to check availability
CREATE POLICY "Allow read access to doctors for all" ON doctors 
    FOR SELECT USING (true);

-- Restrict write access to service role only
CREATE POLICY "Allow write access to doctors for service_role only" ON doctors 
    FOR ALL TO service_role USING (true) WITH CHECK (true);


-- ---------------------------------------------------------
-- Patients Table
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS patients (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    phone_number_encrypted BYTEA NOT NULL, -- Encrypted using pgp_sym_encrypt
    phone_number_hash TEXT NOT NULL,       -- Deterministic HMAC-SHA256 hash for O(1) search
    cnic_encrypted BYTEA NOT NULL,         -- Encrypted using pgp_sym_encrypt
    cnic_hash TEXT NOT NULL,               -- Deterministic HMAC-SHA256 hash for O(1) search
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes for patient lookups
CREATE UNIQUE INDEX IF NOT EXISTS idx_patients_phone_hash ON patients(phone_number_hash);
CREATE UNIQUE INDEX IF NOT EXISTS idx_patients_cnic_hash ON patients(cnic_hash);

-- Enable RLS
ALTER TABLE patients ENABLE ROW LEVEL SECURITY;

-- Policies for Patients
-- Public cannot read or write patient data directly
-- Only service role (backend API) has full access
CREATE POLICY "Allow all access to patients for service_role only" ON patients 
    FOR ALL TO service_role USING (true) WITH CHECK (true);


-- ---------------------------------------------------------
-- Appointments Table
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS appointments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id UUID REFERENCES patients(id) ON DELETE CASCADE NOT NULL,
    doctor_id UUID REFERENCES doctors(id) ON DELETE CASCADE NOT NULL,
    appointment_date DATE NOT NULL,
    appointment_time TIME NOT NULL,
    token_id VARCHAR(6) UNIQUE NOT NULL, -- Unique 6-character alphanumeric code
    status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enforce unique slot per doctor: doctor cannot have two appointments at the same date and time
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_doctor_slot 
    ON appointments(doctor_id, appointment_date, appointment_time) 
    WHERE (status = 'confirmed');

-- Index for searching appointments
CREATE INDEX IF NOT EXISTS idx_appointments_date_time ON appointments(appointment_date, appointment_time);

-- Enable RLS
ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;

-- Policies for Appointments
-- Only service role (backend API) can manage appointments
CREATE POLICY "Allow all access to appointments for service_role only" ON appointments 
    FOR ALL TO service_role USING (true) WITH CHECK (true);


-- ---------------------------------------------------------
-- Secure PL/pgSQL Database Functions (Haq Standard)
-- ---------------------------------------------------------

-- 1. Insert patient securely using pgcrypto and check for existing
CREATE OR REPLACE FUNCTION insert_patient(
    p_phone_number TEXT,
    p_cnic TEXT,
    p_phone_hash TEXT,
    p_cnic_hash TEXT,
    p_key TEXT
) RETURNS UUID AS $$
DECLARE
    v_patient_id UUID;
BEGIN
    -- Check if patient already exists by phone_hash or cnic_hash
    SELECT id INTO v_patient_id FROM patients 
    WHERE phone_number_hash = p_phone_hash OR cnic_hash = p_cnic_hash
    LIMIT 1;
    
    IF v_patient_id IS NOT NULL THEN
        RETURN v_patient_id;
    END IF;
    
    -- Insert a new patient using pgp_sym_encrypt
    INSERT INTO patients (
        phone_number_encrypted,
        phone_number_hash,
        cnic_encrypted,
        cnic_hash
    ) VALUES (
        pgp_sym_encrypt(p_phone_number, p_key),
        p_phone_hash,
        pgp_sym_encrypt(p_cnic, p_key),
        p_cnic_hash
    ) RETURNING id INTO v_patient_id;
    
    RETURN v_patient_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;


-- 2. Decrypt and retrieve patient securely
CREATE OR REPLACE FUNCTION get_patient_by_hash(
    p_phone_hash TEXT,
    p_cnic_hash TEXT,
    p_key TEXT
) RETURNS TABLE (
    id UUID,
    phone_number TEXT,
    cnic TEXT,
    created_at TIMESTAMPTZ
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        p.id,
        pgp_sym_decrypt(p.phone_number_encrypted, p_key) AS phone_number,
        pgp_sym_decrypt(p.cnic_encrypted, p_key) AS cnic,
        p.created_at
    FROM patients p
    WHERE p.phone_number_hash = p_phone_hash OR p.cnic_hash = p_cnic_hash;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;


-- ---------------------------------------------------------
-- Seed Data (For Testing and Demonstration)
-- ---------------------------------------------------------
INSERT INTO doctors (name, specialty, available_days, shift_start_time, shift_end_time) VALUES
('Dr. Ali Khan', 'cardiology', ARRAY['Monday', 'Wednesday', 'Friday'], '09:00:00', '13:00:00'),
('Dr. Sara Ahmed', 'cardiology', ARRAY['Tuesday', 'Thursday'], '14:00:00', '18:00:00'),
('Dr. Bilal Raza', 'gastric', ARRAY['Monday', 'Tuesday', 'Wednesday'], '10:00:00', '15:00:00'),
('Dr. Maryam Malik', 'gastric', ARRAY['Thursday', 'Friday'], '09:00:00', '12:00:00')
ON CONFLICT DO NOTHING;
