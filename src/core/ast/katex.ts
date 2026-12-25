import type { Expr, LimitAstState } from './types';

function symToPlain(name: string): string {
  if (name === 'pi') return 'π';
  if (name === '+oo' || name === 'oo') return '+∞';
  if (name === '-oo') return '−∞';
  return name;
}

function symToTex(name: string): string {
  if (name === 'pi') return '\\pi';
  if (name === '+oo' || name === 'oo') return '+\\infty';
  if (name === '-oo') return '-\\infty';
  return name;
}

export function targetSympyString(state: LimitAstState): string {
  if (state.target.type === 'Sym') return state.target.name;
  if (state.target.type === 'Num') return state.target.value.replace(/−/g, '-');
  return toPlainText(state.target).replace(/−/g, '-').replace(/π/g, 'pi').replace(/\+∞/g, '+oo').replace(/∞/g, 'oo');
}

export function targetKaTeX(state: LimitAstState): string {
  const base = state.target.type === 'Sym' ? symToTex(state.target.name) : toCleanKaTeX(state.target);
  if (base.includes('infty')) return base;
  if (state.dir === 'PLUS') return base.includes('\\') ? `{${base}}^+` : `${base}^+`;
  if (state.dir === 'MINUS') return base.includes('\\') ? `{${base}}^-` : `${base}^-`;
  return base;
}

export function toPlainText(expr: Expr): string {
  switch (expr.type) {
    case 'Num':
      return expr.value;
    case 'Sym':
      return symToPlain(expr.name);
    case 'Neg':
      return `−${expr.child.type === 'Add' ? `(${toPlainText(expr.child)})` : toPlainText(expr.child)}`;
    case 'Add':
      return expr.terms
        .map((t, idx) => {
          const txt = toPlainText(t.expr);
          if (idx === 0 && t.sign === 'MINUS') return `−${txt}`;
          if (idx === 0) return txt;
          return t.sign === 'MINUS' ? ` − ${txt}` : ` + ${txt}`;
        })
        .join('');
    case 'Mul':
      return expr.factors
        .map((f) => (f.type === 'Add' ? `(${toPlainText(f)})` : toPlainText(f)))
        .join(expr.implicit === false ? '·' : '');
    case 'Frac': {
      const nTxt = expr.num.type === 'Add' ? `(${toPlainText(expr.num)})` : toPlainText(expr.num);
      const dTxt =
        expr.den.type === 'Add' || expr.den.type === 'Mul' ? `(${toPlainText(expr.den)})` : toPlainText(expr.den);
      return `${nTxt} / ${dTxt}`;
    }
    case 'Pow': {
      const bTxt =
        expr.base.type === 'Add' || expr.base.type === 'Mul' || expr.base.type === 'Neg' || expr.base.type === 'Frac'
          ? `(${toPlainText(expr.base)})`
          : toPlainText(expr.base);
      const eTxt = expr.exp.type === 'Num' || expr.exp.type === 'Sym' ? toPlainText(expr.exp) : `(${toPlainText(expr.exp)})`;
      return `${bTxt}^${eTxt}`;
    }
    case 'Root':
      if (!expr.index) return `√(${toPlainText(expr.radicand)})`;
      if (expr.index.type === 'Num' && expr.index.value === '3') return `∛(${toPlainText(expr.radicand)})`;
      return `${toPlainText(expr.index)}√(${toPlainText(expr.radicand)})`;
    case 'Func':
      if (expr.name === 'abs' || expr.name === 'Abs') {
        return `|${expr.args.map(toPlainText).join(', ')}|`;
      }
      return `${expr.name}(${expr.args.map(toPlainText).join(', ')})`;
    case 'Group':
      return `(${toPlainText(expr.inner)})`;
  }
}

