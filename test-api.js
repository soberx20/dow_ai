const PORT = 3000;
const BASE_URL = `http://localhost:${PORT}`;
const API_KEY = 'DUHS_PROTOTYPE_SECRET_KEY';

async function runTests() {
  console.log('🚀 Starting DUHS OPD Booking System API Tests...\n');

  // Test 1: Check authentication failure
  try {
    console.log('Test 1: Verifying authentication fails with invalid API key...');
    const res = await fetch(`${BASE_URL}/api/check-availability`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': 'WRONG_KEY'
      },
      body: JSON.stringify({
        specialty: 'cardiology',
        desired_date: '2026-06-01',
        desired_time: '10:00'
      })
    });
    
    if (res.status === 401) {
      console.log('✅ Passed: Returned 401 Unauthorized correctly.\n');
    } else {
      console.error(`❌ Failed: Expected 401, got status ${res.status}\n`);
    }
  } catch (err) {
    console.error('❌ Test 1 Error:', err.message, '\n');
  }

  // Test 2: Query doctor availability (should be available)
  let doctorId = '';
  try {
    console.log('Test 2: Checking availability for specialty "cardiology" on Mon Jun 1, 2026 at 10:00...');
    const res = await fetch(`${BASE_URL}/api/check-availability`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': API_KEY
      },
      body: JSON.stringify({
        specialty: 'cardiology',
        desired_date: '2026-06-01',
        desired_time: '10:00'
      })
    });

    const data = await res.json();
    if (res.status === 200 && data.available === true) {
      console.log(`✅ Passed: Doctor available!`);
      console.log(`   Doctor Name: ${data.doctor_name}`);
      console.log(`   Doctor ID:   ${data.doctor_id}\n`);
      doctorId = data.doctor_id;
    } else {
      console.error(`❌ Failed: Expected doctor availability, got status ${res.status}`, data, '\n');
    }
  } catch (err) {
    console.error('❌ Test 2 Error:', err.message, '\n');
  }

  // Test 3: Book the appointment
  try {
    console.log(`Test 3: Booking appointment with Doctor ID: ${doctorId}...`);
    const res = await fetch(`${BASE_URL}/api/book-appointment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': API_KEY
      },
      body: JSON.stringify({
        doctor_id: doctorId,
        date: '2026-06-01',
        time: '10:00',
        phone_number: '0300-1234567',
        cnic: '42101-1234567-1'
      })
    });

    const data = await res.json();
    if (res.status === 201 && data.success === true) {
      console.log('✅ Passed: Appointment booked successfully.');
      console.log(`   Token ID:       ${data.booking_details.token_id}`);
      console.log(`   Appointment ID: ${data.booking_details.appointment_id}\n`);
    } else {
      console.error(`❌ Failed: Expected 201 Created, got status ${res.status}`, data, '\n');
    }
  } catch (err) {
    console.error('❌ Test 3 Error:', err.message, '\n');
  }

  // Test 4: Query availability again (should be unavailable and recommend next 3 slots)
  try {
    console.log('Test 4: Checking availability for same slot again (should be booked)...');
    const res = await fetch(`${BASE_URL}/api/check-availability`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': API_KEY
      },
      body: JSON.stringify({
        specialty: 'cardiology',
        desired_date: '2026-06-01',
        desired_time: '10:00'
      })
    });

    const data = await res.json();
    if (res.status === 200 && data.available === false) {
      console.log('✅ Passed: Correctly identified slot is unavailable.');
      console.log(`   Message: ${data.message}`);
      console.log(`   Next 3 Available Slots:`);
      data.slots.forEach((slot, index) => {
        console.log(`     [Slot ${index + 1}] ${slot.doctor_name} (${slot.date} @ ${slot.time})`);
      });
      console.log('');
    } else {
      console.error(`❌ Failed: Expected unavailable status, got status ${res.status}`, data, '\n');
    }
  } catch (err) {
    console.error('❌ Test 4 Error:', err.message, '\n');
  }

  // Test 5: Verify double-booking protection (should fail)
  try {
    console.log('Test 5: Trying to double-book the same slot (should block)...');
    const res = await fetch(`${BASE_URL}/api/book-appointment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': API_KEY
      },
      body: JSON.stringify({
        doctor_id: doctorId,
        date: '2026-06-01',
        time: '10:00',
        phone_number: '0333-7654321', // Different patient
        cnic: '42201-9876543-2'
      })
    });

    const data = await res.json();
    if (res.status === 409) {
      console.log('✅ Passed: Correctly blocked double booking with 409 Conflict.');
      console.log(`   Error Message: ${data.error}\n`);
    } else {
      console.error(`❌ Failed: Expected 409 Conflict, got status ${res.status}`, data, '\n');
    }
  } catch (err) {
    console.error('❌ Test 5 Error:', err.message, '\n');
  }

  // Test 6: Verify validation rules (should fail with invalid CNIC)
  try {
    console.log('Test 6: Booking with invalid CNIC format (should fail)...');
    const res = await fetch(`${BASE_URL}/api/book-appointment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': API_KEY
      },
      body: JSON.stringify({
        doctor_id: doctorId,
        date: '2026-06-01',
        time: '11:00',
        phone_number: '0300-1234567',
        cnic: '12345-wrong-cnic'
      })
    });

    const data = await res.json();
    if (res.status === 400) {
      console.log('✅ Passed: Correctly blocked booking with 400 Bad Request.');
      console.log(`   Error Message: ${data.error}\n`);
    } else {
      console.error(`❌ Failed: Expected 400 Bad Request, got status ${res.status}`, data, '\n');
    }
  } catch (err) {
    console.error('❌ Test 6 Error:', err.message, '\n');
  }

  console.log('🏁 API Tests Complete!');
}

runTests();
