"use server";

import { db } from '@/lib/db';
import { normalizePhoneNumber, normalizeCNIC, generateBlindHash, generateToken } from '@/lib/crypto';

/**
 * Server Action to check doctor availability.
 * Runs securely on the server with direct database context, bypassing public API auth headers.
 */
export async function checkAvailabilityAction(payload: { specialty: string; desired_date: string; desired_time: string }) {
  const { specialty, desired_date, desired_time } = payload;

  if (!specialty || !desired_date || !desired_time) {
    return { error: 'Missing required fields: specialty, desired_date, desired_time' };
  }

  try {
    const parsedDate = new Date(desired_date);
    if (isNaN(parsedDate.getTime())) {
      return { error: 'Invalid date value' };
    }

    const dayOfWeek = parsedDate.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
    const normalizedSpecialty = specialty.toLowerCase().trim();

    // Query doctors matching the specialty
    const doctors = await db.getDoctors(normalizedSpecialty);

    // Filter doctors working on this day and whose shift covers the desired time
    const availableDoctors = (doctors || []).filter(doctor => {
      const worksToday = doctor.available_days.includes(dayOfWeek);
      const shiftStart = doctor.shift_start_time;
      const shiftEnd = doctor.shift_end_time;
      const reqTime = desired_time.length === 5 ? `${desired_time}:00` : desired_time;
      return worksToday && reqTime >= shiftStart && reqTime <= shiftEnd;
    });

    if (availableDoctors.length > 0) {
      const freeDoctors: any[] = [];
      for (const doc of availableDoctors) {
        const isBooked = await db.getExactBooking(doc.id, desired_date, desired_time);
        if (!isBooked) {
          freeDoctors.push(doc);
        }
      }

      if (freeDoctors.length > 0) {
        const freeDoctor = freeDoctors[0];
        return {
          available: true,
          doctor_id: freeDoctor.id,
          doctor_name: freeDoctor.name,
          specialty: freeDoctor.specialty,
          date: desired_date,
          time: desired_time
        };
      }
    }

    // Fallback: Generate the next 3 available slots
    if (!doctors || doctors.length === 0) {
      return {
        available: false,
        message: `No doctors found for specialty: ${specialty}`,
        slots: []
      };
    }

    const docIds = doctors.map(d => d.id);
    const startDate = desired_date;
    const endDateObj = new Date(parsedDate);
    endDateObj.setUTCDate(endDateObj.getUTCDate() + 7);
    const endDate = endDateObj.toISOString().split('T')[0];

    const upcomingBookings = await db.getBookingsForDoctors(docIds, startDate, endDate);

    const bookedSet = new Set<string>();
    if (upcomingBookings) {
      for (const booking of upcomingBookings) {
        const timePart = booking.appointment_time.substring(0, 5);
        bookedSet.add(`${booking.doctor_id}:${booking.appointment_date}:${timePart}`);
      }
    }

    interface Slot {
      doctor_id: string;
      doctor_name: string;
      date: string;
      time: string;
    }

    const availableSlots: Slot[] = [];

    for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
      const currentLoopDateObj = new Date(parsedDate);
      currentLoopDateObj.setUTCDate(currentLoopDateObj.getUTCDate() + dayOffset);
      const currentLoopDateStr = currentLoopDateObj.toISOString().split('T')[0];
      const currentLoopDayName = currentLoopDateObj.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });

      const workingDocs = doctors.filter(d => d.available_days.includes(currentLoopDayName));

      for (const doctor of workingDocs) {
        const [startH, startM] = doctor.shift_start_time.split(':').map(Number);
        const [endH, endM] = doctor.shift_end_time.split(':').map(Number);

        let currentH = startH;
        let currentM = startM;

        while (currentH < endH || (currentH === endH && currentM < endM)) {
          const timeStr = `${String(currentH).padStart(2, '0')}:${String(currentM).padStart(2, '0')}`;
          const isSameDay = currentLoopDateStr === desired_date;
          const reqTimeStr = desired_time.substring(0, 5);
          
          if (!isSameDay || timeStr >= reqTimeStr) {
            const bookingKey = `${doctor.id}:${currentLoopDateStr}:${timeStr}`;
            if (!bookedSet.has(bookingKey)) {
              availableSlots.push({
                doctor_id: doctor.id,
                doctor_name: doctor.name,
                date: currentLoopDateStr,
                time: timeStr
              });
            }
          }

          currentM += 30;
          if (currentM >= 60) {
            currentH += 1;
            currentM -= 60;
          }
        }
      }
    }

    availableSlots.sort((a, b) => {
      const dateTimeA = new Date(`${a.date}T${a.time}:00Z`).getTime();
      const dateTimeB = new Date(`${b.date}T${b.time}:00Z`).getTime();
      return dateTimeA - dateTimeB;
    });

    return {
      available: false,
      message: 'No matching doctor available at the exact desired slot.',
      slots: availableSlots.slice(0, 3)
    };

  } catch (error: any) {
    console.error('Server Action checkAvailability error:', error);
    return { error: error.message || 'Internal Server Error' };
  }
}

