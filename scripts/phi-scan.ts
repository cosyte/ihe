#!/usr/bin/env tsx
/**
 * `@cosyte/ihe` PHI scanner: the CI / pre-commit half of the PHI commit-gate.
 *
 * ===========================================================================
 * WHAT IS IN THIS FILE, AND WHAT IS NOT.
 *
 * The MACHINERY is `@cosyte/script-utils/phi-scan`, a devDependency: argument
 * parsing, the allow-list and override log, target enumeration on all three
 * routes, the union of the working-tree walk with the bytes git carries, content
 * deduplication, THE COMPLETENESS RULE, every refusal, and the cross-cutting
 * SSN/email FLOOR. Read that module's docblock for what each rule closes and
 * what it costs; nothing is restated here, because a claim written down twice is
 * a claim that drifts.
 *
 * IT IS A DEPENDENCY AND NOT A COPY, AND THAT IS THE POINT. This file used to
 * carry the whole engine, and `scripts/parser-template/` is a SCAFFOLD rather
 * than a dependency, so every parser repo held its own copy. A newly-found
 * escape therefore cost one pull request and one adversarial review PER REPO,
 * and three escape classes have been paid for that way already. Now it costs one
 * pull request in `cosyte/config` and a version bump here.
 *
 * WHAT STAYS LOCAL is what genuinely differs: THE FIVE PER-REPO AXES below, and
 * the STANDARD-SPECIFIC FIELD DETECTION in `IHE_DETECTOR` at the bottom of this
 * file.
 * ===========================================================================
 *
 * ===========================================================================
 * WHAT THE IHE FIELD DETECTORS READ, AND WHAT THEY DO NOT.
 *
 *   On top of the floor (a dashed Social Security number shape and an email at
 *   an undeclared domain, over every file), one plug-in, `IHE_DETECTOR`, reads
 *   the places IHE ITI messages carry a patient's details, in every file the
 *   scan reads:
 *
 *     sourcePatientInfo/PID-n   a value of the XDS `sourcePatientInfo` slot,
 *                               read as the HL7 v2 PID field it names: names in
 *                               PID-5, PID-6 and PID-9, the birth date in PID-7,
 *                               ids in PID-2, PID-3, PID-4, PID-18 and PID-20,
 *                               the SSN in PID-19, the address in PID-11, and
 *                               phone numbers in PID-13 and PID-14
 *     Slot/Value                any other ebRIM slot value holding an id with
 *                               an assigning authority (`id^^^&oid&ISO`), the
 *                               shape of `sourcePatientId` and of the patient id
 *                               parameters of a stored query
 *     ExternalIdentifier@value  the same id shape in an ebRIM external
 *                               identifier (the XDS `patientId`)
 *     name/given, name/family,  HL7 v3 person-name parts (PIX, PDQ and XCPD),
 *     name                      query parameters included
 *     birthTime@value,          an HL7 v3 birth time, and the PDQ birth time
 *     livingSubjectBirthTime/   query parameter
 *     value@value
 *     id@extension,             an HL7 v3 id with an extension inside
 *     value@extension           `patient`, `patientPerson`, `livingSubjectId`
 *                               or `patientIdentifier`: the root is its
 *                               assigning authority, and the SSN root raises
 *                               the SSN rule
 *     streetAddressLine, city,  HL7 v3 address parts, query parameters included
 *     postalCode
 *     telecom@value,            an HL7 v3 phone number, and the PDQ telecom
 *     patientTelecom/value@value query parameter
 *
 *   Each value is compared with `scripts/phi-allow-list.txt` (`NAME`, `DOB`,
 *   `ID`, `ADDR`, `CITY`, `ZIP`), and a phone number passes only inside the
 *   fictional block 555-0100 to 555-0199 (`PHONE` declares one). Character
 *   references and CDATA are decoded first, so `&#66;` cannot carry a name
 *   past the comparison. A finding is a declared place and a rule from the
 *   engine's set, and the engine prints its own sentence for the rule, so no
 *   finding can carry the text it matched.
 *
 *   IT DOES NOT CATCH: a provider's name in `authorPerson`,
 *   `legalAuthenticator` or `intendedRecipient`; a street with no leading
 *   house number; a patient id with no assigning authority outside PID-2,
 *   PID-3, PID-4, PID-18 and PID-20; an HL7 v3 id outside the four elements
 *   named above; free text in a document's content or in a `Description` or
 *   `Name` localized string; and any value in a message the XML matching
 *   cannot read, such as one split across string concatenation in source.
 *   A green `pnpm phi-scan` means none of these shapes was found, not that a
 *   file holds no patient data.
 *
 *   The mechanism for declaring genuinely synthetic values is the allow-list
 *   (`scripts/phi-allow-list.txt`). A whole-file bypass (`--allow-fixture
 *   <path>`) still exists and still needs a logged entry in
 *   `phi-scan-overrides.md`, but it is RECORDED AND REFUSED rather than
 *   honored: it cannot reach exit 0 in any mode. So every detector here
 *   consults the allow-list, or a hit would have no remedy at all.
 * ===========================================================================
 *
 * ===========================================================================
 * EXIT CONTRACT, DEFINED HERE AND NOT INHERITED. A scaffolded parser has no
 * history, so this file STATES its contract rather than acquiring one by
 * accident:
 *
 *   0  the scan ran, READ EVERY TARGET IT ENUMERATED, and found nothing.
 *   1  HITS. Reserved for "this corpus contains something that looks like PHI".
 *      It is NOT exclusive: an allow-list, or an override log, that EXISTS but
 *      cannot be READ throws a plain `Error` and takes node's own exit 1, which
 *      a caller reads as "hits found". The engine names that escape rather than
 *      claiming to have closed it.
 *   2  EVERY STATE THE ENGINE RAISES IN WHICH THE SCAN CANNOT ACCOUNT FOR
 *      SOMETHING. The full list is in the engine's `run()` docblock.
 *
 * 1 IS RESERVED BECAUSE CI AND THE PRE-COMMIT HOOK BRANCH ON THE CODE. A caller
 * must be able to tell "PHI was found here" from "this scan is not trustworthy".
 *
 * DO NOT PORT THESE NUMBERS INTO, OR OUT OF, A SIBLING PARSER. The `@cosyte/*`
 * scanners do not agree on them and are not required to. Carrying a number
 * across a repo boundary is how a caller ends up branching on a meaning that
 * repo never assigned. That is why the engine has no default for them.
 * ===========================================================================
 */

