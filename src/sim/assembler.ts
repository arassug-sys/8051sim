export interface AssembledLine {
  lineNumber: number;
  pc: number;
  bytes: number[];
  source: string;
  label?: string;
}

export interface AssemblerError {
  lineNumber: number;
  message: string;
}

export interface AssembleResult {
  success: boolean;
  rom: Uint8Array;
  lines: AssembledLine[];
  errors: AssemblerError[];
  totalBytes: number;
  startAddress: number;
  hexChunks: { addr: number; bytes: number[] }[];
  symbols: Record<string, number>;
}

const SFR_NAMES: Record<string, number> = {
  P0: 0x80,
  SP: 0x81,
  DPL: 0x82,
  DPH: 0x83,
  PCON: 0x87,
  TCON: 0x88,
  TMOD: 0x89,
  TL0: 0x8a,
  TL1: 0x8b,
  TH0: 0x8c,
  TH1: 0x8d,
  P1: 0x90,
  SCON: 0x98,
  SBUF: 0x99,
  P2: 0xa0,
  IE: 0xa8,
  P3: 0xb0,
  IP: 0xb8,
  PSW: 0xd0,
  ACC: 0xe0,
  B: 0xf0,
};

const BIT_NAMES: Record<string, number> = {
  // TCON bits (88H..8FH)
  IT0: 0x88, IE0: 0x89, IT1: 0x8a, IE1: 0x8b,
  TR0: 0x8c, TF0: 0x8d, TR1: 0x8e, TF1: 0x8f,
  // SCON bits (98H..9FH)
  RI: 0x98, TI: 0x99, RB8: 0x9a, TB8: 0x9b,
  REN: 0x9c, SM2: 0x9d, SM1: 0x9e, SM0: 0x9f,
  // IE bits (A8H..AFH)
  EX0: 0xa8, ET0: 0xa9, EX1: 0xaa, ET1: 0xab,
  ES: 0xac, EA: 0xaf,
  // PSW bits (D0H..D7H)
  P: 0xd0, OV: 0xd2, RS0: 0xd3, RS1: 0xd4,
  F0: 0xd5, AC: 0xd6, CY: 0xd7,
};

function addPortBits(baseName: string, baseAddr: number) {
  for (let i = 0; i < 8; i++) {
    BIT_NAMES[`${baseName}.${i}`] = baseAddr + i;
  }
}
addPortBits('P0', 0x80);
addPortBits('P1', 0x90);
addPortBits('P2', 0xa0);
addPortBits('P3', 0xb0);
addPortBits('ACC', 0xe0);
addPortBits('B', 0xf0);
addPortBits('PSW', 0xd0);

export function formatHex(val: number, digits = 2): string {
  return (val & ((1 << (digits * 4)) - 1))
    .toString(16)
    .toUpperCase()
    .padStart(digits, '0');
}

function stripComment(line: string): string {
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "'" || ch === '"') inQuotes = !inQuotes;
    if (ch === ';' && !inQuotes) return line.slice(0, i);
  }
  return line;
}

function parseNumber(raw: string, symbols: Record<string, number>, currentPc: number): number | null {
  const s = raw.trim().toUpperCase();
  if (!s) return null;
  if (s === '$') return currentPc;
  if (s in symbols) return symbols[s];
  if (s in SFR_NAMES) return SFR_NAMES[s];
  if (/^0X[0-9A-F]+$/.test(s)) return parseInt(s.slice(2), 16);
  if (/^[0-9][0-9A-F]*H$/.test(s)) return parseInt(s.slice(0, -1), 16);
  if (/^[01]+B$/.test(s)) return parseInt(s.slice(0, -1), 2);
  if (/^[0-9]+D?$/.test(s)) return parseInt(s.replace(/D$/, ''), 10);
  if (/^'.'$/.test(raw.trim())) return raw.trim().charCodeAt(1);
  return null;
}

function parseBit(raw: string, symbols: Record<string, number>): number | null {
  const s = raw.trim().toUpperCase();
  if (s in BIT_NAMES) return BIT_NAMES[s];
  if (s in symbols) return symbols[s];
  const dotMatch = s.match(/^([A-Z0-9_]+)\.([0-7])$/);
  if (dotMatch) {
    const base = SFR_NAMES[dotMatch[1]] ?? parseNumber(dotMatch[1], symbols, 0);
    const bit = parseInt(dotMatch[2], 10);
    if (base !== null && base >= 0x80 && base % 8 === 0) return base + bit;
    if (base !== null && base >= 0x20 && base <= 0x2f) return (base - 0x20) * 8 + bit;
  }
  return parseNumber(s, symbols, 0);
}

