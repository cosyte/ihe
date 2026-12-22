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
 *     sourcePatientInfo/PID-n   a slot value holding a `PID-<n>|` marker, the
 *                               shape of the XDS `sourcePatientInfo` slot (in
 *                               any slot, so a slot name the reading lost
 *                               cannot hide it), read as the HL7 v2 PID field
 *                               it names: names in
 *                               PID-5, PID-6 and PID-9, the birth date in PID-7,
 *                               ids in PID-2, PID-3, PID-4, PID-18 and PID-20,
 *                               the SSN in PID-19, the address in PID-11, and
 *                               phone numbers in PID-13 and PID-14
 *     Slot/Value                any other slot value holding an id with
 *                               an assigning authority or a type code
 *                               (`id^^^&oid&ISO`, `id^^^^MR`), the shape of
 *                               `sourcePatientId` and of the patient id
 *                               parameters of a stored query
 *     ExternalIdentifier@value  the same id shape in an ebRIM external
 *                               identifier (the XDS `patientId`)
 *     name/given, name/family,  HL7 v3 person-name parts (PIX, PDQ and XCPD),
 *     name                      query parameters included
 *     birthTime@value,          an HL7 v3 birth time (an interval's bounds
 *     livingSubjectBirthTime/   included), and the PDQ birth time query
 *                               parameter
 *     value@value
 *     id@extension,             an HL7 v3 id with an extension inside
 *     value@extension           `patient`, `patientPerson`, `livingSubjectId`
 *                               or `patientIdentifier`: the root is its
 *                               assigning authority, and the SSN root raises
 *                               the SSN rule
 *     streetAddressLine, city,  HL7 v3 address parts, query parameters included
 *     postalCode
 *     telecom@value,            an HL7 v3 phone or fax number, and the PDQ
 *     patientTelecom/value@value telecom query parameter
 *
 *   HOW IT READS. Each file is read once, left to right, as lenient XML: an
 *   element matches by its local name under any prefix and in any letter case,
 *   every attribute of a name is checked (a prefixed one never replaces
 *   another), and a quoted attribute value may hold `>`. Comment and CDATA
 *   markers are dropped and what they held is read, so a comment cannot split
 *   a value out of sight and a commented-out element is still read. When an
 *   element's text outside its comments holds no value, its text is checked
 *   again with their text in place, so a value written only in a comment is
 *   read; a comment beside a value is taken for prose and not read. Broken
 *   quoting is read rather than dropped (see `readTag`): a quoted value with
 *   no closing quote ends at the tag's `>`, an unquoted value runs to white
 *   space, `>`, a quote or `=`, and when a tag's quoting is broken each
 *   attribute check also reads the values its text as written holds for that
 *   name, so a value inside another attribute's quotes is read. Character references are decoded, twice-encoded ones included,
 *   and inside a CDATA section too, in a second reading beside the text as
 *   written; in a `sourcePatientInfo` value the HL7 v2 escapes are decoded
 *   (`\Xhh..\` to its text), while other text between backslashes is kept.
 *   A `PID-<n>|` marker is read wherever it sits in that value. Every step is
 *   linear in the length of the file, so no input can stall the scan.
 *
 *   Each value is compared with `scripts/phi-allow-list.txt` (`NAME`, `DOB`,
 *   `ID`, `ADDR`, `CITY`, `ZIP`), with ASCII-only case folding. A birth date
 *   is read year first or month or day first. Every run of seven or more
 *   digits in a phone value is checked, and passes only as one number whose
 *   last seven digits are in the fictional block 555-0100 to 555-0199
 *   (`PHONE` declares one). A finding is a declared place and a rule from the
 *   engine's set, and the engine prints its own sentence for the rule, so no
 *   finding can carry the text it matched.
 *
 *   IT DOES NOT CATCH: a provider's name in `authorPerson`,
 *   `legalAuthenticator` or `intendedRecipient`; a street with no leading
 *   house number; a date written with a month name; a phone number written
 *   in runs of fewer than seven digits joined by other characters; a patient
 *   id with no assigning authority or type code outside PID-2,
 *   PID-3, PID-4, PID-18 and PID-20; an HL7 v3 id outside the four elements
 *   named above; a value written in a comment beside other text in the same
 *   element; free text in a document's content or in a `Description` or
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

import { realpathSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  runPhiScan,
  type AllowList,
  type PhiDetector,
  type PhiFinding,
  type PhiRule,
  type PhiScanConfig,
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

/** The HL7 v3 elements whose `id` or `value` descendants carry a patient's identifier. */
const V3_PATIENT_ID_CONTAINERS: ReadonlySet<string> = new Set([
  "patient",
  "patientperson",
  "livingsubjectid",
  "patientidentifier",
]);

// ---------------------------------------------------------------------------
// Text helpers. Every one is a single left-to-right pass, so the time a file
// costs grows in proportion to its length whatever it holds.
// ---------------------------------------------------------------------------

/** Upper-case ASCII letters only, as the allow-list is written: `ſ` must not become `S`. */
function asciiUpper(s: string): string {
  return s.replace(/[a-z]+/g, (m) => m.toUpperCase());
}

/** Lower-case ASCII letters only. */
function asciiLower(s: string): string {
  return s.replace(/[A-Z]+/g, (m) => m.toLowerCase());
}

function safeFromCodePoint(cp: number): string {
  if (!Number.isFinite(cp) || cp < 0 || cp > 0x10ffff) return "";
  try {
    return String.fromCodePoint(cp);
  } catch {
    return "";
  }
}

const REFERENCE = /&(?:#[xX]([0-9a-fA-F]{1,8})|#(\d{1,8})|(lt|gt|amp|quot|apos));/g;
const NAMED: Readonly<Record<string, string>> = {
  lt: "<",
  gt: ">",
  amp: "&",
  quot: '"',
  apos: "'",
};

/**
 * Decode character references and the five predefined entities, in one pass, and again while the
 * text still changes (three passes at most), so a reference encoded twice (`&amp;#66;`) is read as
 * the letter it spells.
 */
function decodeXml(s: string): string {
  let out = s;
  for (let pass = 0; pass < 3 && out.includes("&"); pass += 1) {
    const next = out.replace(REFERENCE, (_m, hex?: string, dec?: string, named?: string) => {
      if (hex !== undefined) return safeFromCodePoint(parseInt(hex, 16));
      if (dec !== undefined) return safeFromCodePoint(parseInt(dec, 10));
      return NAMED[named ?? ""] ?? "";
    });
    if (next === out) break;
    out = next;
  }
  return out;
}

/** The bytes a `\Xhh..\` escape spells, read as UTF-8. */
function decodeHex(hex: string): string {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = parseInt(hex.slice(2 * i, 2 * i + 2), 16);
  return new TextDecoder().decode(bytes);
}

/**
 * Decode the HL7 v2 escapes in one component: `\F\ \S\ \T\ \R\ \E\` to the delimiter each names,
 * `\Xhh..\` to the text its bytes spell, a formatting command (`\.br\`, `\H\`, `\N\`) and a
 * character set switch (`\Cxxyy\`, `\Mxxyyzz\`) to a space. Any other text between two
 * backslashes is not an escape, and is kept.
 */
function decodeV2(s: string): string {
  if (!s.includes("\\")) return s;
  return s.replace(/\\([^\\]*)\\/g, (_m, body: string) => {
    switch (body) {
      case "F":
        return "|";
      case "S":
        return "^";
      case "T":
        return "&";
      case "R":
        return "~";
      case "E":
        return "\\";
      case "H":
      case "N":
        return " ";
      default:
        break;
    }
    if (/^X(?:[0-9A-Fa-f]{2})+$/.test(body)) return decodeHex(body.slice(1));
    if (/^\.[a-z]{2}[+-]?\d*$/i.test(body)) return " ";
    if (/^(?:C[0-9A-Fa-f]{4}|M[0-9A-Fa-f]{6})$/.test(body)) return " ";
    return body;
  });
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

// ---------------------------------------------------------------------------
// A tolerant XML reading, in one pass.
// ---------------------------------------------------------------------------

/** An attribute: its local name, ASCII lower-cased, and its decoded value. */
interface Attr {
  readonly local: string;
  readonly value: string;
}

/**
 * An element: its local name, ASCII lower-cased, its attributes, and three readings of its own
 * text. `text` drops comments, so a comment cannot split a value, and keeps a CDATA section as
 * written. `decoded` is `text` with the character references in its CDATA sections decoded.
 * `commented` is `decoded` with what each comment holds kept in place, so a value written only
 * inside a comment is read too. See `readings` for when each is checked.
 */
interface Element {
  readonly local: string;
  readonly attrs: readonly Attr[];
  readonly offset: number;
  text: string;
  decoded: string;
  commented: string;
  readonly children: Element[];
  /** The start tag as written, when its quoting is broken, else null. See `readTag`. */
  readonly raw: string | null;
}

/** Append text to every reading of an element. */
function addText(el: Element, s: string): void {
  el.text += s;
  el.decoded += s;
  el.commented += s;
}

/**
 * The distinct readings of an element's own text, each checked on its own. `text` and `decoded`
 * always. `commented` only when the text outside comments holds no value of its own (it is blank,
 * or holds nothing but `PID-<n>|` markers): a comment beside a value is usually prose about it
 * (`Avery<!-- the family name -->`), and prose read as a name would flag a synthetic value.
 */
function readings(el: Element): string[] {
  const out = [el.text];
  if (el.decoded !== el.text) out.push(el.decoded);
  const own = el.decoded.replace(PID_START, "").trim();
  if (own.length === 0 && el.commented !== el.decoded) out.push(el.commented);
  return out;
}

/** The local name of a qualified name, after any prefix, ASCII lower-cased. */
function localName(qname: string): string {
  return asciiLower(qname.slice(qname.lastIndexOf(":") + 1));
}

/** True for a character that ends a name in a tag. */
function endsName(c: string): boolean {
  return /[\s/>=<"']/.test(c);
}

/** A start or end tag read at `<`, or null when the text there is not one. */
interface Tag {
  readonly close: boolean;
  readonly selfClosing: boolean;
  readonly local: string;
  readonly attrs: Attr[];
  /** The offset just past the tag's `>`. */
  readonly end: number;
  /** The tag as written, kept only when its quoting is broken, else null. */
  readonly raw: string | null;
}

/**
 * Read the tag that starts at `src[at] === "<"`. A quoted attribute value may hold `>`. A tag never
 * runs past the next `<`: an XML tag cannot hold one, so meeting it means this was not a tag, and
 * the scan of a failed tag stops where the next attempt starts, which keeps the whole reading
 * linear.
 *
 * Broken quoting is read rather than dropped. A quoted value with no closing quote before the next
 * `<` ends at its first `>`, which ends the tag (`name="sourcePatientInfo>`). An unquoted value runs
 * to white space, `>`, a quote or `=`, so it may hold `/`. And a tag whose quoting is broken (an
 * unquoted value, a value with no closing quote, a closing quote with text right after it, a quote
 * with no name before it) keeps its text as written in `raw`, for the checks that can read a value
 * out of it.
 */
function readTag(src: string, at: number, n: number): Tag | null {
  let broken = false;
  let j = at + 1;
  const close = src[j] === "/";
  if (close) j += 1;
  const nameStart = j;
  while (j < n && !endsName(src[j] ?? "")) j += 1;
  if (j === nameStart) return null;
  const local = localName(src.slice(nameStart, j));
  const attrs: Attr[] = [];
  const done = (selfClosing: boolean, end: number): Tag => ({
    close,
    selfClosing,
    local,
    attrs,
    end,
    raw: broken ? src.slice(at, end) : null,
  });
  for (;;) {
    while (j < n && /\s/.test(src[j] ?? "")) j += 1;
    if (j >= n) return null;
    const c = src[j];
    if (c === "<") return null;
    if (c === ">") return done(false, j + 1);
    if (c === "/" && src[j + 1] === ">") return done(true, j + 2);
    const attrStart = j;
    while (j < n && !endsName(src[j] ?? "")) j += 1;
    if (j === attrStart) {
      // A stray `/`, `=` or quote with no name before it: step over it.
      if (c === '"' || c === "'") broken = true;
      j += 1;
      continue;
    }
    const attrLocal = localName(src.slice(attrStart, j));
    while (j < n && /\s/.test(src[j] ?? "")) j += 1;
    if (src[j] !== "=") continue;
    j += 1;
    while (j < n && /\s/.test(src[j] ?? "")) j += 1;
    const q = src[j];
    let value: string;
    if (q === '"' || q === "'") {
      const valueStart = j + 1;
      j = valueStart;
      while (j < n && src[j] !== q && src[j] !== "<") j += 1;
      if (j >= n || src[j] === "<") {
        // No closing quote: the value ends at its first `>`, and so does the tag.
        let gt = valueStart;
        while (gt < j && src[gt] !== ">") gt += 1;
        if (gt === j) return null;
        broken = true;
        const selfClosing = gt > valueStart && src[gt - 1] === "/";
        attrs.push({
          local: attrLocal,
          value: decodeXml(src.slice(valueStart, gt - Number(selfClosing))),
        });
        return done(selfClosing, gt + 1);
      }
      value = src.slice(valueStart, j);
      j += 1;
      if (j < n && !/[\s/>]/.test(src[j] ?? "")) broken = true;
    } else {
      // An unquoted value is not XML. It runs to white space, `<`, `>`, a quote or `=`, so it may
      // hold `/` but cannot swallow the attribute after it.
      broken = true;
      const valueStart = j;
      while (j < n && !/[\s<>"'=]/.test(src[j] ?? "")) j += 1;
      // A `/` right before the `>` closes the tag rather than ending the value.
      if (src[j] === ">" && j > valueStart && src[j - 1] === "/") j -= 1;
      value = src.slice(valueStart, j);
    }
    attrs.push({ local: attrLocal, value: decodeXml(value) });
  }
}

/**
 * Read `src[from..to)` leniently, in one pass, into `root`. Text goes to the open element's own
 * text; a `<` that does not start a tag is text. An end tag with no open element of its name is
 * ignored, and one with an open element closes everything opened after it.
 *
 * A comment is not text in `text`, so a comment cannot split a value (`Brix<!-- -->ley` reads as
 * one name) or sit in front of one. Its own text is kept in place in `commented`, so a value written
 * only inside a comment is still read, and what it holds is read for elements, so a commented-out
 * patient is still scanned. A CDATA section is text, read as written, and is read for elements as well, so a
 * message carried inside one is scanned. An opening marker with no closing marker after it is
 * stepped over. Neither section can hold its own closing marker, so the nesting is shallow and the
 * whole reading stays linear in the length of the file.
 */
/**
 * `src.indexOf(marker, q)` for queries made at rising positions, each part of `src` searched once:
 * a later query below the last answer reuses it. Without it, many opening markers with no closing
 * one would each search to the end of the file.
 */
function nextFinder(src: string, marker: string): (q: number) => number {
  let lastQuery = -1;
  let lastAnswer = -1;
  return (q) => {
    if (lastQuery !== -1 && q >= lastQuery && (lastAnswer === -1 || lastAnswer >= q)) {
      return lastAnswer;
    }
    lastQuery = q;
    lastAnswer = src.indexOf(marker, q);
    return lastAnswer;
  };
}

/** The closing-marker finders one document's reading shares. */
interface Closers {
  readonly comment: (q: number) => number;
  readonly cdata: (q: number) => number;
}

function readInto(src: string, from: number, to: number, root: Element, closers: Closers): void {
  const stack: Element[] = [root];
  const openCount = new Map<string, number>();
  const top = (): Element => stack[stack.length - 1] ?? root;
  /** The element children land in, for markup inside a comment or CDATA: its text is the caller's. */
  const detached = (): Element => ({
    local: "",
    attrs: [],
    offset: 0,
    text: "",
    decoded: "",
    commented: "",
    children: top().children,
    raw: null,
  });
  let i = from;
  while (i < to) {
    const found = src.indexOf("<", i);
    const lt = found === -1 || found >= to ? -1 : found;
    const textEnd = lt === -1 ? to : lt;
    if (textEnd > i) addText(top(), decodeXml(src.slice(i, textEnd)));
    if (lt === -1) break;
    if (src.startsWith("<!--", lt)) {
      const close = closers.comment(lt + 4);
      if (close === -1 || close + 3 > to) {
        i = lt + 4;
        continue;
      }
      const inner = detached();
      readInto(src, lt + 4, close, inner, closers);
      top().commented += inner.commented;
      i = close + 3;
      continue;
    }
    if (src.startsWith("<![CDATA[", lt)) {
      const close = closers.cdata(lt + 9);
      if (close === -1 || close + 3 > to) {
        i = lt + 9;
        continue;
      }
      // Read as written in `text`, and with its references decoded in the other two readings.
      const section = src.slice(lt + 9, close);
      const decoded = decodeXml(section);
      top().text += section;
      top().decoded += decoded;
      top().commented += decoded;
      readInto(src, lt + 9, close, detached(), closers);
      i = close + 3;
      continue;
    }
    const tag = readTag(src, lt, to);
    if (tag === null) {
      addText(top(), "<");
      i = lt + 1;
      continue;
    }
    i = tag.end;
    if (tag.close) {
      if ((openCount.get(tag.local) ?? 0) === 0) continue;
      for (;;) {
        const popped = stack.pop();
        if (popped === undefined) break;
        openCount.set(popped.local, (openCount.get(popped.local) ?? 1) - 1);
        if (popped.local === tag.local) break;
      }
      continue;
    }
    const el: Element = {
      local: tag.local,
      attrs: tag.attrs,
      offset: lt,
      text: "",
      decoded: "",
      commented: "",
      children: [],
      raw: tag.raw,
    };
    top().children.push(el);
    if (!tag.selfClosing) {
      stack.push(el);
      openCount.set(tag.local, (openCount.get(tag.local) ?? 0) + 1);
    }
  }
}

/** Read a whole document leniently. See `readInto`. */
function readXml(src: string): Element {
  const root: Element = {
    local: "",
    attrs: [],
    offset: 0,
    text: "",
    decoded: "",
    commented: "",
    children: [],
    raw: null,
  };
  readInto(src, 0, src.length, root, {
    comment: nextFinder(src, "-->"),
    cdata: nextFinder(src, "]]>"),
  });
  return root;
}

/** The patterns that find an attribute by name in a tag's text as written, built once per name. */
const RAW_ATTR = new Map<string, RegExp>();

/**
 * Every value written after `<local>=` in a tag's text as written, under any prefix and in any
 * letter case: what follows the `=` up to its closing quote, `<` or `>` when it opens with a
 * quote, else up to white space, a quote, `<` or `>`. This reads a value that sits inside another
 * attribute's quotes, where the attribute reading never sees it.
 */
function rawAttrValues(raw: string, local: string): string[] {
  let re = RAW_ATTR.get(local);
  if (re === undefined) {
    re = new RegExp(
      `(?:^|[\\s"'=:<])${local}\\s*=\\s*(?:"([^"<>]*)|'([^'<>]*)|([^\\s"'<>]*))`,
      "gi",
    );
    RAW_ATTR.set(local, re);
  }
  return [...raw.matchAll(re)].map((m) => decodeXml(m[1] ?? m[2] ?? m[3] ?? ""));
}

/**
 * Every value of an attribute with this local name, prefixed or not: none replaces another. When
 * the tag's quoting is broken, the values its text as written holds for that name are added too.
 */
function attrValues(el: Element, local: string): string[] {
  const values = el.attrs.filter((a) => a.local === local).map((a) => a.value);
  if (el.raw !== null) values.push(...rawAttrValues(el.raw, local));
  return values;
}

// ---------------------------------------------------------------------------
// The value checks, each against the allow-list.
// ---------------------------------------------------------------------------

/** Name tokens: a single Latin letter is an initial and dropped; a single CJK character is kept. */
function nameTokens(value: string): string[] {
  const out: string[] = [];
  for (const raw of value.split(/[^\p{L}]+/u)) {
    if (raw.length === 0) continue;
    const isCjk = /[぀-ヿ㐀-鿿가-힯]/u.test(raw);
    if (raw.length < 2 && !isCjk) continue;
    if (NAME_NOISE_TOKENS.has(asciiUpper(raw))) continue;
    out.push(raw);
  }
  return out;
}

/** True when some name token is not declared by a `NAME` line. */
function hasUndeclaredName(value: string, allow: AllowList): boolean {
  return nameTokens(value).some((tok) => !allow.names.has(asciiUpper(tok)));
}

/** A valid `YYYYMMDD` from its parts, or null. */
function ymd(y: string, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return `${y}${String(m).padStart(2, "0")}${String(d).padStart(2, "0")}`;
}

/**
 * A birth date as `YYYYMMDD`, `YYYYMM` or `YYYY`, or null for a value that is not a date. A date
 * written day or month first (`03/15/1972`, `15.03.1972`) is read too: month first when that is a
 * valid date, else day first.
 */
function normalizeDob(value: string): string | null {
  const v = value.trim();
  const dm = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?!\d)/.exec(v);
  if (dm !== null) {
    const a = Number(dm[1]);
    const b = Number(dm[2]);
    const y = dm[3] ?? "";
    return ymd(y, a, b) ?? ymd(y, b, a);
  }
  const digits = v.replace(/\D/g, "");
  if (digits.length >= 8)
    return ymd(digits.slice(0, 4), Number(digits.slice(4, 6)), Number(digits.slice(6, 8)));
  if (/^\d{6}$/.test(digits)) {
    const month = Number(digits.slice(4, 6));
    if (month < 1 || month > 12) return null;
    return digits;
  }
  if (/^\d{4}$/.test(digits)) return digits;
  return null;
}

/** True when a value is a birth date no `DOB` line declares, normalized or as written. */
function isUndeclaredDob(value: string, allow: AllowList): boolean {
  const dob = normalizeDob(value);
  return dob !== null && !allow.dobs.has(dob) && !allow.dobs.has(value.trim());
}

/** True when an id is declared by an `ID` line, alone or as the whole value it sits in. */
function isDeclaredId(id: string, whole: string, allow: AllowList): boolean {
  return allow.ids.has(asciiUpper(id.trim())) || allow.ids.has(asciiUpper(whole.trim()));
}

/** True when a value holds nine or more digits and no `ID` line declares it. */
function isUndeclaredSsn(value: string, allow: AllowList): boolean {
  const digits = value.replace(/\D/g, "");
  return digits.length >= 9 && !allow.ids.has(digits) && !isDeclaredId(value, value, allow);
}

/** A run of digits a phone number can be written as: digits joined by spaces, dots, dashes, parentheses, `/` or `+`. */
const DIGIT_RUN = /\d(?:[\d\s()./+-]*\d)?/g;

/**
 * True when a value holds a phone number outside the fictional block 555-0100 to 555-0199. Every
 * run of seven or more digits is checked: one passes only when it is one number (at most eleven
 * digits) whose last seven are in the block, or a `PHONE` line declares it. A run of fewer than
 * seven digits, such as an extension, is not a phone number.
 */
function hasRealPhone(value: string, allow: AllowList): boolean {
  for (const m of value.matchAll(DIGIT_RUN)) {
    const digits = m[0].replace(/\D/g, "");
    if (digits.length < 7) continue;
    if (digits.length <= 11 && /^55501\d\d$/.test(digits.slice(-7))) continue;
    if (allow.phones.has(digits)) continue;
    return true;
  }
  return false;
}

/** True when a street, a city or a postal code is not declared by `ADDR`, `CITY` or `ZIP`. */
function streetUndeclared(street: string, allow: AllowList): boolean {
  const s = street.trim();
  return /^\d+[\p{L}\d/-]*\s+\p{L}/u.test(s) && !allow.addresses.has(asciiLower(s));
}
function cityUndeclared(city: string, allow: AllowList): boolean {
  return nameTokens(city).some((tok) => !allow.cities.has(asciiUpper(tok)));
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
 * True when a value holds an HL7 v2 CX id with an assigning authority or an identifier type code
 * (`id^^^&oid&ISO`, `id^^^^MR`) that no `ID` line declares. The value is cut at white space,
 * quotes, parentheses, commas and `~`, so a stored query's quoted list yields each id alone.
 */
function hasUndeclaredCx(value: string, allow: AllowList): boolean {
  for (const piece of value.split(/[\s'"(),~]+/)) {
    const comps = piece.split("^");
    if (comps.length < 4) continue;
    const id = (comps[0] ?? "").trim();
    const scoped = (comps[3] ?? "").trim().length > 0 || (comps[4] ?? "").trim().length > 0;
    if (id.length > 0 && scoped && !isDeclaredId(id, piece, allow)) return true;
  }
  return false;
}

/** Where a `sourcePatientInfo` field starts: `PID-<n>|`, anywhere in the value. */
const PID_START = /PID-(\d+)\s*\|/gi;

/** True when a value holds a `PID-<n>|` marker. */
function hasPidMarker(value: string): boolean {
  return /PID-\d+\s*\|/i.test(value);
}

/**
 * One `sourcePatientInfo` value: `PID-<n>|<field>`. The marker is looked for anywhere in the value,
 * not only at its start, so text in front of it (a nested CDATA marker, an escaped tag) cannot hide
 * the field. The field is read two ways, and both are checked: the first marker's field runs to the
 * end of the value, so a marker inside it (`PID-5|PID-1|...`) cannot end it early; and each later
 * marker's field runs to the marker after it or the end, so a second field in the value is read as
 * the field it names. Both ways read each part of the value at most twice, so the check stays
 * linear: a later field that ran to the end would read the value once per marker.
 */
function checkPidValue(value: string, at: number, allow: AllowList, out: Findings): void {
  const starts = [...value.matchAll(PID_START)];
  const first = starts[0];
  if (first === undefined) return;
  checkPidField(Number(first[1]), value.slice(first.index + first[0].length), at, allow, out);
  starts.slice(1).forEach((m, k) => {
    const end = starts[k + 2]?.index ?? value.length;
    checkPidField(Number(m[1]), value.slice(m.index + m[0].length, end), at, allow, out);
  });
}

/** One field of a `sourcePatientInfo` value, read as the PID field `n`. */
function checkPidField(
  n: number,
  field: string,
  at: number,
  allow: AllowList,
  out: Findings,
): void {
  const place = `sourcePatientInfo/PID-${String(n)}`;
  for (const rep of field.split("~")) {
    const comps = rep.split("^").map(decodeV2);
    const first = comps[0] ?? "";
    if (PID_NAME_FIELDS.includes(n)) {
      if (comps.slice(0, 3).some((c) => hasUndeclaredName(c, allow))) out.add(place, "name", at);
    } else if (PID_DOB_FIELDS.includes(n)) {
      if (isUndeclaredDob(first, allow)) out.add(place, "birth-date", at);
    } else if (PID_ID_FIELDS.includes(n)) {
      if (first.trim().length > 0 && !isDeclaredId(first, rep, allow)) {
        out.add(place, "identifier", at);
      }
    } else if (PID_SSN_FIELDS.includes(n)) {
      if (isUndeclaredSsn(first, allow)) out.add(place, "ssn", at);
    } else if (PID_ADDRESS_FIELDS.includes(n)) {
      if (
        streetUndeclared(first, allow) ||
        streetUndeclared(comps[1] ?? "", allow) ||
        cityUndeclared(comps[2] ?? "", allow) ||
        zipUndeclared(comps[4] ?? "", allow)
      ) {
        out.add(place, "address", at);
      }
    } else if (PID_PHONE_FIELDS.includes(n) && hasRealPhone(comps.join(" ^ "), allow)) {
      out.add(place, "phone", at);
    }
  }
}

/** What an element's ancestors make of it. */
interface Context {
  /** Inside one of `V3_PATIENT_ID_CONTAINERS`. */
  readonly patientIds: boolean;
  /** The birth-time place this element's `value` attributes report, or null. */
  readonly birth: string | null;
  /** Inside a PDQ `patientTelecom` parameter. */
  readonly patientTelecom: boolean;
}

/** True when a telecom value is a web or mail address rather than something dialed. */
function isNotDialed(value: string): boolean {
  return /^\s*(?:mailto|https?|ftp):/i.test(value);
}

/** The values of a telecom-shaped element that may be dialed: not a web or mail address. */
function dialedValues(el: Element): string[] {
  return attrValues(el, "value").filter((v) => !isNotDialed(v));
}

/** The checks one element raises, given what its ancestors make of it. */
function checkElement(el: Element, ctx: Context, allow: AllowList, out: Findings): void {
  const at = el.offset;
  const texts = readings(el);
  switch (el.local) {
    case "given":
    case "family":
      if (texts.some((t) => hasUndeclaredName(t, allow))) out.add(`name/${el.local}`, "name", at);
      break;
    case "name":
      if (texts.some((t) => hasUndeclaredName(t, allow))) out.add("name", "name", at);
      break;
    case "value":
      // A value with a PID marker is read as PID fields, in any slot, so a slot name the reading
      // lost cannot switch the check off. Any other value is read for an id with an authority,
      // in every slot, `sourcePatientInfo` included. (A PID field such as an address can have the
      // shape of an id with an authority, so a PID value is not read that way.)
      for (const t of texts) {
        if (t.trim().length === 0) continue;
        if (hasPidMarker(t)) checkPidValue(t, at, allow, out);
        else if (hasUndeclaredCx(t, allow)) out.add("Slot/Value", "identifier", at);
      }
      break;
    case "externalidentifier":
      if (attrValues(el, "value").some((v) => hasUndeclaredCx(v, allow))) {
        out.add("ExternalIdentifier@value", "identifier", at);
      }
      break;
    case "streetaddressline":
      if (texts.some((t) => streetUndeclared(t, allow)))
        out.add("streetAddressLine", "address", at);
      break;
    case "city":
      if (texts.some((t) => cityUndeclared(t, allow))) out.add("city", "address", at);
      break;
    case "postalcode":
      if (texts.some((t) => zipUndeclared(t, allow))) out.add("postalCode", "address", at);
      break;
    case "telecom":
      if (dialedValues(el).some((v) => hasRealPhone(v, allow))) {
        out.add("telecom@value", "phone", at);
      }
      break;
    default:
      break;
  }
  if (ctx.birth !== null) {
    if (attrValues(el, "value").some((v) => isUndeclaredDob(v, allow))) {
      out.add(ctx.birth, "birth-date", at);
    }
  }
  if (ctx.patientTelecom && el.local === "value") {
    if (dialedValues(el).some((v) => hasRealPhone(v, allow))) {
      out.add("patientTelecom/value@value", "phone", at);
    }
  }
  if (ctx.patientIds && (el.local === "id" || el.local === "value")) {
    const ssnRoot = attrValues(el, "root").some((r) => r.trim() === SSN_ROOT_OID);
    for (const ext of attrValues(el, "extension")) {
      if (ext.trim().length === 0) continue;
      const place = `${el.local}@extension`;
      if (ssnRoot && ext.replace(/\D/g, "").length >= 9) {
        if (isUndeclaredSsn(ext, allow)) out.add(place, "ssn", at);
      } else if (!isDeclaredId(ext, ext, allow)) {
        out.add(place, "identifier", at);
      }
    }
  }
}

/** The context an element gives its own checks and its descendants. */
function contextOf(el: Element, parent: Context): Context {
  let { patientIds, birth, patientTelecom } = parent;
  if (V3_PATIENT_ID_CONTAINERS.has(el.local)) patientIds = true;
  if (el.local === "birthtime") birth = "birthTime@value";
  if (el.local === "livingsubjectbirthtime") birth = "livingSubjectBirthTime/value@value";
  if (el.local === "patienttelecom") patientTelecom = true;
  return { patientIds, birth, patientTelecom };
}

/** The IHE field detectors, as one plug-in of the shared engine. */
const IHE_DETECTOR: PhiDetector = {
  name: "ihe",
  places: PLACES,
  detect({ text, allow }) {
    const root = readXml(text);
    const out = new Findings(lineIndex(text));
    const none: Context = { patientIds: false, birth: null, patientTelecom: false };
    // Depth first, with an explicit stack: a deeply nested file must not overflow the call stack.
    const work: [Element, Context][] = root.children.map((c) => [c, none]);
    work.reverse();
    for (let next = work.pop(); next !== undefined; next = work.pop()) {
      const [el, parent] = next;
      const ctx = contextOf(el, parent);
      checkElement(el, ctx, allow, out);
      for (let k = el.children.length - 1; k >= 0; k -= 1) {
        const child = el.children[k];
        if (child !== undefined) work.push([child, ctx]);
      }
    }
    return out.list;
  },
};

/**
 * One whole scan with this repository's axes: the engine prints its report and this returns the exit
 * code. It keeps nothing between calls, so the gate's own test can run many scans in one process.
 * The command passes no options; a test names the repository to scan and the arguments, which
 * otherwise come from the process.
 *
 * @param options - The repository root and arguments, when not the process's own.
 * @returns 0 clean, 1 hits found, 2 refusal or invocation error.
 * @example
 * scan({ repoRoot: "/tmp/scratch", argv: ["--staged"] });
 */
export function scan(options: Pick<PhiScanConfig, "repoRoot" | "argv"> = {}): number {
  return runPhiScan({
    ...options,
    exitCodes: EXIT_CODES,
    scanRoots: SCAN_ROOTS,
    excludedPaths: EXCLUDED_PATHS,
    isStagedReadable,
    detectors: [IHE_DETECTOR],
    // `isWalkReadable` is deliberately NOT set: the engine's default reads
    // every file, Markdown included, so if that boundary ever moves it moves
    // for every repo at once through a version bump. Override it here only
    // with a measured reason written down beside the override.
  });
}

/**
 * Whether this script is the command, rather than a module that a test or another script imports.
 * The answer is no only when `process.argv[1]` is a file other than this one, as it is in a test
 * runner's worker. A start that names no file, such as standard input or `node --import`, runs it:
 * a scan nobody asked for is seen, and one that did not run would exit 0, which reads as clean.
 */
function invokedAsCommand(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return true;
  try {
    if (!statSync(entry).isFile()) return true;
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return true;
  }
}

if (invokedAsCommand()) process.exit(scan());
