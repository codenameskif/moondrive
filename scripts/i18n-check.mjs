#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, 'src');
const TARGET_LANGS = ['en', 'kk'];
const CYRILLIC_RE = /[А-Яа-яЁё]/;

function walkFiles(dir, exts, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, exts, out);
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

function unescapeStringLiteral(raw, quote) {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    const next = raw[++i];
    if (next === undefined) break;
    switch (next) {
      case 'n':
        out += '\n';
        break;
      case 'r':
        out += '\r';
        break;
      case 't':
        out += '\t';
        break;
      case '\\':
        out += '\\';
        break;
      case "'":
        out += "'";
        break;
      case '"':
        out += '"';
        break;
      case '`':
        out += '`';
        break;
      case 'u': {
        if (raw[i + 1] === '{') {
          const end = raw.indexOf('}', i + 2);
          if (end > i + 2) {
            out += String.fromCodePoint(parseInt(raw.slice(i + 2, end), 16));
            i = end;
            break;
          }
        } else if (i + 4 < raw.length) {
          out += String.fromCharCode(parseInt(raw.slice(i + 1, i + 5), 16));
          i += 4;
          break;
        }
        out += 'u';
        break;
      }
      case 'x': {
        if (i + 2 < raw.length) {
          out += String.fromCharCode(parseInt(raw.slice(i + 1, i + 3), 16));
          i += 2;
          break;
        }
        out += 'x';
        break;
      }
      default:
        out += next;
        break;
    }
  }
  return out;
}

/**
 * Tokenizes TS/TSX source into code tokens (skipping comments) so we can reliably inspect
 * t(...) / tp(...) calls and remaining Cyrillic outside t()/tp().
 */
function tokenize(source) {
  const tokens = [];
  const len = source.length;
  let i = 0;
  let line = 1;

  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];

    if (ch === '\n') {
      line++;
      i++;
      continue;
    }

    if (ch === ' ' || ch === '\t' || ch === '\r') {
      i++;
      continue;
    }

    // Line comment
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && source[i] !== '\n') i++;
      continue;
    }

    // Block comment
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < len && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') line++;
        i++;
      }
      i += 2;
      continue;
    }

    // Regex literal (avoid misreading quotes/backticks inside /.../ as strings/templates)
    if (ch === '/' && next !== '/' && next !== '*') {
      const prev = tokens.length > 0 ? tokens[tokens.length - 1] : null;
      const prevPrev = tokens.length > 1 ? tokens[tokens.length - 2] : null;
      const isArrowAfterEqual = prev?.type === 'punct' && prev.value === '>' && prevPrev?.value === '=';
      const canPrecedeRegex =
        !prev ||
        isArrowAfterEqual ||
        (prev.type === 'ident' &&
          [
            'return',
            'throw',
            'case',
            'delete',
            'void',
            'typeof',
            'yield',
            'await',
            'in',
            'instanceof',
            'of',
            'else',
            'do',
          ].includes(prev.value)) ||
        (prev.type === 'punct' && !['.', ')', ']', '}', '>'].includes(prev.value));
      if (canPrecedeRegex) {
        const start = i;
        const startLine = line;
        i++;
        let inClass = false;
        let closed = false;
        while (i < len && source[i] !== '\n') {
          if (source[i] === '\\') {
            i += 2;
            continue;
          }
          if (source[i] === '[') inClass = true;
          else if (source[i] === ']') inClass = false;
          else if (source[i] === '/' && !inClass) {
            i++;
            closed = true;
            break;
          }
          i++;
        }
        if (closed) {
          while (i < len && /[gimsuvy]/.test(source[i])) i++;
          tokens.push({
            type: 'regex',
            value: source.slice(start, i),
            raw: source.slice(start, i),
            start,
            end: i,
            line: startLine,
          });
          continue;
        }
        i = start;
      }
    }

    // Single or double quoted string
    if (ch === "'" || ch === '"') {
      const startLine = line;
      const start = i;
      i++;
      let body = '';
      while (i < len && source[i] !== ch) {
        if (source[i] === '\\') {
          body += source[i];
          if (i + 1 < len) {
            if (source[i + 1] === '\n') line++;
            body += source[i + 1];
            i += 2;
            continue;
          }
        }
        if (source[i] === '\n') line++;
        body += source[i];
        i++;
      }
      i++; // closing quote
      tokens.push({
        type: 'string',
        value: unescapeStringLiteral(body, ch),
        raw: source.slice(start, i),
        start,
        end: i,
        line: startLine,
      });
      continue;
    }

    // Template literal
    if (ch === '`') {
      const startLine = line;
      const start = i;
      i++;
      let hasExpr = false;
      let body = '';
      let depth = 0;
      while (i < len) {
        const c = source[i];
        if (depth === 0) {
          if (c === '\\') {
            body += c;
            if (i + 1 < len) {
              if (source[i + 1] === '\n') line++;
              body += source[i + 1];
              i += 2;
              continue;
            }
          }
          if (c === '`') {
            i++;
            break;
          }
          if (c === '$' && source[i + 1] === '{') {
            hasExpr = true;
            depth = 1;
            body += '${';
            i += 2;
            continue;
          }
          if (c === '\n') line++;
          body += c;
          i++;
        } else {
          if (c === "'" || c === '"' || c === '`') {
            const q = c;
            body += c;
            i++;
            while (i < len && source[i] !== q) {
              if (source[i] === '\\') {
                body += source[i];
                if (i + 1 < len) {
                  if (source[i + 1] === '\n') line++;
                  body += source[i + 1];
                  i += 2;
                  continue;
                }
              }
              if (source[i] === '\n') line++;
              body += source[i];
              i++;
            }
            if (i < len) {
              body += source[i];
              i++;
            }
            continue;
          }
          if (c === '{') depth++;
          else if (c === '}') depth--;
          if (c === '\n') line++;
          body += c;
          i++;
        }
      }
      tokens.push({
        type: 'template',
        hasExpr,
        value: hasExpr ? body : unescapeStringLiteral(body, '`'),
        raw: source.slice(start, i),
        start,
        end: i,
        line: startLine,
      });
      continue;
    }

    // Identifier / keyword
    if (/[A-Za-z_$]/.test(ch)) {
      const start = i;
      i++;
      while (i < len && /[A-Za-z0-9_$]/.test(source[i])) i++;
      tokens.push({
        type: 'ident',
        value: source.slice(start, i),
        start,
        end: i,
        line,
      });
      continue;
    }

    // Punctuation
    tokens.push({
      type: 'punct',
      value: ch,
      start: i,
      end: i + 1,
      line,
    });
    i++;
  }

  return tokens;
}