function splitOperands(opStr: string): string[] {
  if (!opStr.trim()) return [];
  const res: string[] = [];
  let cur = '';
  let inQuote = false;
  for (const ch of opStr) {
    if (ch === "'" || ch === '"') inQuote = !inQuote;
    if (ch === ',' && !inQuote) {
      res.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) res.push(cur.trim());
  return res;
}

function regIndex(op: string): number | null {
  const m = op.trim().toUpperCase().match(/^R([0-7])$/);
  return m ? parseInt(m[1], 10) : null;
}

function indirectRegIndex(op: string): number | null {
  const m = op.trim().toUpperCase().match(/^@R([01])$/);
  return m ? parseInt(m[1], 10) : null;
}

function encodeInstruction(
  mnemonic: string,
  ops: string[],
  pc: number,
  symbols: Record<string, number>,
  pass: 1 | 2
): { bytes: number[]; error?: string } {
  const m = mnemonic.toUpperCase();
  const upOps = ops.map((o) => o.trim().toUpperCase());

  const valOrZero = (raw: string): number | null => {
    const v = parseNumber(raw, symbols, pc);
    if (v === null && pass === 1) return 0;
    return v;
  };

  const relOffset = (raw: string, instrLen: number): number | null => {
    const target = parseNumber(raw, symbols, pc);
    if (target === null) return pass === 1 ? 0 : null;
    const diff = target - (pc + instrLen);
    if (pass === 2 && (diff < -128 || diff > 127)) return NaN;
    return diff & 0xff;
  };

  if (m === 'NOP') return { bytes: [0x00] };
  if (m === 'RET') return { bytes: [0x22] };
  if (m === 'RETI') return { bytes: [0x32] };
  if (m === 'MUL' && upOps[0] === 'AB') return { bytes: [0xa4] };
  if (m === 'DIV' && upOps[0] === 'AB') return { bytes: [0x84] };
  if (m === 'DA' && upOps[0] === 'A') return { bytes: [0xd4] };
  if (m === 'RL' && upOps[0] === 'A') return { bytes: [0x23] };
  if (m === 'RLC' && upOps[0] === 'A') return { bytes: [0x33] };
  if (m === 'RR' && upOps[0] === 'A') return { bytes: [0x03] };
  if (m === 'RRC' && upOps[0] === 'A') return { bytes: [0x13] };
  if (m === 'SWAP' && upOps[0] === 'A') return { bytes: [0xc4] };

  if (m === 'CLR') {
    if (upOps[0] === 'A') return { bytes: [0xe4] };
    if (upOps[0] === 'C') return { bytes: [0xc3] };
    const b = parseBit(ops[0], symbols);
    if (b === null && pass === 1) return { bytes: [0xc2, 0x00] };
    if (b !== null) return { bytes: [0xc2, b & 0xff] };
    return { bytes: [], error: `Invalid bit operand "${ops[0]}"` };
  }

  if (m === 'SETB') {
    if (upOps[0] === 'C') return { bytes: [0xd3] };
    const b = parseBit(ops[0], symbols);
    if (b === null && pass === 1) return { bytes: [0xd2, 0x00] };
    if (b !== null) return { bytes: [0xd2, b & 0xff] };
    return { bytes: [], error: `Invalid bit operand "${ops[0]}"` };
  }

  if (m === 'CPL') {
    if (upOps[0] === 'A') return { bytes: [0xf4] };
    if (upOps[0] === 'C') return { bytes: [0xb3] };
    const b = parseBit(ops[0], symbols);
    if (b === null && pass === 1) return { bytes: [0xb2, 0x00] };
    if (b !== null) return { bytes: [0xb2, b & 0xff] };
    return { bytes: [], error: `Invalid bit operand "${ops[0]}"` };
  }

  if (m === 'INC') {
    if (upOps[0] === 'A') return { bytes: [0x04] };
    if (upOps[0] === 'DPTR') return { bytes: [0xa3] };
    const r = regIndex(upOps[0]);
    if (r !== null) return { bytes: [0x08 + r] };
    const ri = indirectRegIndex(upOps[0]);
    if (ri !== null) return { bytes: [0x06 + ri] };
    const dir = valOrZero(ops[0]);
    if (dir !== null) return { bytes: [0x05, dir & 0xff] };
    return { bytes: [], error: `Invalid INC operand "${ops[0]}"` };
  }

  if (m === 'DEC') {
    if (upOps[0] === 'A') return { bytes: [0x14] };
    const r = regIndex(upOps[0]);
    if (r !== null) return { bytes: [0x18 + r] };
    const ri = indirectRegIndex(upOps[0]);
    if (ri !== null) return { bytes: [0x16 + ri] };
    const dir = valOrZero(ops[0]);
    if (dir !== null) return { bytes: [0x15, dir & 0xff] };
    return { bytes: [], error: `Invalid DEC operand "${ops[0]}"` };
  }

  if (m === 'PUSH' || m === 'POP') {
    const dir = valOrZero(ops[0]);
    if (dir !== null) return { bytes: [m === 'PUSH' ? 0xc0 : 0xd0, dir & 0xff] };
    return { bytes: [], error: `Invalid ${m} direct address "${ops[0]}"` };
  }

  if (m === 'MOVC') {
    if (upOps[0] === 'A' && upOps[1] === '@A+DPTR') return { bytes: [0x93] };
    if (upOps[0] === 'A' && upOps[1] === '@A+PC') return { bytes: [0x83] };
    return { bytes: [], error: 'Expected MOVC A, @A+DPTR or @A+PC' };
  }

  if (m === 'MOVX') {
    if (upOps[0] === 'A' && upOps[1] === '@DPTR') return { bytes: [0xe0] };
    if (upOps[0] === '@DPTR' && upOps[1] === 'A') return { bytes: [0xf0] };
    const ri1 = indirectRegIndex(upOps[1] || '');
    if (upOps[0] === 'A' && ri1 !== null) return { bytes: [0xe2 + ri1] };
    const ri0 = indirectRegIndex(upOps[0] || '');
    if (ri0 !== null && upOps[1] === 'A') return { bytes: [0xf2 + ri0] };
    return { bytes: [], error: 'Invalid MOVX operands' };
  }

  if (m === 'MOV' && ops.length === 2) {
    const [d, s] = ops;
    const ud = upOps[0];
    const us = upOps[1];

    if (ud === 'DPTR' && us.startsWith('#')) {
      const imm = valOrZero(s.slice(1));
      if (imm !== null) return { bytes: [0x90, (imm >> 8) & 0xff, imm & 0xff] };
      return { bytes: [], error: `Invalid 16-bit immediate "${s}"` };
    }

    if (ud === 'C') {
      const b = parseBit(s, symbols);
      if (b === null && pass === 1) return { bytes: [0xa2, 0x00] };
      if (b !== null) return { bytes: [0xa2, b & 0xff] };
    }
    if (us === 'C') {
      const b = parseBit(d, symbols);
      if (b === null && pass === 1) return { bytes: [0x92, 0x00] };
      if (b !== null) return { bytes: [0x92, b & 0xff] };
    }

    if (ud === 'A') {
      if (us.startsWith('#')) {
        const imm = valOrZero(s.slice(1));
        if (imm !== null) return { bytes: [0x74, imm & 0xff] };
      }
      const r = regIndex(us);
      if (r !== null) return { bytes: [0xe8 + r] };
      const ri = indirectRegIndex(us);
      if (ri !== null) return { bytes: [0xe6 + ri] };
      const dir = valOrZero(s);
      if (dir !== null) return { bytes: [0xe5, dir & 0xff] };
    }

    const rDest = regIndex(ud);
    if (rDest !== null) {
      if (us === 'A') return { bytes: [0xf8 + rDest] };
      if (us.startsWith('#')) {
        const imm = valOrZero(s.slice(1));
        if (imm !== null) return { bytes: [0x78 + rDest, imm & 0xff] };
      }
      const dir = valOrZero(s);
      if (dir !== null) return { bytes: [0xa8 + rDest, dir & 0xff] };
    }

    const riDest = indirectRegIndex(ud);
    if (riDest !== null) {
      if (us === 'A') return { bytes: [0xf6 + riDest] };
      if (us.startsWith('#')) {
        const imm = valOrZero(s.slice(1));
        if (imm !== null) return { bytes: [0x76 + riDest, imm & 0xff] };
      }
      const dir = valOrZero(s);
      if (dir !== null) return { bytes: [0xa6 + riDest, dir & 0xff] };
    }

    const dirDest = valOrZero(d);
    if (dirDest !== null) {
      if (us === 'A') return { bytes: [0xf5, dirDest & 0xff] };
      const rSrc = regIndex(us);
      if (rSrc !== null) return { bytes: [0x88 + rSrc, dirDest & 0xff] };
      const riSrc = indirectRegIndex(us);
      if (riSrc !== null) return { bytes: [0x86 + riSrc, dirDest & 0xff] };
      if (us.startsWith('#')) {
        const imm = valOrZero(s.slice(1));
        if (imm !== null) return { bytes: [0x75, dirDest & 0xff, imm & 0xff] };
      }
      const dirSrc = valOrZero(s);
      if (dirSrc !== null) return { bytes: [0x85, dirSrc & 0xff, dirDest & 0xff] };
    }

    return { bytes: [], error: `Unsupported MOV operands "${d}, ${s}"` };
  }

  // ALU: ADD, ADDC, SUBB, ANL, ORL, XRL
  const aluBase: Record<string, number> = {
    ADD: 0x20,
    ADDC: 0x30,
    SUBB: 0x90,
    ANL: 0x50,
    ORL: 0x40,
    XRL: 0x60,
  };
  if (m in aluBase && ops.length === 2) {
    const base = aluBase[m];
    const ud = upOps[0];
    const us = upOps[1];
    if (ud === 'A') {
      if (us.startsWith('#')) {
        const imm = valOrZero(ops[1].slice(1));
        if (imm !== null) return { bytes: [base + 0x04, imm & 0xff] };
      }
      const r = regIndex(us);
      if (r !== null) return { bytes: [base + 0x08 + r] };
      const ri = indirectRegIndex(us);
      if (ri !== null) return { bytes: [base + 0x06 + ri] };
      const dir = valOrZero(ops[1]);
      if (dir !== null) return { bytes: [base + 0x05, dir & 0xff] };
    }
    if ((m === 'ANL' || m === 'ORL' || m === 'XRL')) {
      const dir = valOrZero(ops[0]);
      if (dir !== null) {
        if (us === 'A') return { bytes: [base + 0x02, dir & 0xff] };
        if (us.startsWith('#')) {
          const imm = valOrZero(ops[1].slice(1));
          if (imm !== null) return { bytes: [base + 0x03, dir & 0xff, imm & 0xff] };
        }
      }
    }
    return { bytes: [], error: `Invalid ${m} operands` };
  }

  if (m === 'XCH' && ops.length === 2 && upOps[0] === 'A') {
    const r = regIndex(upOps[1]);
    if (r !== null) return { bytes: [0xc8 + r] };
    const ri = indirectRegIndex(upOps[1]);
    if (ri !== null) return { bytes: [0xc6 + ri] };
    const dir = valOrZero(ops[1]);
    if (dir !== null) return { bytes: [0xc5, dir & 0xff] };
  }

  // Jumps & Branches
  const relJumps: Record<string, number> = {
    SJMP: 0x80,
    JC: 0x40,
    JNC: 0x50,
    JZ: 0x60,
    JNZ: 0x70,
  };
  if (m in relJumps && ops.length === 1) {
    const rel = relOffset(ops[0], 2);
    if (rel === null) return { bytes: [], error: `Unknown target "${ops[0]}"` };
    if (Number.isNaN(rel)) return { bytes: [], error: `Branch target "${ops[0]}" out of range` };
    return { bytes: [relJumps[m], rel] };
  }

  if ((m === 'JB' || m === 'JNB' || m === 'JBC') && ops.length === 2) {
    const opcode = m === 'JB' ? 0x20 : m === 'JNB' ? 0x30 : 0x10;
    const b = parseBit(ops[0], symbols);
    const rel = relOffset(ops[1], 3);
    if (b === null && pass === 1) return { bytes: [opcode, 0, 0] };
    if (b === null) return { bytes: [], error: `Unknown bit "${ops[0]}"` };
    if (rel === null || Number.isNaN(rel)) return { bytes: [], error: `Invalid branch target "${ops[1]}"` };
    return { bytes: [opcode, b & 0xff, rel] };
  }

  if (m === 'DJNZ' && ops.length === 2) {
    const r = regIndex(upOps[0]);
    if (r !== null) {
      const rel = relOffset(ops[1], 2);
      if (rel === null || Number.isNaN(rel)) return { bytes: [], error: `Target "${ops[1]}" out of range` };
      return { bytes: [0xd8 + r, rel] };
    }
    const dir = valOrZero(ops[0]);
    const rel = relOffset(ops[1], 3);
    if (dir !== null && rel !== null && !Number.isNaN(rel)) {
      return { bytes: [0xd5, dir & 0xff, rel] };
    }
    return { bytes: [], error: `Invalid DJNZ operands` };
  }

  if (m === 'CJNE' && ops.length === 3) {
    const rel = relOffset(ops[2], 3);
    if (rel === null || Number.isNaN(rel)) return { bytes: [], error: `Branch target "${ops[2]}" out of range` };
    if (upOps[0] === 'A' && upOps[1].startsWith('#')) {
      const imm = valOrZero(ops[1].slice(1));
      if (imm !== null) return { bytes: [0xb4, imm & 0xff, rel] };
    }
    if (upOps[0] === 'A') {
      const dir = valOrZero(ops[1]);
      if (dir !== null) return { bytes: [0xb5, dir & 0xff, rel] };
    }
    const r = regIndex(upOps[0]);
    if (r !== null && upOps[1].startsWith('#')) {
      const imm = valOrZero(ops[1].slice(1));
      if (imm !== null) return { bytes: [0xb8 + r, imm & 0xff, rel] };
    }
    const ri = indirectRegIndex(upOps[0]);
    if (ri !== null && upOps[1].startsWith('#')) {
      const imm = valOrZero(ops[1].slice(1));
      if (imm !== null) return { bytes: [0xb6 + ri, imm & 0xff, rel] };
    }
    return { bytes: [], error: 'Invalid CJNE operands' };
  }

  if ((m === 'LJMP' || m === 'LCALL') && ops.length === 1) {
    const addr = valOrZero(ops[0]);
    if (addr === null) return { bytes: [], error: `Unknown target "${ops[0]}"` };
    return { bytes: [m === 'LJMP' ? 0x02 : 0x12, (addr >> 8) & 0xff, addr & 0xff] };
  }

  if ((m === 'AJMP' || m === 'ACALL') && ops.length === 1) {
    const addr = valOrZero(ops[0]);
    if (addr === null) return { bytes: [], error: `Unknown target "${ops[0]}"` };
    const pageBits = ((addr >> 8) & 0x07) << 5;
    const base = m === 'AJMP' ? 0x01 : 0x11;
    return { bytes: [base | pageBits, addr & 0xff] };
  }

  if (m === 'JMP' && upOps[0] === '@A+DPTR') {
    return { bytes: [0x73] };
  }

  return { bytes: [], error: `Unrecognized instruction "${mnemonic}"` };
}

export function assemble8051(source: string): AssembleResult {
  const rawLines = source.split(/\r?\n/);
  const symbols: Record<string, number> = {};
  const errors: AssemblerError[] = [];
  const rom = new Uint8Array(65536).fill(0xff);

  // Pass 1: collect labels, EQU, and calculate addresses
  let pc = 0;
  let startAddress = 0;
  let hasOrg = false;

  for (let i = 0; i < rawLines.length; i++) {
    const lineNo = i + 1;
    let code = stripComment(rawLines[i]).trim();
    if (!code) continue;

    // EQU directive: NAME EQU VAL
    const equMatch = code.match(/^([A-Za-z_][A-Za-z0-9_]*)\s+EQU\s+(.+)$/i);
    if (equMatch) {
      const val = parseNumber(equMatch[2], symbols, pc);
      if (val !== null) symbols[equMatch[1].toUpperCase()] = val;
      continue;
    }

    // Label:
    const labelMatch = code.match(/^([A-Za-z_][A-Za-z0-9_]*):(.*)$/);
    if (labelMatch) {
      symbols[labelMatch[1].toUpperCase()] = pc;
      code = labelMatch[2].trim();
      if (!code) continue;
    }

    const parts = code.match(/^([A-Za-z]+)(?:\s+(.*))?$/);
    if (!parts) continue;
    const mnemonic = parts[1].toUpperCase();
    const opStr = parts[2] || '';

    if (mnemonic === 'ORG') {
      const addr = parseNumber(opStr, symbols, pc);
      if (addr !== null) {
        pc = addr & 0xffff;
        if (!hasOrg) {
          startAddress = pc;
          hasOrg = true;
        }
      }
      continue;
    }

    if (mnemonic === 'END') break;

    if (mnemonic === 'DB') {
      const items = splitOperands(opStr);
      for (const item of items) {
        if (/^".*"$/.test(item) || /^'.*'$/.test(item)) {
          pc += item.length - 2;
        } else {
          pc += 1;
        }
      }
      continue;
    }

    const ops = splitOperands(opStr);
    const enc = encodeInstruction(mnemonic, ops, pc, symbols, 1);
    pc = (pc + enc.bytes.length) & 0xffff;
  }

  // Pass 2: emit bytes and build line trace
  pc = 0;
  const lines: AssembledLine[] = [];
  const writtenAddresses = new Set<number>();

  for (let i = 0; i < rawLines.length; i++) {
    const lineNo = i + 1;
    let code = stripComment(rawLines[i]).trim();
    if (!code) continue;

    if (/^[A-Za-z_][A-Za-z0-9_]*\s+EQU\s+/i.test(code)) continue;

    let label: string | undefined;
    const labelMatch = code.match(/^([A-Za-z_][A-Za-z0-9_]*):(.*)$/);
    if (labelMatch) {
      label = labelMatch[1];
      code = labelMatch[2].trim();
      if (!code) continue;
    }

    const parts = code.match(/^([A-Za-z]+)(?:\s+(.*))?$/);
    if (!parts) {
      errors.push({ lineNumber: lineNo, message: `Syntax error: "${code}"` });
      continue;
    }

    const mnemonic = parts[1].toUpperCase();
    const opStr = parts[2] || '';

    if (mnemonic === 'ORG') {
      const addr = parseNumber(opStr, symbols, pc);
      if (addr === null) {
        errors.push({ lineNumber: lineNo, message: `Invalid ORG address "${opStr}"` });
      } else {
        pc = addr & 0xffff;
      }
      continue;
    }

    if (mnemonic === 'END') break;

    if (mnemonic === 'DB') {
      const items = splitOperands(opStr);
      const emitted: number[] = [];
      const linePc = pc;
      for (const item of items) {
        if (/^".*"$/.test(item) || /^'.*'$/.test(item)) {
          const text = item.slice(1, -1);
          for (let k = 0; k < text.length; k++) {
            const b = text.charCodeAt(k) & 0xff;
            rom[pc] = b;
            writtenAddresses.add(pc);
            emitted.push(b);
            pc = (pc + 1) & 0xffff;
          }
        } else {
          const b = parseNumber(item, symbols, pc);
          if (b === null) {
            errors.push({ lineNumber: lineNo, message: `Invalid DB byte "${item}"` });
          } else {
            rom[pc] = b & 0xff;
            writtenAddresses.add(pc);
            emitted.push(b & 0xff);
            pc = (pc + 1) & 0xffff;
          }
        }
      }
      lines.push({
        lineNumber: lineNo,
        pc: linePc,
        bytes: emitted,
        source: code,
        label,
      });
      continue;
    }

    const ops = splitOperands(opStr);
    const enc = encodeInstruction(mnemonic, ops, pc, symbols, 2);
    if (enc.error) {
      errors.push({ lineNumber: lineNo, message: enc.error });
    } else {
      const linePc = pc;
      for (const b of enc.bytes) {
        rom[pc] = b & 0xff;
        writtenAddresses.add(pc);
        pc = (pc + 1) & 0xffff;
      }
      lines.push({
        lineNumber: lineNo,
        pc: linePc,
        bytes: enc.bytes,
        source: code,
        label,
      });
    }
  }

  // Compute hex chunks around written program bytes
  const sortedAddrs = Array.from(writtenAddresses).sort((a, b) => a - b);
  const hexChunks: { addr: number; bytes: number[] }[] = [];
  if (sortedAddrs.length > 0) {
    let chunkStart = sortedAddrs[0];
    let chunkBytes: number[] = [rom[chunkStart]];
    for (let idx = 1; idx < sortedAddrs.length; idx++) {
      if (sortedAddrs[idx] === sortedAddrs[idx - 1] + 1 && chunkBytes.length < 16) {
        chunkBytes.push(rom[sortedAddrs[idx]]);
      } else {
        hexChunks.push({ addr: chunkStart, bytes: chunkBytes });
        chunkStart = sortedAddrs[idx];
        chunkBytes = [rom[chunkStart]];
      }
    }
    hexChunks.push({ addr: chunkStart, bytes: chunkBytes });
  }

  return {
    success: errors.length === 0,
    rom,
    lines,
    errors,
    totalBytes: writtenAddresses.size,
    startAddress,
    hexChunks,
    symbols,
  };
}
