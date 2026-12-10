import React, { useRef, useState } from 'react';
import { AssembleResult, formatHex } from '../sim/assembler';

interface EditorViewProps {
  filename: string;
  source: string;
  assembled: AssembleResult;
  onFilenameChange: (name: string) => void;
  onSourceChange: (src: string) => void;
  onAssemble: () => void;
  onNewProgram: () => void;
  onSaveProgram: () => Promise<string> | string;
  onDeleteProgram: () => Promise<string> | string;
  onOpenSimulator: () => void;
}

const OPCODES = ['MOV', 'ADD', 'ADDC', 'SUBB', 'DJNZ', 'SETB', 'CLR', 'CPL', 'MUL', 'DIV', 'MOVC', 'SJMP'];

const DIRECTIVES_AND_MNEMONICS = new Set([
  'ORG', 'END', 'DB', 'EQU',
  'MOV', 'MOVC', 'MOVX', 'ADD', 'ADDC', 'SUBB', 'INC', 'DEC',
  'MUL', 'DIV', 'DA', 'CLR', 'SETB', 'CPL', 'RL', 'RLC', 'RR', 'RRC', 'SWAP',
  'ANL', 'ORL', 'XRL', 'SJMP', 'AJMP', 'LJMP', 'JMP', 'JC', 'JNC', 'JB', 'JNB',
  'JBC', 'JZ', 'JNZ', 'CJNE', 'DJNZ', 'ACALL', 'LCALL', 'RET', 'RETI',
  'PUSH', 'POP', 'NOP', 'XCH',
]);

function renderHighlightedLine(line: string): React.ReactNode {
  const trimmed = line.trim();
  if (!trimmed) return '\u00A0';
  if (trimmed.startsWith(';')) {
    return <span className="text-light-tertiary font-semibold">{line}</span>;
  }

  let commentIdx = -1;
  let inQuote = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "'" || ch === '"') inQuote = !inQuote;
    if (ch === ';' && !inQuote) {
      commentIdx = i;
      break;
    }
  }

  const codePart = commentIdx >= 0 ? line.slice(0, commentIdx) : line;
  const commentPart = commentIdx >= 0 ? line.slice(commentIdx) : '';

  const tokens = codePart.split(/(\s+|,)/);
  let highlightedMnemonic = false;

  return (
    <>
      {tokens.map((tok, i) => {
        if (!tok) return null;
        if (/^\s+$/.test(tok) || tok === ',') return <span key={i}>{tok}</span>;
        const clean = tok.replace(/:$/, '').toUpperCase();
        if (!highlightedMnemonic && DIRECTIVES_AND_MNEMONICS.has(clean)) {
          highlightedMnemonic = true;
          return (
            <span key={i} className="text-light-primary font-semibold">
              {tok}
            </span>
          );
        }
        if (tok.endsWith(':')) {
          return (
            <span key={i} className="text-light-tertiary font-semibold">
              {tok}
            </span>
          );
        }
        return (
          <span key={i} className="text-light-on-surface">
            {tok}
          </span>
        );
      })}
      {commentPart && <span className="text-light-on-surface-variant">{commentPart}</span>}
    </>
  );
}