function splitTopLevelArgs(tokens, openParenIdx) {
  const args = [];
  let current = [];
  let parenDepth = 1;
  let bracketDepth = 0;
  let braceDepth = 0;
  let idx = openParenIdx + 1;

  while (idx < tokens.length && parenDepth > 0) {
    const tok = tokens[idx];
    if (tok.type === 'punct') {
      if (tok.value === '(') parenDepth++;
      else if (tok.value === ')') {
        parenDepth--;
        if (parenDepth === 0) {
          if (current.length > 0) args.push(current);
          return { args, endIdx: idx };
        }
      } else if (tok.value === '[') bracketDepth++;
      else if (tok.value === ']') bracketDepth--;
      else if (tok.value === '{') braceDepth++;
      else if (tok.value === '}') braceDepth--;
      else if (tok.value === ',' && parenDepth === 1 && bracketDepth === 0 && braceDepth === 0) {
        args.push(current);
        current = [];
        idx++;
        continue;
      }
    }
    current.push(tok);
    idx++;
  }
  return { args, endIdx: idx };
}

function extractContextOption(lastArgTokens) {
  if (!lastArgTokens || lastArgTokens.length < 5) return null;
  if (lastArgTokens[0]?.type !== 'punct' || lastArgTokens[0]?.value !== '{') return null;
  for (let i = 1; i < lastArgTokens.length - 2; i++) {
    const keyTok = lastArgTokens[i];
    const colonTok = lastArgTokens[i + 1];
    const valTok = lastArgTokens[i + 2];
    if (
      (keyTok.type === 'ident' || keyTok.type === 'string') &&
      keyTok.value === 'ctx' &&
      colonTok.type === 'punct' &&
      colonTok.value === ':' &&
      valTok.type === 'string'
    ) {
      return valTok.value;
    }
  }
  return null;
}