import {
  runPhiScan,
  type AllowList,
  type PhiDetector,
  type PhiFinding,
  type PhiRule,
} from "@cosyte/script-utils/phi-scan";

// ===========================================================================
// ██  THE FIVE PER-REPO AXES  ███████████████████████████████████████████████
// ===========================================================================
//
// A PORT IS NOT A COPY. Five things genuinely differ between the sibling
// `@cosyte/*` scanners, and every one of them is a PARAMETER of the shared
// engine rather than a fork of it. Re-derive each one HERE:
//
//   1. EXIT CODES        `EXIT_CODES`. No default exists, deliberately.
//   2. ROOTS+EXCLUSIONS  `SCAN_ROOTS`, `EXCLUDED_PATHS`, and the READ filter.
//   3. `--staged` SCOPE  `isStagedReadable`.
//   4. GITLINKS          `regularBlobModes`, defaulted by the engine to git's
//                        two regular-blob modes. Nothing to set here.
//   5. EOL NORMALIZATION No parameter: the engine's walk/index deduplication is
//                        BY CONTENT, so a repo whose index carries LF and whose
//                        working tree carries CRLF scans BOTH forms. It is
//                        listed because a port must CHECK it, not skip it.
// ===========================================================================

/** AXIS 1: this repo's exit contract, stated in the header block above. */
const EXIT_CODES = { clean: 0, hits: 1, refuse: 2 } as const;

