import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createSupabaseServiceRoleClient } from '@/lib/supabase/service-role';
import { getCurrentTenantContext } from '@/lib/domain/session';
import { PdfPreflightFailedError, renderApprovedStoryPdf } from '@/lib/domain/story-pdf';
import { errorMessage } from '@/lib/errors';
import { contentDispositionHeader } from '@/lib/http/content-disposition';

export const runtime = 'nodejs';
// 300 is the Node.js ceiling on Vercel Pro (no Fluid Compute). Was capped
// at 60 (the Hobby ceiling) until the Pro upgrade — see docs/DECISIONS.md
// "maxDuration must not exceed the Hobby ceiling" and its Pro-upgrade
// follow-up entry.
export const maxDuration = 300;
// This route reads the session cookie (via createSupabaseServerClient),
// which should already force dynamic rendering -- stated explicitly so
// it's never accidentally statically optimized.
export const dynamic = 'force-dynamic';

export async function GET(_request: Request, props: { params: Promise<{ storyId: string }> }) {
  const params = await props.params;
  const supabase = await createSupabaseServerClient();
  const context = await getCurrentTenantContext(supabase);
  if (!context) {
    return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });
  }

  try {
    const serviceClient = createSupabaseServiceRoleClient();
    const result = await renderApprovedStoryPdf(supabase, serviceClient, params.storyId, context);

    return new NextResponse(Buffer.from(result.pdfBytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        // "attachment" so the browser saves the file straight away
        // instead of opening its own (often low-quality) inline PDF
        // viewer — a nursery printing these wants the actual file.
        'Content-Disposition': contentDispositionHeader(result.fileName),
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    if (error instanceof PdfPreflightFailedError) {
      // Fail loudly per the product spec — never hand out a PDF that does
      // not meet the print spec, even if it "looks fine" in a preview.
      return NextResponse.json({ error: error.message, issues: error.issues }, { status: 422 });
    }
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 });
  }
}
