import {
  Bold,
  Eye,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  Quote,
  Underline,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { isSafeRichLinkHref, sanitizeRichTextHtml } from '../utils/websiteHelpers';
import { SafeRichText } from './SafeRichText';

interface RichTextToolbarEditorProps {
  label: string;
  value: string;
  onChange: (nextHtml: string) => void;
  placeholder?: string;
  rows?: number;
}

export function RichTextToolbarEditor({
  label,
  value,
  onChange,
  placeholder,
  rows = 9,
}: RichTextToolbarEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [previewMode, setPreviewMode] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkText, setLinkText] = useState('');
  const [linkHref, setLinkHref] = useState('');
  const [linkError, setLinkError] = useState('');

  const wrapSelection = (before: string, after: string, fallbackText: string) => {
    const el = textareaRef.current;
    if (!el) {
      onChange(`${value}${before}${fallbackText}${after}`);
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const selected = value.slice(start, end) || fallbackText;
    const next = `${value.slice(0, start)}${before}${selected}${after}${value.slice(end)}`;
    onChange(next);
    window.requestAnimationFrame(() => {
      el.focus();
      const cursor = start + before.length + selected.length;
      el.setSelectionRange(cursor, cursor);
    });
  };

  const insertBlock = (snippet: string) => {
    const el = textareaRef.current;
    const prefix = value.trim().length > 0 && !value.endsWith('\n') ? '\n' : '';
    if (!el) {
      onChange(`${value}${prefix}${snippet}`);
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const next = `${value.slice(0, start)}${prefix}${snippet}${value.slice(end)}`;
    onChange(next);
    window.requestAnimationFrame(() => {
      el.focus();
    });
  };

  const handleInsertLink = () => {
    const cleanHref = linkHref.trim();
    if (!isSafeRichLinkHref(cleanHref)) {
      setLinkError('Enter a /storefront-path, https:// URL, mailto:, or tel: link.');
      return;
    }
    const cleanLabel = linkText.trim() || cleanHref;
    const html = sanitizeRichTextHtml(`<a href="${cleanHref}">${cleanLabel}</a>`);
    insertBlock(html);
    setLinkError('');
    setLinkHref('');
    setLinkText('');
    setLinkOpen(false);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-xs font-medium text-[#754C62]">{label}</label>
        <button
          type="button"
          onClick={() => setPreviewMode((p) => !p)}
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors ${
            previewMode
              ? 'border-[var(--jc-accent)] bg-[#F8DDE9] text-[#57243F]'
              : 'border-[#E9DCE2] bg-white text-[#754C62] hover:text-[#57243F]'
          }`}
        >
          <Eye className="h-3 w-3" />
          <span>{previewMode ? 'Edit Content' : 'Preview Formatted'}</span>
        </button>
      </div>

      {!previewMode ? (
        <div className="overflow-hidden rounded-xl border border-[#E9DCE2] bg-white">
          {/* Formatting Toolbar */}
          <div className="flex flex-wrap items-center gap-1 border-b border-[#F2F0F1] bg-[#FFF9F5] px-2 py-1.5">
            <button
              type="button"
              title="Section Heading (H2)"
              onClick={() => wrapSelection('<h2>', '</h2>', 'Section Heading')}
              className="inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] font-semibold text-[#57243F] hover:bg-[#F8DDE9]"
            >
              <Heading2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Subheading (H3)"
              onClick={() => wrapSelection('<h3>', '</h3>', 'Subheading')}
              className="inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] font-semibold text-[#57243F] hover:bg-[#F8DDE9]"
            >
              <Heading3 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Bold"
              onClick={() => wrapSelection('<strong>', '</strong>', 'bold text')}
              className="inline-flex h-7 items-center rounded px-2 text-[11px] font-semibold text-[#57243F] hover:bg-[#F8DDE9]"
            >
              <Bold className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Italic"
              onClick={() => wrapSelection('<em>', '</em>', 'emphasized text')}
              className="inline-flex h-7 items-center rounded px-2 text-[11px] font-semibold text-[#57243F] hover:bg-[#F8DDE9]"
            >
              <Italic className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Underline"
              onClick={() => wrapSelection('<u>', '</u>', 'underlined text')}
              className="inline-flex h-7 items-center rounded px-2 text-[11px] font-semibold text-[#57243F] hover:bg-[#F8DDE9]"
            >
              <Underline className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Paragraph"
              onClick={() => wrapSelection('<p>', '</p>', 'Write your paragraph here.')}
              className="inline-flex h-7 items-center rounded px-2 text-[11px] font-semibold text-[#57243F] hover:bg-[#F8DDE9]"
            >
              P
            </button>
            <button
              type="button"
              title="Bullet List"
              onClick={() => insertBlock('<ul>\n  <li>Point one</li>\n  <li>Point two</li>\n</ul>')}
              className="inline-flex h-7 items-center rounded px-2 text-[11px] font-semibold text-[#57243F] hover:bg-[#F8DDE9]"
            >
              <List className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Numbered List"
              onClick={() => insertBlock('<ol>\n  <li>Step one</li>\n  <li>Step two</li>\n</ol>')}
              className="inline-flex h-7 items-center rounded px-2 text-[11px] font-semibold text-[#57243F] hover:bg-[#F8DDE9]"
            >
              <ListOrdered className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Quote Callout"
              onClick={() => wrapSelection('<blockquote>', '</blockquote>', 'Customer promise')}
              className="inline-flex h-7 items-center rounded px-2 text-[11px] font-semibold text-[#57243F] hover:bg-[#F8DDE9]"
            >
              <Quote className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Insert Safe Link"
              onClick={() => {
                setLinkError('');
                setLinkOpen((o) => !o);
              }}
              className={`inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] font-semibold ${
                linkOpen
                  ? 'bg-[#57243F] text-white'
                  : 'text-[#57243F] hover:bg-[#F8DDE9]'
              }`}
            >
              <Link2 className="h-3.5 w-3.5" />
              <span>Link</span>
            </button>
          </div>

          {linkOpen && (
            <div className="space-y-2 border-b border-[#E9DCE2] bg-[#FFF9F5]/80 p-2.5 text-xs">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={linkText}
                  onChange={(e) => setLinkText(e.target.value)}
                  placeholder="Link label (e.g. Shop All)"
                  className="min-h-[34px] rounded-md border border-[#E9DCE2] bg-white px-2.5 text-xs"
                />
                <input
                  type="text"
                  value={linkHref}
                  onChange={(e) => setLinkHref(e.target.value)}
                  placeholder="/shop or https://..."
                  className="min-h-[34px] rounded-md border border-[#E9DCE2] bg-white px-2.5 text-xs"
                />
              </div>
              {linkError && <p className="text-[11px] font-medium text-[#B91C1C]">{linkError}</p>}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleInsertLink}
                  className="rounded-md bg-[var(--jc-accent)] px-3 py-1 text-[11px] font-semibold text-white"
                >
                  Insert Link
                </button>
                <button
                  type="button"
                  onClick={() => setLinkOpen(false)}
                  className="rounded-md border border-[#E9DCE2] bg-white px-2.5 py-1 text-[11px] text-[#754C62]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          <textarea
            ref={textareaRef}
            rows={rows}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            className="w-full border-0 bg-white px-3.5 py-3 text-xs leading-relaxed text-[#57243F] focus:outline-none"
          />
        </div>
      ) : (
        <div className="min-h-[160px] rounded-xl border border-[#E9DCE2] bg-white p-4">
          {value.trim() ? (
            <SafeRichText html={value} />
          ) : (
            <p className="text-xs text-[#8E6F80]">No content entered yet.</p>
          )}
        </div>
      )}
      <p className="text-[11px] text-[#8E6F80]">
        Supports clean headings, lists, quotes, bold/italic/underline, and safe storefront/https links.
      </p>
    </div>
  );
}
