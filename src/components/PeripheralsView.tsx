import React, { useEffect, useRef, useState } from 'react';
import { formatHex } from '../sim/assembler';
import { Cpu8051State, SFR_ADDR, readSfr } from '../sim/cpu8051';

interface PeripheralsViewProps {
  cpu: Cpu8051State;
  onWriteSfr: (addr: number, val: number) => void;
}

const KEYPAD_KEYS = [
  '1', '2', '3', 'A',
  '4', '5', '6', 'B',
  '7', '8', '9', 'C',
  '*', '0', '#', 'D',
];

const KEYPAD_SCAN_CODES: Record<string, number> = {
  '1': 0xee, '2': 0xed, '3': 0xeb, A: 0xe7,
  '4': 0xde, '5': 0xdd, '6': 0xdb, B: 0xd7,
  '7': 0xbe, '8': 0xbd, '9': 0xbb, C: 0xb7,
  '*': 0x7e, '0': 0x7d, '#': 0x7b, D: 0x77,
};

const SEVEN_SEG_MAP: Record<number, string> = {
  0x3f: '0', 0x06: '1', 0x5b: '2', 0x4f: '3',
  0x66: '4', 0x6d: '5', 0x7d: '6', 0x07: '7',
  0x7f: '8', 0x6f: '9', 0x77: 'A', 0x7c: 'b',
  0x39: 'C', 0x5e: 'd', 0x79: 'E', 0x71: 'F',
  0x00: ' ',
};

const STEPPER_SEQUENCE = [0x09, 0x0c, 0x06, 0x03];

const SevenSegmentSvg: React.FC<{ value: number }> = ({ value }) => {
  // Bits: 0=a, 1=b, 2=c, 3=d, 4=e, 5=f, 6=g, 7=dp
  const on = (bit: number) => ((value >> bit) & 1) === 1;
  const activeColor = '#ADC7FF';
  const inactiveColor = '#3E424E';

  return (
    <svg viewBox="0 0 64 92" className="w-12 h-16" aria-hidden="true">
      {/* a */}
      <polygon points="14,6 50,6 45,12 19,12" fill={on(0) ? activeColor : inactiveColor} />
      {/* b */}
      <polygon points="52,8 52,44 46,39 46,14" fill={on(1) ? activeColor : inactiveColor} />
      {/* c */}
      <polygon points="52,48 52,84 46,78 46,53" fill={on(2) ? activeColor : inactiveColor} />
      {/* d */}
      <polygon points="14,86 50,86 45,80 19,80" fill={on(3) ? activeColor : inactiveColor} />
      {/* e */}
      <polygon points="12,48 18,53 18,78 12,84" fill={on(4) ? activeColor : inactiveColor} />
      {/* f */}
      <polygon points="12,8 18,14 18,39 12,44" fill={on(5) ? activeColor : inactiveColor} />
      {/* g */}
      <polygon points="15,46 20,42 44,42 49,46 44,50 20,50" fill={on(6) ? activeColor : inactiveColor} />
      {/* dp */}
      <circle cx="57" cy="83" r="3" fill={on(7) ? activeColor : inactiveColor} />
    </svg>
  );
};

