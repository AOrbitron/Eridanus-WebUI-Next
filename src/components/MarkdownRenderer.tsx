import React, { useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Copy } from 'lucide-react';

interface MarkdownRendererProps {
  content: string;
  className?: string;
  streaming?: boolean;
}

/**
 * Normalize common LLM / CLI Markdown edge cases without mutating fenced code blocks or inline code:
 * - CRLF -> LF
 * - Ensure a blank line before GFM tables so `remark-gfm` reliably detects tables even if LLM omitted spacing
 * - Trim accidental inner space right before closing `**` on single lines (e.g. `**foo。 **` -> `**foo。**`)
 */
function normalizeMarkdown(raw: string): string {
  if (!raw) return '';
  const text = raw.replace(/\r\n?/g, '\n');
  const lines = text.split('\n');
  const out: string[] = [];
  let inFence = false;
  let fenceMarker = '';

  const isTableSep = (s: string) =>
    /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(s);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (!inFence) {
        inFence = true;
        fenceMarker = marker;
      } else if (marker === fenceMarker && line.trim().length >= 3) {
        inFence = false;
        fenceMarker = '';
      }
      out.push(line);
      continue;
    }

    if (inFence) {
      out.push(line);
      continue;
    }

    // Ensure blank line before GFM table header row when directly following prose
    if (
      i + 1 < lines.length &&
      line.includes('|') &&
      isTableSep(lines[i + 1]) &&
      out.length > 0 &&
      out[out.length - 1].trim() !== '' &&
      !out[out.length - 1].includes('|')
    ) {
      out.push('');
    }

    // Fix trailing whitespace & CommonMark CJK punctuation flanking around ** outside inline code spans
    let fixed = fixInlineBoldOutsideCode(line);

    // Keep consecutive non-empty blockquote lines visually separated instead of collapsing into one run-on line
    if (
      /^\s*>\s*\S/.test(fixed) &&
      i + 1 < lines.length &&
      /^\s*>\s*\S/.test(lines[i + 1]) &&
      !fixed.endsWith('  ')
    ) {
      fixed = fixed + '  ';
    }

    out.push(fixed);
  }

  return out.join('\n');
}

function fixInlineBoldOutsideCode(line: string): string {
  if (!line.includes('**')) return line;
  // Split by inline code segments so backticked content is never altered
  const segments = line.split(/(`+[^`]*`+)/g);
  return segments
    .map((seg, idx) => {
      if (idx % 2 === 1) return seg;
      // 1. Fix `**content **` -> `**content**` and `** content**` -> `**content**`
      let s = seg
        .replace(/\*\*([^\s*][^*]*?)\s+\*\*/g, '**$1**')
        .replace(/\*\*\s+([^\s*][^*]*?)\*\*/g, '**$1**');
      // 2. Fix CommonMark CJK punctuation flanking bug on `**“词”**后缀` / `前缀**（词）**`
      s = s.replace(/([^\s*])\*\*([\p{P}\p{S}][^\n*]*?)\*\*/gu, '$1 **$2**');
      s = s.replace(/\*\*([^\n*]*?[\p{P}\p{S}])\*\*([^\s*\p{P}\p{S}])/gu, '**$1** $2');
      return s;
    })
    .join('');
}

function extractTextFromChildren(node: React.ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractTextFromChildren).join('');
  if (React.isValidElement(node)) {
    const props = node.props as { children?: React.ReactNode };
    return extractTextFromChildren(props.children);
  }
  return '';
}

const CodeBlock: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const [copied, setCopied] = useState(false);

  let lang = '';
  if (React.isValidElement(children)) {
    const props = children.props as { className?: string };
    const m = /language-([^\s]+)/.exec(props.className || '');
    if (m) lang = m[1];
  }
  const codeText = extractTextFromChildren(children).replace(/\n$/, '');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(codeText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // fallback ignore
    }
  };

  return (
    <div className="md-code-block">
      <div className="md-code-head">
        <span className="m-mono text-[10.5px] uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
          {lang || 'code'}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 text-[10.5px] px-1.5 py-0.5 rounded-md cursor-pointer transition-colors hover:bg-[var(--card)]"
          style={{ color: copied ? 'var(--ok)' : 'var(--muted)' }}
          title="复制代码"
        >
          {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? '已复制' : '复制'}</span>
        </button>
      </div>
      <pre className="md-code-pre">{children}</pre>
    </div>
  );
};

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({
  content,
  className = '',
  streaming = false,
}) => {
  const normalized = useMemo(() => normalizeMarkdown(content || ''), [content]);

  return (
    <div className={`markdown-body ${className}`.trim()}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          pre({ children }) {
            return <CodeBlock>{children}</CodeBlock>;
          },
          table({ children, ...props }) {
            return (
              <div className="md-table-wrap">
                <table {...props}>{children}</table>
              </div>
            );
          },
          a({ href, children, ...props }) {
            const safeHref =
              href && /^(https?:|mailto:|\/|#)/i.test(href.trim()) ? href.trim() : undefined;
            if (!safeHref) return <span>{children}</span>;
            const isExternal = /^https?:/i.test(safeHref);
            return (
              <a
                href={safeHref}
                target={isExternal ? '_blank' : undefined}
                rel={isExternal ? 'noopener noreferrer' : undefined}
                {...props}
              >
                {children}
              </a>
            );
          },
          img({ src, alt, ...props }) {
            if (!src) return null;
            return (
              <img
                src={src}
                alt={alt || ''}
                loading="lazy"
                className="max-w-full rounded-xl my-2 border"
                style={{ borderColor: 'var(--border)' }}
                {...props}
              />
            );
          },
        }}
      >
        {normalized}
      </ReactMarkdown>
      {streaming && (
        <span
          className="inline-block w-1.5 h-3.5 mt-1 align-middle animate-pulse"
          style={{ background: 'var(--ink)' }}
        />
      )}
    </div>
  );
};
