import { NextResponse } from 'next/server';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { isStripeLiveMode } from '@/lib/billing/stripe';
import { getMfaStatus } from '@/lib/domain/mfa';

export const runtime = 'nodejs';

function money(minor: number, currency: string) {
  return `${currency} ${(minor / 100).toFixed(2)}`;
}

function csvEscape(value: string) {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/**
 * Non-operating finance export: Sadaqah accrual/disbursement and the
 * Zakah estimate config, each kept as its OWN separate section -- never
 * merged into a P&L/commission total -- per the Phase 2 instruction
 * "Export both as separate non-operating lines in CSV/Excel + PDF
 * exports". Owner-only, gated the same way every /owner page is.
 */
export async function GET(request: Request) {
  const supabase = await createSupabaseServerClient();
  const { data: userData } = await supabase.auth.getUser();
  const { data: profile } = userData.user
    ? await supabase.from('profiles').select('is_platform_owner').eq('id', userData.user.id).maybeSingle()
    : { data: null };
  if (!userData.user || !profile?.is_platform_owner) {
    return NextResponse.json({ error: 'Not authorized.' }, { status: 403 });
  }

  // Every /owner/** PAGE redirects through this same AAL2 step-up check
  // before rendering (see docs/DECISIONS.md "Owner MFA is mandatory") --
  // this API route was the one path into owner data that skipped it, so
  // a session that hasn't completed MFA challenge could still GET this
  // export directly.
  const mfaGate = await getMfaStatus(supabase);
  if (mfaGate.status !== 'ok') {
    return NextResponse.json({ error: 'MFA verification required.' }, { status: 403 });
  }

  const format = new URL(request.url).searchParams.get('format') === 'pdf' ? 'pdf' : 'csv';

  const [{ data: sadaqah }, { data: config }] = await Promise.all([
    supabase
      .from('sadaqah_ledger')
      .select('source_type, amount_minor, currency, status, recipient, reference, created_at, disbursed_at')
      .eq('livemode', isStripeLiveMode())
      .order('created_at', { ascending: false }),
    supabase
      .from('platform_finance_config')
      .select('sadaqah_accrual_minor, sadaqah_currency, zakah_percent, zakah_haul_date')
      .eq('id', true)
      .maybeSingle(),
  ]);

  const rows = sadaqah ?? [];
  const accrued = rows.filter((r) => r.status === 'accrued');
  const disbursed = rows.filter((r) => r.status === 'disbursed');
  const accruedTotal = accrued.reduce((sum, r) => sum + r.amount_minor, 0);
  const disbursedTotal = disbursed.reduce((sum, r) => sum + r.amount_minor, 0);
  const currency = config?.sadaqah_currency ?? 'AED';

  if (format === 'csv') {
    const lines: string[] = [];
    lines.push('Ownly -- Sadaqah & Zakah (non-operating, excluded from P&L/commission totals)');
    lines.push('');
    lines.push('SADAQAH LEDGER');
    lines.push(['Date', 'Source', 'Status', 'Amount', 'Currency', 'Recipient', 'Reference'].join(','));
    for (const row of rows) {
      lines.push(
        [
          new Date(row.created_at).toISOString().slice(0, 10),
          row.source_type,
          row.status,
          (row.amount_minor / 100).toFixed(2),
          row.currency,
          csvEscape(row.recipient ?? ''),
          csvEscape(row.reference ?? ''),
        ].join(','),
      );
    }
    lines.push('');
    lines.push(`Total accrued,${(accruedTotal / 100).toFixed(2)},${currency}`);
    lines.push(`Total disbursed,${(disbursedTotal / 100).toFixed(2)},${currency}`);
    lines.push('');
    lines.push('ZAKAH (informational estimate -- not a ledger entry)');
    lines.push(`Configured rate,${((config?.zakah_percent ?? 0.025) * 100).toFixed(2)}%`);
    lines.push(`Haul date,${config?.zakah_haul_date ?? 'not set'}`);
    lines.push('Enter your own net zakatable cash balance in the Owner Finance page to see an estimate.');

    return new NextResponse(lines.join('\n'), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="ownly-sadaqah-zakah.csv"',
      },
    });
  }

  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  let page = pdfDoc.addPage([595, 842]);
  let y = 800;
  const left = 50;

  function drawLine(text: string, opts: { bold?: boolean; size?: number } = {}) {
    if (y < 60) {
      page = pdfDoc.addPage([595, 842]);
      y = 800;
    }
    page.drawText(text, { x: left, y, size: opts.size ?? 11, font: opts.bold ? boldFont : font, color: rgb(0.1, 0.1, 0.1) });
    y -= (opts.size ?? 11) + 8;
  }

  drawLine('Ownly -- Sadaqah & Zakah', { bold: true, size: 18 });
  drawLine('Non-operating: excluded from P&L, Stripe fees, and partner commission totals.', { size: 9 });
  y -= 10;

  drawLine('Sadaqah ledger', { bold: true, size: 14 });
  drawLine(`Total accrued: ${money(accruedTotal, currency)}  ·  Total disbursed: ${money(disbursedTotal, currency)}`);
  y -= 6;
  for (const row of rows.slice(0, 40)) {
    drawLine(
      `${new Date(row.created_at).toISOString().slice(0, 10)}  ${row.source_type}  ${row.status}  ${money(row.amount_minor, row.currency)}${row.recipient ? `  -> ${row.recipient}` : ''}`,
      { size: 9 },
    );
  }
  if (rows.length > 40) drawLine(`...and ${rows.length - 40} more (see CSV export for the full ledger).`, { size: 9 });

  y -= 16;
  drawLine('Zakah estimate (informational only)', { bold: true, size: 14 });
  drawLine(`Configured rate: ${((config?.zakah_percent ?? 0.025) * 100).toFixed(2)}%`);
  drawLine(`Haul date: ${config?.zakah_haul_date ?? 'not set'}`);
  drawLine('Based on a net zakatable cash balance the founder enters manually -- see the Owner Finance page.', {
    size: 9,
  });

  const pdfBytes = await pdfDoc.save();
  return new NextResponse(Buffer.from(pdfBytes), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'attachment; filename="ownly-sadaqah-zakah.pdf"',
    },
  });
}
