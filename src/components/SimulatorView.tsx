import React, { useState } from 'react';
import { AssembleResult, formatHex } from '../sim/assembler';
import {
  Cpu8051State,
  SFR_ADDR,
  getBankOffset,
  readRn,
  readSfr,
} from '../sim/cpu8051';

type CpuTab = 'registers' | 'ram' | 'xram' | 'xrom' | 'sfr';

interface SimulatorViewProps {
  programName: string;
  programTitle: string;
  assembled: AssembleResult;
  cpu: Cpu8051State;
  isRunning: boolean;
  onStep: () => void;
  onToggleRun: () => void;
  onReset: () => void;
  onWriteIram: (addr: number, val: number) => void;
  onWriteXram: (addr: number, val: number) => void;
  onJumpPc: (pc: number) => void;
}

const SEVEN_SEG_LUT = [
  0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07,
  0x7f, 0x6f, 0x77, 0x7c, 0x39, 0x5e, 0x79, 0x71,
];

function parseHexByte(raw: string): number | null {
  const clean = raw.trim().toUpperCase().replace(/^0X/, '').replace(/H$/, '');
  if (!/^[0-9A-F]{1,4}$/.test(clean)) return null;
  return parseInt(clean, 16);
}

export const SimulatorView: React.FC<SimulatorViewProps> = ({
  programName,
  programTitle,
  assembled,
  cpu,
  isRunning,
  onStep,
  onToggleRun,
  onReset,
  onWriteIram,
  onWriteXram,
  onJumpPc,
}) => {
  const [activeTab, setActiveTab] = useState<CpuTab>('registers');
  const [iramAddrInput, setIramAddrInput] = useState('30H');
  const [iramValInput, setIramValInput] = useState('55');
  const [iramStatus, setIramStatus] = useState('Editing IRAM 00H–07H updates Bank 0 registers.');
  const [iramBase, setIramBase] = useState(0x00);

  const [xramAddrInput, setXramAddrInput] = useState('2000H');
  const [xramValInput, setXramValInput] = useState('A5');
  const [xramStatus, setXramStatus] = useState('Editing XRAM updates live MOVX reads immediately.');
  const [xramBase, setXramBase] = useState(0x2000);

  const [xromPage, setXromPage] = useState<'code' | 'lut'>('code');

  const acc = readSfr(cpu, SFR_ADDR.ACC);
  const bReg = readSfr(cpu, SFR_ADDR.B);
  const sp = readSfr(cpu, SFR_ADDR.SP);
  const dptr = (readSfr(cpu, SFR_ADDR.DPH) << 8) | readSfr(cpu, SFR_ADDR.DPL);
  const psw = readSfr(cpu, SFR_ADDR.PSW);
  const bankIdx = getBankOffset(cpu) / 8;

  const flags = [
    { label: 'CY', val: (psw >> 7) & 1 },
    { label: 'AC', val: (psw >> 6) & 1 },
    { label: 'F0', val: (psw >> 5) & 1 },
    { label: 'RS1', val: (psw >> 4) & 1 },
    { label: 'RS0', val: (psw >> 3) & 1 },
    { label: 'OV', val: (psw >> 2) & 1 },
    { label: '—', val: (psw >> 1) & 1 },
    { label: 'P', val: psw & 1 },
  ];

  const handleIramWrite = () => {
    const addr = parseHexByte(iramAddrInput);
    const val = parseHexByte(iramValInput);
    if (addr === null || addr > 0x7f || val === null) {
      setIramStatus('Enter valid IRAM address (00H–7FH) and 8-bit hex value.');
      return;
    }
    onWriteIram(addr, val & 0xff);
    setIramStatus(`Wrote ${formatHex(val & 0xff, 2)}H to IRAM ${formatHex(addr, 2)}H.`);
  };

  const handleXramWrite = () => {
    const addr = parseHexByte(xramAddrInput);
    const val = parseHexByte(xramValInput);
    if (addr === null || addr > 0xffff || val === null) {
      setXramStatus('Enter valid XRAM address (0000H–FFFFH) and 8-bit hex value.');
      return;
    }
    onWriteXram(addr, val & 0xff);
    setXramStatus(`Wrote ${formatHex(val & 0xff, 2)}H to XRAM ${formatHex(addr, 4)}H.`);
  };

  const iramRows = [iramBase, iramBase + 4, 0x30];
  const uniqueIramRows = Array.from(new Set(iramRows.map((a) => a & 0x7c)));

  const xramRows = [xramBase, (xramBase + 4) & 0xffff, (xramBase + 8) & 0xffff];

  const xromRows = [0, 8, 16].map((offset) => {
    const base = xromPage === 'code' ? assembled.startAddress + offset : 0x1000 + offset;
    const bytes: string[] = [];
    for (let i = 0; i < 8; i++) {
      let b = cpu.rom[(base + i) & 0xffff];
      if (xromPage === 'lut' && b === 0xff && offset + i < SEVEN_SEG_LUT.length) {
        b = SEVEN_SEG_LUT[offset + i];
      }
      bytes.push(formatHex(b, 2));
    }
    return { addr: `${formatHex(base, 4)}H:`, hex: bytes.join(' ') };
  });

  const sfrEntries = [
    { name: 'P0', val: readSfr(cpu, SFR_ADDR.P0) },
    { name: 'P1', val: readSfr(cpu, SFR_ADDR.P1) },
    { name: 'P2', val: readSfr(cpu, SFR_ADDR.P2) },
    { name: 'P3', val: readSfr(cpu, SFR_ADDR.P3) },
    { name: 'TMOD', val: readSfr(cpu, SFR_ADDR.TMOD) },
    { name: 'TCON', val: readSfr(cpu, SFR_ADDR.TCON) },
    { name: 'TH0', val: readSfr(cpu, SFR_ADDR.TH0) },
    { name: 'TL0', val: readSfr(cpu, SFR_ADDR.TL0) },
    { name: 'IE', val: readSfr(cpu, SFR_ADDR.IE) },
  ];

  const tabs: { id: CpuTab; label: string }[] = [
    { id: 'registers', label: 'Regs' },
    { id: 'ram', label: 'IRAM' },
    { id: 'xram', label: 'XRAM' },
    { id: 'xrom', label: 'XROM' },
    { id: 'sfr', label: 'SFR' },
  ];

  return (
    <div className="flex flex-col lg:grid lg:grid-cols-12 gap-4 lg:gap-6 items-start">
      {/* Left Column: Active Lab + Controls + Program Trace */}
      <div className="w-full lg:col-span-5 flex flex-col gap-4">
        {/* Active Lab & Execution Controls */}
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-3 md:p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-col min-w-0">
              <span className="font-body text-[11px] leading-[14px] font-semibold tracking-[0.3px] text-light-primary uppercase">
                ACTIVE EXPERIMENT
              </span>
              <h2 className="font-headline text-[16px] leading-[22px] font-semibold text-light-on-surface truncate">
                {programTitle}
              </h2>
              <span className="font-mono text-[11px] text-light-on-surface-variant truncate">
                {programName}
              </span>
            </div>
            <div className="text-right shrink-0">
              <span className="font-mono text-[12px] leading-4 font-medium text-light-on-surface-variant tabular-nums block">
                CYC: {String(cpu.cycles).padStart(2, '0')}
              </span>
              <span className="font-mono text-[12px] leading-4 font-medium text-light-primary tabular-nums block">
                PC: {formatHex(cpu.pc, 4)}H
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={onStep}
              className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors duration-100 whitespace-nowrap focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                step_into
              </span>
              <span className="font-body text-[14px] font-semibold">Step</span>
            </button>

            <button
              type="button"
              onClick={onToggleRun}
              className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded border transition-colors duration-100 whitespace-nowrap focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary ${
                isRunning
                  ? 'bg-warning-container text-on-warning-container border-warning'
                  : 'bg-light-secondary-container text-light-on-secondary-container border-light-outline-variant hover:bg-light-surface-container-high'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                {isRunning ? 'pause' : 'play_arrow'}
              </span>
              <span className="font-body text-[14px] font-semibold">
                {isRunning ? 'Pause' : 'Run'}
              </span>
            </button>

            <button
              type="button"
              onClick={onReset}
              className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded bg-light-secondary-container text-light-on-secondary-container border border-light-outline-variant hover:bg-light-surface-container-high transition-colors duration-100 whitespace-nowrap focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                restart_alt
              </span>
              <span className="font-body text-[14px] font-semibold">Reset</span>
            </button>
          </div>

          {cpu.halted && (
            <p className="font-body text-[12px] text-on-success-container bg-success-container px-2.5 py-1.5 rounded-sm">
              Program reached halt loop (SJMP $). Press Reset to restart.
            </p>
          )}
        </section>

        {/* Live Instruction Trace (Desktop & Mobile) */}
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden hidden lg:block">
          <header className="px-3 py-2.5 bg-light-surface-container-low border-b border-light-outline-variant flex items-center justify-between">
            <h3 className="font-headline text-[16px] leading-[22px] font-semibold text-light-on-surface">
              Program Trace
            </h3>
            <span className="font-mono text-[12px] text-light-on-surface-variant tabular-nums">
              ROM {formatHex(assembled.startAddress, 4)}H
            </span>
          </header>
          <div className="divide-y divide-light-outline-variant font-mono text-[12px] tabular-nums max-h-[400px] overflow-y-auto">
            {assembled.lines.length === 0 ? (
              <div className="p-4 text-light-on-surface-variant font-body">
                No assembled instructions in ROM.
              </div>
            ) : (
              assembled.lines.map((line) => {
                const active = line.pc === cpu.pc;
                return (
                  <button
                    key={`${line.lineNumber}-${line.pc}`}
                    type="button"
                    onClick={() => onJumpPc(line.pc)}
                    className={`w-full text-left px-3 py-2 flex items-center gap-3 transition-colors duration-100 ${
                      active
                        ? 'bg-light-secondary-container text-light-on-secondary-container font-bold'
                        : 'hover:bg-light-surface-container-low text-light-on-surface'
                    }`}
                  >
                    <span className={`w-12 shrink-0 ${active ? '' : 'text-light-on-surface-variant'}`}>
                      {formatHex(line.pc, 4)}H
                    </span>
                    <span className="flex-1 truncate">{line.source}</span>
                    <span className={`shrink-0 ${active ? '' : 'text-light-on-surface-variant'}`}>
                      {line.bytes.map((b) => formatHex(b, 2)).join(' ')}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* Right Column: CPU State Tabs */}
      <div className="w-full lg:col-span-7 flex flex-col gap-4">
        <section className="flex flex-col gap-3">
          <div
            role="tablist"
            aria-label="CPU State Views"
            className="grid grid-cols-5 bg-light-surface-container p-1 rounded gap-1"
          >
            {tabs.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[36px] px-2 py-1.5 rounded-sm font-body text-[12px] font-semibold transition-colors duration-100 whitespace-nowrap focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary ${
                    selected
                      ? 'bg-light-surface-container-lowest text-light-primary border border-light-outline-variant'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Panel 1: Registers */}
          {activeTab === 'registers' && (
            <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-3 md:p-4 flex flex-col gap-3">
              <header className="flex items-center justify-between">
                <h3 className="font-headline text-[16px] leading-[22px] font-semibold text-light-on-surface">
                  Core &amp; Bank {bankIdx} Registers
                </h3>
                <span className="font-mono text-[12px] text-light-on-surface-variant tabular-nums">
                  SP: {formatHex(sp, 2)}H
                </span>
              </header>

              {/* A, B, DPTR */}
              <div className="grid grid-cols-3 gap-2">
                <div className="bg-light-secondary-container rounded-sm p-2.5 flex items-center justify-between">
                  <span className="font-body text-[12px] font-semibold text-light-on-secondary-container">
                    A
                  </span>
                  <span className="font-mono text-[13px] font-medium text-light-on-secondary-container tabular-nums">
                    {formatHex(acc, 2)}H
                  </span>
                </div>
                <div className="bg-light-surface-container-low rounded-sm p-2.5 flex items-center justify-between border border-light-outline-variant">
                  <span className="font-body text-[12px] font-semibold text-light-on-surface-variant">
                    B
                  </span>
                  <span className="font-mono text-[13px] font-medium text-light-on-surface tabular-nums">
                    {formatHex(bReg, 2)}H
                  </span>
                </div>
                <div className="bg-light-surface-container-low rounded-sm p-2.5 flex items-center justify-between border border-light-outline-variant">
                  <span className="font-body text-[12px] font-semibold text-light-on-surface-variant">
                    DPTR
                  </span>
                  <span className="font-mono text-[13px] font-medium text-light-on-surface tabular-nums">
                    {formatHex(dptr, 4)}H
                  </span>
                </div>
              </div>

              {/* R0-R7 */}
              <div className="grid grid-cols-4 gap-2">
                {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => (
                  <div
                    key={n}
                    className="bg-light-surface-container-low rounded-sm p-1.5 flex flex-col items-center border border-light-outline-variant"
                  >
                    <span className="font-body text-[11px] font-semibold text-light-on-surface-variant">
                      R{n}
                    </span>
                    <span className="font-mono text-[12px] font-medium text-light-on-surface tabular-nums">
                      {formatHex(readRn(cpu, n), 2)}H
                    </span>
                  </div>
                ))}
              </div>

              {/* PSW Flags */}
              <div className="flex flex-col gap-1.5 pt-2 border-t border-light-outline-variant">
                <div className="flex items-center justify-between">
                  <span className="font-body text-[12px] font-semibold text-light-on-surface-variant">
                    PSW Flags
                  </span>
                  <span className="font-mono text-[12px] text-light-on-surface-variant tabular-nums">
                    PSW = {formatHex(psw, 2)}H
                  </span>
                </div>
                <div className="grid grid-cols-8 gap-1">
                  {flags.map((f) => {
                    const isSet = f.val === 1;
                    return (
                      <div
                        key={f.label}
                        className={`rounded-sm py-1.5 flex flex-col items-center ${
                          isSet
                            ? 'bg-success-container text-on-success-container'
                            : 'bg-light-surface-container text-light-on-surface'
                        }`}
                      >
                        <span
                          className={`font-body text-[11px] font-semibold ${
                            isSet ? 'text-on-success-container' : 'text-light-on-surface-variant'
                          }`}
                        >
                          {f.label}
                        </span>
                        <span className="font-mono text-[12px] font-medium tabular-nums">
                          {f.val}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </article>
          )}

          {/* Panel 2: Editable IRAM */}
          {activeTab === 'ram' && (
            <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-3 md:p-4 flex flex-col gap-3">
              <header className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-headline text-[16px] leading-[22px] font-semibold text-light-on-surface">
                    Internal RAM (IRAM)
                  </h3>
                  <p className="font-body text-[12px] text-light-on-surface-variant">
                    Tap any byte to edit • 00H–7FH
                  </p>
                </div>
                <span className="font-mono text-[12px] text-light-primary bg-light-secondary-container px-2 py-1 rounded-sm tabular-nums shrink-0">
                  128 B
                </span>
              </header>

              {/* Quick Write Bar */}
              <div className="grid grid-cols-[1fr_1fr_auto] gap-1.5 items-center">
                <input
                  type="text"
                  value={iramAddrInput}
                  onChange={(e) => setIramAddrInput(e.target.value)}
                  aria-label="IRAM Address"
                  className="font-mono text-[12px] text-light-on-surface bg-light-surface-container-low border border-light-outline-variant rounded-sm px-2 py-1.5 uppercase tabular-nums focus:border-light-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary"
                />
                <input
                  type="text"
                  value={iramValInput}
                  maxLength={2}
                  onChange={(e) => setIramValInput(e.target.value)}
                  aria-label="IRAM Hex Value"
                  className="font-mono text-[12px] text-light-on-surface bg-light-surface-container-low border border-light-outline-variant rounded-sm px-2 py-1.5 uppercase tabular-nums focus:border-light-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary"
                />
                <button
                  type="button"
                  onClick={handleIramWrite}
                  className="px-3 py-1.5 rounded-sm bg-light-primary text-light-on-primary font-body text-[12px] font-semibold hover:bg-light-primary-container transition-colors duration-100"
                >
                  Write
                </button>
              </div>

              {/* Page Quick Switch */}
              <div className="flex items-center gap-1.5 overflow-x-auto">
                {[0x00, 0x08, 0x20, 0x30, 0x40].map((base) => (
                  <button
                    key={base}
                    type="button"
                    onClick={() => setIramBase(base)}
                    className={`px-2 py-1 rounded-sm font-mono text-[11px] tabular-nums shrink-0 border ${
                      iramBase === base
                        ? 'bg-light-secondary-container text-light-on-secondary-container border-light-primary'
                        : 'bg-light-surface-container-low text-light-on-surface-variant border-light-outline-variant'
                    }`}
                  >
                    {formatHex(base, 2)}H+
                  </button>
                ))}
              </div>

              {/* Editable IRAM Grid */}
              <div className="flex flex-col gap-1.5 font-mono text-[12px] tabular-nums">
                {uniqueIramRows.map((rowBase) => (
                  <div key={rowBase} className="grid grid-cols-[44px_repeat(4,1fr)] gap-1.5 items-center">
                    <span className="text-light-primary">{formatHex(rowBase, 2)}H:</span>
                    {[0, 1, 2, 3].map((offset) => {
                      const addr = rowBase + offset;
                      return (
                        <input
                          key={addr}
                          type="text"
                          maxLength={2}
                          value={formatHex(cpu.iram[addr], 2)}
                          aria-label={`IRAM ${formatHex(addr, 2)}H`}
                          onChange={(e) => {
                            const parsed = parseHexByte(e.target.value);
                            if (parsed !== null) {
                              onWriteIram(addr, parsed & 0xff);
                              setIramStatus(`Updated IRAM ${formatHex(addr, 2)}H = ${formatHex(parsed & 0xff, 2)}H.`);
                            }
                          }}
                          className="text-center uppercase bg-light-surface-container-low border border-light-outline-variant rounded-sm py-1.5 text-light-on-surface focus:border-light-primary focus:bg-light-surface-container-lowest"
                        />
                      );
                    })}
                  </div>
                ))}
              </div>

              <p className="font-body text-[12px] text-light-on-surface-variant">{iramStatus}</p>
            </div>
          )}

          {/* Panel 3: Editable XRAM */}
          {activeTab === 'xram' && (
            <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-3 md:p-4 flex flex-col gap-3">
              <header className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-headline text-[16px] leading-[22px] font-semibold text-light-on-surface">
                    External RAM (XRAM)
                  </h3>
                  <p className="font-body text-[12px] text-light-on-surface-variant">
                    Tap any byte to edit • MOVX @DPTR
                  </p>
                </div>
                <span className="font-mono text-[12px] text-light-primary bg-light-secondary-container px-2 py-1 rounded-sm tabular-nums shrink-0">
                  64 KB
                </span>
              </header>

              {/* Quick Write Bar */}
              <div className="grid grid-cols-[1fr_1fr_auto] gap-1.5 items-center">
                <input
                  type="text"
                  value={xramAddrInput}
                  onChange={(e) => setXramAddrInput(e.target.value)}
                  aria-label="XRAM Address"
                  className="font-mono text-[12px] text-light-on-surface bg-light-surface-container-low border border-light-outline-variant rounded-sm px-2 py-1.5 uppercase tabular-nums focus:border-light-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary"
                />
                <input
                  type="text"
                  value={xramValInput}
                  maxLength={2}
                  onChange={(e) => setXramValInput(e.target.value)}
                  aria-label="XRAM Hex Value"
                  className="font-mono text-[12px] text-light-on-surface bg-light-surface-container-low border border-light-outline-variant rounded-sm px-2 py-1.5 uppercase tabular-nums focus:border-light-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary"
                />
                <button
                  type="button"
                  onClick={handleXramWrite}
                  className="px-3 py-1.5 rounded-sm bg-light-primary text-light-on-primary font-body text-[12px] font-semibold hover:bg-light-primary-container transition-colors duration-100"
                >
                  Write
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                {[0x0000, 0x2000, 0x4000].map((base) => (
                  <button
                    key={base}
                    type="button"
                    onClick={() => setXramBase(base)}
                    className={`px-2 py-1 rounded-sm font-mono text-[11px] tabular-nums border ${
                      xramBase === base
                        ? 'bg-light-secondary-container text-light-on-secondary-container border-light-primary'
                        : 'bg-light-surface-container-low text-light-on-surface-variant border-light-outline-variant'
                    }`}
                  >
                    {formatHex(base, 4)}H
                  </button>
                ))}
              </div>

              <div className="flex flex-col gap-1.5 font-mono text-[12px] tabular-nums">
                {xramRows.map((rowBase) => (
                  <div key={rowBase} className="grid grid-cols-[56px_repeat(4,1fr)] gap-1.5 items-center">
                    <span className="text-light-primary">{formatHex(rowBase, 4)}H:</span>
                    {[0, 1, 2, 3].map((offset) => {
                      const addr = (rowBase + offset) & 0xffff;
                      return (
                        <input
                          key={addr}
                          type="text"
                          maxLength={2}
                          value={formatHex(cpu.xram[addr], 2)}
                          aria-label={`XRAM ${formatHex(addr, 4)}H`}
                          onChange={(e) => {
                            const parsed = parseHexByte(e.target.value);
                            if (parsed !== null) {
                              onWriteXram(addr, parsed & 0xff);
                              setXramStatus(`Updated XRAM ${formatHex(addr, 4)}H = ${formatHex(parsed & 0xff, 2)}H.`);
                            }
                          }}
                          className="text-center uppercase bg-light-surface-container-low border border-light-outline-variant rounded-sm py-1.5 text-light-on-surface focus:border-light-primary focus:bg-light-surface-container-lowest"
                        />
                      );
                    })}
                  </div>
                ))}
              </div>

              <p className="font-body text-[12px] text-light-on-surface-variant">{xramStatus}</p>
            </div>
          )}

          {/* Panel 4: External ROM (XROM) */}
          {activeTab === 'xrom' && (
            <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-3 md:p-4 flex flex-col gap-3">
              <header className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-headline text-[16px] leading-[22px] font-semibold text-light-on-surface">
                    External ROM (XROM)
                  </h3>
                  <p className="font-body text-[12px] text-light-on-surface-variant">
                    Code &amp; Lookup Table • MOVC @A+DPTR
                  </p>
                </div>
                <span className="font-body text-[11px] font-semibold text-light-on-surface-variant bg-light-surface-container px-2 py-1 rounded-sm border border-light-outline-variant shrink-0">
                  Read-Only
                </span>
              </header>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setXromPage('code')}
                  className={`px-3 py-1.5 rounded-full font-body text-[12px] font-semibold transition-colors ${
                    xromPage === 'code'
                      ? 'bg-light-primary text-light-on-primary'
                      : 'bg-light-surface-container text-light-on-surface border border-light-outline-variant'
                  }`}
                >
                  0000H Code
                </button>
                <button
                  type="button"
                  onClick={() => setXromPage('lut')}
                  className={`px-3 py-1.5 rounded-full font-body text-[12px] font-semibold transition-colors ${
                    xromPage === 'lut'
                      ? 'bg-light-primary text-light-on-primary'
                      : 'bg-light-surface-container text-light-on-surface border border-light-outline-variant'
                  }`}
                >
                  1000H 7-Seg LUT
                </button>
              </div>

              <div className="font-mono text-[12px] text-light-on-surface tabular-nums flex flex-col gap-1">
                {xromRows.map((row, idx) => (
                  <div
                    key={row.addr}
                    className={`flex justify-between px-2.5 py-1.5 rounded-sm ${
                      idx % 2 === 0 ? 'bg-light-surface-container-low' : ''
                    }`}
                  >
                    <span className="text-light-primary">{row.addr}</span>
                    <span>{row.hex}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Panel 5: SFR */}
          {activeTab === 'sfr' && (
            <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-3 md:p-4">
              <h3 className="font-headline text-[16px] leading-[22px] font-semibold text-light-on-surface mb-2.5">
                Special Function Registers
              </h3>
              <div className="grid grid-cols-3 gap-2 font-mono text-[12px] tabular-nums">
                {sfrEntries.map((item) => (
                  <div
                    key={item.name}
                    className="bg-light-surface-container-low p-2.5 rounded-sm flex justify-between border border-light-outline-variant"
                  >
                    <span className="text-light-on-surface-variant">{item.name}</span>
                    <span className="font-semibold text-light-on-surface">{formatHex(item.val, 2)}H</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Mobile Program Trace */}
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden lg:hidden">
          <header className="px-3 py-2.5 bg-light-surface-container-low border-b border-light-outline-variant flex items-center justify-between">
            <h3 className="font-headline text-[16px] leading-[22px] font-semibold text-light-on-surface">
              Program Trace
            </h3>
            <span className="font-mono text-[12px] text-light-on-surface-variant tabular-nums">
              ROM {formatHex(assembled.startAddress, 4)}H
            </span>
          </header>
          <div className="divide-y divide-light-outline-variant font-mono text-[12px] tabular-nums">
            {assembled.lines.map((line) => {
              const active = line.pc === cpu.pc;
              return (
                <button
                  key={`${line.lineNumber}-${line.pc}`}
                  type="button"
                  onClick={() => onJumpPc(line.pc)}
                  className={`w-full text-left px-3 py-2 flex items-center gap-3 transition-colors duration-100 ${
                    active
                      ? 'bg-light-secondary-container text-light-on-secondary-container font-bold'
                      : 'text-light-on-surface hover:bg-light-surface-container-low'
                  }`}
                >
                  <span className={`w-12 shrink-0 ${active ? '' : 'text-light-on-surface-variant'}`}>
                    {formatHex(line.pc, 4)}H
                  </span>
                  <span className="flex-1 truncate">{line.source}</span>
                  <span className={`shrink-0 ${active ? '' : 'text-light-on-surface-variant'}`}>
                    {line.bytes.map((b) => formatHex(b, 2)).join(' ')}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};