function getPlaceholdersSignature(text) {
  const matches = [...text.matchAll(/\{(\d*)\}/g)];
  if (matches.length === 0) return { count: 0, indices: [] };

  let seq = 0;
  const indices = new Set();
  for (const m of matches) {
    const idx = m[1] ? Number(m[1]) : ++seq;
    indices.add(idx);
  }
  return {
    count: matches.length,
    indices: [...indices].sort((a, b) => a - b),
  };
}

function placeholdersMatch(sourceText, translatedText) {
  const srcSig = getPlaceholdersSignature(sourceText);
  const trSig = getPlaceholdersSignature(translatedText);
  if (srcSig.count !== trSig.count) return false;
  if (srcSig.indices.length !== trSig.indices.length) return false;
  for (let i = 0; i < srcSig.indices.length; i++) {
    if (srcSig.indices[i] !== trSig.indices[i]) return false;
  }
  return true;
}

function stripCommentsAndTCallsForCyrillicScan(source, callSpans) {
  // Blank out t()/tp() literal spans AND comments so we can scan TSX files accurately
  const chars = source.split('');
  for (const [s, e] of callSpans) {
    for (let k = s; k < e && k < chars.length; k++) {
      if (chars[k] !== '\n') chars[k] = ' ';
    }
  }
  const clean = chars.join('');
  // Also strip comments
  return clean
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\/\/[^\n]*/g, '');
}

function collectCatalogStrings(relPath, tokens, codeKeys) {
  // Catalog files keep source strings in Russian and are wrapped with t(...) at display time
  const baseName = path.basename(relPath);
  const isDataFile =
    relPath.startsWith(`src${path.sep}data${path.sep}`) ||
    relPath.startsWith('src/data/');
  const isUtilCatalog =
    baseName === 'gridLayout.ts' || baseName === 'obdDiagnostics.ts' || baseName === 'settingsSearchIndex.ts';
  if (!isDataFile && !isUtilCatalog) return;

  let minLine = 1;
  let maxLine = Infinity;
  if (baseName === 'defaults.ts') {
    for (const tok of tokens) {
      if (tok.type === 'ident' && tok.value === 'EQ_FREQ_LABELS') {
        minLine = tok.line;
        break;
      }
    }
    if (minLine === 1) return;
  } else if (baseName === 'gridLayout.ts') {
    for (const tok of tokens) {
      if (minLine === 1 && tok.type === 'ident' && tok.value === 'WIDGET_SIZE_LABELS') {
        minLine = tok.line;
      } else if (minLine > 1 && tok.type === 'ident' && tok.value === 'computeHomeGridPlan') {
        maxLine = tok.line;
        break;
      }
    }
    if (minLine === 1) return;
  } else if (baseName === 'obdDiagnostics.ts') {
    for (const tok of tokens) {
      if (minLine === 1 && tok.type === 'ident' && tok.value === 'OBD_PIDS') {
        minLine = tok.line;
      } else if (minLine > 1 && tok.type === 'ident' && tok.value === 'evalPidFormula') {
        maxLine = tok.line;
        break;
      }
    }
    if (minLine === 1) return;
  }

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.line < minLine || tok.line >= maxLine || tok.type !== 'string') continue;
    if (!CYRILLIC_RE.test(tok.value)) continue;
    if (baseName === 'settingsSearchIndex.ts' &&
      !(['titleKey', 'categoryLabelKey'].includes(tokens[i - 2]?.value) && tokens[i - 1]?.value === ':')) continue;

    // Skip language autonyms in LANGUAGE_OPTIONS (Русский, Қазақша)
    if (
      baseName === 'settingsCatalog.ts' &&
      ['Русский', 'Қазақша', 'Русский интерфейс', 'Қазақша интерфейс'].includes(tok.value)
    ) {
      continue;
    }

    if (!codeKeys.has(tok.value)) {
      codeKeys.set(tok.value, { kind: 't', locations: [] });
    }
    codeKeys.get(tok.value).locations.push(`${relPath}:${tok.line}`);
  }
}