/**
 * Server Action to securely book an appointment.
 * Normalizes inputs, hashes patient PII, inserts/encrypts via database, and registers booking.
 */
export async function bookAppointmentAction(payload: {
  doctor_id: string;
  date: string;
  time: string;
  phone_number: string;
  cnic: string;
}) {
  const { doctor_id, date, time, phone_number, cnic } = payload;
  const PII_ENCRYPTION_KEY = process.env.PII_ENCRYPTION_KEY || 'default-fallback-encryption-key-32-chars-long';

  if (!doctor_id || !date || !time || !phone_number || !cnic) {
    return { error: 'Missing required fields: doctor_id, date, time, phone_number, cnic' };
  }

  try {
    const normalizedPhone = normalizePhoneNumber(phone_number);
    const normalizedCnic = normalizeCNIC(cnic);

    if (!normalizedPhone || normalizedPhone.length < 10) {
      return { error: 'Invalid phone number format' };
    }
    if (normalizedCnic.length !== 13) {
      return { error: 'Invalid CNIC format. CNIC must contain exactly 13 digits.' };
    }

    const phoneHash = generateBlindHash(normalizedPhone);
    const cnicHash = generateBlindHash(normalizedCnic);

    // Verify doctor existence
    const doctor = await db.getDoctorById(doctor_id);
    if (!doctor) {
      return { error: 'Doctor not found' };
    }

    // Verify shift date
    const parsedDate = new Date(date);
    if (isNaN(parsedDate.getTime())) {
      return { error: 'Invalid date value' };
    }

    const dayOfWeek = parsedDate.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
    if (!doctor.available_days.includes(dayOfWeek)) {
      return { error: `Doctor ${doctor.name} is not available on ${dayOfWeek}s` };
    }

    // Verify shift time
    const reqTime = time.length === 5 ? `${time}:00` : time;
    if (reqTime < doctor.shift_start_time || reqTime > doctor.shift_end_time) {
      return { error: `Requested time is outside doctor's shift (${doctor.shift_start_time.substring(0, 5)} - ${doctor.shift_end_time.substring(0, 5)})` };
    }

    // Verify no double booking
    const existingBooking = await db.getExactBooking(doctor_id, date, time);
    if (existingBooking) {
      return { error: 'This time slot is already booked for this doctor. Please choose another slot.' };
    }

    // Insert patient securely
    const patientId = await db.insertPatient(
      normalizedPhone,
      normalizedCnic,
      phoneHash,
      cnicHash,
      PII_ENCRYPTION_KEY
    );

    if (!patientId) {
      return { error: 'Failed to retrieve or create patient record ID.' };
    }

    // Book appointment (retry on token collision)
    let appointmentCreated = false;
    let tokenId = '';
    let retries = 3;
    let newAppointment: any = null;

    while (!appointmentCreated && retries > 0) {
      tokenId = generateToken();
      try {
        newAppointment = await db.createAppointment(patientId, doctor_id, date, time, tokenId);
        appointmentCreated = true;
      } catch (insertError: any) {
        if (insertError.code === '23505') {
          if (insertError.message && insertError.message.includes('token_id')) {
            retries--;
          } else {
            return { error: 'This time slot is already booked for this doctor. (Double-booking blocked)' };
          }
        } else {
          throw insertError;
        }
      }
    }

    if (!appointmentCreated) {
      return { error: 'Failed to generate a unique appointment token after multiple attempts.' };
    }

    return {
      success: true,
      message: 'Appointment booked successfully.',
      booking_details: {
        appointment_id: newAppointment.id,
        doctor_name: doctor.name,
        specialty: doctor.specialty,
        date: date,
        time: time.substring(0, 5),
        token_id: tokenId
      }
    };

  } catch (error: any) {
    console.error('Server Action bookAppointment error:', error);
    return { error: error.message || 'Internal Server Error' };
  }
}
