'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useFormState } from 'react-dom';
import { importChildrenCsvAction, type ImportCsvResult } from '@/lib/actions/children';
import { useSafeFormReducer } from '@/lib/actions/use-safe-form-reducer';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { SubmitButton } from '@/components/ui/SubmitButton';

export function CsvImportDialog({ locale }: { locale: string }) {
  const t = useTranslations('children');
  const [open, setOpen] = useState(false);
  const action = importChildrenCsvAction.bind(null, locale);
  const [state, formAction] = useFormState<ImportCsvResult, FormData>(
    useSafeFormReducer(async (_prev, formData) => action(formData)),
    {},
  );

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {t('importCsv')}
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title={t('importCsv')}>
        <form action={formAction} className="flex flex-col gap-4">
          <div className="rounded-lg bg-ink-50 p-4">
            <p className="font-medium text-ink-800">{t('csvImport.step1Title')}</p>
            <p className="mt-1 text-sm text-ink-600">{t('csvImport.step1Body')}</p>
            <p className="mt-2 rounded-lg bg-saffron-900/60 px-3 py-2 text-sm font-medium text-saffron-300">
              {t('csvImport.step1Warning')}
            </p>
            <a
              href="/templates/children-import-template.csv"
              download
              className="focus-ring mt-3 inline-flex items-center justify-center gap-2 rounded-lg bg-ink-100 px-3 py-1.5 text-sm font-medium text-ink-800 transition-colors duration-150 hover:bg-ink-200 active:bg-ink-300"
            >
              {t('csvImport.downloadButton')}
            </a>
            <details className="mt-3 text-xs text-ink-500">
              <summary className="focus-ring cursor-pointer font-medium text-ink-700">
                {t('csvImport.columnDetails')}
              </summary>
              <table className="mt-2 w-full text-xs">
                <thead>
                  <tr className="text-left text-ink-500">
                    <th className="pb-1 pr-2 font-medium">Column</th>
                    <th className="pb-1 pr-2 font-medium">Required</th>
                    <th className="pb-1 font-medium">Accepted values</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="pr-2 py-0.5">
                      <code>first_name</code>
                    </td>
                    <td className="pr-2 py-0.5">Yes</td>
                    <td className="py-0.5">Any text, no digits</td>
                  </tr>
                  <tr>
                    <td className="pr-2 py-0.5">
                      <code>last_name</code>
                    </td>
                    <td className="pr-2 py-0.5">No</td>
                    <td className="py-0.5">Any text, no digits</td>
                  </tr>
                  <tr>
                    <td className="pr-2 py-0.5">
                      <code>arabic_first_name</code>
                    </td>
                    <td className="pr-2 py-0.5">If Arabic</td>
                    <td className="py-0.5">
                      Arabic spelling, used for Arabic stories — required when{' '}
                      <code>preferred_language</code> is &quot;ar&quot; or <code>bilingual</code> is
                      &quot;yes&quot;
                    </td>
                  </tr>
                  <tr>
                    <td className="pr-2 py-0.5">
                      <code>arabic_last_name</code>
                    </td>
                    <td className="pr-2 py-0.5">No</td>
                    <td className="py-0.5">Arabic spelling</td>
                  </tr>
                  <tr>
                    <td className="pr-2 py-0.5">
                      <code>pronoun</code>
                    </td>
                    <td className="pr-2 py-0.5">Yes</td>
                    <td className="py-0.5">she / he (also accepts her/female/f or him/male/m)</td>
                  </tr>
                  <tr>
                    <td className="pr-2 py-0.5">
                      <code>nationality</code>
                    </td>
                    <td className="pr-2 py-0.5">Yes</td>
                    <td className="py-0.5">
                      e.g. emirati, indian, british, american, filipino, other (also accepts common
                      names like &quot;UAE&quot;, &quot;USA&quot;, &quot;UK&quot;) — drives
                      culturally-appropriate illustration, e.g. a UAE National Day story
                    </td>
                  </tr>
                  <tr>
                    <td className="pr-2 py-0.5">
                      <code>class_name</code>
                    </td>
                    <td className="pr-2 py-0.5">Yes</td>
                    <td className="py-0.5">Any text, e.g. KG1-A</td>
                  </tr>
                  <tr>
                    <td className="pr-2 py-0.5">
                      <code>preferred_language</code>
                    </td>
                    <td className="pr-2 py-0.5">Yes</td>
                    <td className="py-0.5">en / ar</td>
                  </tr>
                  <tr>
                    <td className="pr-2 py-0.5">
                      <code>bilingual</code>
                    </td>
                    <td className="pr-2 py-0.5">No</td>
                    <td className="py-0.5">{t('csvImport.bilingualColumnHelp')}</td>
                  </tr>
                </tbody>
              </table>
              <p className="mt-2">
                The <code>first_name</code>, <code>pronoun</code>, <code>nationality</code>,{' '}
                <code>class_name</code> and <code>preferred_language</code> columns must all be
                present in the header row, but individual cells can be left blank for an optional
                field. A blank or unrecognized <code>pronoun</code> cell is a row error (it must be
                &quot;she&quot; or &quot;he&quot;), a blank or unrecognized{' '}
                <code>nationality</code> cell is also a row error (use &quot;other&quot; if not
                listed), a blank <code>preferred_language</code> defaults to &quot;en&quot;, and a
                blank or unrecognized <code>bilingual</code> defaults to &quot;no&quot;. A blank{' '}
                <code>arabic_first_name</code> is a row error only when <code>preferred_language</code>{' '}
                is &quot;ar&quot; or <code>bilingual</code> is &quot;yes&quot; — otherwise it can stay
                blank.
              </p>
              <p className="mt-2">
                Avatar and photo consent aren&apos;t set by the import — every child gets a
                default avatar and starts with consent not requested; both are set per-child
                afterwards.
              </p>
            </details>
          </div>
          <div className="rounded-lg border border-[rgb(var(--color-border))] p-4">
            <p className="font-medium text-ink-800">{t('csvImport.step2Title')}</p>
            <p className="mt-1 text-sm text-ink-600">{t('csvImport.step2Body')}</p>
            <input
              type="file"
              name="file"
              accept=".csv,text/csv"
              required
              className="focus-ring mt-3 w-full rounded-lg border border-[rgb(var(--color-border))] p-2 text-sm"
            />
          </div>
          {state?.error && (
            <p role="alert" className="text-sm text-coral-600">
              {state.error}
            </p>
          )}
          {typeof state.imported === 'number' && (
            <p className="text-sm text-lagoon-700">Imported {state.imported} children.</p>
          )}
          {state.rowErrors && state.rowErrors.length > 0 && (
            <ul className="max-h-40 overflow-y-auto rounded-lg bg-coral-50 p-3 text-xs text-coral-700">
              {state.rowErrors.map((rowError) => (
                <li key={rowError.row}>
                  Row {rowError.row}: {rowError.errors.join(', ')}
                </li>
              ))}
            </ul>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Close
            </Button>
            <SubmitButton>{t('importCsv')}</SubmitButton>
          </div>
        </form>
      </Modal>
    </>
  );
}