function main() {
  const args = new Set(process.argv.slice(2));
  const files = walkFiles(SRC_DIR, ['.ts', '.tsx']).filter(
    (f) => !f.endsWith('.test.ts') && !f.endsWith('.test.tsx') && !f.endsWith('i18n.ts'),
  );

  const errors = [];
  const codeKeys = new Map(); // key -> { kind: 't' | 'tp', locations: string[] }
  const tsxFilesWithCyrillic = [];

  for (const file of files) {
    const relPath = path.relative(ROOT, file).replace(/\\/g, '/');
    const source = fs.readFileSync(file, 'utf8');
    const tokens = tokenize(source);
    const callSpans = [];

    collectCatalogStrings(relPath, tokens, codeKeys);

    for (let i = 0; i < tokens.length - 1; i++) {
      const tok = tokens[i];
      const next = tokens[i + 1];

      if (
        tok.type === 'ident' &&
        (tok.value === 't' || tok.value === 'tp') &&
        next.type === 'punct' &&
        next.value === '('
      ) {
        // Ignore property accesses like foo.t(...) or function declarations `function t(`
        const prev = i > 0 ? tokens[i - 1] : null;
        if (prev && prev.type === 'punct' && prev.value === '.') continue;
        if (prev && prev.type === 'ident' && prev.value === 'function') continue;

        const { args: callArgs, endIdx } = splitTopLevelArgs(tokens, i + 1);
        const endTok = tokens[endIdx] ?? next;
        callSpans.push([tok.start, endTok.end]);

        if (callArgs.length === 0) continue;

        if (tok.value === 't') {
          const firstArg = callArgs[0];
          const firstTok = firstArg[0];

          if (
            firstArg.length === 1 &&
            (firstTok.type === 'string' || (firstTok.type === 'template' && !firstTok.hasExpr))
          ) {
            const text = firstTok.value;
            const ctx =
              callArgs.length > 1 ? extractContextOption(callArgs[callArgs.length - 1]) : null;
            const fullKey = ctx ? `${text}|${ctx}` : text;
            if (!codeKeys.has(fullKey)) {
              codeKeys.set(fullKey, { kind: 't', locations: [] });
            }
            codeKeys.get(fullKey).locations.push(`${relPath}:${tok.line}`);
          } else if (firstTok?.type === 'template' && firstTok.hasExpr) {
            errors.push(`${relPath}:${tok.line}: запрещена шаблонная строка с \${} внутри t()`);
          } else if (firstArg.some((x) => x.type === 'punct' && x.value === '+')) {
            errors.push(`${relPath}:${tok.line}: запрещена конкатенация '+' внутри t()`);
          }
        } else if (tok.value === 'tp') {
          if (callArgs.length < 2) continue;
          const formsArg = callArgs[1];
          // Expect [ '...', '...', '...' ]
          const firstFormTokens = [];
          let bracketDepth = 0;
          let inFirst = false;
          let hasConcatOrTmpl = false;
          for (const ft of formsArg) {
            if (ft.type === 'punct' && ft.value === '[' && !inFirst) {
              inFirst = true;
              bracketDepth = 1;
              continue;
            }
            if (!inFirst) continue;
            if (ft.type === 'punct' && ft.value === '[') bracketDepth++;
            else if (ft.type === 'punct' && ft.value === ']') break;
            else if (ft.type === 'punct' && ft.value === ',' && bracketDepth === 1) break;
            else {
              if (ft.type === 'template' && ft.hasExpr) hasConcatOrTmpl = true;
              if (ft.type === 'punct' && ft.value === '+') hasConcatOrTmpl = true;
              firstFormTokens.push(ft);
            }
          }

          if (hasConcatOrTmpl) {
            errors.push(`${relPath}:${tok.line}: запрещены \${} или '+' в формах tp()`);
          } else if (
            firstFormTokens.length === 1 &&
            (firstFormTokens[0].type === 'string' ||
              (firstFormTokens[0].type === 'template' && !firstFormTokens[0].hasExpr))
          ) {
            const text = firstFormTokens[0].value;
            const ctx =
              callArgs.length > 2 ? extractContextOption(callArgs[callArgs.length - 1]) : null;
            const fullKey = ctx ? `${text}|${ctx}` : text;
            if (!codeKeys.has(fullKey)) {
              codeKeys.set(fullKey, { kind: 'tp', locations: [] });
            } else {
              codeKeys.get(fullKey).kind = 'tp';
            }
            codeKeys.get(fullKey).locations.push(`${relPath}:${tok.line}`);
          }
        }
      }
    }

    if (relPath.endsWith('.tsx') && !relPath.startsWith('src/data/')) {
      const stripped = stripCommentsAndTCallsForCyrillicScan(source, callSpans);
      const lines = stripped.split('\n');
      const cyrLines = [];
      for (let li = 0; li < lines.length; li++) {
        if (CYRILLIC_RE.test(lines[li])) {
          cyrLines.push(li + 1);
        }
      }
      if (cyrLines.length > 0) {
        tsxFilesWithCyrillic.push({
          file: relPath,
          count: cyrLines.length,
          sampleLines: cyrLines.slice(0, 5),
        });
      }
    }
  }

  const langArg = [...args].find((a) => a.startsWith('--lang='))?.slice('--lang='.length) ?? 'en';
  const dictsToCheck = args.has('--list-missing') ? [langArg] : TARGET_LANGS;

  for (const lang of dictsToCheck) {
    const dictPath = path.join(SRC_DIR, 'i18n', `${lang}.json`);
    const dictRel = `src/i18n/${lang}.json`;
    let dict = {};
    if (fs.existsSync(dictPath)) {
      try {
        dict = JSON.parse(fs.readFileSync(dictPath, 'utf8'));
      } catch (err) {
        errors.push(`Ошибка разбора ${dictRel}: ${err.message}`);
      }
    } else {
      errors.push(`Файл ${dictRel} не найден`);
    }

    // Validate keys in dictionary against keys found in code
    for (const [key, val] of Object.entries(dict)) {
      const codeEntry = codeKeys.get(key);
      if (!codeEntry) {
        errors.push(`Устаревший ключ в ${lang}.json (не найден в коде): "${key}"`);
        continue;
      }

      if (codeEntry.kind === 'tp') {
        if (!Array.isArray(val) || val.length !== 2 || val.some((x) => typeof x !== 'string')) {
          errors.push(
            `У ключа tp() "${key}" в ${lang}.json должен быть массив ровно из 2 строк [one, other]`,
          );
        } else {
          for (const form of val) {
            if (!placeholdersMatch(key, form)) {
              errors.push(
                `Не совпадают маркеры {} / {1} / {2} у tp() в ${lang}.json "${key}" -> "${form}"`,
              );
            }
          }
        }
      } else if (typeof val !== 'string') {
        errors.push(`У ключа t() "${key}" в ${lang}.json значение должно быть строкой`);
      } else if (!placeholdersMatch(key, val)) {
        errors.push(`Не совпадают маркеры {} / {1} / {2} в ${lang}.json: "${key}" -> "${val}"`);
      }
    }

    const missingKeys = [];
    for (const key of codeKeys.keys()) {
      if (!(key in dict)) {
        missingKeys.push(key);
      }
    }

    if (args.has('--list-missing')) {
      console.log(JSON.stringify(missingKeys, null, 2));
      return;
    }

    console.log(
      `i18n-check [${lang}]: найдено ключей в коде: ${codeKeys.size}, в ${lang}.json: ${Object.keys(dict).length}`,
    );
    if (missingKeys.length > 0) {
      errors.push(
        `Не переведено ключей в ${lang}.json (${missingKeys.length}): ${missingKeys.slice(0, 5).join(', ')}${missingKeys.length > 5 ? ', ...' : ''}`,
      );
    }
  }

  if (args.has('--list-cyrillic')) {
    for (const item of tsxFilesWithCyrillic) {
      console.log(`${item.file} (${item.count} lines: ${item.sampleLines.join(', ')})`);
    }
    return;
  }

  if (tsxFilesWithCyrillic.length > 0) {
    console.warn(
      `WARN: файлов src/**/*.tsx с кириллицей вне t()/tp(): ${tsxFilesWithCyrillic.length}`,
    );
    for (const item of tsxFilesWithCyrillic) {
      console.warn(`  - ${item.file} (строки: ${item.sampleLines.join(', ')}${item.count > 5 ? ', ...' : ''})`);
    }
  }

  if (errors.length > 0) {
    console.error(`\nERRORS (${errors.length}):`);
    for (const err of errors) {
      console.error(`  ✗ ${err}`);
    }
    process.exit(1);
  }

  console.log('i18n-check: OK (ошибок не найдено)');
}

main();
