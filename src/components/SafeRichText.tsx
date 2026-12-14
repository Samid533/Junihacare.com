import { Fragment } from 'react';
import { useStore } from '../context/StoreContext';
import {
  isSafeRichLinkHref,
  parseSanitizedRichText,
  RichTextInlineSpan,
} from '../utils/websiteHelpers';

function renderInlineSpans(
  spans: RichTextInlineSpan[],
  navigateToTarget: (target?: string) => void
) {
  return spans.map((span, idx) => {
    if (span.lineBreak) {
      return <br key={`br-${idx}`} />;
    }
    let content: React.ReactNode = span.text;
    if (span.bold) {
      content = <strong className="font-semibold text-[var(--jc-heading)]">{content}</strong>;
    }
    if (span.italic) {
      content = <em className="italic">{content}</em>;
    }
    if (span.underline) {
      content = <span className="underline">{content}</span>;
    }
    if (span.href && isSafeRichLinkHref(span.href)) {
      const href = span.href;
      if (href.startsWith('/')) {
        return (
          <button
            key={`lnk-${idx}`}
            type="button"
            onClick={() => navigateToTarget(href)}
            className="font-medium text-[var(--jc-link)] underline underline-offset-2 hover:text-[var(--jc-link-hover)]"
          >
            {content}
          </button>
        );
      }
      return (
        <a
          key={`lnk-${idx}`}
          href={href}
          target={href.startsWith('http') ? '_blank' : undefined}
          rel={href.startsWith('http') ? 'noopener noreferrer' : undefined}
          className="font-medium text-[var(--jc-link)] underline underline-offset-2 hover:text-[var(--jc-link-hover)]"
        >
          {content}
        </a>
      );
    }
    return <Fragment key={`sp-${idx}`}>{content}</Fragment>;
  });
}

export function SafeRichText({ html, className = '' }: { html: string; className?: string }) {
  const { navigateToTarget } = useStore();
  const blocks = parseSanitizedRichText(html);

  if (blocks.length === 0) return null;

  return (
    <div className={`space-y-3 text-sm leading-relaxed text-[var(--jc-paragraph)] ${className}`}>
      {blocks.map((block, index) => {
        if (block.type === 'h2') {
          return (
            <h2
              key={`h2-${index}`}
              className="font-editorial pt-2 text-2xl font-semibold text-[var(--jc-heading)]"
            >
              {renderInlineSpans(block.spans ?? [], navigateToTarget)}
            </h2>
          );
        }
        if (block.type === 'h3') {
          return (
            <h3
              key={`h3-${index}`}
              className="pt-1 text-base font-semibold text-[var(--jc-heading)]"
            >
              {renderInlineSpans(block.spans ?? [], navigateToTarget)}
            </h3>
          );
        }
        if (block.type === 'blockquote') {
          return (
            <blockquote
              key={`bq-${index}`}
              className="border-l-2 border-[var(--jc-accent)] bg-[var(--jc-accent-wash)]/30 px-4 py-2.5 text-sm italic text-[var(--jc-heading)]"
            >
              {renderInlineSpans(block.spans ?? [], navigateToTarget)}
            </blockquote>
          );
        }
        if (block.type === 'ul') {
          return (
            <ul key={`ul-${index}`} className="list-disc space-y-1.5 pl-5">
              {(block.items ?? []).map((itemSpans, liIdx) => (
                <li key={`li-${liIdx}`}>{renderInlineSpans(itemSpans, navigateToTarget)}</li>
              ))}
            </ul>
          );
        }
        if (block.type === 'ol') {
          return (
            <ol key={`ol-${index}`} className="list-decimal space-y-1.5 pl-5">
              {(block.items ?? []).map((itemSpans, liIdx) => (
                <li key={`li-${liIdx}`}>{renderInlineSpans(itemSpans, navigateToTarget)}</li>
              ))}
            </ol>
          );
        }
        return (
          <p key={`p-${index}`}>{renderInlineSpans(block.spans ?? [], navigateToTarget)}</p>
        );
      })}
    </div>
  );
}
