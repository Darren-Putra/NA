import { NextResponse } from 'next/server';
import ExcelJS from 'exceljs';
import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { loadCash } from '@/lib/cashflow';

const Entry = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  type: z.enum(['masuk', 'keluar']),
  category: z.string().trim().min(1).max(50),
  note: z.string().trim().max(200).default(''),
  amount: z.coerce.number().positive().max(1e12),
});
const Purchase = z.object({
  product_id: z.string().uuid(),
  supplier: z.string().trim().min(1).max(80),
  qty: z.coerce.number().positive().max(1e6),
  unit: z.string().trim().min(1).max(20),
  content: z.coerce.number().positive().max(1e6),
  price: z.coerce.number().positive().max(1e12),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
const COLUMNS = [['Tanggal', 14], ['Jenis', 10], ['Kategori', 20], ['Keterangan', 36], ['Jumlah', 16]] as const;

// GET ?file=data (isi) atau ?file=template (kosong). Kolomnya sama persis.
export async function GET(request: Request) {
  const profile = await requireUser();
  if (profile instanceof NextResponse) return profile;
  const template = new URL(request.url).searchParams.get('file') === 'template';
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Kas', { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = COLUMNS.map(([header, width]) => ({ header, width }));
  sheet.getRow(1).font = { bold: true };
  sheet.getColumn(5).numFmt = '#,##0';
  if (template) {
    for (let i = 2; i <= 500; i++) {
      sheet.getCell(`B${i}`).dataValidation = { type: 'list', formulae: ['"masuk,keluar"'] };
    }
    book.addWorksheet('Petunjuk').addRows([
      ['Tanggal ditulis YYYY-MM-DD, contoh 2026-12-29'],
      ['Jumlah berupa angka tanpa titik'],
      ['Kategori contoh: Saldo awal, Belanja stok, Listrik, Sewa, Gaji, Ambilan pribadi'],
      ['Penjualan tidak perlu diisi, sudah otomatis dari Buku Penjualan'],
    ]);
  } else {
    try {
      const rows = await loadCash(await createClient(), profile.id);
      sheet.addRows(rows.map((r) => [r.date, r.type, r.category, r.note, r.amount]));
    } catch (err) {
      return fail((err as Error).message, 500);
    }
  }
  return new Response(await book.xlsx.writeBuffer(), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${template ? 'template-kas' : 'arus-kas'}.xlsx"`,
    },
  });
}

// POST: JSON satu catatan, atau unggah file Excel sesuai template.
export async function POST(request: Request) {
  const profile = await requireUser();
  if (profile instanceof NextResponse) return profile;
  const db = await createClient();
  let entries: z.infer<typeof Entry>[];

  if (request.headers.get('content-type')?.includes('multipart/form-data')) {
    const file = (await request.formData()).get('file');
    if (!(file instanceof File) || file.size > 2_000_000) return fail('Pilih file .xlsx maksimal 2 MB.');
    const book = new ExcelJS.Workbook();
    try {
      await book.xlsx.load(await file.arrayBuffer());
    } catch {
      return fail('File bukan Excel yang valid.');
    }
    const sheet = book.getWorksheet('Kas');
    if (!sheet) return fail('Sheet "Kas" tidak ditemukan. Pakai template.');
    entries = [];
    for (let i = 2; i <= sheet.rowCount; i++) {
      const [date, type, category, note, amount] = [1, 2, 3, 4, 5].map((c) => sheet.getRow(i).getCell(c).value);
      if (!date && !amount) continue;
      if (String(category).toLowerCase() === 'penjualan') continue; // sudah otomatis
      const parsed = Entry.safeParse({
        date: date instanceof Date ? date.toISOString().slice(0, 10) : String(date),
        type: String(type).toLowerCase(), category: String(category ?? ''), note: String(note ?? ''), amount,
      });
      if (!parsed.success) return fail(`Baris ${i} tidak valid. Tidak ada data yang disimpan.`);
      entries.push(parsed.data);
    }
    // Lewati baris yang sudah ada agar unggah ulang tidak menggandakan data.
    const key = (r: { date: string; type: string; category: string; note: string; amount: number }) =>
      [r.date, r.type, r.category, r.note, Number(r.amount)].join('|');
    const existing = new Set((await loadCash(db, profile.id)).map(key));
    entries = entries.filter((e) => !existing.has(key(e)));
  } else {
    const body = await request.json().catch(() => null);
    if (body?.kind === 'purchase') {
      const p = Purchase.safeParse(body);
      if (!p.success) return fail('Data pembelian belum lengkap.');
      const d = p.data;
      const { error } = await db.rpc('record_purchase', {
        p_product: d.product_id, p_supplier: d.supplier, p_qty: d.qty, p_unit: d.unit,
        p_content: d.content, p_price: d.price, p_date: d.date,
      });
      return error ? fail(error.message) : NextResponse.json({ saved: 1 });
    }
    const parsed = Entry.safeParse(body);
    if (!parsed.success) return fail('Isian belum lengkap atau tidak valid.');
    entries = [parsed.data];
  }

  if (entries.length) {
    const { error } = await db.from('cash_entries').insert(entries.map((e) => ({ ...e, owner_id: profile.id })));
    if (error) return fail('Gagal menyimpan. Sudah menjalankan cashflow.sql?', 500);
  }
  return NextResponse.json({ saved: entries.length });
}

export async function DELETE(request: Request) {
  const profile = await requireUser();
  if (profile instanceof NextResponse) return profile;
  const id = z.string().uuid().safeParse(new URL(request.url).searchParams.get('id'));
  if (!id.success) return fail('ID tidak valid.');
  const db = await createClient();
  const { data: entry } = await db.from('cash_entries').select('stock_qty').eq('id', id.data).eq('owner_id', profile.id).maybeSingle();
  if (!entry) return fail('Catatan tidak ditemukan.', 404);
  // Pembelian stok harus dibatalkan bersama stoknya.
  if (entry.stock_qty) return fail('Pembelian stok tidak boleh dihapus.', 403);
  const { error } = await db.from('cash_entries').delete().eq('id', id.data).eq('owner_id', profile.id);
  return error ? fail(error.message) : NextResponse.json({ ok: true });
}