export class MathDomainError extends Error {
  readonly code: 'DIVISAO_POR_ZERO' | 'PARAMETRO_INVALIDO' | 'EXPRESSAO_INVALIDA';

  constructor(
    code: 'DIVISAO_POR_ZERO' | 'PARAMETRO_INVALIDO' | 'EXPRESSAO_INVALIDA',
    message: string
  ) {
    super(message);
    this.code = code;
    this.name = 'MathDomainError';
  }
}

export function bigAbs(n: bigint): bigint {
  return n < 0n ? -n : n;
}

export function bigGcd(a: bigint, b: bigint): bigint {
  let x = bigAbs(a);
  let y = bigAbs(b);
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

export function gcd(a: number, b: number): number {
  if (!Number.isInteger(a) || !Number.isInteger(b)) {
    throw new MathDomainError('PARAMETRO_INVALIDO', `MDC requer inteiros: (${a}, ${b}).`);
  }
  if (a === 0 && b === 0) {
    throw new MathDomainError('PARAMETRO_INVALIDO', 'MDC(0, 0) é indefinido.');
  }
  return Number(bigGcd(BigInt(a), BigInt(b)));
}

export function lcm(a: number, b: number): number {
  if (!Number.isInteger(a) || !Number.isInteger(b) || a <= 0 || b <= 0) {
    throw new MathDomainError(
      'PARAMETRO_INVALIDO',
      `MMC requer inteiros positivos; recebido (${a}, ${b}).`
    );
  }
  const ba = BigInt(a);
  const bb = BigInt(b);
  return Number((ba / bigGcd(ba, bb)) * bb);
}

export function euclideanMod(a: number, m: number): number {
  if (!Number.isInteger(a) || !Number.isInteger(m) || m <= 0) {
    throw new MathDomainError(
      'PARAMETRO_INVALIDO',
      `Divisão euclidiana requer divisor inteiro positivo; recebido (${a}, ${m}).`
    );
  }
  const r = a % m;
  return r < 0 ? r + m : r;
}

/**
 * Exact arbitrary-precision rational number backed by BigInt.
 * Always stored in canonical reduced form with positive denominator.
 */
export class Rational {
  readonly num: bigint;
  readonly den: bigint;

  constructor(num: bigint | number, den: bigint | number = 1n) {
    const n = typeof num === 'bigint' ? num : BigInt(Math.trunc(num));
    const d = typeof den === 'bigint' ? den : BigInt(Math.trunc(den));
    if (d === 0n) {
      throw new MathDomainError('DIVISAO_POR_ZERO', 'Denominador igual a zero não é permitido.');
    }
    const sign = d < 0n ? -1n : 1n;
    const g = bigGcd(n, d);
    this.num = (sign * n) / g;
    this.den = (sign * d) / g;
  }

  static fromDecimalString(raw: string): Rational {
    const cleaned = raw.trim().replace(/\u2212/g, '-').replace(',', '.');
    if (!/^[+-]?\d+(\.\d+)?$/.test(cleaned)) {
      throw new MathDomainError('EXPRESSAO_INVALIDA', `Decimal inválido: "${raw}"`);
    }
    const neg = cleaned.startsWith('-');
    const unsigned = cleaned.replace(/^[+-]/, '');
    const [intPart, fracPart = ''] = unsigned.split('.');
    const den = 10n ** BigInt(fracPart.length);
    const num = BigInt(intPart + fracPart);
    return new Rational(neg ? -num : num, den);
  }

  add(other: Rational): Rational {
    return new Rational(this.num * other.den + other.num * this.den, this.den * other.den);
  }

  sub(other: Rational): Rational {
    return new Rational(this.num * other.den - other.num * this.den, this.den * other.den);
  }

  mul(other: Rational): Rational {
    return new Rational(this.num * other.num, this.den * other.den);
  }

  div(other: Rational): Rational {
    if (other.num === 0n) {
      throw new MathDomainError('DIVISAO_POR_ZERO', 'Divisão por zero detectada na avaliação.');
    }
    return new Rational(this.num * other.den, this.den * other.num);
  }

  neg(): Rational {
    return new Rational(-this.num, this.den);
  }

  abs(): Rational {
    return new Rational(bigAbs(this.num), this.den);
  }

  pow(exp: number): Rational {
    if (!Number.isInteger(exp)) {
      throw new MathDomainError('PARAMETRO_INVALIDO', `Expoente deve ser inteiro: ${exp}`);
    }
    if (exp === 0) {
      if (this.num === 0n) {
        throw new MathDomainError('PARAMETRO_INVALIDO', '0^0 é indeterminado.');
      }
      return new Rational(1n, 1n);
    }
    if (exp < 0) {
      if (this.num === 0n) {
        throw new MathDomainError('DIVISAO_POR_ZERO', 'Zero elevado a expoente negativo gera divisão por zero.');
      }
      return new Rational(this.den, this.num).pow(-exp);
    }
    const e = BigInt(exp);
    return new Rational(this.num ** e, this.den ** e);
  }

  equals(other: Rational): boolean {
    return this.num === other.num && this.den === other.den;
  }

  isInteger(): boolean {
    return this.den === 1n;
  }

  /**
   * Returns true if this rational has a terminating base-10 decimal expansion.
   */
  isTerminatingDecimal(): boolean {
    let d = this.den;
    while (d % 2n === 0n) d /= 2n;
    while (d % 5n === 0n) d /= 5n;
    return d === 1n;
  }

  toFractionString(): string {
    const sign = this.num < 0n ? '−' : '';
    const absNum = bigAbs(this.num);
    if (this.den === 1n) return `${sign}${absNum.toString()}`;
    return `${sign}${absNum.toString()}/${this.den.toString()}`;
  }

  /**
   * Exact half-up decimal rounding using BigInt arithmetic (zero floating-point drift).
   */
  toDecimalPT(places: number, trimTrailingZeros = false): string {
    if (!Number.isInteger(places) || places < 0) {
      throw new MathDomainError('PARAMETRO_INVALIDO', `Casas decimais inválidas: ${places}`);
    }
    const neg = this.num < 0n;
    const absNum = bigAbs(this.num);
    const scale = 10n ** BigInt(places);
    const scaledNum = absNum * scale;
    const quotient = scaledNum / this.den;
    const remainder = scaledNum % this.den;
    // Standard half-up: remainder / den >= 1/2  <=>  2 * remainder >= den
    const rounded = remainder * 2n >= this.den ? quotient + 1n : quotient;
    const sign = neg && rounded !== 0n ? '−' : '';
    if (places === 0) {
      return `${sign}${rounded.toString()}`;
    }
    const digits = rounded.toString().padStart(places + 1, '0');
    const intPart = digits.slice(0, digits.length - places);
    let fracPart = digits.slice(digits.length - places);
    if (trimTrailingZeros) {
      fracPart = fracPart.replace(/0+$/, '');
      if (fracPart.length === 0) return `${sign}${intPart}`;
    }
    return `${sign}${intPart},${fracPart}`;
  }

  toBRL(): string {
    const neg = this.num < 0n;
    const absVal = this.abs();
    return `${neg ? '−' : ''}R$ ${absVal.toDecimalPT(2, false)}`;
  }
}

/**
 * Independent recursive-descent exact arithmetic parser/evaluator.
 * Supports: +, -, *, /, ÷, ^, parentheses (...), absolute value |...|, implicit multiplication 2(-4).
 * Enforces standard mathematical precedence:
 *   -3^2 = -(3^2) = -9
 *   (-3)^2 = 9
 *   |3 - 9| = 6
 */
type Token =
  | { type: 'num'; value: string }
  | { type: 'op'; value: '+' | '-' | '*' | '/' | '^' }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'bar' };

