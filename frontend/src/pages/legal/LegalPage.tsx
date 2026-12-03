import { Link } from 'react-router-dom';
import { BrandMark } from '../../components/BrandMark';
import {
  LEGAL_ENTITY,
  registrationLabel,
  type LegalBlock,
  type LegalSection,
} from '../../content/legal';

/**
 * The shell both legal documents share.
 *
 * Deliberately plain: no marketing chrome, no call to action, no cookie wall. A person
 * arriving here is either checking us out before signing up or looking for their rights,
 * and both deserve to find a document rather than a funnel. The index on the right exists
 * because these documents are long by necessity, and a reader who wants §8 should not have
 * to scroll.
 *
 * Optional company details (RC number, phone) are rendered only when present — a public
 * document must not print a placeholder that reads like a fact.
 */

function Block({ block }: { block: LegalBlock }) {
  switch (block.kind) {
    case 'p':
      return (
        <p className="mt-4 whitespace-pre-line text-[15px] leading-7 text-ink-700">{block.text}</p>
      );
    case 'list':
      return (
        <ul className="mt-4 space-y-2.5">
          {block.items.map((item) => (
            <li key={item} className="flex gap-3 text-[15px] leading-7 text-ink-700">
              <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-400" aria-hidden />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      );
    case 'steps':
      return (
        <ol className="mt-4 space-y-2.5">
          {block.items.map((item, index) => (
            <li key={item} className="flex gap-3 text-[15px] leading-7 text-ink-700">
              <span
                className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700"
                aria-hidden
              >
                {index + 1}
              </span>
              <span>{item}</span>
            </li>
          ))}
        </ol>
      );
    case 'callout':
      return (
        <p className="mt-5 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-sm leading-6 text-brand-900">
          {block.text}
        </p>
      );
  }
}

export function LegalPage({
  title,
  subtitle,
  intro,
  updated,
  sections,
  other,
}: {
  title: string;
  subtitle: string;
  intro: string;
  updated: string;
  sections: LegalSection[];
  other: { label: string; to: string };
}) {
  return (
    <div className="min-h-screen bg-ink-50">
      <header className="border-b border-ink-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4">
          <Link to="/" className="flex items-center gap-3">
            <BrandMark size="sm" />
            <span className="text-sm font-bold text-ink-900">{LEGAL_ENTITY.tradingName}</span>
          </Link>
          <Link
            to={other.to}
            className="text-sm font-medium text-brand-700 transition-colors hover:text-brand-900"
          >
            {other.label} →
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-10 lg:grid lg:grid-cols-[minmax(0,1fr)_260px] lg:gap-12 lg:py-14">
        <article className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">{subtitle}</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-ink-900 sm:text-4xl">{title}</h1>
          <p className="mt-3 text-sm text-ink-500">
            Last updated {updated} · {LEGAL_ENTITY.registeredName}
            {registrationLabel}
          </p>
          <p className="mt-6 border-l-2 border-brand-300 pl-4 text-[15px] leading-7 text-ink-600">
            {intro}
          </p>

          <div className="mt-10 space-y-10">
            {sections.map((section) => (
              <section key={section.id} id={section.id} className="scroll-mt-24">
                <h2 className="text-lg font-semibold tracking-tight text-ink-900">{section.title}</h2>
                {section.blocks.map((block, index) => (
                  <Block key={index} block={block} />
                ))}
              </section>
            ))}
          </div>

          <div className="mt-12 rounded-2xl border border-ink-200 bg-white p-5">
            <p className="text-sm font-semibold text-ink-900">Questions about this document</p>
            <p className="mt-2 text-sm leading-6 text-ink-600">
              Write to{' '}
              <a
                className="font-medium text-brand-700 hover:underline"
                href={`mailto:${LEGAL_ENTITY.supportEmail}`}
              >
                {LEGAL_ENTITY.supportEmail}
              </a>
              {LEGAL_ENTITY.supportPhone && (
                <>
                  {' '}
                  or call{' '}
                  <a
                    className="font-medium text-brand-700 hover:underline"
                    href={`tel:${LEGAL_ENTITY.supportPhone.replace(/\s/g, '')}`}
                  >
                    {LEGAL_ENTITY.supportPhone}
                  </a>
                </>
              )}
              . We answer within 30 days, and usually a great deal sooner than that.
            </p>
            <p className="mt-2 text-sm leading-6 text-ink-600">
              Data protection requests go to{' '}
              <a
                className="font-medium text-brand-700 hover:underline"
                href={`mailto:${LEGAL_ENTITY.privacyEmail}`}
              >
                {LEGAL_ENTITY.privacyEmail}
              </a>
              .
            </p>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-ink-500">
            <Link to="/terms" className="hover:text-ink-800">Terms of service</Link>
            <Link to="/privacy" className="hover:text-ink-800">Privacy &amp; NDPR</Link>
            <Link to="/" className="hover:text-ink-800">Back to {LEGAL_ENTITY.tradingName}</Link>
          </div>
        </article>

        <aside className="hidden lg:block">
          <nav aria-label="On this page" className="sticky top-10 space-y-1 border-l border-ink-200 pl-5">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-400">On this page</p>
            {sections.map((section) => (
              <a
                key={section.id}
                href={`#${section.id}`}
                className="block py-1 text-sm leading-5 text-ink-500 transition-colors hover:text-brand-700"
              >
                {section.title}
              </a>
            ))}
          </nav>
        </aside>
      </main>
    </div>
  );
}
