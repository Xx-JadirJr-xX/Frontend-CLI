import { numbersIn, type Outcome } from '@tool/shared/scenario';
import type { TestResult } from '@tool/shared/suite';

interface Tag {
  name: string;
  attributes: Record<string, string>;
  /** Of `</name>`. */
  closing: boolean;
  /** Of `<name/>`. */
  empty: boolean;
}

const ENTITIES: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const decode = (text: string) =>
  text.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (whole, hex?: string, decimal?: string, name?: string) => {
    if (name) return ENTITIES[name] ?? whole;
    const code = hex ? parseInt(hex, 16) : Number(decimal);
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });

/** The tags of an XML in order, and the text between them. Enough for reports, which are written by programs. */
function* readXml(xml: string): Generator<Tag | string> {
  const pattern = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([\w:.-]+)((?:"[^"]*"|'[^']*'|[^'">])*)>|([^<]+)/g;
  for (const [, cdata, slash, name, rest = '', text] of xml.matchAll(pattern)) {
    if (cdata !== undefined) yield cdata;
    else if (text !== undefined) yield decode(text);
    else if (name) {
      const attributes = Object.fromEntries([...rest.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(([, key, double, single]) => [key!, decode(double ?? single ?? '')]));
      yield { name: name.replace(/^.*:/, ''), attributes, closing: slash === '/', empty: rest.trimEnd().endsWith('/') };
    }
  }
}

const MAX_MESSAGE = 2000;

/** The code in the name of the test says which scenario it is. Without one there, the groups it is in may have it. */
function result(name: string, groups: string[], outcome: Outcome, message = ''): TestResult {
  const own = numbersIn(name);
  return { name, numbers: own.length ? own : numbersIn(groups.join(' / ')), outcome, message: outcome === 'failed' ? message.trim().slice(0, MAX_MESSAGE) : '' };
}

/** What almost every runner can write. */
function readJunit(xml: string): TestResult[] {
  const results: TestResult[] = [];
  const groups: string[] = [];
  let test: { name: string; outcome: Outcome; message: string } | null = null;
  let inFailure = false;
  for (const part of readXml(xml)) {
    if (typeof part === 'string') {
      if (inFailure && test && test.message.length < MAX_MESSAGE) test.message += part;
      continue;
    }
    const { name, attributes, closing, empty } = part;
    if (name === 'testsuite') {
      if (closing) groups.pop();
      else if (!empty) groups.push(attributes.name ?? '');
    } else if (name === 'testcase') {
      if (!closing) test = { name: attributes.name ?? '', outcome: 'passed', message: '' };
      if (test && (closing || empty)) {
        results.push(result(test.name, groups, test.outcome, test.message));
        test = null;
      }
    } else if (test && (name === 'failure' || name === 'error')) {
      inFailure = !closing && !empty;
      if (closing) continue;
      test.outcome = 'failed';
      if (attributes.message) test.message += `${attributes.message}\n`;
    } else if (test && name === 'skipped' && test.outcome === 'passed') test.outcome = 'skipped';
  }
  return results;
}

/** What `dotnet test` writes. */
function readTrx(xml: string): TestResult[] {
  const results: TestResult[] = [];
  let inMessage = false;
  for (const part of readXml(xml)) {
    if (typeof part === 'string') {
      const last = results.at(-1);
      if (inMessage && last?.outcome === 'failed') last.message = (last.message + part).slice(0, MAX_MESSAGE);
      continue;
    }
    if (part.name === 'Message') inMessage = !part.closing && !part.empty;
    if (part.name !== 'UnitTestResult' || part.closing) continue;
    const { testName = '', outcome = '' } = part.attributes;
    results.push(result(testName, [], outcome === 'Passed' ? 'passed' : outcome === 'NotExecuted' ? 'skipped' : 'failed'));
  }
  return results;
}

interface JestReport {
  testResults: { message?: string; assertionResults: { title: string; ancestorTitles?: string[]; status: string; failureMessages?: string[] | null }[] }[];
}
interface MochaReport {
  tests: { title: string; fullTitle: string; err?: { message?: string } }[];
  pending: { fullTitle: string }[];
  failures: { fullTitle: string }[];
}

/** Of Jest and Vitest, which use the same format, or of Mocha. */
function readJson(text: string): TestResult[] | null {
  const report = JSON.parse(text) as Partial<JestReport & MochaReport> | null;
  if (Array.isArray(report?.testResults)) {
    return report.testResults.flatMap(({ assertionResults }) =>
      assertionResults.map(({ title, ancestorTitles = [], status, failureMessages }) =>
        result(title, ancestorTitles, status === 'passed' ? 'passed' : status === 'failed' ? 'failed' : 'skipped', failureMessages?.join('\n')),
      ),
    );
  }
  if (Array.isArray(report?.tests) && Array.isArray(report.failures) && Array.isArray(report.pending)) {
    const [failed, skipped] = [report.failures, report.pending].map((list) => new Set(list.map(({ fullTitle }) => fullTitle)));
    return report.tests.map(({ title, fullTitle, err }) => result(title, [fullTitle], failed!.has(fullTitle) ? 'failed' : skipped!.has(fullTitle) ? 'skipped' : 'passed', err?.message));
  }
  return null;
}

/** The tests in a report, whatever wrote it. null when it is not one, or is damaged. */
export function readReport(text: string): TestResult[] | null {
  const start = text.replace(/^\uFEFF/, '').trimStart();
  try {
    if (start.startsWith('{')) return readJson(start);
    if (/<testsuites?[\s>]/.test(start)) return readJunit(start);
    return /<TestRun[\s>]/.test(start) ? readTrx(start) : null;
  } catch {
    return null;
  }
}

/** One result for each scenario: a failure counts more than a success, and that more than a skip. */
export function byScenario(tests: TestResult[]): Map<number, { outcome: Outcome; message: string }> {
  const weight: Record<Outcome, number> = { skipped: 0, passed: 1, failed: 2 };
  const found = new Map<number, { outcome: Outcome; message: string }>();
  for (const { numbers, outcome, message } of tests) {
    for (const number of numbers) {
      const known = found.get(number);
      if (!known || weight[outcome] > weight[known.outcome]) found.set(number, { outcome, message });
    }
  }
  return found;
}