function tokenize(expr: string): Token[] {
  const s = expr
    .replace(/\u2212/g, '-')
    .replace(/÷/g, '/')
    .replace(/×/g, '*')
    .replace(/\s+/g, '');
  const tokens: Token[] = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\d/.test(ch)) {
      let numStr = '';
      while (i < s.length && /[\d.,]/.test(s[i])) {
        numStr += s[i];
        i++;
      }
      tokens.push({ type: 'num', value: numStr });
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^') {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    if (ch === '|') {
      tokens.push({ type: 'bar' });
      i++;
      continue;
    }
    throw new MathDomainError('EXPRESSAO_INVALIDA', `Caractere não reconhecido na expressão: "${ch}"`);
  }
  return tokens;
}

export function evaluateExactExpression(expr: string): Rational {
  const tokens = tokenize(expr);
  let pos = 0;

  const peek = (): Token | undefined => tokens[pos];
  const consume = (): Token => tokens[pos++];

  function parseAddSub(): Rational {
    let left = parseMulDiv();
    while (true) {
      const t = peek();
      if (t && t.type === 'op' && (t.value === '+' || t.value === '-')) {
        consume();
        const right = parseMulDiv();
        left = t.value === '+' ? left.add(right) : left.sub(right);
      } else {
        break;
      }
    }
    return left;
  }

  function parseMulDiv(): Rational {
    let left = parseUnary();
    while (true) {
      const t = peek();
      if (t && t.type === 'op' && (t.value === '*' || t.value === '/')) {
        consume();
        const right = parseUnary();
        left = t.value === '*' ? left.mul(right) : left.div(right);
      } else if (t && t.type === 'lparen') {
        // Implicit multiplication e.g. 2(-4)
        const right = parseUnary();
        left = left.mul(right);
      } else {
        break;
      }
    }
    return left;
  }

  function parseUnary(): Rational {
    const t = peek();
    if (t && t.type === 'op' && (t.value === '+' || t.value === '-')) {
      consume();
      // Unary minus binds looser than exponentiation: -3^2 === -(3^2)
      const val = parseUnary();
      return t.value === '-' ? val.neg() : val;
    }
    return parsePower();
  }

  function parsePower(): Rational {
    const base = parsePrimary();
    const t = peek();
    if (t && t.type === 'op' && t.value === '^') {
      consume();
      const expVal = parseUnary();
      if (!expVal.isInteger()) {
        throw new MathDomainError('EXPRESSAO_INVALIDA', 'Expoente não inteiro não suportado.');
      }
      return base.pow(Number(expVal.num));
    }
    return base;
  }

  function parsePrimary(): Rational {
    const t = peek();
    if (!t) {
      throw new MathDomainError('EXPRESSAO_INVALIDA', `Fim inesperado em "${expr}"`);
    }
    if (t.type === 'num') {
      consume();
      return Rational.fromDecimalString(t.value);
    }
    if (t.type === 'lparen') {
      consume();
      const inner = parseAddSub();
      const close = consume();
      if (!close || close.type !== 'rparen') {
        throw new MathDomainError('EXPRESSAO_INVALIDA', 'Parêntese não fechado.');
      }
      return inner;
    }
    if (t.type === 'bar') {
      consume();
      const inner = parseAddSub();
      const close = consume();
      if (!close || close.type !== 'bar') {
        throw new MathDomainError('EXPRESSAO_INVALIDA', 'Delimitador de módulo |...| não fechado.');
      }
      return inner.abs();
    }
    throw new MathDomainError('EXPRESSAO_INVALIDA', `Token inesperado na expressão: ${JSON.stringify(t)}`);
  }

  const result = parseAddSub();
  if (pos !== tokens.length) {
    throw new MathDomainError(
      'EXPRESSAO_INVALIDA',
      `Tokens sobrando após o fim da expressão em posição ${pos}.`
    );
  }
  return result;
}