/**
 * AXIS 2: the roots `all` mode walks.
 *
 * THE WHOLE REPOSITORY, AND THAT IS A DELIBERATE STARTING POINT RATHER THAN A
 * PLACEHOLDER. This template used to ship `["test/fixtures", "src"]`, which was
 * measured against a fresh scaffold: 35 tracked files, ONE of them in scope, so
 * a tracked `test/leak.test.ts` carrying a dashed SSN exited 0 on the sweep. A
 * scaffolded repo has not yet decided what its corpus is, so the only honest
 * scope is everything, and the engine prunes gitignored directories during
 * descent and skips `.git` by name so that costs nothing on a fresh tree.
 *
 * BE EXACT ABOUT WHAT "EVERYTHING" READS. The engine's default read filter
 * reads every file, Markdown included, so the sweep reads every tracked file
 * except the ONE entry in `EXCLUDED_PATHS` below. Markdown used to be dropped by
 * that default on both sweeping routes; the boundary is the engine's, and it is
 * named here so this constant is not read as a claim that nothing is left out.
 *
 * 🛑 NARROWING THIS IS A SCOPE DECISION AND IT IS THE AXIS MOST LIKELY TO BE
 * WRONG. If you narrow it, measure what the narrowing STOPS reading rather than
 * assuming it stops reading nothing. WHAT IT NO LONGER NARROWS IS THE INDEX:
 * `all` mode reads the bytes git carries at EVERY tracked path, whatever the
 * roots say, because a root list is the WALK's scope and the index answers what
 * this repository CARRIES. So narrowing this stops the sweep opening UNTRACKED
 * files outside the roots, and a sibling that widened its walk found tracked
 * files that had never been opened by either route.
 */
const SCAN_ROOTS: readonly string[] = ["."];

/**
 * AXIS 2 (the subtractive half): repo-relative paths NO route reads: not the
 * walk, not the index union, not `--staged`.
 *
 * 🛑 EXCLUDE A LITERAL PATH, NEVER A CLASS. It is tempting to write a predicate
 * ("skip binary blobs", "skip generated files") because it needs no
 * maintenance. A sibling measured what that costs: two of its hand-written
 * sources embed NUL bytes as HMAC domain separators, so git's own binary
 * heuristic calls them binary and a "binary blob" predicate would have dropped
 * them out of the corpus silently. A literal path is reviewable in a diff; a
 * class quietly grows new members.
 *
 * AN ENTRY HERE IS A FILE THE SCAN HAS NO VERDICT ABOUT, so each one carries a
 * comment saying why.
 */
const EXCLUDED_PATHS: ReadonlySet<string> = new Set<string>([
  // The scanner's OWN unit test. It must carry violator-shaped values to prove
  // the floor catches them, so it is a deliberate violator source rather than a
  // fixture: scanning it would report the test's inputs as findings on every
  // run. It is excluded by literal path so that the exclusion is visible in a
  // diff, and it is the ONLY file this template excludes.
  "test/scripts/phi-scan.test.ts",
]);

/**
 * AXIS 3: the READ half of scope for `--staged`, i.e. which regular blobs a
 * COMMIT is blocked on.
 *
 * IT MIRRORS THE SWEEP'S READ FILTER: every file, Markdown included. It used to
 * be `test/fixtures/ | src/**.ts`, which on a fresh scaffold covers ONE file, so
 * a developer could commit a tracked test carrying a dashed SSN and the hook
 * passed it green. It then dropped Markdown, as the engine's sweep did; the
 * engine's sweep now reads Markdown, so the commit route reads it too and the
 * two routes keep one boundary.
 *
 * WHAT IT DOES NOT DECIDE: whether a staged symbolic link or gitlink is refused.
 * The engine refuses every staged entry that is not a regular blob, wherever it
 * sits, as `all` mode does, because a link's name is no evidence about what is
 * on the other side of it.
 */
function isStagedReadable(_relPath: string): boolean {
  return true;
}

// ===========================================================================
// ██  THE IHE FIELD DETECTORS  ██████████████████████████████████████████████
// ===========================================================================
//
// What each place reads, and what this does not catch, is in the header block
// at the top of this file.
// ===========================================================================

/** The HL7 v3 OID of a United States Social Security number. */
const SSN_ROOT_OID = "2.16.840.1.113883.4.1";

