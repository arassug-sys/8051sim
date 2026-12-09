export interface Cpu8051State {
  pc: number;
  cycles: number;
  iram: Uint8Array;
  xram: Uint8Array;
  sfr: Uint8Array;
  rom: Uint8Array;
  halted: boolean;
  lastInstruction?: string;
}

export const SFR_ADDR = {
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
} as const;

export function createInitialCpuState(rom?: Uint8Array, startPc = 0): Cpu8051State {
  const iram = new Uint8Array(128);
  const xram = new Uint8Array(65536);
  const sfr = new Uint8Array(128);

  // Default power-on reset values for 8051 SFRs
  const setSfr = (addr: number, val: number) => {
    sfr[addr - 0x80] = val & 0xff;
  };
  setSfr(SFR_ADDR.P0, 0xff);
  setSfr(SFR_ADDR.P1, 0xff);
  setSfr(SFR_ADDR.P2, 0xff);
  setSfr(SFR_ADDR.P3, 0xff);
  setSfr(SFR_ADDR.SP, 0x07);
  setSfr(SFR_ADDR.PSW, 0x00);
  setSfr(SFR_ADDR.ACC, 0x00);
  setSfr(SFR_ADDR.B, 0x00);

  // Seed sample XRAM block so Ex/XRAM tab matches realistic lab defaults
  const xramSeeds: [number, number][] = [
    [0x2000, 0xa5], [0x2001, 0x3c], [0x2002, 0x45], [0x2003, 0x00],
    [0x2004, 0x12], [0x2005, 0x2e], [0x2006, 0x81], [0x2007, 0x40],
  ];
  for (const [a, v] of xramSeeds) xram[a] = v;

  // Seed sample IRAM 30H/31H for demo clarity
  iram[0x30] = 0x55;
  iram[0x31] = 0xaa;

  return {
    pc: startPc & 0xffff,
    cycles: 0,
    iram,
    xram,
    sfr,
    rom: rom ? new Uint8Array(rom) : new Uint8Array(65536).fill(0xff),
    halted: false,
  };
}

export function cloneCpuState(s: Cpu8051State): Cpu8051State {
  return {
    pc: s.pc,
    cycles: s.cycles,
    iram: new Uint8Array(s.iram),
    xram: new Uint8Array(s.xram),
    sfr: new Uint8Array(s.sfr),
    rom: s.rom,
    halted: s.halted,
    lastInstruction: s.lastInstruction,
  };
}

export function readSfr(s: Cpu8051State, addr: number): number {
  return s.sfr[(addr - 0x80) & 0x7f];
}

export function writeSfr(s: Cpu8051State, addr: number, val: number): void {
  const v = val & 0xff;
  s.sfr[(addr - 0x80) & 0x7f] = v;
  if (addr === SFR_ADDR.ACC) updateParity(s);
}

function updateParity(s: Cpu8051State): void {
  const a = readSfr(s, SFR_ADDR.ACC);
  let ones = 0;
  for (let i = 0; i < 8; i++) {
    if ((a >> i) & 1) ones++;
  }
  const psw = readSfr(s, SFR_ADDR.PSW);
  s.sfr[SFR_ADDR.PSW - 0x80] = ones % 2 === 1 ? psw | 0x01 : psw & ~0x01;
}

export function getBankOffset(s: Cpu8051State): number {
  const psw = readSfr(s, SFR_ADDR.PSW);
  return ((psw >> 3) & 0x03) * 8;
}

export function readRn(s: Cpu8051State, n: number): number {
  return s.iram[getBankOffset(s) + (n & 0x07)];
}

export function writeRn(s: Cpu8051State, n: number, val: number): void {
  s.iram[getBankOffset(s) + (n & 0x07)] = val & 0xff;
}

function readDirect(s: Cpu8051State, addr: number): number {
  const a = addr & 0xff;
  return a < 0x80 ? s.iram[a] : readSfr(s, a);
}

function writeDirect(s: Cpu8051State, addr: number, val: number): void {
  const a = addr & 0xff;
  if (a < 0x80) s.iram[a] = val & 0xff;
  else writeSfr(s, a, val);
}

function readBit(s: Cpu8051State, bitAddr: number): number {
  const b = bitAddr & 0xff;
  if (b < 0x80) {
    const byteAddr = 0x20 + (b >> 3);
    return (s.iram[byteAddr] >> (b & 7)) & 1;
  } else {
    const sfrAddr = b & 0xf8;
    return (readSfr(s, sfrAddr) >> (b & 7)) & 1;
  }
}