export function toCleanKaTeX(expr: Expr): string {
  switch (expr.type) {
    case 'Num':
      return expr.value;
    case 'Sym':
      return symToTex(expr.name);
    case 'Neg': {
      const inner = toCleanKaTeX(expr.child);
      return expr.child.type === 'Add' ? `-\\left(${inner}\\right)` : `-${inner}`;
    }
    case 'Add':
      return expr.terms
        .map((t, idx) => {
          const inner = toCleanKaTeX(t.expr);
          if (idx === 0 && t.sign === 'MINUS') return `-${inner}`;
          if (idx === 0) return inner;
          return t.sign === 'MINUS' ? ` - ${inner}` : ` + ${inner}`;
        })
        .join('');
    case 'Mul':
      return expr.factors
        .map((f, i) => {
          const raw = toCleanKaTeX(f);
          const wrapped = f.type === 'Add' ? `\\left(${raw}\\right)` : raw;
          if (i === 0) return wrapped;
          const prev = expr.factors[i - 1];
          const needsDot =
            expr.implicit === false ||
            f.type === 'Num' ||
            (prev.type === 'Num' && f.type === 'Pow' && f.base.type === 'Num');
          return needsDot ? ` \\cdot ${wrapped}` : ` ${wrapped}`;
        })
        .join('');
    case 'Frac':
      return `\\frac{${toCleanKaTeX(expr.num)}}{${toCleanKaTeX(expr.den)}}`;
    case 'Pow': {
      const b = toCleanKaTeX(expr.base);
      const bw =
        expr.base.type === 'Add' || expr.base.type === 'Mul' || expr.base.type === 'Neg' || expr.base.type === 'Frac'
          ? `\\left(${b}\\right)`
          : b;
      return `{${bw}}^{${toCleanKaTeX(expr.exp)}}`;
    }
    case 'Root':
      if (!expr.index) return `\\sqrt{${toCleanKaTeX(expr.radicand)}}`;
      return `\\sqrt[${toCleanKaTeX(expr.index)}]{${toCleanKaTeX(expr.radicand)}}`;
    case 'Func': {
      const a = expr.args.map(toCleanKaTeX).join(', ');
      switch (expr.name) {
        case 'abs':
        case 'Abs':
          return `\\left|${a}\\right|`;
        case 'sin':
          return `\\sin\\left(${a}\\right)`;
        case 'cos':
          return `\\cos\\left(${a}\\right)`;
        case 'tan':
          return `\\tan\\left(${a}\\right)`;
        case 'ln':
        case 'log':
          return `\\ln\\left(${a}\\right)`;
        case 'exp':
          return `\\exp\\left(${a}\\right)`;
        default:
          return `\\operatorname{${expr.name}}\\left(${a}\\right)`;
      }
    }
    case 'Group':
      return `\\left(${toCleanKaTeX(expr.inner)}\\right)`;
  }
}

function wrapHtmlNode(
  id: string,
  kind: string,
  depth: number,
  leaf: boolean,
  inner: string,
  originIds: string[] = []
): string {
  const lf = leaf ? '1' : '0';
  const origAttr = originIds.length > 0 ? `,origins=${originIds.join('|')}` : '';
  return `\\htmlId{${id}}{\\htmlClass{tap-node}{\\htmlData{kind=${kind},depth=${depth},leaf=${lf}${origAttr}}{${inner}}}}`;
}

function wrapFuncHead(parentId: string, depth: number, cmdLatex: string): string {
  return `\\htmlId{hd_${parentId}}{\\htmlClass{tap-head}{\\htmlData{kind=head,depth=${depth},leaf=1,target=${parentId}}{${cmdLatex}}}}`;
}