/** Honorific, degree and suffix words in a name, which identify nobody. */
const NAME_NOISE_TOKENS: ReadonlySet<string> = new Set([
  "MD",
  "DO",
  "DR",
  "MR",
  "MRS",
  "MS",
  "MISS",
  "JR",
  "SR",
  "II",
  "III",
  "IV",
  "RN",
  "NP",
  "PA",
  "PHD",
  "DDS",
  "DMD",
  "ESQ",
  "PROF",
  "FNP",
  "APRN",
]);

/** The PID fields of a `sourcePatientInfo` value, by what each one carries. */
const PID_NAME_FIELDS: readonly number[] = [5, 6, 9];
const PID_DOB_FIELDS: readonly number[] = [7];
const PID_ID_FIELDS: readonly number[] = [2, 3, 4, 18, 20];
const PID_SSN_FIELDS: readonly number[] = [19];
const PID_ADDRESS_FIELDS: readonly number[] = [11];
const PID_PHONE_FIELDS: readonly number[] = [13, 14];

const PID_FIELDS: readonly number[] = [
  ...PID_NAME_FIELDS,
  ...PID_DOB_FIELDS,
  ...PID_ID_FIELDS,
  ...PID_SSN_FIELDS,
  ...PID_ADDRESS_FIELDS,
  ...PID_PHONE_FIELDS,
].sort((x, y) => x - y);

/** Every place the plug-in may name, declared to the engine before any file is read. */
const PLACES: readonly string[] = [
  ...PID_FIELDS.map((n) => `sourcePatientInfo/PID-${String(n)}`),
  "Slot/Value",
  "ExternalIdentifier@value",
  "name/given",
  "name/family",
  "name",
  "birthTime@value",
  "livingSubjectBirthTime/value@value",
  "id@extension",
  "value@extension",
  "streetAddressLine",
  "city",
  "postalCode",
  "telecom@value",
  "patientTelecom/value@value",
];

/** The HL7 v3 elements whose `id` or `value` children carry a patient's identifier. */
const V3_PATIENT_ID_CONTAINERS: readonly string[] = [
  "patient",
  "patientPerson",
  "livingSubjectId",
  "patientIdentifier",
];

/** An element's local name, after an optional namespace prefix. */
const PREFIX = "(?:[\\w.-]+:)?";

function safeFromCodePoint(cp: number): string {
  if (!Number.isFinite(cp) || cp < 0 || cp > 0x10ffff) return "";
  try {
    return String.fromCodePoint(cp);
  } catch {
    return "";
  }
}

/**
 * Decode character references and the five predefined entities, so `&#66;` cannot carry a name
 * past the comparison. `&amp;` is decoded last, so a literal `&` is not read twice.
 */
function decodeXmlEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, h: string) => safeFromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_m, d: string) => safeFromCodePoint(parseInt(d, 10)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/**
 * Replace every CDATA section with its inner text. The markers hold no line end, so every line
 * keeps its number.
 */
function stripCdata(text: string): string {
  return text.replace(/<!\[CDATA\[([\s\S]*?)]]>/g, (_m, inner: string) => inner);
}

/** The one-based line of each offset, counting CR LF, CR and LF each as one line end. */
function lineIndex(text: string): (offset: number) => number {
  const starts: number[] = [0];
  for (const m of text.matchAll(/\r\n|\r|\n/g)) starts.push(m.index + m[0].length);
  return (offset) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((starts[mid] ?? 0) <= offset) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
}

/** The attributes of one start-tag body, names unprefixed, values decoded. */
function parseAttrs(tagBody: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tagBody.matchAll(/([\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    const name = (m[1] ?? "").replace(/^[\w.-]+:/, "");
    if (name.length > 0) out[name] = decodeXmlEntities(m[2] ?? m[3] ?? "");
  }
  return out;
}

/** The decoded text of every `<localName>` holding text and no child element, with its offset. */
function* leafTexts(text: string, localName: string): Generator<[string, number]> {
  const re = new RegExp(`<${PREFIX}${localName}\\b[^>]*>([^<]*)</${PREFIX}${localName}\\s*>`, "g");
  for (const m of text.matchAll(re)) {
    const body = m[1];
    if (body !== undefined && body.trim().length > 0) yield [decodeXmlEntities(body), m.index];
  }
}

/** The attributes of every `<localName ...>` start tag, with its offset. */
function* elementTags(
  text: string,
  localName: string,
): Generator<[Record<string, string>, number]> {
  const re = new RegExp(`<${PREFIX}${localName}\\b([^>]*?)/?>`, "g");
  for (const m of text.matchAll(re)) yield [parseAttrs(m[1] ?? ""), m.index];
}

/** The body of every `<localName>...</localName>` element, with the offset the body starts at. */
function* elementBodies(text: string, localName: string): Generator<[string, number]> {
  const re = new RegExp(
    `(<${PREFIX}${localName}\\b[^>]*?(?<!/)>)([\\s\\S]*?)</${PREFIX}${localName}\\s*>`,
    "g",
  );
  for (const m of text.matchAll(re)) yield [m[2] ?? "", m.index + (m[1] ?? "").length];
}

/** Name tokens: a single Latin letter is an initial and dropped; a single CJK character is kept. */
function nameTokens(value: string): string[] {
  const out: string[] = [];
  // An HL7 v2 escape sequence (`\T\`, `\X41\`) is not part of a name.
  for (const raw of value.replace(/\\[^\\]*\\/g, " ").split(/[^\p{L}]+/u)) {
    if (raw.length === 0) continue;
    const isCjk = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/u.test(raw);
    if (raw.length < 2 && !isCjk) continue;
    if (NAME_NOISE_TOKENS.has(raw.toUpperCase())) continue;
    out.push(raw);
  }
  return out;
}

/** True when some name token is not declared by a `NAME` line. */
function hasUndeclaredName(value: string, allow: AllowList): boolean {
  return nameTokens(value).some((tok) => !allow.names.has(tok.toUpperCase()));
}

/** A birth date as `YYYYMMDD`, `YYYYMM` or `YYYY`, or null for a value that is not a date. */
function normalizeDob(value: string): string | null {
  const digits = value.replace(/\D/g, "");
  if (digits.length >= 8) {
    const d = digits.slice(0, 8);
    const month = Number(d.slice(4, 6));
    const day = Number(d.slice(6, 8));
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    return d;
  }
  if (/^\d{6}$/.test(digits)) {
    const month = Number(digits.slice(4, 6));
    if (month < 1 || month > 12) return null;
    return digits;
  }
  if (/^\d{4}$/.test(digits)) return digits;
  return null;
}

/** True when a value is a birth date no `DOB` line declares, as written or normalized. */
function isUndeclaredDob(value: string, allow: AllowList): boolean {
  const dob = normalizeDob(value);
  return dob !== null && !allow.dobs.has(dob) && !allow.dobs.has(value.trim());
}

/** True when an id is declared by an `ID` line, alone or as the whole value it sits in. */
function isDeclaredId(id: string, whole: string, allow: AllowList): boolean {
  return allow.ids.has(id.toUpperCase()) || allow.ids.has(whole.trim().toUpperCase());
}

/** True when a value is a nine-digit SSN no `ID` line declares. */
function isUndeclaredSsn(value: string, allow: AllowList): boolean {
  const digits = value.replace(/\D/g, "");
  return /^\d{9}$/.test(digits) && !allow.ids.has(digits) && !allow.ids.has(value.toUpperCase());
}

/**
 * True when a value dials a number outside the fictional block 555-0100 to 555-0199. A trailing
 * extension is dropped first, and a value with fewer than seven digits is not a phone number.
 */
function isRealPhone(value: string, allow: AllowList): boolean {
  const number = value.replace(/(?:;ext=|\bext\.?|\bx)\s*\d+\s*$/i, "");
  const digits = number.replace(/\D/g, "");
  if (digits.length < 7) return false;
  if (/^55501\d\d$/.test(digits.slice(-7))) return false;
  return !allow.phones.has(digits);
}

/** True when a street, a city or a postal code is not declared by `ADDR`, `CITY` or `ZIP`. */
function streetUndeclared(street: string, allow: AllowList): boolean {
  const s = street.trim();
  return /^\d+\s+\p{L}/u.test(s) && !allow.addresses.has(s.toLowerCase());
}
function cityUndeclared(city: string, allow: AllowList): boolean {
  return nameTokens(city).some((tok) => !allow.cities.has(tok.toUpperCase()));
}
function zipUndeclared(zip: string, allow: AllowList): boolean {
  const z = zip.trim();
  return /^\d{5}(?:-\d{4})?$/.test(z) && !allow.zips.has(z);
}

/** Collects findings once per place, rule and line. */
class Findings {
  readonly list: PhiFinding[] = [];
  private readonly seen = new Set<string>();
  constructor(private readonly lineAt: (offset: number) => number) {}
  add(place: string, rule: PhiRule, offset: number): void {
    const line = this.lineAt(offset);
    const key = `${place}\0${rule}\0${String(line)}`;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    this.list.push({ place, rule, line });
  }
}

/**
 * An HL7 v2 CX value with an assigning authority: an id, two components, then a non-empty fourth.
 * The id stops at a quote, a parenthesis, a comma, white space, `|`, `^` or `&`, so a stored
 * query's quoted list (`('id^^^&oid&ISO')`) yields the id alone.
 */
const CX_WITH_AUTHORITY = /([^\s'"(),|^&]+)\^[^^'"\s(),]*\^[^^'"\s(),]*\^([^^'"\s(),]+)/g;

/** One `sourcePatientInfo` value: `PID-<n>|<field>`. */
function checkPidValue(value: string, at: number, allow: AllowList, out: Findings): void {
  const m = /^\s*PID-(\d+)\|([\s\S]*)$/i.exec(value);
  if (m === null) return;
  const n = Number(m[1]);
  const field = m[2] ?? "";
  const place = `sourcePatientInfo/PID-${String(n)}`;
  for (const rep of field.split("~")) {
    const comps = rep.split("^");
    if (PID_NAME_FIELDS.includes(n)) {
      if (comps.slice(0, 3).some((c) => hasUndeclaredName(c, allow))) out.add(place, "name", at);
    } else if (PID_DOB_FIELDS.includes(n)) {
      if (isUndeclaredDob(comps[0] ?? "", allow)) out.add(place, "birth-date", at);
    } else if (PID_ID_FIELDS.includes(n)) {
      const id = (comps[0] ?? "").trim();
      if (id.length > 0 && !isDeclaredId(id, rep, allow)) out.add(place, "identifier", at);
    } else if (PID_SSN_FIELDS.includes(n)) {
      if (isUndeclaredSsn(rep.trim(), allow)) out.add(place, "ssn", at);
    } else if (PID_ADDRESS_FIELDS.includes(n)) {
      if (
        streetUndeclared(comps[0] ?? "", allow) ||
        streetUndeclared(comps[1] ?? "", allow) ||
        cityUndeclared(comps[2] ?? "", allow) ||
        zipUndeclared(comps[4] ?? "", allow)
      ) {
        out.add(place, "address", at);
      }
    } else if (PID_PHONE_FIELDS.includes(n)) {
      // An XTN: the formatted number first, else country, area and local number.
      const formatted = comps[0] ?? "";
      const number = /\d/.test(formatted)
        ? formatted
        : `${comps[4] ?? ""}${comps[5] ?? ""}${comps[6] ?? ""}`;
      if (isRealPhone(number, allow)) out.add(place, "phone", at);
    }
  }
}

/** True when some CX id with an assigning authority in `value` is not declared by an `ID` line. */
function hasUndeclaredCx(value: string, allow: AllowList): boolean {
  for (const m of value.matchAll(CX_WITH_AUTHORITY)) {
    if (!isDeclaredId(m[1] ?? "", m[0], allow)) return true;
  }
  return false;
}

/** The ebRIM slots and external identifiers of one file. */
function ebRimFindings(text: string, allow: AllowList, out: Findings): void {
  for (const [body, bodyAt] of elementBodies(text, "Slot")) {
    const open = text.lastIndexOf("<", bodyAt - 1);
    const slotName = parseAttrs(text.slice(open, bodyAt))["name"] ?? "";
    const isSourcePatientInfo = slotName === "sourcePatientInfo";
    for (const [value, at] of leafTexts(body, "Value")) {
      if (isSourcePatientInfo) checkPidValue(value, bodyAt + at, allow, out);
      else if (hasUndeclaredCx(value, allow)) out.add("Slot/Value", "identifier", bodyAt + at);
    }
  }
  for (const [attrs, at] of elementTags(text, "ExternalIdentifier")) {
    if (hasUndeclaredCx(attrs["value"] ?? "", allow)) {
      out.add("ExternalIdentifier@value", "identifier", at);
    }
  }
}

/** The HL7 v3 patient elements of one file. */
function v3Findings(text: string, allow: AllowList, out: Findings): void {
  for (const part of ["given", "family"] as const) {
    for (const [body, at] of leafTexts(text, part)) {
      if (hasUndeclaredName(body, allow)) out.add(`name/${part}`, "name", at);
    }
  }
  for (const [body, at] of leafTexts(text, "name")) {
    if (hasUndeclaredName(body, allow)) out.add("name", "name", at);
  }

  for (const [attrs, at] of elementTags(text, "birthTime")) {
    if (isUndeclaredDob(attrs["value"] ?? "", allow)) out.add("birthTime@value", "birth-date", at);
  }
  for (const [body, bodyAt] of elementBodies(text, "livingSubjectBirthTime")) {
    for (const [attrs, at] of elementTags(body, "value")) {
      if (isUndeclaredDob(attrs["value"] ?? "", allow)) {
        out.add("livingSubjectBirthTime/value@value", "birth-date", bodyAt + at);
      }
    }
  }

  for (const container of V3_PATIENT_ID_CONTAINERS) {
    for (const [body, bodyAt] of elementBodies(text, container)) {
      for (const tag of ["id", "value"] as const) {
        for (const [attrs, at] of elementTags(body, tag)) {
          const ext = (attrs["extension"] ?? "").trim();
          if (ext.length === 0) continue;
          const place = `${tag}@extension`;
          if ((attrs["root"] ?? "").trim() === SSN_ROOT_OID) {
            if (isUndeclaredSsn(ext, allow)) out.add(place, "ssn", bodyAt + at);
          } else if (!isDeclaredId(ext, ext, allow)) {
            out.add(place, "identifier", bodyAt + at);
          }
        }
      }
    }
  }

  for (const [body, at] of leafTexts(text, "streetAddressLine")) {
    if (streetUndeclared(body, allow)) out.add("streetAddressLine", "address", at);
  }
  for (const [body, at] of leafTexts(text, "city")) {
    if (cityUndeclared(body, allow)) out.add("city", "address", at);
  }
  for (const [body, at] of leafTexts(text, "postalCode")) {
    if (zipUndeclared(body, allow)) out.add("postalCode", "address", at);
  }

  for (const [attrs, at] of elementTags(text, "telecom")) {
    const v = attrs["value"] ?? "";
    if (!/^(?:mailto|https?|fax):/i.test(v) && isRealPhone(v, allow)) {
      out.add("telecom@value", "phone", at);
    }
  }
  for (const [body, bodyAt] of elementBodies(text, "patientTelecom")) {
    for (const [attrs, at] of elementTags(body, "value")) {
      const v = attrs["value"] ?? "";
      if (!/^(?:mailto|https?):/i.test(v) && isRealPhone(v, allow)) {
        out.add("patientTelecom/value@value", "phone", bodyAt + at);
      }
    }
  }
}

/** The IHE field detectors, as one plug-in of the shared engine. */
const IHE_DETECTOR: PhiDetector = {
  name: "ihe",
  places: PLACES,
  detect({ text, allow }) {
    const plain = stripCdata(text);
    const out = new Findings(lineIndex(plain));
    ebRimFindings(plain, allow, out);
    v3Findings(plain, allow, out);
    return out.list;
  },
};

process.exit(
  runPhiScan({
    exitCodes: EXIT_CODES,
    scanRoots: SCAN_ROOTS,
    excludedPaths: EXCLUDED_PATHS,
    isStagedReadable,
    detectors: [IHE_DETECTOR],
    // `isWalkReadable` is deliberately NOT set: the engine's default reads
    // every file, Markdown included, so if that boundary ever moves it moves
    // for every repo at once through a version bump. Override it here only
    // with a measured reason written down beside the override.
  }),
);
