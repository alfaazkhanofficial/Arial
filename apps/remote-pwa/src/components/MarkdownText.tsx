import React, { useState } from 'react';
import { CheckIcon, CopyIcon } from './Icons';

function renderInline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) parts.push(text.slice(lastIdx, match.index));
    const tok = match[0];
    if (tok.startsWith('`') && tok.endsWith('`')) {
      parts.push(
        <code key={key++} className="rounded bg-white/[0.08] px-1.5 py-0.5 font-mono text-[12.5px] text-j-cyan">
          {tok.slice(1, -1)}
        </code>
      );
    } else if (tok.startsWith('**') && tok.endsWith('**')) {
      parts.push(<strong key={key++} className="font-semibold text-white">{tok.slice(2, -2)}</strong>);
    } else if (tok.startsWith('*') && tok.endsWith('*')) {
      parts.push(<em key={key++}>{tok.slice(1, -1)}</em>);
    } else if (match[2] && match[3]) {
      parts.push(
        <a key={key++} href={match[3]} target="_blank" rel="noreferrer noopener" className="text-j-cyan underline underline-offset-2">
          {match[2]}
        </a>
      );
    }
    lastIdx = match.index + tok.length;
  }
  if (lastIdx < text.length) parts.push(text.slice(lastIdx));
  return parts;
}

const CodeBlock: React.FC<{ code: string; lang: string }> = ({ code, lang }) => {
  const [copied, setCopied] = useState(false);
  return (
    <div className="my-2 overflow-hidden rounded-xl border border-white/10 bg-black/50">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-3 py-1.5 text-[11px] font-mono text-white/45">
        <span>{lang || 'code'}</span>
        <button
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(code).catch(() => {});
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          className="flex items-center gap-1 text-white/60 hover:text-white"
        >
          {copied ? <CheckIcon size={12} className="text-j-green" /> : <CopyIcon size={12} />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-[12.5px] leading-relaxed text-white/90">
        <code>{code}</code>
      </pre>
    </div>
  );
};

export const MarkdownText: React.FC<{ text: string; streaming?: boolean }> = ({ text, streaming }) => {
  const blocks: React.ReactNode[] = [];
  const lines = text.split('\n');
  let i = 0;
  let k = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (line.trimStart().startsWith('```')) {
      const lang = line.trimStart().slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trimStart().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      blocks.push(<CodeBlock key={k++} code={codeLines.join('\n')} lang={lang} />);
      i++;
      continue;
    }

    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={k++} className="mb-2 list-disc space-y-1 pl-5">
          {items.map((it, idx) => <li key={idx} className="break-words">{renderInline(it)}</li>)}
        </ul>
      );
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
        i++;
      }
      blocks.push(
        <ol key={k++} className="mb-2 list-decimal space-y-1 pl-5">
          {items.map((it, idx) => <li key={idx} className="break-words">{renderInline(it)}</li>)}
        </ol>
      );
      continue;
    }

    if (/^#{1,3}\s+/.test(line)) {
      const clean = line.replace(/^#{1,3}\s+/, '');
      blocks.push(<p key={k++} className="mb-1.5 font-semibold text-white">{renderInline(clean)}</p>);
      i++;
      continue;
    }

    if (!line.trim()) {
      i++;
      continue;
    }

    blocks.push(<p key={k++} className="mb-2 last:mb-0 break-words">{renderInline(line)}</p>);
    i++;
  }

  return (
    <div
      className={
        streaming
          ? '[&>*:last-child]:after:ml-0.5 [&>*:last-child]:after:inline-block [&>*:last-child]:after:h-[1.05em] [&>*:last-child]:after:w-[2px] [&>*:last-child]:after:translate-y-[3px] [&>*:last-child]:after:animate-pulse [&>*:last-child]:after:rounded-full [&>*:last-child]:after:bg-j-cyan/80 [&>*:last-child]:after:content-[\'\']'
          : undefined
      }
    >
      {blocks.length ? blocks : streaming ? <span className="inline-block h-[1.05em] w-[2px] animate-pulse rounded-full bg-j-cyan/80" /> : null}
    </div>
  );
};
