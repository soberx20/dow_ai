import { supabase } from './supabase';

// In-memory mock database for out-of-the-box local prototype testing
// when Supabase credentials are not yet configured.
class MockDatabase {
  private doctors = [
    { id: '11111111-1111-1111-1111-111111111111', name: 'Dr. Ali Khan', specialty: 'cardiology', available_days: ['Monday', 'Wednesday', 'Friday'], shift_start_time: '09:00:00', shift_end_time: '13:00:00' },
    { id: '22222222-2222-2222-2222-222222222222', name: 'Dr. Sara Ahmed', specialty: 'cardiology', available_days: ['Tuesday', 'Thursday'], shift_start_time: '14:00:00', shift_end_time: '18:00:00' },
    { id: '33333333-3333-3333-3333-333333333333', name: 'Dr. Bilal Raza', specialty: 'gastric', available_days: ['Monday', 'Tuesday', 'Wednesday'], shift_start_time: '10:00:00', shift_end_time: '15:00:00' },
    { id: '44444444-4444-4444-4444-444444444444', name: 'Dr. Maryam Malik', specialty: 'gastric', available_days: ['Thursday', 'Friday'], shift_start_time: '09:00:00', shift_end_time: '12:00:00' },
  ];

  async reset() {
    this.patients = [];
    this.appointments = [];
    this.doctors = [
      { id: '11111111-1111-1111-1111-111111111111', name: 'Dr. Ali Khan', specialty: 'cardiology', available_days: ['Monday', 'Wednesday', 'Friday'], shift_start_time: '09:00:00', shift_end_time: '13:00:00' },
      { id: '22222222-2222-2222-2222-222222222222', name: 'Dr. Sara Ahmed', specialty: 'cardiology', available_days: ['Tuesday', 'Thursday'], shift_start_time: '14:00:00', shift_end_time: '18:00:00' },
      { id: '33333333-3333-3333-3333-333333333333', name: 'Dr. Bilal Raza', specialty: 'gastric', available_days: ['Monday', 'Tuesday', 'Wednesday'], shift_start_time: '10:00:00', shift_end_time: '15:00:00' },
      { id: '44444444-4444-4444-4444-444444444444', name: 'Dr. Maryam Malik', specialty: 'gastric', available_days: ['Thursday', 'Friday'], shift_start_time: '09:00:00', shift_end_time: '12:00:00' },
    ];
  }

  private patients: Array<{
    id: string;
    phone_number_encrypted: string; // Simulated encrypted string
    phone_number_hash: string;
    cnic_encrypted: string; // Simulated encrypted string
    cnic_hash: string;
    created_at: string;
  }> = [];

  private appointments: Array<{
    id: string;
    patient_id: string;
    doctor_id: string;
    appointment_date: string;
    appointment_time: string;
    token_id: string;
    status: 'confirmed' | 'cancelled';
    created_at: string;
  }> = [];

  async getDoctorsBySpecialty(specialty: string) {
    return this.doctors.filter(d => d.specialty === specialty.toLowerCase());
  }

  async getDoctorById(id: string) {
    return this.doctors.find(d => d.id === id) || null;
  }

  async getActiveBookingsForDoctors(doctorIds: string[], startDate: string, endDate: string) {
    return this.appointments.filter(appt => 
      appt.status === 'confirmed' &&
      doctorIds.includes(appt.doctor_id) &&
      appt.appointment_date >= startDate &&
      appt.appointment_date <= endDate
    );
  }

  async checkExactBooking(doctorId: string, date: string, time: string) {
    const timeShort = time.substring(0, 5);
    return this.appointments.find(appt => 
      appt.status === 'confirmed' &&
      appt.doctor_id === doctorId &&
      appt.appointment_date === date &&
      appt.appointment_time.substring(0, 5) === timeShort
    ) || null;
  }

  async insertPatient(phone: string, cnic: string, phoneHash: string, cnicHash: string) {
    // Check if exists
    const existing = this.patients.find(p => p.phone_number_hash === phoneHash || p.cnic_hash === cnicHash);
    if (existing) {
      return existing.id;
    }

    const newId = crypto.randomUUID();
    this.patients.push({
      id: newId,
      phone_number_encrypted: `[MOCK_ENC_AES256](${phone})`,
      phone_number_hash: phoneHash,
      cnic_encrypted: `[MOCK_ENC_AES256](${cnic})`,
      cnic_hash: cnicHash,
      created_at: new Date().toISOString()
    });
    return newId;
  }

  async createAppointment(patientId: string, doctorId: string, date: string, time: string, tokenId: string) {
    // Check double booking again
    const exists = await this.checkExactBooking(doctorId, date, time);
    if (exists) {
      throw { code: '23505', message: 'duplicate key value violates unique constraint' };
    }

    const newAppt = {
      id: crypto.randomUUID(),
      patient_id: patientId,
      doctor_id: doctorId,
      appointment_date: date,
      appointment_time: time,
      token_id: tokenId,
      status: 'confirmed' as const,
      created_at: new Date().toISOString()
    };

    this.appointments.push(newAppt);
    return newAppt;
  }
}

const globalForDb = globalThis as unknown as { mockDb: MockDatabase };
const mockDb = globalForDb.mockDb || new MockDatabase();
if (process.env.NODE_ENV !== 'production') globalForDb.mockDb = mockDb;

// Determine if we should use Supabase or fallback mock
const isSupabaseConfigured = () => {
  return !!process.env.NEXT_PUBLIC_SUPABASE_URL && !!process.env.SUPABASE_SERVICE_ROLE_KEY;
};

let supabaseActive = true;

