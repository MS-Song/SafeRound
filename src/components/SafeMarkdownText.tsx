import React from 'react';
import { parseSafeMarkdown } from '../security/sanitizer';

interface SafeMarkdownTextProps {
  content: string;
  isOwnMessage?: boolean;
}

/**
 * Pure React AST renderer: Raw HTML and javascript: URIs are NEVER evaluated
 * or injected via dangerouslySetInnerHTML. All text nodes are escaped by React.
 */
export const SafeMarkdownText: React.FC<SafeMarkdownTextProps> = ({
  content,
  isOwnMessage = false,
}) => {
  const blocks = parseSafeMarkdown(content);

  return (
    <div className="space-y-1.5 text-[14px] leading-relaxed break-words">
      {blocks.map((block, bIdx) => {
        if (block.kind === 'codeblock') {
          return (
            <pre
              key={bIdx}
              className="my-2 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-950 p-3 font-mono text-xs leading-5 text-slate-100"
            >
              {block.lang && (
                <div className="mb-1.5 text-[11px] text-slate-400 select-none">
                  {block.lang}
                </div>
              )}
              <code>{block.value}</code>
            </pre>
          );
        }

        if (block.tokens.length === 1 && block.tokens[0].kind === 'text' && block.tokens[0].value === '') {
          return <div key={bIdx} className="h-1.5" />;
        }

        return (
          <p key={bIdx} className="whitespace-pre-wrap">
            {block.tokens.map((tok, tIdx) => {
              if (tok.kind === 'bold') {
                return (
                  <strong key={tIdx} className="font-semibold">
                    {tok.value}
                  </strong>
                );
              }
              if (tok.kind === 'code') {
                return (
                  <code
                    key={tIdx}
                    className={
                      isOwnMessage
                        ? 'rounded bg-white/15 px-1.5 py-0.5 font-mono text-[12px] text-white'
                        : 'rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 font-mono text-[12px] text-slate-800 dark:text-slate-200'
                    }
                  >
                    {tok.value}
                  </code>
                );
              }
              if (tok.kind === 'mention') {
                return (
                  <span
                    key={tIdx}
                    className={
                      isOwnMessage
                        ? 'font-semibold underline decoration-white/60 underline-offset-2'
                        : 'font-semibold text-blue-700 dark:text-blue-400'
                    }
                  >
                    {tok.value}
                  </span>
                );
              }
              return <React.Fragment key={tIdx}>{tok.value}</React.Fragment>;
            })}
          </p>
        );
      })}
    </div>
  );
};
