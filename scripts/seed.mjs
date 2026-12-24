import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;

  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnvLocal();

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  console.error(
    'Gagal menjalankan seeder: NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib terisi di .env.local'
  );
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const DUMMY_USERS = [
  {
    email: 'admin@kasniaga.id',
    password: 'password123',
    full_name: 'Admin KasNiaga',
    role: 'admin',
  },
  {
    email: 'staf@kasniaga.id',
    password: 'password123',
    full_name: 'Staf Operasional',
    role: 'user',
  },
];

async function upsertAccount({ email, password, full_name, role }) {
  const { data: listData, error: listError } =
    await supabase.auth.admin.listUsers({ page: 1, perPage: 200 });

  if (listError) {
    throw new Error(`Gagal memeriksa daftar akun: ${listError.message}`);
  }

  let user = listData.users.find(
    (u) => u.email?.toLowerCase() === email.toLowerCase()
  );

  if (!user) {
    const { data: created, error: createError } =
      await supabase.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name },
      });

    if (createError || !created.user) {
      throw new Error(`Gagal membuat akun ${email}: ${createError?.message}`);
    }
    user = created.user;
    console.log(`[ dibuat ] ${email} (${role})`);
  } else {
    await supabase.auth.admin.updateUserById(user.id, {
      password,
      email_confirm: true,
      user_metadata: { full_name },
    });
    console.log(`[diperbarui] ${email} (${role})`);
  }

  const { error: profileError } = await supabase.from('profiles').upsert(
    {
      id: user.id,
      full_name,
      role,
      is_active: true,
    },
    { onConflict: 'id' }
  );

  if (profileError) {
    throw new Error(`Gagal mengatur profil ${email}: ${profileError.message}`);
  }

  return user;
}

async function seedSampleMasterAndPrices(adminUserId) {
  const sampleProducts = [
    {
      name: 'Dada Ayam Fillet',
      unit: 'kg',
      default_price: 55000,
      aliases: ['dada ayam', 'fillet dada', 'ayam dada'],
    },
    {
      name: 'Tepung Panir Kasar',
      unit: 'kg',
      default_price: 28000,
      aliases: ['tepung kasar', 'tepung roti kasar', 'breadcrumbs'],
    },
    {
      name: 'Minyak Goreng Kemasan',
      unit: 'liter',
      default_price: 17000,
      aliases: ['minyak 1l', 'minyak goreng 1lt'],
    },
  ];

  for (const prod of sampleProducts) {
    const { data: existing } = await supabase
      .from('products')
      .select('id')
      .ilike('name', prod.name)
      .maybeSingle();

    if (!existing) {
      await supabase.from('products').insert(prod);
      console.log(`[ produk ] + ${prod.name}`);
    }
  }

  const sampleStores = [
    {
      name: 'Agen Sembako Makmur',
      location: 'Pasar Pagi',
      contact: '0812-3456-7890',
    },
    {
      name: 'Grosir Bahan Kue Jaya',
      location: 'Jl. Ahmad Yani',
      contact: '0813-9876-5432',
    },
  ];

  for (const st of sampleStores) {
    const { data: existing } = await supabase
      .from('stores')
      .select('id')
      .ilike('name', st.name)
      .maybeSingle();

    if (!existing) {
      await supabase.from('stores').insert(st);
      console.log(`[  toko  ] + ${st.name}`);
    }
  }

  console.log(`[ selesai ] Data sampel master berhasil ditambahkan (oleh ${adminUserId}).`);
}

async function main() {
  console.log('Menjalankan database seeder...');
  const seededUsers = [];
  for (const account of DUMMY_USERS) {
    const u = await upsertAccount(account);
    seededUsers.push(u);
  }

  if (process.argv.includes('--sample') && seededUsers[0]) {
    await seedSampleMasterAndPrices(seededUsers[0].id);
  }

  console.log('Seeding selesai.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