export const db = {
  getDoctors: async (specialty: string) => {
    if (isSupabaseConfigured() && supabaseActive) {
      try {
        const { data, error } = await supabase
          .from('doctors')
          .select('*')
          .eq('specialty', specialty.toLowerCase());
        if (error) throw error;
        return data || [];
      } catch (err: any) {
        console.warn('Supabase query failed, falling back to mock database:', err.message || err);
        supabaseActive = false;
      }
    }
    return mockDb.getDoctorsBySpecialty(specialty);
  },

  getDoctorById: async (id: string) => {
    if (isSupabaseConfigured() && supabaseActive) {
      try {
        const { data, error } = await supabase
          .from('doctors')
          .select('*')
          .eq('id', id)
          .maybeSingle();
        if (error) throw error;
        return data;
      } catch (err: any) {
        console.warn('Supabase query failed, falling back to mock database:', err.message || err);
        supabaseActive = false;
      }
    }
    return mockDb.getDoctorById(id);
  },

  getExactBooking: async (doctorId: string, date: string, time: string) => {
    if (isSupabaseConfigured() && supabaseActive) {
      try {
        const { data, error } = await supabase
          .from('appointments')
          .select('id')
          .eq('doctor_id', doctorId)
          .eq('appointment_date', date)
          .eq('appointment_time', time)
          .eq('status', 'confirmed')
          .maybeSingle();
        if (error) throw error;
        return data;
      } catch (err: any) {
        console.warn('Supabase query failed, falling back to mock database:', err.message || err);
        supabaseActive = false;
      }
    }
    return mockDb.checkExactBooking(doctorId, date, time);
  },

  getBookingsForDoctors: async (doctorIds: string[], startDate: string, endDate: string) => {
    if (isSupabaseConfigured() && supabaseActive) {
      try {
        const { data, error } = await supabase
          .from('appointments')
          .select('doctor_id, appointment_date, appointment_time')
          .eq('status', 'confirmed')
          .in('doctor_id', doctorIds)
          .gte('appointment_date', startDate)
          .lte('appointment_date', endDate);
        if (error) throw error;
        return data || [];
      } catch (err: any) {
        console.warn('Supabase query failed, falling back to mock database:', err.message || err);
        supabaseActive = false;
      }
    }
    return mockDb.getActiveBookingsForDoctors(doctorIds, startDate, endDate);
  },

  insertPatient: async (phone: string, cnic: string, phoneHash: string, cnicHash: string, key: string) => {
    if (isSupabaseConfigured() && supabaseActive) {
      try {
        const { data, error } = await supabase.rpc('insert_patient', {
          p_phone_number: phone,
          p_cnic: cnic,
          p_phone_hash: phoneHash,
          p_cnic_hash: cnicHash,
          p_key: key
        });
        if (error) throw error;
        return data as string;
      } catch (err: any) {
        console.warn('Supabase query failed, falling back to mock database:', err.message || err);
        supabaseActive = false;
      }
    }
    return mockDb.insertPatient(phone, cnic, phoneHash, cnicHash);
  },

  createAppointment: async (patientId: string, doctorId: string, date: string, time: string, tokenId: string) => {
    if (isSupabaseConfigured() && supabaseActive) {
      try {
        const { data, error } = await supabase
          .from('appointments')
          .insert({
            patient_id: patientId,
            doctor_id: doctorId,
            appointment_date: date,
            appointment_time: time,
            token_id: tokenId,
            status: 'confirmed'
          })
          .select()
          .single();
        if (error) throw error;
        return data;
      } catch (err: any) {
        console.warn('Supabase query failed, falling back to mock database:', err.message || err);
        supabaseActive = false;
      }
    }
    return mockDb.createAppointment(patientId, doctorId, date, time, tokenId);
  },
  
  isUsingMock: () => {
    return !isSupabaseConfigured() || !supabaseActive;
  },

  resetDatabase: async () => {
    if (isSupabaseConfigured() && supabaseActive) {
      try {
        const { error: apptErr } = await supabase
          .from('appointments')
          .delete()
          .neq('id', '00000000-0000-0000-0000-000000000000');
        if (apptErr) throw apptErr;

        const { error: patientErr } = await supabase
          .from('patients')
          .delete()
          .neq('id', '00000000-0000-0000-0000-000000000000');
        if (patientErr) throw patientErr;

        const { error: docErr } = await supabase
          .from('doctors')
          .delete()
          .neq('id', '00000000-0000-0000-0000-000000000000');
        if (docErr) throw docErr;

        const seedDoctors = [
          { id: '11111111-1111-1111-1111-111111111111', name: 'Dr. Ali Khan', specialty: 'cardiology', available_days: ['Monday', 'Wednesday', 'Friday'], shift_start_time: '09:00:00', shift_end_time: '13:00:00' },
          { id: '22222222-2222-2222-2222-222222222222', name: 'Dr. Sara Ahmed', specialty: 'cardiology', available_days: ['Tuesday', 'Thursday'], shift_start_time: '14:00:00', shift_end_time: '18:00:00' },
          { id: '33333333-3333-3333-3333-333333333333', name: 'Dr. Bilal Raza', specialty: 'gastric', available_days: ['Monday', 'Tuesday', 'Wednesday'], shift_start_time: '10:00:00', shift_end_time: '15:00:00' },
          { id: '44444444-4444-4444-4444-444444444444', name: 'Dr. Maryam Malik', specialty: 'gastric', available_days: ['Thursday', 'Friday'], shift_start_time: '09:00:00', shift_end_time: '12:00:00' },
        ];
        const { error: seedErr } = await supabase
          .from('doctors')
          .insert(seedDoctors);
        if (seedErr) throw seedErr;

        return true;
      } catch (err: any) {
        console.warn('Supabase reset failed, falling back to mock database reset:', err.message || err);
        supabaseActive = false;
      }
    }
    await mockDb.reset();
    return true;
  }
};
