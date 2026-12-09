export type LabCategory = 'arithmetic' | 'timers' | 'interfacing';

export interface LabExperiment {
  id: string;
  exNo: string;
  title: string;
  filename: string;
  category: LabCategory;
  categoryLabel: string;
  description: string;
  targetRoute: 'simulator' | 'peripherals';
  ctaLabel: string;
  source: string;
}

export const LAB_EXPERIMENTS: LabExperiment[] = [
  {
    id: 'ex01',
    exNo: 'Ex.No.1',
    title: 'Ex.No.1 — 16-Bit Addition',
    filename: 'ex01_16bit_add.asm',
    category: 'arithmetic',
    categoryLabel: 'Arithmetic',
    description: 'Add two 16-bit numbers with carry propagation using ADD and ADDC.',
    targetRoute: 'simulator',
    ctaLabel: 'Load Lab',
    source: `; Ex.No.1: 16-Bit Addition
ORG 0000H
MOV A, #3CH ; Low byte 1
ADD A, #45H ; Add low byte 2
MOV R0, A ; Store LSB in R0
MOV A, #12H ; High byte 1
ADDC A, #2EH ; Add with carry
MOV R1, A ; Store MSB in R1
MOV P1, R0 ; Output LSB to P1
SJMP $ ; Halt loop
END`,
  },
  {
    id: 'ex02',
    exNo: 'Ex.No.2',
    title: 'Ex.No.2 — 16-Bit Subtraction',
    filename: 'ex02_16bit_sub.asm',
    category: 'arithmetic',
    categoryLabel: 'Arithmetic',
    description: 'Subtract two 16-bit operands using SUBB with borrow flag handling.',
    targetRoute: 'simulator',
    ctaLabel: 'Load Lab',
    source: `; Ex.No.2: 16-Bit Subtraction
ORG 0000H
CLR C ; Clear borrow flag
MOV A, #52H ; Low byte minuend
SUBB A, #28H ; Subtract low byte
MOV R0, A ; Store LSB diff in R0
MOV A, #64H ; High byte minuend
SUBB A, #1BH ; Subtract with borrow
MOV R1, A ; Store MSB diff in R1
MOV P1, R0 ; Output LSB to P1
SJMP $
END`,
  },
  {
    id: 'ex03',
    exNo: 'Ex.No.3',
    title: 'Ex.No.3 — 8-Bit Multiplication',
    filename: 'ex03_8bit_mul.asm',
    category: 'arithmetic',
    categoryLabel: 'Arithmetic',
    description: 'Multiply two unsigned 8-bit operands using MUL AB into A and B registers.',
    targetRoute: 'simulator',
    ctaLabel: 'Load Lab',
    source: `; Ex.No.3: 8-Bit Unsigned Multiplication
ORG 0000H
MOV A, #25H ; Multiplicand
MOV B, #14H ; Multiplier
MUL AB ; B:A = A * B
MOV R0, A ; Store low byte
MOV R1, B ; Store high byte
MOV P1, R0 ; Display low byte on P1
SJMP $
END`,
  },
  {
    id: 'ex04',
    exNo: 'Ex.No.4',
    title: 'Ex.No.4 — 8-Bit Division',
    filename: 'ex04_8bit_div.asm',
    category: 'arithmetic',
    categoryLabel: 'Arithmetic',
    description: 'Divide unsigned 8-bit numbers using DIV AB for quotient and remainder.',
    targetRoute: 'simulator',
    ctaLabel: 'Load Lab',
    source: `; Ex.No.4: 8-Bit Unsigned Division
ORG 0000H
MOV A, #6BH ; Dividend (107)
MOV B, #0CH ; Divisor (12)
DIV AB ; A = Quotient, B = Remainder
MOV R0, A ; Save quotient
MOV R1, B ; Save remainder
MOV P1, R0 ; Output quotient to P1
SJMP $
END`,
  },
  {
    id: 'ex05',
    exNo: 'Ex.No.5',
    title: 'Ex.No.5 — Software Delay Loop',
    filename: 'ex05_djnz_delay.asm',
    category: 'timers',
    categoryLabel: 'Timers',
    description: 'Generate nested DJNZ software timing loops and toggle Port P1 pins.',
    targetRoute: 'simulator',
    ctaLabel: 'Load Lab',
    source: `; Ex.No.5: Nested DJNZ Software Delay
ORG 0000H
MOV P1, #55H ; Initial LED pattern
LOOP: MOV R2, #04H ; Outer count
OUTER: MOV R3, #06H ; Inner count
INNER: DJNZ R3, INNER
DJNZ R2, OUTER
CPL P1.0 ; Toggle P1.0
SJMP LOOP
END`,
  },
  {
    id: 'ex06',
    exNo: 'Ex.No.6',
    title: 'Ex.No.6 — Timer 0 Mode 1 Delay',
    filename: 'ex06_timer0_mode1.asm',
    category: 'timers',
    categoryLabel: 'Timers',
    description: 'Configure TMOD for 16-bit Timer 0 Mode 1 and poll TF0 overflow flag.',
    targetRoute: 'simulator',
    ctaLabel: 'Load Lab',
    source: `; Ex.No.6: Timer 0 Mode 1 (16-Bit)
ORG 0000H
MOV TMOD, #01H ; Timer 0 Mode 1
AGAIN: MOV TH0, #0FFH ; Load high reload
MOV TL0, #0F0H ; Load low reload
SETB TR0 ; Start Timer 0
WAIT: JNB TF0, WAIT ; Poll overflow
CLR TR0 ; Stop Timer 0
CLR TF0 ; Clear flag
CPL P1.0 ; Toggle Port P1.0
SJMP AGAIN
END`,
  },
  {
    id: 'ex07',
    exNo: 'Ex.No.7',
    title: 'Ex.No.7 — 4x4 Keypad Interfacing',
    filename: 'ex07_4x4_keypad.asm',
    category: 'interfacing',
    categoryLabel: 'Unit 5',
    description: 'Scan matrix rows and columns on Port P0 to decode key presses.',
    targetRoute: 'peripherals',
    ctaLabel: 'Open Module',
    source: `; Ex.No.7: 4x4 Matrix Keypad Scan
ORG 0000H
SCAN: MOV P0, #0F0H ; Rows low, cols high
MOV A, P0 ; Read column nibble
ANL A, #0F0H
CJNE A, #0F0H, FOUND
MOV P1, #00H ; No key pressed
SJMP SCAN
FOUND: MOV P1, A ; Mirror scan code to P1
SJMP SCAN
END`,
  },
  {
    id: 'ex08',
    exNo: 'Ex.No.8',
    title: 'Ex.No.8 — Seven Segment LED Display',
    filename: 'ex08_7seg_lut.asm',
    category: 'interfacing',
    categoryLabel: 'Unit 5',
    description: 'Drive a 7-segment LED display from a DPTR lookup table on Port P2.',
    targetRoute: 'peripherals',
    ctaLabel: 'Open Module',
    source: `; Ex.No.8: 7-Segment Display via LUT
ORG 0000H
START: MOV R0, #00H ; Digit index 0..9
NEXT: MOV DPTR, #1000H ; Point to LUT
MOV A, R0
MOVC A, @A+DPTR ; Fetch segment code
MOV P2, A ; Output to 7-seg on P2
INC R0
CJNE R0, #0AH, NEXT
SJMP START
ORG 1000H
DB 3FH, 06H, 5BH, 4FH, 66H, 6DH, 7DH, 07H, 7FH, 6FH
END`,
  },
  {
    id: 'ex09',
    exNo: 'Ex.No.9',
    title: 'Ex.No.9 — Stepper Motor Control',
    filename: 'ex09_stepper_cw.asm',
    category: 'interfacing',
    categoryLabel: 'Unit 5',
    description: 'Full-step coil excitation sequence on P1.0–P1.3 for clockwise rotation.',
    targetRoute: 'peripherals',
    ctaLabel: 'Open Module',
    source: `; Ex.No.9: Stepper Motor Full-Step CW
ORG 0000H
STEP: MOV P1, #09H ; Phase A+D
MOV P1, #0CH ; Phase A+B
MOV P1, #06H ; Phase B+C
MOV P1, #03H ; Phase C+D
SJMP STEP
END`,
  },
  {
    id: 'ex10',
    exNo: 'Ex.No.10',
    title: 'Ex.No.10 — DC Motor Direction Control',
    filename: 'ex10_dc_motor.asm',
    category: 'interfacing',
    categoryLabel: 'Unit 5',
    description: 'Control H-bridge motor driver polarity and enable bits on Port P1.',
    targetRoute: 'peripherals',
    ctaLabel: 'Open Module',
    source: `; Ex.No.10: DC Motor Direction Control
ORG 0000H
CLR P1.0 ; IN1 = 0
SETB P1.1 ; IN2 = 1 (CW)
SETB P1.2 ; ENA = 1
MOV R2, #03H
DLY: DJNZ R2, DLY
SETB P1.0 ; IN1 = 1
CLR P1.1 ; IN2 = 0 (CCW)
SJMP $
END`,
  },
  {
    id: 'ex11',
    exNo: 'Ex.No.11',
    title: 'Ex.No.11 — ADC0804 Analog Sampling',
    filename: 'ex11_adc0804.asm',
    category: 'interfacing',
    categoryLabel: 'Unit 5',
    description: 'Trigger SOC/EOC handshake and read 8-bit digitized sample from Port P3.',
    targetRoute: 'simulator',
    ctaLabel: 'Load Lab',
    source: `; Ex.No.11: ADC0804 Interfacing
ORG 0000H
SETB P1.7 ; WR idle high
CLR P1.7 ; Start conversion pulse
SETB P1.7
MOV A, P3 ; Read converted sample
MOV 30H, A ; Store sample in IRAM 30H
MOV P2, A ; Mirror sample on P2
SJMP $
END`,
  },
  {
    id: 'ex12',
    exNo: 'Ex.No.12',
    title: 'Ex.No.12 — PWM Waveform Generation',
    filename: 'ex12_pwm_wave.asm',
    category: 'interfacing',
    categoryLabel: 'Unit 5',
    description: 'Generate variable duty-cycle square wave on P1.4 using high/low timers.',
    targetRoute: 'simulator',
    ctaLabel: 'Load Lab',
    source: `; Ex.No.12: Variable Duty-Cycle PWM
ORG 0000H
PWM: SETB P1.4 ; Output HIGH
MOV R4, #03H ; 75% ON count
ON_L: DJNZ R4, ON_L
CLR P1.4 ; Output LOW
MOV R4, #01H ; 25% OFF count
OFF_L: DJNZ R4, OFF_L
SJMP PWM
END`,
  },
];