function writeBit(s: Cpu8051State, bitAddr: number, val: number): void {
  const b = bitAddr & 0xff;
  const mask = 1 << (b & 7);
  if (b < 0x80) {
    const byteAddr = 0x20 + (b >> 3);
    s.iram[byteAddr] = val ? s.iram[byteAddr] | mask : s.iram[byteAddr] & ~mask;
  } else {
    const sfrAddr = b & 0xf8;
    const cur = readSfr(s, sfrAddr);
    writeSfr(s, sfrAddr, val ? cur | mask : cur & ~mask);
  }
}

function setFlag(s: Cpu8051State, bit: number, val: boolean): void {
  const psw = readSfr(s, SFR_ADDR.PSW);
  const mask = 1 << bit;
  s.sfr[SFR_ADDR.PSW - 0x80] = val ? psw | mask : psw & ~mask;
}

function getFlag(s: Cpu8051State, bit: number): number {
  return (readSfr(s, SFR_ADDR.PSW) >> bit) & 1;
}

function tickTimers(s: Cpu8051State, machineCycles: number): void {
  const tcon = readSfr(s, SFR_ADDR.TCON);
  const tmod = readSfr(s, SFR_ADDR.TMOD);
  // Timer 0 running if TR0 (bit 4 of TCON) is 1 and C/T0=0
  if ((tcon & 0x10) && !(tmod & 0x04)) {
    const mode0 = tmod & 0x03;
    if (mode0 === 1) {
      let val = (readSfr(s, SFR_ADDR.TH0) << 8) | readSfr(s, SFR_ADDR.TL0);
      val += machineCycles;
      if (val >= 0x10000) {
        val &= 0xffff;
        writeSfr(s, SFR_ADDR.TCON, readSfr(s, SFR_ADDR.TCON) | 0x20); // Set TF0
      }
      writeSfr(s, SFR_ADDR.TH0, (val >> 8) & 0xff);
      writeSfr(s, SFR_ADDR.TL0, val & 0xff);
    } else if (mode0 === 2) {
      let tl0 = readSfr(s, SFR_ADDR.TL0) + machineCycles;
      if (tl0 >= 0x100) {
        tl0 = readSfr(s, SFR_ADDR.TH0);
        writeSfr(s, SFR_ADDR.TCON, readSfr(s, SFR_ADDR.TCON) | 0x20);
      }
      writeSfr(s, SFR_ADDR.TL0, tl0 & 0xff);
    }
  }
}

function signed8(b: number): number {
  return b > 127 ? b - 256 : b;
}

function addWithCarry(s: Cpu8051State, operand: number, carryIn: number): void {
  const a = readSfr(s, SFR_ADDR.ACC);
  const sum = a + operand + carryIn;
  const ac = (a & 0x0f) + (operand & 0x0f) + carryIn > 0x0f;
  const cy = sum > 0xff;
  const ov = ((~(a ^ operand) & (a ^ sum)) & 0x80) !== 0;
  writeSfr(s, SFR_ADDR.ACC, sum & 0xff);
  setFlag(s, 7, cy);
  setFlag(s, 6, ac);
  setFlag(s, 2, ov);
}

function subWithBorrow(s: Cpu8051State, operand: number): void {
  const a = readSfr(s, SFR_ADDR.ACC);
  const cyIn = getFlag(s, 7);
  const diff = a - operand - cyIn;
  const ac = (a & 0x0f) - (operand & 0x0f) - cyIn < 0;
  const cy = diff < 0;
  const ov = (((a ^ operand) & (a ^ diff)) & 0x80) !== 0;
  writeSfr(s, SFR_ADDR.ACC, diff & 0xff);
  setFlag(s, 7, cy);
  setFlag(s, 6, ac);
  setFlag(s, 2, ov);
}

