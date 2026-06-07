const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseServiceKey) {
  console.error('Missing Supabase env variables in process.env');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseServiceKey);

async function check() {
  console.log('Checking Supabase connection...');
  try {
    const { data, error } = await supabase.from('doctors').select('id, name, specialty').limit(5);
    if (error) {
      console.error('❌ Error querying doctors table:', error.message);
      console.log('Hint: You need to run schema.sql in your Supabase SQL editor.');
    } else {
      console.log('✅ Doctors table is accessible!');
      console.log('Rows found:', data);
    }
  } catch (err) {
    console.error('Crash checking database:', err.message);
  }
}

check();
