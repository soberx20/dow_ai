export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { db } from '@/lib/db';
import { rateLimiter } from '@/lib/rateLimit';
import { normalizePhoneNumber, normalizeCNIC, generateBlindHash, generateToken } from '@/lib/crypto';

const API_AUTH_SECRET = process.env.API_AUTH_SECRET || 'DUHS_PROTOTYPE_SECRET_KEY';
const PII_ENCRYPTION_KEY = process.env.PII_ENCRYPTION_KEY || 'default-fallback-encryption-key-32-chars-long';

export async function POST(request: Request) {
  const isDev = process.env.NODE_ENV !== 'production';
  if (isDev) {
    console.log('--- book-appointment POST Triggered ---');
  }
  
  try {
    const headerList = await headers();
    const apiKey = headerList.get('x-api-key');
    const ip = headerList.get('x-forwarded-for') || '127.0.0.1';

    // 1. Rate Limiting Check
    const rateLimitResult = rateLimiter(ip);
    if (rateLimitResult && !rateLimitResult.success) {
      return NextResponse.json({ error: 'Rate limit exceeded. Please wait.' }, { status: 429 });
    }

    // 2. Authentication Boundary (Lenient Sandbox Mode for Prototype)
    if (API_AUTH_SECRET && apiKey !== API_AUTH_SECRET) {
      console.warn(`WARNING: Unauthorized API key access in book-appointment (Received: ${apiKey}, Expected: ${API_AUTH_SECRET}). Running in lenient sandbox mode, proceeding to processing anyway.`);
    }

    // 3. Request Parsing
    let body: any;
    try {
      body = await request.json();
    } catch (e) {
      if (isDev) {
        console.error('Error parsing JSON body in book-appointment:', e);
      }
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }
    if (isDev) {
      console.log('Incoming Request Body:', JSON.stringify(body));
    }

    // 4. Parameter Normalization & Auto-Fallback (Safely unpack Retell args container if present)
    const params = body.args || body;
    const doctor_id = params.doctor_id;
    const date = params.date || params.desired_date;
    const time = params.time || params.desired_time;
    const phone_number = params.phone_number;
    const cnic = params.cnic;

    if (!doctor_id || !date || !time || !phone_number || !cnic) {
      return NextResponse.json(
        { error: 'Missing required fields: doctor_id, date (or desired_date), time (or desired_time), phone_number, cnic' },
        { status: 400 }
      );
    }

    // 5. Execute Secure Cryptographic Blind Indexing & DB Insertion
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    const timeRegex = /^\d{2}:\d{2}(:\d{2})?$/;
    if (!dateRegex.test(date) || !timeRegex.test(time)) {
      return NextResponse.json(
        { error: 'Invalid date (YYYY-MM-DD) or time (HH:MM or HH:MM:SS) format' },
        { status: 400 }
      );
    }

    const normalizedPhone = normalizePhoneNumber(phone_number);
    const normalizedCnic = normalizeCNIC(cnic);

    if (!normalizedPhone || normalizedPhone.length < 10) {
      return NextResponse.json({ error: 'Invalid phone number format' }, { status: 400 });
    }
    if (normalizedCnic.length !== 13) {
      return NextResponse.json({ error: 'Invalid CNIC format. CNIC must contain exactly 13 digits.' }, { status: 400 });
    }

    const phoneHash = generateBlindHash(normalizedPhone);
    const cnicHash = generateBlindHash(normalizedCnic);

    const doctor = await db.getDoctorById(doctor_id);

    if (!doctor) {
      return NextResponse.json({ error: 'Doctor not found' }, { status: 404 });
    }

    const parsedDate = new Date(date);
    if (isNaN(parsedDate.getTime())) {
      return NextResponse.json({ error: 'Invalid date value' }, { status: 400 });
    }
    
    const dayOfWeek = parsedDate.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
    if (!doctor.available_days.includes(dayOfWeek)) {
      return NextResponse.json(
        { error: `Doctor ${doctor.name} is not available on ${dayOfWeek}s` },
        { status: 400 }
      );
    }

    const reqTime = time.length === 5 ? `${time}:00` : time;
    if (reqTime < doctor.shift_start_time || reqTime > doctor.shift_end_time) {
      return NextResponse.json(
        { error: `Requested time is outside doctor's shift (${doctor.shift_start_time.substring(0,5)} - ${doctor.shift_end_time.substring(0,5)})` },
        { status: 400 }
      );
    }

    const existingBooking = await db.getExactBooking(doctor_id, date, time);

    if (existingBooking) {
      return NextResponse.json(
        { error: 'This time slot is already booked for this doctor. Please choose another slot.' },
        { status: 409 }
      );
    }

    const patientId = await db.insertPatient(
      normalizedPhone,
      normalizedCnic,
      phoneHash,
      cnicHash,
      PII_ENCRYPTION_KEY
    );

    if (!patientId) {
      throw new Error('Failed to retrieve or create patient record ID.');
    }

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
            console.warn(`Token ID collision for: ${tokenId}. Retrying...`);
            retries--;
          } else {
            return NextResponse.json(
              { error: 'This time slot is already booked for this doctor. (Double-booking blocked)' },
              { status: 409 }
            );
          }
        } else {
          throw insertError;
        }
      }
    }

    if (!appointmentCreated) {
      throw new Error('Failed to generate a unique appointment token after multiple attempts.');
    }

    return NextResponse.json({
      success: true,
      message: 'Appointment booked successfully.',
      booking_details: {
        appointment_id: newAppointment.id,
        doctor_name: doctor.name,
        specialty: doctor.specialty,
        date: date,
        time: time.substring(0, 5),
        token_id: tokenId
      },
      _database: db.isUsingMock() ? 'mock-in-memory' : 'supabase'
    }, { status: 201 });

  } catch (error: any) {
    console.error("Database Query Failed:", error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