export const EditorView: React.FC<EditorViewProps> = ({
  filename,
  source,
  assembled,
  onFilenameChange,
  onSourceChange,
  onAssemble,
  onNewProgram,
  onSaveProgram,
  onDeleteProgram,
  onOpenSimulator,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [editingName, setEditingName] = useState(false);

  const lines = source.split(/\r?\n/);

  const handleScroll = () => {
    if (!textareaRef.current) return;
    const { scrollTop, scrollLeft } = textareaRef.current;
    if (preRef.current) {
      preRef.current.scrollTop = scrollTop;
      preRef.current.scrollLeft = scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = scrollTop;
    }
  };

  const handleInsertOpcode = (op: string) => {
    const el = textareaRef.current;
    if (!el) {
      onSourceChange(source + `\n${op} `);
      return;
    }
    const start = el.selectionStart ?? source.length;
    const end = el.selectionEnd ?? source.length;
    const prefix = start > 0 && source[start - 1] !== '\n' && source[start - 1] !== ' ' ? '\n' : '';
    const insertText = `${prefix}${op} `;
    const next = source.slice(0, start) + insertText + source.slice(end);
    onSourceChange(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + insertText.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handleAssembleClick = () => {
    onAssemble();
    setActionMessage(null);
  };

  const handleNewClick = () => {
    onNewProgram();
    setActionMessage('Created new 8051 assembly template. Ready to edit.');
  };

  const handleSaveClick = async () => {
    try {
      const msg = await onSaveProgram();
      setActionMessage(msg);
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'Could not save program.');
    }
  };

  const handleDeleteClick = async () => {
    try {
      const msg = await onDeleteProgram();
      setActionMessage(msg);
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'Could not delete program.');
    }
  };

  const hasErrors = assembled.errors.length > 0;

  return (
    <div className="flex flex-col lg:grid lg:grid-cols-12 gap-4 lg:gap-6 items-start">
      {/* Main Editor Column */}
      <div className="w-full lg:col-span-8 flex flex-col gap-3">
        {/* File Bar & Assemble CTA */}
        <section className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {editingName ? (
                <input
                  type="text"
                  value={filename}
                  onChange={(e) => onFilenameChange(e.target.value)}
                  onBlur={() => setEditingName(false)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') setEditingName(false);
                  }}
                  autoFocus
                  aria-label="Program filename"
                  className="font-mono text-[13px] font-medium text-light-on-surface bg-light-surface-container-lowest border border-light-primary rounded-sm px-2 py-1 w-48"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setEditingName(true)}
                  title="Rename program file"
                  className="inline-flex items-center gap-1 font-mono text-[13px] leading-5 font-medium text-light-on-surface truncate hover:text-light-primary text-left"
                >
                  <span className="truncate">{filename}</span>
                  <span className="material-symbols-outlined text-[15px] text-light-on-surface-variant shrink-0" aria-hidden="true">
                    edit
                  </span>
                </button>
              )}

              <span
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-full shrink-0 ${
                  hasErrors
                    ? 'bg-light-error-container text-light-on-error-container'
                    : 'bg-success-container text-on-success-container'
                }`}
              >
                <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                  {hasErrors ? 'error' : 'check_circle'}
                </span>
                <span className="font-body text-[11px] font-semibold">
                  {assembled.errors.length} {assembled.errors.length === 1 ? 'Error' : 'Errors'}
                </span>
              </span>
            </div>

            <button
              type="button"
              onClick={handleAssembleClick}
              className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-4 py-1.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors duration-100 shrink-0 font-body text-[12px] font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary"
            >
              Assemble
            </button>
          </div>

          {/* Program File Actions: New / Save / Delete */}
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={handleNewClick}
              className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-light-secondary-container text-light-on-secondary-container border border-light-outline-variant hover:bg-light-surface-container-high transition-colors duration-100"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                note_add
              </span>
              <span className="font-body text-[12px] font-semibold">New</span>
            </button>

            <button
              type="button"
              onClick={handleSaveClick}
              className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-light-secondary-container text-light-on-secondary-container border border-light-outline-variant hover:bg-light-surface-container-high transition-colors duration-100"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                save
              </span>
              <span className="font-body text-[12px] font-semibold">Save</span>
            </button>

            <button
              type="button"
              onClick={handleDeleteClick}
              className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-light-error-container text-light-on-error-container border border-light-outline-variant hover:opacity-90 transition-colors duration-100"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                delete
              </span>
              <span className="font-body text-[12px] font-semibold">Delete</span>
            </button>
          </div>

          {actionMessage && (
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-sm bg-light-surface-container-low border border-light-outline-variant">
              <span className="font-body text-[12px] text-light-on-surface">{actionMessage}</span>
              <button
                type="button"
                onClick={() => setActionMessage(null)}
                aria-label="Dismiss message"
                className="text-light-on-surface-variant hover:text-light-on-surface"
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  close
                </span>
              </button>
            </div>
          )}
        </section>

        {/* Quick Opcode Insert Strip */}
        <section aria-label="Quick opcode insert" className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {OPCODES.map((op) => (
            <button
              key={op}
              type="button"
              onClick={() => handleInsertOpcode(op)}
              className="shrink-0 px-3 py-1.5 rounded-full bg-light-surface-container text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-high transition-colors font-mono text-[12px] font-medium"
            >
              {op}
            </button>
          ))}
        </section>

        {/* Code Editor Surface */}
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden">
          <div className="grid grid-cols-[44px_1fr] font-mono text-[12.5px] leading-[22px] tabular-nums h-[320px] md:h-[420px]">
            {/* Line Numbers */}
            <div
              ref={gutterRef}
              className="bg-light-surface-container-low border-r border-light-outline-variant py-3 px-1.5 text-right text-light-on-surface-variant overflow-hidden select-none"
            >
              {lines.map((_, idx) => (
                <div key={idx} className="h-[22px]">
                  {String(idx + 1).padStart(2, '0')}
                </div>
              ))}
            </div>

            {/* Layered Syntax-Colored Editor */}
            <div className="relative overflow-hidden">
              <pre
                ref={preRef}
                aria-hidden="true"
                className="absolute inset-0 m-0 py-3 px-3 font-mono text-[12.5px] leading-[22px] whitespace-pre overflow-hidden pointer-events-none"
              >
                {lines.map((line, idx) => (
                  <div key={idx} className="h-[22px]">
                    {renderHighlightedLine(line)}
                  </div>
                ))}
              </pre>
              <textarea
                ref={textareaRef}
                value={source}
                onChange={(e) => onSourceChange(e.target.value)}
                onScroll={handleScroll}
                spellCheck={false}
                autoCapitalize="off"
                autoComplete="off"
                autoCorrect="off"
                aria-label="8051 assembly source code"
                className="relative z-10 w-full h-full py-3 px-3 font-mono text-[12.5px] leading-[22px] bg-transparent text-transparent caret-light-primary resize-none border-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-light-primary whitespace-pre overflow-auto"
              />
            </div>
          </div>
        </section>
      </div>

      {/* Output & Hex Listing Column */}
      <div className="w-full lg:col-span-4 flex flex-col gap-3">
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-3 md:p-4 flex flex-col gap-3">
          <header className="flex items-center justify-between">
            <h3 className="font-headline text-[16px] leading-[22px] font-semibold text-light-on-surface">
              Assembler Output
            </h3>
            <span className="font-mono text-[12px] text-light-on-surface-variant tabular-nums">
              {assembled.totalBytes} Bytes
            </span>
          </header>

          {hasErrors ? (
            <div className="bg-light-error-container text-light-on-error-container px-2.5 py-2 rounded-sm flex flex-col gap-1">
              <p className="font-body text-[12px] font-semibold">
                Assembly failed ({assembled.errors.length}{' '}
                {assembled.errors.length === 1 ? 'error' : 'errors'}):
              </p>
              {assembled.errors.slice(0, 4).map((err, idx) => (
                <p key={idx} className="font-mono text-[11px]">
                  Line {err.lineNumber}: {err.message}
                </p>
              ))}
            </div>
          ) : (
            <p className="font-body text-[12px] text-on-success-container bg-success-container px-2.5 py-2 rounded-sm">
              {actionMessage ??
                `Build succeeded (0 errors, 0 warnings). ${assembled.totalBytes} bytes loaded at ${formatHex(
                  assembled.startAddress,
                  4
                )}H.`}
            </p>
          )}

          <div className="font-mono text-[12px] text-light-on-surface bg-light-surface-container-low p-2.5 rounded-sm tabular-nums flex flex-col gap-1 max-h-48 overflow-y-auto">
            {assembled.hexChunks.length === 0 ? (
              <span>0000H: —</span>
            ) : (
              assembled.hexChunks.map((chunk) => (
                <div key={chunk.addr}>
                  <span className="text-light-primary font-semibold">
                    {formatHex(chunk.addr, 4)}H:{' '}
                  </span>
                  <span>{chunk.bytes.map((b) => formatHex(b, 2)).join(' ')}</span>
                </div>
              ))
            )}
          </div>

          {!hasErrors && assembled.totalBytes > 0 && (
            <button
              type="button"
              onClick={onOpenSimulator}
              className="min-h-[40px] w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded bg-light-secondary-container text-light-on-secondary-container border border-light-outline-variant hover:bg-light-surface-container-high transition-colors font-body text-[13px] font-semibold"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                play_circle
              </span>
              <span>Run in Live Simulator</span>
            </button>
          )}
        </article>
      </div>
    </div>
  );
};