export function stepCpu(prevState: Cpu8051State): Cpu8051State {
  const s = cloneCpuState(prevState);
  const fetch = () => {
    const b = s.rom[s.pc];
    s.pc = (s.pc + 1) & 0xffff;
    return b;
  };

  const opPc = s.pc;
  const op = fetch();
  let cyc = 1;

  // Unprogrammed ROM -> halt
  if (op === 0xff && s.rom[(opPc + 1) & 0xffff] === 0xff) {
    s.pc = opPc;
    s.halted = true;
    return s;
  }

  // Register-encoded instruction families
  if ((op & 0xf8) === 0xe8) {
    // MOV A, Rn
    writeSfr(s, SFR_ADDR.ACC, readRn(s, op & 7));
  } else if ((op & 0xf8) === 0xf8) {
    // MOV Rn, A
    writeRn(s, op & 7, readSfr(s, SFR_ADDR.ACC));
  } else if ((op & 0xf8) === 0x78) {
    // MOV Rn, #imm
    writeRn(s, op & 7, fetch());
  } else if ((op & 0xf8) === 0xa8) {
    // MOV Rn, direct
    writeRn(s, op & 7, readDirect(s, fetch()));
    cyc = 2;
  } else if ((op & 0xf8) === 0x88) {
    // MOV direct, Rn
    writeDirect(s, fetch(), readRn(s, op & 7));
    cyc = 2;
  } else if ((op & 0xf8) === 0x28) {
    // ADD A, Rn
    addWithCarry(s, readRn(s, op & 7), 0);
  } else if ((op & 0xf8) === 0x38) {
    // ADDC A, Rn
    addWithCarry(s, readRn(s, op & 7), getFlag(s, 7));
  } else if ((op & 0xf8) === 0x98) {
    // SUBB A, Rn
    subWithBorrow(s, readRn(s, op & 7));
  } else if ((op & 0xf8) === 0x08) {
    // INC Rn
    writeRn(s, op & 7, readRn(s, op & 7) + 1);
  } else if ((op & 0xf8) === 0x18) {
    // DEC Rn
    writeRn(s, op & 7, readRn(s, op & 7) - 1);
  } else if ((op & 0xf8) === 0x48) {
    // ORL A, Rn
    writeSfr(s, SFR_ADDR.ACC, readSfr(s, SFR_ADDR.ACC) | readRn(s, op & 7));
  } else if ((op & 0xf8) === 0x58) {
    // ANL A, Rn
    writeSfr(s, SFR_ADDR.ACC, readSfr(s, SFR_ADDR.ACC) & readRn(s, op & 7));
  } else if ((op & 0xf8) === 0x68) {
    // XRL A, Rn
    writeSfr(s, SFR_ADDR.ACC, readSfr(s, SFR_ADDR.ACC) ^ readRn(s, op & 7));
  } else if ((op & 0xf8) === 0xc8) {
    // XCH A, Rn
    const r = op & 7;
    const tmp = readSfr(s, SFR_ADDR.ACC);
    writeSfr(s, SFR_ADDR.ACC, readRn(s, r));
    writeRn(s, r, tmp);
  } else if ((op & 0xf8) === 0xd8) {
    // DJNZ Rn, rel
    const r = op & 7;
    const rel = signed8(fetch());
    const v = (readRn(s, r) - 1) & 0xff;
    writeRn(s, r, v);
    if (v !== 0) s.pc = (s.pc + rel) & 0xffff;
    cyc = 2;
  } else if ((op & 0xf8) === 0xb8) {
    // CJNE Rn, #imm, rel
    const rVal = readRn(s, op & 7);
    const imm = fetch();
    const rel = signed8(fetch());
    setFlag(s, 7, rVal < imm);
    if (rVal !== imm) s.pc = (s.pc + rel) & 0xffff;
    cyc = 2;
  } else if ((op & 0x1f) === 0x01) {
    // AJMP addr11
    const lo = fetch();
    s.pc = (s.pc & 0xf800) | ((op & 0xe0) << 3) | lo;
    cyc = 2;
  } else if ((op & 0x1f) === 0x11) {
    // ACALL addr11
    const lo = fetch();
    const sp = (readSfr(s, SFR_ADDR.SP) + 1) & 0xff;
    s.iram[sp] = s.pc & 0xff;
    const sp2 = (sp + 1) & 0xff;
    s.iram[sp2] = (s.pc >> 8) & 0xff;
    writeSfr(s, SFR_ADDR.SP, sp2);
    s.pc = (s.pc & 0xf800) | ((op & 0xe0) << 3) | lo;
    cyc = 2;
  } else {
    switch (op) {
      case 0x00: break; // NOP
      case 0x02: { // LJMP
        const hi = fetch();
        const lo = fetch();
        s.pc = (hi << 8) | lo;
        cyc = 2;
        break;
      }
      case 0x12: { // LCALL
        const hi = fetch();
        const lo = fetch();
        const sp = (readSfr(s, SFR_ADDR.SP) + 1) & 0xff;
        s.iram[sp] = s.pc & 0xff;
        const sp2 = (sp + 1) & 0xff;
        s.iram[sp2] = (s.pc >> 8) & 0xff;
        writeSfr(s, SFR_ADDR.SP, sp2);
        s.pc = (hi << 8) | lo;
        cyc = 2;
        break;
      }
      case 0x22:
      case 0x32: { // RET / RETI
        const sp = readSfr(s, SFR_ADDR.SP);
        const hi = s.iram[sp];
        const lo = s.iram[(sp - 1) & 0xff];
        writeSfr(s, SFR_ADDR.SP, (sp - 2) & 0xff);
        s.pc = (hi << 8) | lo;
        cyc = 2;
        break;
      }
      case 0x03: { // RR A
        const a = readSfr(s, SFR_ADDR.ACC);
        writeSfr(s, SFR_ADDR.ACC, ((a >> 1) | ((a & 1) << 7)) & 0xff);
        break;
      }
      case 0x23: { // RL A
        const a = readSfr(s, SFR_ADDR.ACC);
        writeSfr(s, SFR_ADDR.ACC, ((a << 1) | (a >> 7)) & 0xff);
        break;
      }
      case 0x13: { // RRC A
        const a = readSfr(s, SFR_ADDR.ACC);
        const c = getFlag(s, 7);
        setFlag(s, 7, (a & 1) !== 0);
        writeSfr(s, SFR_ADDR.ACC, ((a >> 1) | (c << 7)) & 0xff);
        break;
      }
      case 0x33: { // RLC A
        const a = readSfr(s, SFR_ADDR.ACC);
        const c = getFlag(s, 7);
        setFlag(s, 7, (a & 0x80) !== 0);
        writeSfr(s, SFR_ADDR.ACC, ((a << 1) | c) & 0xff);
        break;
      }
      case 0xc4: { // SWAP A
        const a = readSfr(s, SFR_ADDR.ACC);
        writeSfr(s, SFR_ADDR.ACC, ((a & 0x0f) << 4) | (a >> 4));
        break;
      }
      case 0x04: writeSfr(s, SFR_ADDR.ACC, readSfr(s, SFR_ADDR.ACC) + 1); break;
      case 0x14: writeSfr(s, SFR_ADDR.ACC, readSfr(s, SFR_ADDR.ACC) - 1); break;
      case 0x05: { const d = fetch(); writeDirect(s, d, readDirect(s, d) + 1); break; }
      case 0x15: { const d = fetch(); writeDirect(s, d, readDirect(s, d) - 1); break; }
      case 0x06: case 0x07: { const addr = readRn(s, op & 1) & 0x7f; s.iram[addr] = (s.iram[addr] + 1) & 0xff; break; }
      case 0x16: case 0x17: { const addr = readRn(s, op & 1) & 0x7f; s.iram[addr] = (s.iram[addr] - 1) & 0xff; break; }
      case 0xa3: {
        const dptr = ((readSfr(s, SFR_ADDR.DPH) << 8) | readSfr(s, SFR_ADDR.DPL)) + 1;
        writeSfr(s, SFR_ADDR.DPH, (dptr >> 8) & 0xff);
        writeSfr(s, SFR_ADDR.DPL, dptr & 0xff);
        cyc = 2;
        break;
      }
      case 0x74: writeSfr(s, SFR_ADDR.ACC, fetch()); break;
      case 0xe5: writeSfr(s, SFR_ADDR.ACC, readDirect(s, fetch())); break;
      case 0xf5: writeDirect(s, fetch(), readSfr(s, SFR_ADDR.ACC)); break;
      case 0x75: { const d = fetch(); const imm = fetch(); writeDirect(s, d, imm); cyc = 2; break; }
      case 0x85: { const src = fetch(); const dst = fetch(); writeDirect(s, dst, readDirect(s, src)); cyc = 2; break; }
      case 0xe6: case 0xe7: writeSfr(s, SFR_ADDR.ACC, s.iram[readRn(s, op & 1) & 0x7f]); break;
      case 0xf6: case 0xf7: s.iram[readRn(s, op & 1) & 0x7f] = readSfr(s, SFR_ADDR.ACC); break;
      case 0x76: case 0x77: s.iram[readRn(s, op & 1) & 0x7f] = fetch(); break;
      case 0x90: { // MOV DPTR, #imm16
        writeSfr(s, SFR_ADDR.DPH, fetch());
        writeSfr(s, SFR_ADDR.DPL, fetch());
        cyc = 2;
        break;
      }
      case 0x93: { // MOVC A, @A+DPTR
        const dptr = (readSfr(s, SFR_ADDR.DPH) << 8) | readSfr(s, SFR_ADDR.DPL);
        const a = readSfr(s, SFR_ADDR.ACC);
        writeSfr(s, SFR_ADDR.ACC, s.rom[(dptr + a) & 0xffff]);
        cyc = 2;
        break;
      }
      case 0xe0: { // MOVX A, @DPTR
        const dptr = (readSfr(s, SFR_ADDR.DPH) << 8) | readSfr(s, SFR_ADDR.DPL);
        writeSfr(s, SFR_ADDR.ACC, s.xram[dptr]);
        cyc = 2;
        break;
      }
      case 0xf0: { // MOVX @DPTR, A
        const dptr = (readSfr(s, SFR_ADDR.DPH) << 8) | readSfr(s, SFR_ADDR.DPL);
        s.xram[dptr] = readSfr(s, SFR_ADDR.ACC);
        cyc = 2;
        break;
      }
      case 0x24: addWithCarry(s, fetch(), 0); break;
      case 0x25: addWithCarry(s, readDirect(s, fetch()), 0); break;
      case 0x26: case 0x27: addWithCarry(s, s.iram[readRn(s, op & 1) & 0x7f], 0); break;
      case 0x34: addWithCarry(s, fetch(), getFlag(s, 7)); break;
      case 0x35: addWithCarry(s, readDirect(s, fetch()), getFlag(s, 7)); break;
      case 0x36: case 0x37: addWithCarry(s, s.iram[readRn(s, op & 1) & 0x7f], getFlag(s, 7)); break;
      case 0x94: subWithBorrow(s, fetch()); break;
      case 0x95: subWithBorrow(s, readDirect(s, fetch())); break;
      case 0x96: case 0x97: subWithBorrow(s, s.iram[readRn(s, op & 1) & 0x7f]); break;
      case 0xa4: { // MUL AB
        const res = readSfr(s, SFR_ADDR.ACC) * readSfr(s, SFR_ADDR.B);
        writeSfr(s, SFR_ADDR.ACC, res & 0xff);
        writeSfr(s, SFR_ADDR.B, (res >> 8) & 0xff);
        setFlag(s, 7, false);
        setFlag(s, 2, res > 0xff);
        cyc = 4;
        break;
      }
      case 0x84: { // DIV AB
        const a = readSfr(s, SFR_ADDR.ACC);
        const b = readSfr(s, SFR_ADDR.B);
        setFlag(s, 7, false);
        if (b === 0) {
          setFlag(s, 2, true);
        } else {
          setFlag(s, 2, false);
          writeSfr(s, SFR_ADDR.ACC, Math.floor(a / b) & 0xff);
          writeSfr(s, SFR_ADDR.B, (a % b) & 0xff);
        }
        cyc = 4;
        break;
      }
      case 0xe4: writeSfr(s, SFR_ADDR.ACC, 0); break;
      case 0xf4: writeSfr(s, SFR_ADDR.ACC, ~readSfr(s, SFR_ADDR.ACC) & 0xff); break;
      case 0xc3: setFlag(s, 7, false); break;
      case 0xd3: setFlag(s, 7, true); break;
      case 0xb3: setFlag(s, 7, getFlag(s, 7) === 0); break;
      case 0xc2: writeBit(s, fetch(), 0); break;
      case 0xd2: writeBit(s, fetch(), 1); break;
      case 0xb2: { const b = fetch(); writeBit(s, b, readBit(s, b) ? 0 : 1); break; }
      case 0xa2: setFlag(s, 7, readBit(s, fetch()) === 1); break;
      case 0x92: writeBit(s, fetch(), getFlag(s, 7)); break;
      case 0x44: writeSfr(s, SFR_ADDR.ACC, readSfr(s, SFR_ADDR.ACC) | fetch()); break;
      case 0x45: writeSfr(s, SFR_ADDR.ACC, readSfr(s, SFR_ADDR.ACC) | readDirect(s, fetch())); break;
      case 0x42: { const d = fetch(); writeDirect(s, d, readDirect(s, d) | readSfr(s, SFR_ADDR.ACC)); break; }
      case 0x43: { const d = fetch(); const imm = fetch(); writeDirect(s, d, readDirect(s, d) | imm); cyc = 2; break; }
      case 0x54: writeSfr(s, SFR_ADDR.ACC, readSfr(s, SFR_ADDR.ACC) & fetch()); break;
      case 0x55: writeSfr(s, SFR_ADDR.ACC, readSfr(s, SFR_ADDR.ACC) & readDirect(s, fetch())); break;
      case 0x52: { const d = fetch(); writeDirect(s, d, readDirect(s, d) & readSfr(s, SFR_ADDR.ACC)); break; }
      case 0x53: { const d = fetch(); const imm = fetch(); writeDirect(s, d, readDirect(s, d) & imm); cyc = 2; break; }
      case 0x64: writeSfr(s, SFR_ADDR.ACC, readSfr(s, SFR_ADDR.ACC) ^ fetch()); break;
      case 0x65: writeSfr(s, SFR_ADDR.ACC, readSfr(s, SFR_ADDR.ACC) ^ readDirect(s, fetch())); break;
      case 0x62: { const d = fetch(); writeDirect(s, d, readDirect(s, d) ^ readSfr(s, SFR_ADDR.ACC)); break; }
      case 0x63: { const d = fetch(); const imm = fetch(); writeDirect(s, d, readDirect(s, d) ^ imm); cyc = 2; break; }
      case 0x80: { // SJMP rel
        const rel = signed8(fetch());
        if (rel === -2) s.halted = true;
        s.pc = (s.pc + rel) & 0xffff;
        cyc = 2;
        break;
      }
      case 0x40: { const rel = signed8(fetch()); if (getFlag(s, 7)) s.pc = (s.pc + rel) & 0xffff; cyc = 2; break; }
      case 0x50: { const rel = signed8(fetch()); if (!getFlag(s, 7)) s.pc = (s.pc + rel) & 0xffff; cyc = 2; break; }
      case 0x60: { const rel = signed8(fetch()); if (readSfr(s, SFR_ADDR.ACC) === 0) s.pc = (s.pc + rel) & 0xffff; cyc = 2; break; }
      case 0x70: { const rel = signed8(fetch()); if (readSfr(s, SFR_ADDR.ACC) !== 0) s.pc = (s.pc + rel) & 0xffff; cyc = 2; break; }
      case 0x20: { const b = fetch(); const rel = signed8(fetch()); if (readBit(s, b)) s.pc = (s.pc + rel) & 0xffff; cyc = 2; break; }
      case 0x30: { const b = fetch(); const rel = signed8(fetch()); if (!readBit(s, b)) s.pc = (s.pc + rel) & 0xffff; cyc = 2; break; }
      case 0x10: { const b = fetch(); const rel = signed8(fetch()); if (readBit(s, b)) { writeBit(s, b, 0); s.pc = (s.pc + rel) & 0xffff; } cyc = 2; break; }
      case 0xb4: {
        const imm = fetch();
        const rel = signed8(fetch());
        const a = readSfr(s, SFR_ADDR.ACC);
        setFlag(s, 7, a < imm);
        if (a !== imm) s.pc = (s.pc + rel) & 0xffff;
        cyc = 2;
        break;
      }
      case 0xb5: {
        const val = readDirect(s, fetch());
        const rel = signed8(fetch());
        const a = readSfr(s, SFR_ADDR.ACC);
        setFlag(s, 7, a < val);
        if (a !== val) s.pc = (s.pc + rel) & 0xffff;
        cyc = 2;
        break;
      }
      case 0xd5: {
        const d = fetch();
        const rel = signed8(fetch());
        const v = (readDirect(s, d) - 1) & 0xff;
        writeDirect(s, d, v);
        if (v !== 0) s.pc = (s.pc + rel) & 0xffff;
        cyc = 2;
        break;
      }
      case 0xc0: {
        const val = readDirect(s, fetch());
        const sp = (readSfr(s, SFR_ADDR.SP) + 1) & 0xff;
        s.iram[sp] = val;
        writeSfr(s, SFR_ADDR.SP, sp);
        cyc = 2;
        break;
      }
      case 0xd0: {
        const sp = readSfr(s, SFR_ADDR.SP);
        writeDirect(s, fetch(), s.iram[sp]);
        writeSfr(s, SFR_ADDR.SP, (sp - 1) & 0xff);
        cyc = 2;
        break;
      }
      default:
        break;
    }
  }

  s.cycles += cyc;
  tickTimers(s, cyc);
  return s;
}