export function toInteractiveKaTeX(expr: Expr, depth = 0): string {
  switch (expr.type) {
    case 'Num':
      return wrapHtmlNode(expr.id, 'num', depth, true, expr.value, expr.originIds);
    case 'Sym':
      return wrapHtmlNode(expr.id, 'sym', depth, true, symToTex(expr.name), expr.originIds);
    case 'Neg': {
      const inner = toInteractiveKaTeX(expr.child, depth + 1);
      const body = expr.child.type === 'Add' ? `-\\left(${inner}\\right)` : `-${inner}`;
      return wrapHtmlNode(expr.id, 'neg', depth, false, body, expr.originIds);
    }
    case 'Add': {
      const joined = expr.terms
        .map((t, idx) => {
          const termTex = toInteractiveKaTeX(t.expr, depth + 1);
          const opTex =
            idx === 0 && t.sign === 'PLUS'
              ? ''
              : `\\mathbin{\\htmlId{op_${t.id}}{\\htmlData{kind=op,depth=${depth + 1},leaf=0}{${
                  t.sign === 'MINUS' ? '-' : '+'
                }}}}`;
          return `${opTex}${termTex}`;
        })
        .join('');
      return wrapHtmlNode(expr.id, 'add', depth, false, joined, expr.originIds);
    }
    case 'Mul': {
      const joined = expr.factors
        .map((f, i) => {
          const raw = toInteractiveKaTeX(f, depth + 1);
          const wrapped = f.type === 'Add' ? `\\left(${raw}\\right)` : raw;
          if (i === 0) return wrapped;
          const prev = expr.factors[i - 1];
          const needsDot =
            expr.implicit === false ||
            f.type === 'Num' ||
            (prev.type === 'Num' && f.type === 'Pow' && f.base.type === 'Num');
          return needsDot ? ` \\cdot ${wrapped}` : ` ${wrapped}`;
        })
        .join('');
      return wrapHtmlNode(expr.id, 'mul', depth, false, joined, expr.originIds);
    }
    case 'Frac':
      return wrapHtmlNode(
        expr.id,
        'frac',
        depth,
        false,
        `\\frac{${toInteractiveKaTeX(expr.num, depth + 1)}}{${toInteractiveKaTeX(expr.den, depth + 1)}}`,
        expr.originIds
      );
    case 'Pow': {
      const b = toInteractiveKaTeX(expr.base, depth + 1);
      const bw =
        expr.base.type === 'Add' || expr.base.type === 'Mul' || expr.base.type === 'Neg' || expr.base.type === 'Frac'
          ? `\\left(${b}\\right)`
          : b;
      return wrapHtmlNode(expr.id, 'pow', depth, false, `{${bw}}^{${toInteractiveKaTeX(expr.exp, depth + 1)}}`, expr.originIds);
    }
    case 'Root': {
      const rTex = toInteractiveKaTeX(expr.radicand, depth + 1);
      const inner = expr.index
        ? `\\sqrt[${toInteractiveKaTeX(expr.index, depth + 1)}]{${rTex}}`
        : `\\sqrt{${rTex}}`;
      return wrapHtmlNode(expr.id, 'root', depth, false, inner, expr.originIds);
    }
    case 'Func': {
      const aTex = expr.args.map((a) => toInteractiveKaTeX(a, depth + 1)).join(', ');
      let inner: string;
      switch (expr.name) {
        case 'abs':
        case 'Abs':
          inner = `\\left|${aTex}\\right|`;
          break;
        case 'sin':
          inner = `${wrapFuncHead(expr.id, depth + 1, '\\sin')}\\left(${aTex}\\right)`;
          break;
        case 'cos':
          inner = `${wrapFuncHead(expr.id, depth + 1, '\\cos')}\\left(${aTex}\\right)`;
          break;
        case 'tan':
          inner = `${wrapFuncHead(expr.id, depth + 1, '\\tan')}\\left(${aTex}\\right)`;
          break;
        case 'ln':
        case 'log':
          inner = `${wrapFuncHead(expr.id, depth + 1, '\\ln')}\\left(${aTex}\\right)`;
          break;
        case 'exp':
          inner = `${wrapFuncHead(expr.id, depth + 1, '\\exp')}\\left(${aTex}\\right)`;
          break;
        default:
          inner = `${wrapFuncHead(expr.id, depth + 1, `\\operatorname{${expr.name}}`)}\\left(${aTex}\\right)`;
      }
      return wrapHtmlNode(expr.id, 'func', depth, false, inner, expr.originIds);
    }
    case 'Group':
      return wrapHtmlNode(expr.id, 'group', depth, false, `\\left(${toInteractiveKaTeX(expr.inner, depth + 1)}\\right)`, expr.originIds);
  }
}

export function limitStateToCleanKaTeX(state: LimitAstState): string {
  const bodyTex = toCleanKaTeX(state.body);
  const wrapped = state.body.type === 'Add' ? `\\left(${bodyTex}\\right)` : bodyTex;
  return `\\lim_{${state.variable} \\to ${targetKaTeX(state)}} ${wrapped}`;
}

export function limitStateToInteractiveKaTeX(state: LimitAstState): string {
  const bodyTex = toInteractiveKaTeX(state.body, 0);
  const wrapped = state.body.type === 'Add' ? `\\left(${bodyTex}\\right)` : bodyTex;
  return `\\lim_{${state.variable} \\to ${targetKaTeX(state)}} ${wrapped}`;
}