/**
 * Parses a formatted option string into a canonical exact Rational + normalized unit
 * to detect mathematically equivalent distractors (e.g. "1/2", "2/4", "0,5", "50%").
 */
export interface ParsedOptionValue {
  rational: Rational;
  unit: string;
  raw: string;
}

export function parseOptionValue(text: string): ParsedOptionValue | null {
  const s = text.trim().replace(/\u2212/g, '-');

  // Percentage phrase: "Redução de 25%" or "Aumento de 25%" or "25%"
  const pctPhrase = /^(Redução|Aumento)\s+de\s+([+-]?\d+(?:[.,]\d+)?)%$/i.exec(s);
  if (pctPhrase) {
    const dir = pctPhrase[1].toLowerCase() === 'redução' ? -1 : 1;
    const val = Rational.fromDecimalString(pctPhrase[2]).div(new Rational(100));
    return {
      rational: dir < 0 ? val.neg() : val,
      unit: 'ratio',
      raw: text,
    };
  }

  const plainPct = /^([+-]?\d+(?:[.,]\d+)?)%$/.exec(s);
  if (plainPct) {
    const val = Rational.fromDecimalString(plainPct[1]).div(new Rational(100));
    return { rational: val, unit: 'ratio', raw: text };
  }

  // Currency BRL: "R$ 46,67" or "-R$ 12,50"
  const brl = /^([+-])?\s*R\$\s*(\d+(?:[.,]\d+)?)$/i.exec(s);
  if (brl) {
    const sign = brl[1] === '-' ? -1 : 1;
    const val = Rational.fromDecimalString(brl[2]);
    return { rational: sign < 0 ? val.neg() : val, unit: 'BRL', raw: text };
  }

  // Pure fraction (optionally followed by unit): "-7/3" or "9/20" or "2/4"
  const frac = /^([+-]?\d+)\s*\/\s*(\d+)(?:\s+([a-zA-ZÀ-ÿ/]+))?$/.exec(s);
  if (frac) {
    const num = BigInt(frac[1]);
    const den = BigInt(frac[2]);
    if (den === 0n) return null;
    const unit = (frac[3] ?? '').toLowerCase();
    return {
      rational: new Rational(num, den),
      unit: unit === '' ? 'ratio' : unit,
      raw: text,
    };
  }

  // Number with optional unit: "24 km/h", "90 páginas", "−4", "8,4", "5 itens"
  const numUnit = /^([+-]?\d+(?:[.,]\d+)?)(?:\s+([a-zA-ZÀ-ÿ/]+))?$/.exec(s);
  if (numUnit) {
    const val = Rational.fromDecimalString(numUnit[1]);
    const unit = (numUnit[2] ?? '').toLowerCase();
    return {
      rational: val,
      unit: unit === '' ? 'ratio' : unit,
      raw: text,
    };
  }

  return null;
}

/**
 * Deterministic PRNG (Mulberry32) so seeds reproduce identical batches.
 */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return function next(): number {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
