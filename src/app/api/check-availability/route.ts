export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { db } from '@/lib/db';
import { rateLimiter } from '@/lib/rateLimit';

const API_AUTH_SECRET = process.env.API_AUTH_SECRET || 'DUHS_PROTOTYPE_SECRET_KEY';

export async function POST(request: Request) {
  const isDev = process.env.NODE_ENV !== 'production';
  if (isDev) {
    console.log('--- check-availability POST Triggered ---');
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
      console.warn(`WARNING: Unauthorized API key access in check-availability (Received: ${apiKey}, Expected: ${API_AUTH_SECRET}). Running in lenient sandbox mode, proceeding to database query anyway.`);
    }

    // 3. Request Parsing
    let body: any;
    try {
      body = await request.json();
    } catch (e) {
      if (isDev) {
        console.error('Error parsing JSON body in check-availability:', e);
      }
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }
    if (isDev) {
      console.log('Incoming Request Body:', JSON.stringify(body));
    }

    // 4. Parameter Normalization & Auto-Fallback (Safely unpack Retell args container if present)
    const params = body.args || body;
    const specialty = params.specialty;
    const desired_date = params.desired_date || params.date;
    const desired_time = params.desired_time || params.time;

    if (!specialty || !desired_date || !desired_time) {
      return NextResponse.json(
        { error: 'Missing required fields: specialty, desired_date (or date), desired_time (or time)' },
        { status: 400 }
      );
    }

    // 5. Query Database (Preserve existing logic or fallback)
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    const timeRegex = /^\d{2}:\d{2}(:\d{2})?$/;

    if (!dateRegex.test(desired_date) || !timeRegex.test(desired_time)) {
      return NextResponse.json(
        { error: 'Invalid date (YYYY-MM-DD) or time (HH:MM or HH:MM:SS) format' },
        { status: 400 }
      );
    }

    const parsedDate = new Date(desired_date);
    if (isNaN(parsedDate.getTime())) {
      return NextResponse.json({ error: 'Invalid date value' }, { status: 400 });
    }
    
    const dayOfWeek = parsedDate.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
    const normalizedSpecialty = specialty.toLowerCase().trim();

    const doctors = await db.getDoctors(normalizedSpecialty);

    const availableDoctors = (doctors || []).filter(doctor => {
      const worksToday = doctor.available_days.includes(dayOfWeek);
      
      const shiftStart = doctor.shift_start_time;
      const shiftEnd = doctor.shift_end_time;
      const reqTime = desired_time.length === 5 ? `${desired_time}:00` : desired_time;

      const isWithinShift = reqTime >= shiftStart && reqTime <= shiftEnd;
      return worksToday && isWithinShift;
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
        return NextResponse.json({
          available: true,
          doctor_id: freeDoctor.id,
          doctor_name: freeDoctor.name,
          specialty: freeDoctor.specialty,
          date: desired_date,
          time: desired_time,
          _database: db.isUsingMock() ? 'mock-in-memory' : 'supabase'
        });
      }
    }

    if (!doctors || doctors.length === 0) {
      return NextResponse.json({
        available: false,
        message: `No doctors found for specialty: ${specialty}`,
        slots: []
      });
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

    const topSlots = availableSlots.slice(0, 3);

    return NextResponse.json({
      available: false,
      message: 'No matching doctor available at the exact desired slot.',
      slots: topSlots,
      _database: db.isUsingMock() ? 'mock-in-memory' : 'supabase'
    });

  } catch (error: any) {
    console.error("Database Query Failed:", error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