export const PeripheralsView: React.FC<PeripheralsViewProps> = ({ cpu, onWriteSfr }) => {
  const p0 = readSfr(cpu, SFR_ADDR.P0);
  const p1 = readSfr(cpu, SFR_ADDR.P1);
  const p2 = readSfr(cpu, SFR_ADDR.P2);
  const p3 = readSfr(cpu, SFR_ADDR.P3);

  const [lastKey, setLastKey] = useState<string>('5');
  const [stepperAngle, setStepperAngle] = useState<number>(90);
  const [stepperDir, setStepperDir] = useState<'CW' | 'CCW'>('CW');
  const prevCoilRef = useRef<number>(p1 & 0x0f);

  // Track stepper motor phase changes on P1.0..P1.3
  useEffect(() => {
    const coil = p1 & 0x0f;
    const prevIdx = STEPPER_SEQUENCE.indexOf(prevCoilRef.current);
    const nextIdx = STEPPER_SEQUENCE.indexOf(coil);
    if (prevIdx !== -1 && nextIdx !== -1 && prevIdx !== nextIdx) {
      if ((prevIdx + 1) % 4 === nextIdx) {
        setStepperAngle((a) => (a + 90) % 360);
        setStepperDir('CW');
      } else if ((nextIdx + 1) % 4 === prevIdx) {
        setStepperAngle((a) => (a - 90 + 360) % 360);
        setStepperDir('CCW');
      }
    }
    prevCoilRef.current = coil;
  }, [p1]);

  const toggleP1Bit = (bit: number) => {
    const next = p1 ^ (1 << bit);
    onWriteSfr(SFR_ADDR.P1, next);
  };

  const handleKeypadPress = (key: string) => {
    setLastKey(key);
    const scanCode = KEYPAD_SCAN_CODES[key] ?? 0xf0;
    onWriteSfr(SFR_ADDR.P0, scanCode);
  };

  const handleManualStep = () => {
    const coil = p1 & 0x0f;
    const idx = STEPPER_SEQUENCE.indexOf(coil);
    const nextCoil = STEPPER_SEQUENCE[(idx + 1) % STEPPER_SEQUENCE.length];
    onWriteSfr(SFR_ADDR.P1, (p1 & 0xf0) | nextCoil);
  };

  const adcVolts = ((p3 / 255) * 5).toFixed(2);
  const segChar = SEVEN_SEG_MAP[p2 & 0x7f] ?? '·';

  return (
    <div className="flex flex-col lg:grid lg:grid-cols-12 gap-4 lg:gap-6 items-start">
      {/* Left Column: Port P1 Pin Array + 7-Segment LED */}
      <div className="w-full lg:col-span-6 flex flex-col gap-4">
        {/* Port P1 Interactive LED & Pin Array */}
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-3 md:p-4 flex flex-col gap-3">
          <header className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-headline text-[16px] leading-[22px] font-semibold text-light-on-surface">
                Port P1 (Pins P1.7–P1.0)
              </h2>
              <p className="font-body text-[12px] text-light-on-surface-variant">
                Tap any pin to toggle logic HIGH / LOW
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-sm bg-light-secondary-container text-light-on-secondary-container font-mono text-[13px] font-medium tabular-nums">
              {formatHex(p1, 2)}H
            </span>
          </header>

          <div className="grid grid-cols-8 gap-1.5">
            {[7, 6, 5, 4, 3, 2, 1, 0].map((bit) => {
              const isHigh = ((p1 >> bit) & 1) === 1;
              return (
                <button
                  key={bit}
                  type="button"
                  onClick={() => toggleP1Bit(bit)}
                  aria-pressed={isHigh}
                  aria-label={`Port P1 bit ${bit} ${isHigh ? 'HIGH' : 'LOW'}`}
                  className={`min-h-[54px] rounded-sm border py-2 flex flex-col items-center justify-center gap-1.5 transition-colors duration-100 ${
                    isHigh
                      ? 'bg-success-container border-success text-on-success-container'
                      : 'bg-light-surface-container border-light-outline-variant text-light-on-surface-variant'
                  }`}
                >
                  <span
                    className={`w-3 h-3 rounded-full ${
                      isHigh ? 'bg-success' : 'bg-light-outline-variant'
                    }`}
                  />
                  <span className="font-mono text-[12px] font-medium tabular-nums">.{bit}</span>
                </button>
              );
            })}
          </div>

          {/* Compact P0, P2, P3 Summary */}
          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-light-outline-variant font-mono text-[12px] tabular-nums">
            <div className="bg-light-surface-container-low px-2.5 py-1.5 rounded-sm flex justify-between">
              <span className="text-light-on-surface-variant">P0</span>
              <span>{formatHex(p0, 2)}H</span>
            </div>
            <div className="bg-light-surface-container-low px-2.5 py-1.5 rounded-sm flex justify-between">
              <span className="text-light-on-surface-variant">P2</span>
              <span>{formatHex(p2, 2)}H</span>
            </div>
            <div className="bg-light-surface-container-low px-2.5 py-1.5 rounded-sm flex justify-between">
              <span className="text-light-on-surface-variant">P3</span>
              <span>{formatHex(p3, 2)}H</span>
            </div>
          </div>
        </article>

        {/* Seven-Segment LED Display (Ex.No.8) */}
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-3 md:p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-4">
            <div className="flex flex-col gap-1">
              <span className="font-body text-[11px] font-semibold tracking-[0.3px] text-light-primary uppercase">
                EX.NO.8 • PORT P2
              </span>
              <h3 className="font-headline text-[16px] leading-[22px] font-semibold text-light-on-surface">
                7-Segment LED Display
              </h3>
              <p className="font-body text-[12px] text-light-on-surface-variant">
                Common cathode • Code {formatHex(p2, 2)}H ({segChar === ' ' ? 'Blank' : `Digit "${segChar}"`})
              </p>
            </div>
            <div className="w-16 h-20 rounded bg-light-inverse-surface flex items-center justify-center border border-light-outline-variant shrink-0">
              <SevenSegmentSvg value={p2} />
            </div>
          </div>

          {/* Quick 7-seg digit test */}
          <div className="flex items-center gap-1.5 overflow-x-auto pt-2 border-t border-light-outline-variant">
            {[
              { label: '0', code: 0x3f },
              { label: '1', code: 0x06 },
              { label: '2', code: 0x5b },
              { label: '3', code: 0x4f },
              { label: '4', code: 0x66 },
              { label: '5', code: 0x6d },
              { label: '8', code: 0x7f },
              { label: 'A', code: 0x77 },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => onWriteSfr(SFR_ADDR.P2, item.code)}
                className={`px-2.5 py-1 rounded-sm font-mono text-[12px] border shrink-0 ${
                  p2 === item.code
                    ? 'bg-light-secondary-container text-light-on-secondary-container border-light-primary'
                    : 'bg-light-surface-container-low text-light-on-surface-variant border-light-outline-variant'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </article>
      </div>

      {/* Right Column: Connected Lab Modules */}
      <div className="w-full lg:col-span-6 flex flex-col gap-4">
        <section className="flex flex-col gap-3">
          <h2 className="font-headline text-[16px] leading-[22px] font-semibold text-light-on-surface">
            Connected Lab Modules
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* 4x4 Keypad (Ex.No.7) */}
            <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-3 md:p-4 flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <span className="material-symbols-outlined text-light-primary text-[20px]" aria-hidden="true">
                  dialpad
                </span>
                <span className="font-mono text-[12px] text-light-on-surface-variant tabular-nums">
                  P0: {formatHex(p0, 2)}H
                </span>
              </div>
              <div>
                <h3 className="font-headline text-[16px] leading-[22px] font-semibold text-light-on-surface">
                  4x4 Keypad
                </h3>
                <p className="font-body text-[12px] text-light-on-surface-variant">
                  Ex.No.7 • Last key: {lastKey}
                </p>
              </div>
              <div className="grid grid-cols-4 gap-1 pt-1">
                {KEYPAD_KEYS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => handleKeypadPress(k)}
                    className={`h-8 rounded-sm font-mono text-[12px] font-semibold border transition-colors ${
                      lastKey === k
                        ? 'bg-light-primary text-light-on-primary border-light-primary'
                        : 'bg-light-surface-container-low text-light-on-surface border-light-outline-variant hover:bg-light-surface-container-high'
                    }`}
                  >
                    {k}
                  </button>
                ))}
              </div>
            </article>

            {/* Stepper Motor (Ex.No.9) */}
            <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-3 md:p-4 flex flex-col justify-between gap-2.5">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="material-symbols-outlined text-light-tertiary text-[20px]" aria-hidden="true">
                    motion_photos_on
                  </span>
                  <span className="font-mono text-[12px] text-light-on-surface-variant tabular-nums">
                    P1.0–.3
                  </span>
                </div>
                <h3 className="font-headline text-[16px] leading-[22px] font-semibold text-light-on-surface">
                  Stepper Motor
                </h3>
                <p className="font-body text-[12px] text-light-on-surface-variant">
                  Ex.No.9 • {stepperAngle.toFixed(1)}° {stepperDir}
                </p>
              </div>

              <div className="flex items-center justify-center py-2">
                <svg viewBox="0 0 80 80" className="w-20 h-20" aria-hidden="true">
                  <circle cx="40" cy="40" r="34" fill="#EDEDF6" stroke="#C2C6D4" strokeWidth="2" />
                  <circle cx="40" cy="40" r="22" fill="#FFFFFF" stroke="#727784" strokeWidth="1.5" />
                  <g transform={`rotate(${stepperAngle} 40 40)`}>
                    <line x1="40" y1="40" x2="40" y2="12" stroke="#00408B" strokeWidth="3" strokeLinecap="round" />
                    <circle cx="40" cy="40" r="5" fill="#00408B" />
                  </g>
                </svg>
              </div>

              <button
                type="button"
                onClick={handleManualStep}
                className="min-h-[36px] w-full rounded bg-light-secondary-container text-light-on-secondary-container border border-light-outline-variant font-body text-[12px] font-semibold hover:bg-light-surface-container-high transition-colors"
              >
                Step Coil (+90°)
              </button>
            </article>
          </div>

          {/* ADC0804 Analog Input & PWM Waveform Readout (Ex.No.11 & 12) */}
          <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-3 md:p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-headline text-[16px] leading-[22px] font-semibold text-light-on-surface">
                  ADC0804 &amp; PWM Monitor
                </h3>
                <p className="font-body text-[12px] text-light-on-surface-variant">
                  Ex.No.11 (Port P3 Input) &amp; Ex.No.12 (P1.4 PWM Out)
                </p>
              </div>
              <span className="font-mono text-[12px] text-light-primary tabular-nums">
                {adcVolts} V ({formatHex(p3, 2)}H)
              </span>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="adc-slider" className="font-body text-[12px] font-semibold text-light-on-surface-variant">
                Analog Input Voltage (0.00V – 5.00V → P3)
              </label>
              <input
                id="adc-slider"
                type="range"
                min={0}
                max={255}
                value={p3}
                onChange={(e) => onWriteSfr(SFR_ADDR.P3, Number(e.target.value))}
                className="w-full accent-light-primary"
              />
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-light-outline-variant text-[12px]">
              <span className="font-body text-light-on-surface-variant">P1.4 PWM Line State</span>
              <span
                className={`font-mono font-semibold px-2 py-0.5 rounded-sm ${
                  (p1 & 0x10) !== 0
                    ? 'bg-success-container text-on-success-container'
                    : 'bg-light-surface-container text-light-on-surface-variant'
                }`}
              >
                {(p1 & 0x10) !== 0 ? 'HIGH (5V)' : 'LOW (0V)'}
              </span>
            </div>
          </article>
        </section>
      </div>
    </div>
  );
};
