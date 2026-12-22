/**
 * Unit tests for scripts/phi-scan.ts: the PHI commit-gate.
 *
 * These exercise the shared machinery, the cross-cutting SSN/email floor, and
 * the IHE field detectors: for each place a detector reads, a positive proving
 * it catches an undeclared value, and negatives proving a value the allow-list
 * declares synthetic passes. A weak scanner is worse than none.
 *
 * MOST CASES CALL THE SCANNER'S OWN `scan` IN THIS PROCESS, with the arguments
 * the command would take from its argv. It is the function the command runs,
 * over the same engine, so it prints the same report and returns the same code;
 * starting Node and compiling the script once per case was most of this file's
 * time. The scanner is still SPAWNED (`spawnScanner`, array args, no shell) for
 * what only a process shows: the three exit codes, `--staged`, a refused
 * argument, a missing allow-list, a missing engine, the entry guard, and every
 * case that bounds a scan's time, since only a process can be killed at a limit.
 * "The command and `scan` agree" holds the two together. Violator/clean files
 * are written to a throwaway temp dir so they never pollute the committed corpus.
 *
 * TWO HOSTS SHAPE HOW. `tsx` is started as the file its manifest names, with the
 * running Node: on Windows the entry under `node_modules/.bin` is a `.cmd` shim,
 * which Node starts only through a shell. And the temp dir is resolved before
 * use: on macOS `os.tmpdir()` passes through the `/var` symbolic link, and the
 * scanner refuses any path through a link.
 *
 * SECURITY: every subprocess call here uses spawnSync with array args. No exec,
 * no shell-form.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { scan as runScan } from "../../scripts/phi-scan.js";

const REPO_ROOT = process.cwd();
const SCANNER_PATH = join(REPO_ROOT, "scripts", "phi-scan.ts");
const TSX_CLI = tsxCli();

/** The file the `tsx` bin runs, as tsx's own manifest names it. */
function tsxCli(): string {
  const dir = join(REPO_ROOT, "node_modules", "tsx");
  const manifestPath = join(dir, "package.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
    bin?: string | Record<string, string>;
  };
  const entry = typeof manifest.bin === "string" ? manifest.bin : manifest.bin?.["tsx"];
  if (entry === undefined) throw new Error(`${manifestPath} declares no tsx bin`);
  return join(dir, entry);
}

let dir: string;

interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

/**
 * How long one scan may run before it is killed and the test fails. `spawnSync` blocks the event
 * loop, so the test runner's own timeout cannot fire while it waits: without this limit a scan
 * that slowed down would hold CI until the job's limit, rather than fail the test that found it.
 * It is far above what a scan here costs, so only a real slowdown reaches it.
 */
const SCAN_TIME_LIMIT_MS = 20_000;

function spawnScanner(
  args: string[],
  {
    cwd = REPO_ROOT,
    script = SCANNER_PATH,
    timeLimitMs = SCAN_TIME_LIMIT_MS,
  }: { cwd?: string; script?: string; timeLimitMs?: number } = {},
): RunResult {
  const r = spawnSync(process.execPath, [TSX_CLI, script, ...args], {
    cwd,
    encoding: "utf8",
    shell: false,
    timeout: timeLimitMs,
  });
  const timedOut = (r.error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT";
  if (timedOut) {
    throw new Error(
      `the scanner did not finish within its time limit of ${String(timeLimitMs)} ms`,
    );
  }
  if (r.error !== undefined) throw r.error;
  if (r.signal !== null) throw new Error(`the scanner was killed by ${r.signal}`);
  return { code: r.status ?? -1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

/** Run the same scan over `repoRoot` in this process, and take what it prints to each stream. */
function scanInProcess(repoRoot: string, argv: string[]): RunResult {
  const printed = { stdout: "", stderr: "" };
  const spies = (["stdout", "stderr"] as const).map((name) =>
    vi.spyOn(process[name], "write").mockImplementation((chunk) => {
      printed[name] += typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8");
      return true;
    }),
  );
  try {
    return { code: runScan({ repoRoot, argv }), ...printed };
  } finally {
    for (const spy of spies) spy.mockRestore();
  }
}

function runScanner(args: string[]): RunResult {
  return scanInProcess(REPO_ROOT, args);
}

/** Write a file to the temp dir and scan it by path (paths mode, no git needed). */
function scan(name: string, content: string): RunResult {
  const path = join(dir, name);
  writeFileSync(path, content);
  return runScanner([path]);
}

beforeAll(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), "phi-scan-")));
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("phi-scan starter: the cross-cutting floor catches SSN + email", () => {
  it("catches a dashed SSN (exit 1), naming a position and never the token", () => {
    const r = scan("ssn.txt", "patient ssn 123-45-6789 on file\n");
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toMatch(/segment=\(ssn\)/);
    expect(r.stderr).toMatch(/dashed SSN/);
    // A REPORT IS A POSITION AND A RULE. stderr is a CI log, so a gate that quoted what it matched
    // would put the identifier somewhere with no retention policy: the finding names the file and
    // the rule, and the developer opens the file. This is the observable the suite asserts on;
    // looking for the payload would pass over a gate that echoes bytes it never graded.
    expect(r.stderr).not.toMatch(/123-45-6789/);
  });

  it("catches an email at a non-test domain (exit 1), naming a position and never the token", () => {
    const r = scan("email.txt", "contact jane.doe@hospital.org for records\n");
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toMatch(/segment=\(email\)/);
    expect(r.stderr).toMatch(/non-test domain/);
    expect(r.stderr).not.toMatch(/jane\.doe@hospital\.org/);
  });
});

describe("phi-scan starter: clean + allow-listed content passes", () => {
  it("a clean file with no PHI shapes exits 0", () => {
    const r = scan("clean.txt", "just some ordinary text, no identifiers here\n");
    expect(r.code, `stderr: ${r.stderr}`).toBe(0);
    expect(r.stdout).toMatch(/OK: no hits/);
  });

  it("honors the allow-list: an email at a reserved test domain passes (exit 0)", () => {
    const r = scan("allowed-email.txt", "reach the team at hello@example.com anytime\n");
    expect(r.code, `stderr: ${r.stderr}`).toBe(0);
  });
});

describe("phi-scan starter: paths mode reads EVERY path it was given", () => {
  it("a clean path first does not hide a violator second (exit 1, the violator named)", () => {
    // The floor-of-one polarity, pinned without needing an override entry. The
    // scanner used to have a whole-run floor of one: a run could enumerate more
    // than it read and still report clean. This is the cheap positive that
    // guards the read half of it in the template's own suite. The refusal half
    // needs a LOGGED bypass, which a committed template must not ship, so it is
    // exercised in `cosyte/config`'s `test/phi-scan-scaffold.test.ts` against a
    // throwaway scaffold instead.
    const clean = join(dir, "first-clean.txt");
    const violator = join(dir, "second-dirty.txt");
    writeFileSync(clean, "ordinary text\n");
    writeFileSync(violator, "patient ssn 123-45-6789 on file\n");
    const r = runScanner([clean, violator]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toMatch(/second-dirty\.txt/);
    expect(r.stderr).toMatch(/segment=\(ssn\)/);
  });
});

describe("phi-scan starter: a scan has a time limit", () => {
  it("throws when the scanner runs past its limit, rather than waiting on it", () => {
    const path = join(dir, "limit.txt");
    writeFileSync(path, "ordinary text\n");
    expect(() => spawnScanner([path], { timeLimitMs: 1 })).toThrow(/time limit/);
  });
});

describe("phi-scan starter: the override-log gate", () => {
  it("rejects --allow-fixture without a matching override entry (exit 2)", () => {
    const clean = join(dir, "override-me.txt");
    writeFileSync(clean, "nothing to see\n");
    const r = spawnScanner(["--allow-fixture", clean]);
    expect(r.code).toBe(2);
    expect(r.stderr).toMatch(/phi-scan-overrides\.md/);
  });

  it("the hit footer does not advertise --allow-fixture as a remedy", () => {
    // A bypass withdraws a file from the read set, and the completeness rule
    // refuses (exit 2) over a target enumerated and never read. So the flag can
    // no longer reach exit 0, and printing it as the remedy for a hit would walk
    // a developer from exit 1 into exit 2: a printed remedy that cannot reach
    // the state it promises, which is a false green with the sign flipped.
    const r = scan("footer.txt", "patient ssn 123-45-6789 on file\n");
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toMatch(/scripts\/phi-allow-list\.txt/);
    expect(r.stderr).not.toMatch(/run with --allow-fixture/);
    expect(r.stderr).toMatch(/REFUSED/);
  });
});

// ---------------------------------------------------------------------------
// The command itself, and that it agrees with the function most cases call
// ---------------------------------------------------------------------------

/** Whether the suite runs under Deno, as one CI job does. */
const ON_DENO = "Deno" in globalThis;

/** A line the floor reports, for the throwaway repositories below. */
const VIOLATOR = "patient ssn 123-45-6789 on file\n";

function git(cwd: string, args: string[]): void {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", shell: false });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${r.stderr}`);
}

/** A throwaway repository with this one's allow-list and one clean file, both in the index. */
function makeRepo(): string {
  const root = mkdtempSync(join(dir, "repo-"));
  mkdirSync(join(root, "scripts"));
  mkdirSync(join(root, "src"));
  copyFileSync(
    join(REPO_ROOT, "scripts", "phi-allow-list.txt"),
    join(root, "scripts", "phi-allow-list.txt"),
  );
  writeFileSync(join(root, "src", "ordinary.ts"), "export const answer = 42;\n");
  git(root, ["init", "-q", "."]);
  git(root, ["add", "scripts/phi-allow-list.txt", "src/ordinary.ts"]);
  return root;
}

/**
 * Link `link` to the script, or skip the calling case where Windows refuses this account a symbolic
 * link (EPERM). Any other failure is a failure.
 */
function linkOrSkip(link: string, skip: (note: string) => never): void {
  try {
    symlinkSync(SCANNER_PATH, link);
  } catch (err) {
    const refused = err instanceof Error && "code" in err && err.code === "EPERM";
    if (process.platform !== "win32" || !refused) throw err;
    skip("this Windows account may not create symbolic links");
  }
}

describe("phi-scan: the command and `scan` agree", () => {
  it.each([
    ["a clean sweep", 0, []],
    ["a clean stage", 0, ["--staged"]],
    ["hits on the sweep", 1, []],
    ["hits in the pre-commit route", 1, ["--staged"]],
    ["hits in a named path", 1, ["src/violator.ts"]],
    ["a named path that does not exist", 2, ["src/absent.ts"]],
  ])("%s exits %i, byte for byte the same", (_, code, args) => {
    const repo = makeRepo();
    if (code === 1) {
      writeFileSync(join(repo, "src", "violator.ts"), VIOLATOR);
      git(repo, ["add", "src/violator.ts"]);
    }
    const spawned = spawnScanner(args, { cwd: repo });
    expect(spawned.code, `stderr: ${spawned.stderr}`).toBe(code);
    expect(spawned).toEqual(scanInProcess(repo, args));
  });

  it("refuses at 2 when the allow-list is missing", () => {
    const repo = makeRepo();
    rmSync(join(repo, "scripts", "phi-allow-list.txt"));
    const r = spawnScanner([], { cwd: repo });
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain("allow-list not found");
    expect(r).toEqual(scanInProcess(repo, []));
  });

  it("exits 1 with no report when the engine is not installed", () => {
    // The engine is a static import, so the runtime ends the process before the scan starts. It
    // blocks the commit, though 1 also means hits.
    const repo = makeRepo();
    // Empty, and there so that Bun looks no further: with no such directory it installs the package.
    mkdirSync(join(repo, "node_modules"));
    writeFileSync(join(repo, "package.json"), '{ "type": "module" }\n');
    const script = join(repo, "scripts", "phi-scan.ts");
    copyFileSync(SCANNER_PATH, script);
    const r = spawnScanner([], { cwd: repo, script });
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain("@cosyte/script-utils");
    expect(r.stderr).not.toContain("HIT:");
    expect(r.stdout).not.toContain("OK");
  });

  // The script decides whether it is the command by comparing paths. If it decided wrongly it would
  // scan nothing and exit 0, which is "clean", so each other way to name it runs over a violator.
  //
  // Skipped on Deno, where neither way reaches the comparison: Deno looks for the engine beside the
  // link and does not find it, and will not start a file named without its extension.
  it.skipIf(ON_DENO)(
    "still scans when it is started through a symbolic link (skipped where Windows refuses one)",
    ({ skip }) => {
      const repo = makeRepo();
      writeFileSync(join(repo, "src", "violator.ts"), VIOLATOR);
      const script = join(mkdtempSync(join(dir, "link-")), "linked-phi-scan.ts");
      linkOrSkip(script, skip);
      const r = spawnScanner([], { cwd: repo, script });
      expect(r.code, `stderr: ${r.stderr}`).toBe(1);
      expect(r.stderr).toContain("HIT: src/violator.ts");
      expect(r).toEqual(scanInProcess(repo, []));
    },
  );

  it.skipIf(ON_DENO)("still scans when it is started by its path without the extension", () => {
    const repo = makeRepo();
    writeFileSync(join(repo, "src", "violator.ts"), VIOLATOR);
    const r = spawnScanner([], { cwd: repo, script: SCANNER_PATH.replace(/\.ts$/, "") });
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain("HIT: src/violator.ts");
    expect(r).toEqual(scanInProcess(repo, []));
  });

  it("carries nothing from one scan into the next in the same process", () => {
    const dirty = makeRepo();
    writeFileSync(join(dirty, "src", "violator.ts"), VIOLATOR);
    const first = scanInProcess(dirty, []);
    expect(first.code).toBe(1);
    const clean = scanInProcess(makeRepo(), []);
    expect(clean.code, `stderr: ${clean.stderr}`).toBe(0);
    expect(clean.stderr).toBe("");
    expect(scanInProcess(dirty, [])).toEqual(first);
  });
});

// ---------------------------------------------------------------------------
// The IHE field detectors. Every positive value below is invented and is NOT
// declared in scripts/phi-allow-list.txt, so the scan must report it; every
// negative uses a value that file declares synthetic. This file is excluded
// from the sweep by literal path for exactly that reason.
// ---------------------------------------------------------------------------

const RIM_NS = 'xmlns:rim="urn:oasis:names:tc:ebxml-regrep:xsd:rim:3.0"';

/** An ebRIM slot holding one value per argument. */
function slot(name: string, ...values: string[]): string {
  const body = values.map((v) => `<rim:Value>${v}</rim:Value>`).join("");
  return `<rim:Slot name="${name}"><rim:ValueList>${body}</rim:ValueList></rim:Slot>`;
}

/** A document entry whose third line is `line3`, so a hit on it names line 3. */
function documentEntry(line3: string): string {
  return [
    `<rim:RegistryObjectList ${RIM_NS}>`,
    `<rim:ExtrinsicObject id="Document01" mimeType="text/xml">`,
    line3,
    `</rim:ExtrinsicObject>`,
    `</rim:RegistryObjectList>`,
    "",
  ].join("\n");
}

/** An HL7 v3 message whose third line is `line3`. */
function v3Message(line3: string): string {
  return [
    `<PRPA_IN201305UV02 xmlns="urn:hl7-org:v3" ITSVersion="XML_1.0">`,
    `<id root="1.3.6.1.4.1.21367.2017.2.6.1"/>`,
    line3,
    `</PRPA_IN201305UV02>`,
    "",
  ].join("\n");
}

/** Scan `content` as an XML file and expect one rule at one place, with no value in the report. */
function expectHit(
  name: string,
  content: string,
  place: string,
  rule: RegExp,
  absent: readonly string[],
): void {
  const r = scan(name, content);
  expect(r.code, `stderr: ${r.stderr}`).toBe(1);
  expect(r.stderr).toContain(`segment=${place} line 3 (`);
  expect(r.stderr).toMatch(rule);
  expect(r.stderr).toMatch(/detector ihe/);
  for (const value of absent) expect(r.stderr).not.toContain(value);
}

/** Scan `content` and expect a clean run. */
function expectClean(name: string, content: string): void {
  const r = scan(name, content);
  expect(r.code, `stderr: ${r.stderr}`).toBe(0);
  expect(r.stdout).toMatch(/OK: no hits/);
}

const NAME_RULE = /person name not declared synthetic/;
const DOB_RULE = /date of birth not declared synthetic/;
const ID_RULE = /identifier not declared synthetic/;
const SSN_RULE = /Social Security number not declared synthetic/;
const ADDRESS_RULE = /address not declared synthetic/;
const PHONE_RULE = /phone number outside the fictional block/;

describe("phi-scan ihe: the sourcePatientInfo slot's PID-style values", () => {
  it("catches a patient name in PID-5", () => {
    const xml = documentEntry(slot("sourcePatientInfo", "PID-5|Brixley^Ondine^^^"));
    expectHit("spi-name.xml", xml, "sourcePatientInfo/PID-5", NAME_RULE, ["Brixley", "Ondine"]);
  });

  it("catches a mother's maiden name in PID-6", () => {
    const xml = documentEntry(slot("sourcePatientInfo", "PID-6|Quellmore"));
    expectHit("spi-maiden.xml", xml, "sourcePatientInfo/PID-6", NAME_RULE, ["Quellmore"]);
  });

  it("catches a birth date in PID-7", () => {
    const xml = documentEntry(slot("sourcePatientInfo", "PID-7|19720315"));
    expectHit("spi-dob.xml", xml, "sourcePatientInfo/PID-7", DOB_RULE, ["19720315"]);
  });

  it("catches a patient id with its assigning authority in PID-3", () => {
    const xml = documentEntry(
      slot("sourcePatientInfo", "PID-3|PAT48213^^^&amp;1.3.6.1.4.1.21367.13.20.1000&amp;ISO"),
    );
    expectHit("spi-id.xml", xml, "sourcePatientInfo/PID-3", ID_RULE, ["PAT48213"]);
  });

  it("catches a bare nine-digit SSN in PID-19", () => {
    const xml = documentEntry(slot("sourcePatientInfo", "PID-19|482039175"));
    expectHit("spi-ssn.xml", xml, "sourcePatientInfo/PID-19", SSN_RULE, ["482039175"]);
  });

  it("catches a street address in PID-11", () => {
    const xml = documentEntry(slot("sourcePatientInfo", "PID-11|42 Larkspur Lane^^^^^USA"));
    expectHit("spi-street.xml", xml, "sourcePatientInfo/PID-11", ADDRESS_RULE, ["Larkspur"]);
  });

  it("catches a city and a postal code in PID-11", () => {
    const city = documentEntry(slot("sourcePatientInfo", "PID-11|^^Quillfield^ZZ"));
    expectHit("spi-city.xml", city, "sourcePatientInfo/PID-11", ADDRESS_RULE, ["Quillfield"]);
    const zip = documentEntry(slot("sourcePatientInfo", "PID-11|^^^ZZ^99999"));
    expectHit("spi-zip.xml", zip, "sourcePatientInfo/PID-11", ADDRESS_RULE, ["99999"]);
  });

  it("catches a phone number outside the fictional block in PID-13 and PID-14", () => {
    const home = documentEntry(slot("sourcePatientInfo", "PID-13|^PRN^PH^^1^312^5550200"));
    expectHit("spi-home.xml", home, "sourcePatientInfo/PID-13", PHONE_RULE, ["5550200"]);
    const work = documentEntry(slot("sourcePatientInfo", "PID-14|(312)555-0200"));
    expectHit("spi-work.xml", work, "sourcePatientInfo/PID-14", PHONE_RULE, ["555-0200"]);
  });

  it("reads a name spelled wholly in character references", () => {
    // Undecoded, these hold no letters at all, so only a decoded read finds the name.
    const encoded = [..."Brixley"].map((c, i) =>
      i % 2 === 0 ? `&#${String(c.charCodeAt(0))};` : `&#x${c.charCodeAt(0).toString(16)};`,
    );
    const xml = documentEntry(slot("sourcePatientInfo", `PID-5|${encoded.join("")}`));
    expectHit("spi-entity.xml", xml, "sourcePatientInfo/PID-5", NAME_RULE, ["Brixley"]);
  });

  it("passes every field whose value the allow-list declares synthetic", () => {
    const xml = documentEntry(
      slot(
        "sourcePatientInfo",
        "PID-3|SYNTHPAT0001^^^&amp;1.3.6.1.4.1.21367.13.20.1000&amp;ISO",
        "PID-5|Synthetic^Avery^^^",
        "PID-7|19800101",
        "PID-8|F",
        "PID-11|1 Synthetic Way^^Synthville^ZZ^00000^USA",
        "PID-13|^PRN^PH^^1^312^5550100",
        "PID-14|(312)555-0199",
      ),
    );
    expectClean("spi-clean.xml", xml);
  });
});

describe("phi-scan ihe: patient ids in other ebRIM slots and external identifiers", () => {
  it("catches a patient id with its assigning authority in a query slot", () => {
    const xml = documentEntry(
      slot("$XDSDocumentEntryPatientId", "'PAT48213^^^&amp;1.3.6.1.4.1.21367.13.20.1000&amp;ISO'"),
    );
    expectHit("slot-id.xml", xml, "Slot/Value", ID_RULE, ["PAT48213"]);
  });

  it("catches a patient id in the sourcePatientId slot", () => {
    const xml = documentEntry(
      slot("sourcePatientId", "PAT48213^^^&amp;1.3.6.1.4.1.21367.13.20.1000&amp;ISO"),
    );
    expectHit("slot-source-id.xml", xml, "Slot/Value", ID_RULE, ["PAT48213"]);
  });

  it("catches a patient id in an ExternalIdentifier value", () => {
    const xml = documentEntry(
      `<rim:ExternalIdentifier id="ei01" registryObject="Document01" ` +
        `identificationScheme="urn:uuid:58a6f841-87b3-4a3e-92fd-a8ffeff98427" ` +
        `value="PAT48213^^^&amp;1.3.6.1.4.1.21367.13.20.1000&amp;ISO"/>`,
    );
    expectHit("ext-id.xml", xml, "ExternalIdentifier@value", ID_RULE, ["PAT48213"]);
  });

  it("passes a declared id, and a slot value that is not an id with an authority", () => {
    const xml = documentEntry(
      slot(
        "$XDSDocumentEntryPatientId",
        "'SYNTHPAT0001^^^&amp;1.3.6.1.4.1.21367.13.20.1000&amp;ISO'",
      ) +
        slot("$XDSDocumentEntryStatus", "('urn:oasis:names:tc:ebxml-regrep:StatusType:Approved')") +
        slot("creationTime", "20240101120000") +
        slot("languageCode", "en-US"),
    );
    expectClean("slot-clean.xml", xml);
  });
});

describe("phi-scan ihe: HL7 v3 patient elements (PIX, PDQ and XCPD)", () => {
  it("catches given and family names", () => {
    const given = v3Message("<name><given>Ondine</given></name>");
    expectHit("v3-given.xml", given, "name/given", NAME_RULE, ["Ondine"]);
    const family = v3Message("<name><family>Brixley</family></name>");
    expectHit("v3-family.xml", family, "name/family", NAME_RULE, ["Brixley"]);
  });

  it("reads a name inside a CDATA section", () => {
    const xml = v3Message("<name><family><![CDATA[Brixley]]></family></name>");
    expectHit("v3-cdata.xml", xml, "name/family", NAME_RULE, ["Brixley"]);
  });

  it("catches a name in a PDQ livingSubjectName query parameter", () => {
    const xml = v3Message(
      "<livingSubjectName><value><family>Brixley</family></value></livingSubjectName>",
    );
    expectHit("v3-query-name.xml", xml, "name/family", NAME_RULE, ["Brixley"]);
  });

  it("catches a birthTime and a livingSubjectBirthTime value", () => {
    const born = v3Message('<birthTime value="19720315"/>');
    expectHit("v3-birth.xml", born, "birthTime@value", DOB_RULE, ["19720315"]);
    const query = v3Message(
      '<livingSubjectBirthTime><value value="19720315"/></livingSubjectBirthTime>',
    );
    expectHit("v3-query-birth.xml", query, "livingSubjectBirthTime/value@value", DOB_RULE, [
      "19720315",
    ]);
  });

  it("catches a patient id and a livingSubjectId value with their assigning authority", () => {
    const patient = v3Message(
      '<patient><id root="1.3.6.1.4.1.21367.13.20.1000" extension="PAT48213"/></patient>',
    );
    expectHit("v3-patient-id.xml", patient, "id@extension", ID_RULE, ["PAT48213"]);
    const query = v3Message(
      '<livingSubjectId><value root="1.3.6.1.4.1.21367.13.20.1000" extension="PAT48213"/></livingSubjectId>',
    );
    expectHit("v3-query-id.xml", query, "value@extension", ID_RULE, ["PAT48213"]);
  });

  it("catches an SSN under the SSN root in asOtherIDs", () => {
    const xml = v3Message(
      '<patientPerson><asOtherIDs><id root="2.16.840.1.113883.4.1" extension="482039175"/></asOtherIDs></patientPerson>',
    );
    expectHit("v3-ssn.xml", xml, "id@extension", SSN_RULE, ["482039175"]);
  });

  it("catches a street, a city and a postal code", () => {
    const street = v3Message(
      "<addr><streetAddressLine>42 Larkspur Lane</streetAddressLine></addr>",
    );
    expectHit("v3-street.xml", street, "streetAddressLine", ADDRESS_RULE, ["Larkspur"]);
    const city = v3Message("<addr><city>Quillfield</city></addr>");
    expectHit("v3-city.xml", city, "city", ADDRESS_RULE, ["Quillfield"]);
    const zip = v3Message("<addr><postalCode>99999</postalCode></addr>");
    expectHit("v3-zip.xml", zip, "postalCode", ADDRESS_RULE, ["99999"]);
  });

  it("catches a telecom and a patientTelecom phone outside the fictional block", () => {
    const tel = v3Message('<telecom value="tel:+1-312-555-0200" use="HP"/>');
    expectHit("v3-tel.xml", tel, "telecom@value", PHONE_RULE, ["555-0200"]);
    const query = v3Message(
      '<patientTelecom><value value="tel:+1-312-555-0200"/></patientTelecom>',
    );
    expectHit("v3-query-tel.xml", query, "patientTelecom/value@value", PHONE_RULE, ["555-0200"]);
  });

  it("reads a message embedded in a TypeScript string literal", () => {
    const r = scan(
      "embedded.ts",
      'export const m = "<patient><name><family>Brixley</family></name></patient>";\n',
    );
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toMatch(/segment=name\/family line 1/);
    expect(r.stderr).not.toContain("Brixley");
  });

  it("passes a patient whose every value the allow-list declares synthetic", () => {
    const xml = v3Message(
      [
        '<patient><id root="1.3.6.1.4.1.21367.13.20.1000" extension="SYNTHPAT0001"/>',
        "<patientPerson><name><given>Avery</given><family>Synthetic</family></name>",
        '<telecom value="tel:+1-312-555-0100"/><administrativeGenderCode code="F"/>',
        '<birthTime value="19800101"/>',
        "<addr><streetAddressLine>1 Synthetic Way</streetAddressLine><city>Synthville</city>",
        "<postalCode>00000</postalCode></addr></patientPerson></patient>",
      ].join(""),
    );
    expectClean("v3-clean.xml", xml);
  });
});

const AUTH = "&amp;1.3.6.1.4.1.21367.13.20.1000&amp;ISO";

/** A `sourcePatientInfo` slot holding one PID value, on line 3 of a document entry. */
function spi(value: string): string {
  return documentEntry(slot("sourcePatientInfo", value));
}

describe("phi-scan ihe: XML a value can hide in", () => {
  it("reads a value split by a comment", () => {
    expectHit("c1.xml", spi("PID-5|Brix<!-- -->ley"), "sourcePatientInfo/PID-5", NAME_RULE, []);
    const given = v3Message("<name><given><!-- x -->Ondine</given></name>");
    expectHit("c2.xml", given, "name/given", NAME_RULE, ["Ondine"]);
  });

  it("reads a value with a comment in front of it", () => {
    const street = v3Message(
      "<addr><streetAddressLine><!-- x -->42 Larkspur Lane</streetAddressLine></addr>",
    );
    expectHit("c4.xml", street, "streetAddressLine", ADDRESS_RULE, ["Larkspur"]);
    const zip = v3Message("<addr><postalCode><!-- x -->99999</postalCode></addr>");
    expectHit("c5.xml", zip, "postalCode", ADDRESS_RULE, ["99999"]);
  });

  it("reads an element inside a comment or a CDATA section", () => {
    const comment = v3Message("<name><!-- <family>Brixley</family> --></name>");
    expectHit("c6.xml", comment, "name/family", NAME_RULE, ["Brixley"]);
    const cdata = v3Message("<text><![CDATA[<family>Brixley</family>]]></text>");
    expectHit("c7.xml", cdata, "name/family", NAME_RULE, ["Brixley"]);
  });

  it("reads a value written only inside a comment", () => {
    const spiOnly = spi("<!-- PID-5|Brixley^Ondine -->");
    expectHit("c8.xml", spiOnly, "sourcePatientInfo/PID-5", NAME_RULE, ["Brixley", "Ondine"]);
    const half = spi("PID-5|<!-- Brixley -->");
    expectHit("c9.xml", half, "sourcePatientInfo/PID-5", NAME_RULE, ["Brixley"]);
    const family = v3Message("<name><family><!-- Brixley --></family></name>");
    expectHit("c10.xml", family, "name/family", NAME_RULE, ["Brixley"]);
    const zip = v3Message("<addr><postalCode><!--99999--></postalCode></addr>");
    expectHit("c11.xml", zip, "postalCode", ADDRESS_RULE, ["99999"]);
  });

  it("reads a name element written only inside a comment", () => {
    const xml = v3Message("<name><!-- Brixley --></name>");
    expectHit("c15.xml", xml, "name", NAME_RULE, ["Brixley"]);
  });

  it("passes a prose comment beside a value", () => {
    expectClean(
      "c16.xml",
      v3Message("<name><family>Avery<!-- the family name --></family></name>"),
    );
    expectClean("c17.xml", v3Message("<addr><city>Synthville<!-- TODO confirm --></city></addr>"));
    expectClean("c18.xml", spi("PID-5|Synthetic<!-- the patient -->"));
  });

  it("reads a CDATA section that holds a `<`", () => {
    const xml = spi("<![CDATA[PID-5|Brixley^Ondine <x>]]>");
    expectHit("c3.xml", xml, "sourcePatientInfo/PID-5", NAME_RULE, ["Brixley"]);
  });

  it("reads a PID value behind other text, such as a nested CDATA marker", () => {
    const nested = spi("<![CDATA[<![CDATA[PID-5|Brixley]]>]]>");
    expectHit("c12.xml", nested, "sourcePatientInfo/PID-5", NAME_RULE, ["Brixley"]);
    const tagged = spi("&lt;x&gt;PID-7|19720315");
    expectHit("c13.xml", tagged, "sourcePatientInfo/PID-7", DOB_RULE, ["19720315"]);
    const second = spi("PID-8|F PID-5|Brixley");
    expectHit("c14.xml", second, "sourcePatientInfo/PID-5", NAME_RULE, ["Brixley"]);
  });

  it("reads a PID field number of any length, and a field that holds another marker", () => {
    const zeros = spi("PID-00005|Brixley");
    expectHit("k1.xml", zeros, "sourcePatientInfo/PID-5", NAME_RULE, ["Brixley"]);
    const inner = spi("PID-5|PID-1|Brixley");
    expectHit("k2.xml", inner, "sourcePatientInfo/PID-5", NAME_RULE, ["Brixley"]);
    const unread = spi("PID-5|Avery PID-99|Brixley");
    expectHit("k3.xml", unread, "sourcePatientInfo/PID-5", NAME_RULE, ["Brixley"]);
  });

  it("reads past a `>` inside an earlier quoted attribute", () => {
    const tel = v3Message('<telecom use="x>y" value="tel:+1-212-867-5309"/>');
    expectHit("a1.xml", tel, "telecom@value", PHONE_RULE, ["867-5309"]);
    const ext = documentEntry(`<rim:ExternalIdentifier id="a>b" value="PAT48213^^^${AUTH}"/>`);
    expectHit("a2.xml", ext, "ExternalIdentifier@value", ID_RULE, ["PAT48213"]);
  });

  it("checks every value attribute, a prefixed one never replacing the real one", () => {
    const xml = v3Message('<telecom value="tel:+1-212-867-5309" x:value="tel:555-0150"/>');
    expectHit("a3.xml", xml, "telecom@value", PHONE_RULE, ["867-5309"]);
  });

  it("decodes a reference that was encoded twice", () => {
    const xml = v3Message("<name><family>&amp;#66;&amp;#114;&amp;#105;&amp;#120;</family></name>");
    expectHit("e1.xml", xml, "name/family", NAME_RULE, []);
  });

  it("reads an element under any namespace prefix, and in any letter case", () => {
    expectHit("p1.xml", v3Message("<ñs:family>Brixley</ñs:family>"), "name/family", NAME_RULE, []);
    expectHit("p2.xml", v3Message("<Family>Brixley</Family>"), "name/family", NAME_RULE, []);
  });

  it("reads mixed content", () => {
    const name = v3Message("<name>Brixley<given>Avery</given></name>");
    expectHit("m1.xml", name, "name", NAME_RULE, ["Brixley"]);
    const family = v3Message("<name><family>Brix<suffix/>ley</family></name>");
    expectHit("m2.xml", family, "name/family", NAME_RULE, []);
  });

  it("matches the slot name whatever its case and surrounding space", () => {
    const upper = documentEntry(slot("SourcePatientInfo", "PID-5|Brixley"));
    expectHit("s1.xml", upper, "sourcePatientInfo/PID-5", NAME_RULE, ["Brixley"]);
    const spaced = documentEntry(slot(" sourcePatientInfo", "PID-5 |Brixley"));
    expectHit("s2.xml", spaced, "sourcePatientInfo/PID-5", NAME_RULE, ["Brixley"]);
  });
});

describe("phi-scan ihe: markup that is not valid XML", () => {
  it("reads a slot whose name has no closing quote", () => {
    const xml = documentEntry(
      '<rim:Slot name="sourcePatientInfo><rim:ValueList>' +
        "<rim:Value>PID-5|Brixley</rim:Value></rim:ValueList></rim:Slot>",
    );
    expectHit("x1.xml", xml, "sourcePatientInfo/PID-5", NAME_RULE, ["Brixley"]);
  });

  it("reads an id with its authority in a slot whose name has no closing quote", () => {
    const xml = documentEntry(
      '<rim:Slot name="sourcePatientInfo><rim:ValueList>' +
        `<rim:Value>ZX4471^^^${AUTH}</rim:Value></rim:ValueList></rim:Slot>`,
    );
    expectHit("x7.xml", xml, "Slot/Value", ID_RULE, ["ZX4471"]);
  });

  it("reads an id with its authority in a sourcePatientInfo value with no PID marker", () => {
    const xml = documentEntry(slot("sourcePatientInfo", `ZX4471^^^${AUTH}`));
    expectHit("x8.xml", xml, "Slot/Value", ID_RULE, ["ZX4471"]);
  });

  it("passes a declared id in PID-3, with the marker in front of it", () => {
    expectClean("x9.xml", spi(`PID-3|SYNTHPAT0001^^^${AUTH}`));
  });

  it("reads a value attribute swallowed by an earlier unclosed quote", () => {
    const xml = v3Message('<telecom use="x value="tel:+1-212-867-5309"/>');
    expectHit("x2.xml", xml, "telecom@value", PHONE_RULE, ["867-5309"]);
  });

  it("reads a birth time, an id and an external identifier swallowed by an earlier quote", () => {
    const born = v3Message('<birthTime nullFlavor="x value="19720315"/>');
    expectHit("b1.xml", born, "birthTime@value", DOB_RULE, ["19720315"]);
    const id = v3Message('<patient><id nullFlavor="x extension="ZX4471"/></patient>');
    expectHit("b2.xml", id, "id@extension", ID_RULE, ["ZX4471"]);
    const ssn = v3Message(
      '<patientPerson><id root="2.16.840.1.113883.4.1" use="x extension="482039175"/></patientPerson>',
    );
    expectHit("b3.xml", ssn, "id@extension", SSN_RULE, ["482039175"]);
    const ext = documentEntry(`<rim:ExternalIdentifier id="x value="ZX4471^^^${AUTH}"/>`);
    expectHit("b4.xml", ext, "ExternalIdentifier@value", ID_RULE, ["ZX4471"]);
  });

  it("passes a web or mail address swallowed by an earlier quote", () => {
    expectClean("b5.xml", v3Message('<telecom use="x value="https://example.com/12345678"/>'));
    expectClean("b6.xml", v3Message('<telecom use="x value="mailto:a12345678@example.com"/>'));
  });

  it("reads a broken tag whose only sign is a quote with no name before it", () => {
    // The closing quote of `use` is followed by a space, so only the stray quote after the
    // phone number marks the tag broken.
    const xml = v3Message('<telecom use="x value=" tel:+1-212-867-5309"/>');
    expectHit("b7.xml", xml, "telecom@value", PHONE_RULE, ["867-5309"]);
  });

  it("reads a broken tag whose only sign is a value with no closing quote", () => {
    const xml = v3Message('<telecom use="x value=tel:+1-212-867-5309/>');
    expectHit("b8.xml", xml, "telecom@value", PHONE_RULE, ["867-5309"]);
  });

  it("reads an unquoted attribute value that holds a `/`", () => {
    const xml = v3Message("<telecom value=tel:+1-212/867-5309/>");
    expectHit("x3.xml", xml, "telecom@value", PHONE_RULE, ["867-5309"]);
  });

  it("reads a value with no closing quote before the tag ends", () => {
    const xml = v3Message('<telecom value="tel:+1-212-867-5309/>');
    expectHit("x4.xml", xml, "telecom@value", PHONE_RULE, ["867-5309"]);
  });

  it("ends an unquoted value at a quote or `=`, so the attribute after it is read", () => {
    const tel = v3Message('<telecom use=HP"value="tel:+1-212-867-5309"/>');
    expectHit("u1.xml", tel, "telecom@value", PHONE_RULE, ["867-5309"]);
    const id = v3Message('<patient><id root=1.2.3"extension="ZX4471"/></patient>');
    expectHit("u2.xml", id, "id@extension", ID_RULE, ["ZX4471"]);
    const born = v3Message('<birthTime x=y"value="19720315"/>');
    expectHit("u3.xml", born, "birthTime@value", DOB_RULE, ["19720315"]);
    const ext = documentEntry(`<rim:ExternalIdentifier id=a=value="ZX4471^^^${AUTH}"/>`);
    expectHit("u4.xml", ext, "ExternalIdentifier@value", ID_RULE, ["ZX4471"]);
  });

  it("closes a tag whose last value is unquoted and ends in `/`", () => {
    // Read as an open `family`, the text after it would land in `family`, not in `name`.
    const xml = v3Message("<name><family nullFlavor=UNK/>Brixley</name>");
    expectHit("v1.xml", xml, "name", NAME_RULE, ["Brixley"]);
  });

  it("closes a tag whose last value has no closing quote and ends in `/`", () => {
    const xml = v3Message('<name><family nullFlavor="UNK/>Brixley</name>');
    expectHit("v2.xml", xml, "name", NAME_RULE, ["Brixley"]);
  });

  it("decodes character references inside a CDATA section", () => {
    const brix = "&#66;&#114;&#105;&#120;&#108;&#101;&#121;";
    const family = v3Message(`<name><family><![CDATA[${brix}]]></family></name>`);
    expectHit("x5.xml", family, "name/family", NAME_RULE, []);
    const pid = spi(`<![CDATA[PID-5|${brix}]]>`);
    expectHit("x6.xml", pid, "sourcePatientInfo/PID-5", NAME_RULE, []);
  });
});

describe("phi-scan ihe: HL7 v2 values in sourcePatientInfo", () => {
  it("reads text between backslashes that is not an escape", () => {
    expectHit("h1.xml", spi("PID-5|\\Brixley\\^\\Ondine\\"), "sourcePatientInfo/PID-5", NAME_RULE, [
      "Brixley",
    ]);
    const v3 = v3Message("<name><family>\\Brixley\\</family></name>");
    expectHit("h2.xml", v3, "name/family", NAME_RULE, ["Brixley"]);
  });

  it("decodes a hexadecimal escape", () => {
    expectHit("h3.xml", spi("PID-5|\\X427269786C6579\\"), "sourcePatientInfo/PID-5", NAME_RULE, [
      "427269786C6579",
    ]);
  });

  it("decodes a formatting escape rather than reading its letters as a name", () => {
    expectClean("h4.xml", spi("PID-5|Synthetic\\.br\\Avery"));
  });

  it("reads every repetition", () => {
    const ids = spi(`PID-3|SYNTHPAT0001^^^${AUTH}~PAT48213^^^${AUTH}`);
    expectHit("r1.xml", ids, "sourcePatientInfo/PID-3", ID_RULE, ["PAT48213"]);
    expectHit("r2.xml", spi("PID-7|19800101~19720315"), "sourcePatientInfo/PID-7", DOB_RULE, [
      "19720315",
    ]);
  });

  it("reads the given name, not only the family name", () => {
    expectHit("n1.xml", spi("PID-5|Synthetic^Ondine"), "sourcePatientInfo/PID-5", NAME_RULE, [
      "Ondine",
    ]);
  });

  it("passes an honorific or suffix beside declared names", () => {
    expectClean("n2.xml", spi("PID-5|Synthetic^Avery^Jr"));
    expectClean(
      "n3.xml",
      v3Message("<name><given>Avery Dr</given><family>Synthetic MD</family></name>"),
    );
  });

  it("reads a two-letter name that is not an honorific", () => {
    expectHit("n4.xml", spi("PID-5|Do^Ng"), "sourcePatientInfo/PID-5", NAME_RULE, []);
  });

  it("compares names with ASCII-only case folding", () => {
    // U+017F upper-cases to S outside ASCII, so a full fold would match the declared SYNTHETIC.
    expectHit(
      "n5.xml",
      v3Message("<name><family>ſynthetic</family></name>"),
      "name/family",
      NAME_RULE,
      [],
    );
  });

  it("passes an id declared as the whole value with its authority", () => {
    expectClean("w1.xml", spi(`PID-3|SYNTHCX0002^^^${AUTH}`));
    expectClean("w2.xml", documentEntry(slot("sourcePatientId", `SYNTHCX0002^^^${AUTH}`)));
  });

  it("reads the SSN from the first component of PID-19", () => {
    expectHit("q1.xml", spi(`PID-19|482039175^^^${AUTH}`), "sourcePatientInfo/PID-19", SSN_RULE, [
      "482039175",
    ]);
  });

  it("reports any value of nine or more digits under the SSN root", () => {
    const xml = v3Message(
      '<patient><id root="2.16.840.1.113883.4.1" extension="4820391751"/></patient>',
    );
    expectHit("q2.xml", xml, "id@extension", SSN_RULE, ["4820391751"]);
  });

  it("reads a birth date written month first", () => {
    expectHit("d1.xml", spi("PID-7|03/15/1972"), "sourcePatientInfo/PID-7", DOB_RULE, ["1972"]);
    expectHit("d2.xml", v3Message('<birthTime value="03/15/1972"/>'), "birthTime@value", DOB_RULE, [
      "1972",
    ]);
    expectClean("d3.xml", spi("PID-7|01/01/1980"));
  });

  it("reads a birth time given as an interval", () => {
    const xml = v3Message('<birthTime><low value="19720315"/></birthTime>');
    expectHit("d4.xml", xml, "birthTime@value", DOB_RULE, ["19720315"]);
  });

  it("reads a house number with a letter, and the second street line", () => {
    const v3 = v3Message("<addr><streetAddressLine>42B Larkspur Lane</streetAddressLine></addr>");
    expectHit("t1.xml", v3, "streetAddressLine", ADDRESS_RULE, ["Larkspur"]);
    expectHit(
      "t2.xml",
      spi("PID-11|1 Synthetic Way^42 Larkspur Lane"),
      "sourcePatientInfo/PID-11",
      ADDRESS_RULE,
      ["Larkspur"],
    );
  });
});

describe("phi-scan ihe: phone numbers", () => {
  it("checks every run of seven or more digits, not only the last", () => {
    const tail = v3Message('<telecom value="tel:+1-212-867-5309;postd=555-0150"/>');
    expectHit("f1.xml", tail, "telecom@value", PHONE_RULE, ["867-5309"]);
    const two = spi("PID-13|(212)867-5309 5550150");
    expectHit("f2.xml", two, "sourcePatientInfo/PID-13", PHONE_RULE, ["867-5309"]);
  });

  it("reads every XTN component, even when the first holds a digit", () => {
    const xml = spi("PID-13|1^PRN^PH^^1^212^8675309");
    expectHit("f3.xml", xml, "sourcePatientInfo/PID-13", PHONE_RULE, ["8675309"]);
  });

  it("reads a fax number", () => {
    const xml = v3Message('<telecom value="fax:+1-212-867-5309"/>');
    expectHit("f4.xml", xml, "telecom@value", PHONE_RULE, ["867-5309"]);
  });

  it("passes a fictional number with a short extension", () => {
    expectClean("f5.xml", v3Message('<telecom value="tel:+1-312-555-0100;ext=12"/>'));
    expectClean("f6.xml", spi("PID-13|(312)555-0100 x12"));
  });
});

describe("phi-scan ihe: time is linear in the input", () => {
  const MB = 1024 * 1024;

  /** Scan a file in a process of its own, which `SCAN_TIME_LIMIT_MS` can end. */
  function scanWithLimit(name: string, content: string): RunResult {
    const path = join(dir, name);
    writeFileSync(path, content);
    return spawnScanner([path]);
  }

  /** Milliseconds to scan `content`, less the time to scan an empty file. */
  function scanCost(name: string, content: string): { ms: number; code: number } {
    const t0 = performance.now();
    scanWithLimit(`${name}-base.xml`, "<root/>\n");
    const base = performance.now() - t0;
    const t1 = performance.now();
    const r = scanWithLimit(`${name}.xml`, content);
    return { ms: performance.now() - t1 - base, code: r.code };
  }

  const inputs: Record<string, () => string> = {
    "a long run of letters in a slot value": () =>
      documentEntry(slot("sourcePatientId", "a".repeat(MB))),
    "a long id in a slot value": () =>
      documentEntry(slot("sourcePatientId", `${"A^".repeat(MB / 2)}`)),
    "a long carets run": () => documentEntry(slot("sourcePatientId", "^".repeat(MB))),
    "a long attribute name": () => `<telecom ${"a".repeat(MB)}="1"/>\n`,
    "a long attribute name with no value": () => `<telecom ${"a".repeat(MB)} />\n`,
    // Digits joined by spaces: one phone-number run 1 MB long. (Digits joined by `-` or `.` are
    // left out: the shared engine's own floor takes seconds on those, which this file cannot fix.)
    "a long attribute value": () => `<telecom value="${"1 ".repeat(MB / 2)}"/>\n`,
    "unclosed slot tags": () => '<rim:Slot name="x">'.repeat(MB / 19),
    "unclosed given tags": () => "<given>".repeat(MB / 7),
    "given tags never ended": () => "<given \n".repeat(MB / 8),
    "unclosed quotes": () => '<a b="'.repeat(MB / 6),
    "unclosed quotes ended by `>`": () => '<a b="x>'.repeat(MB / 8),
    "telecom tags with broken quoting": () => '<telecom use="x value="1"/>'.repeat(MB / 27),
    "unquoted values": () => "<a b=x/".repeat(MB / 7),
    "unclosed comments": () => "<!--".repeat(MB / 4),
    "unclosed CDATA": () => "<![CDATA[".repeat(MB / 9),
    "unclosed comments, then one closer": () => `${"<!--".repeat(MB / 4)}-->`,
    "comments inside CDATA, then closers": () => `<![CDATA[${"<!--".repeat(MB / 4)}]]>-->`,
    "deep nesting": () => "<patient>".repeat(MB / 18) + "</patient>".repeat(MB / 18),
    "close tags with nothing open": () => "<a>" + "</b>".repeat(MB / 4),
    backslashes: () => spi(`PID-5|${"\\".repeat(MB)}`),
    "PID markers": () => spi("PID-5|".repeat(MB / 6)),
    "space after a PID marker with no bar": () => spi(`PID-5${" ".repeat(MB)}x`),
    references: () => `<family>${"&amp;".repeat(MB / 5)}</family>`,
  };

  for (const [label, build] of Object.entries(inputs)) {
    it(`scans 1 MB of ${label} in well under a second`, { timeout: 60_000 }, () => {
      const { ms, code } = scanCost(label.replace(/\W+/g, "-"), build());
      expect(code).toBeLessThan(2);
      expect(ms).toBeLessThan(1000);
    });
  }
});

describe("phi-scan: a start that names no script file still scans", { timeout: 60_000 }, () => {
  // The script asks `process.argv[1]` whether it is the command. In each start below that names no
  // file, so the answer has to be yes: a no exits 0 with nothing scanned, which reads as clean.
  const startRoots: string[] = [];

  afterAll(() => {
    for (const root of startRoots) rmSync(root, { recursive: true, force: true });
  });

  /** Start tsx with `args` in a repository that holds this scanner, its engine and one violator. */
  function startOverViolator(args: readonly string[]): {
    code: number | null;
    stdout: string;
    stderr: string;
  } {
    const root = mkdtempSync(join(realpathSync(tmpdir()), "phi-scan-start-"));
    startRoots.push(root);
    // A folder with the script's name, which `scripts/phi-scan` then names in place of the script.
    for (const folder of ["scripts/phi-scan", "src", "test/fixtures", "docs-content"]) {
      mkdirSync(join(root, folder), { recursive: true });
    }
    for (const name of ["package.json", "scripts/phi-scan.ts", "scripts/phi-allow-list.txt"]) {
      copyFileSync(join(process.cwd(), name), join(root, name));
    }
    symlinkSync(join(process.cwd(), "node_modules"), join(root, "node_modules"), "junction");
    const files = {
      ".gitignore": "node_modules\n",
      "README.md": "# Placeholder\n",
      "docs-content/page.md": "# Placeholder\n",
      "src/ordinary.ts": "export const answer = 42;\n",
      "test/fixtures/ordinary.txt": "placeholder\n",
      "test/importer.ts": 'import "../scripts/phi-scan.ts";\n',
      "test/violator.ts": `export const id = "${["123", "45", "6789"].join("-")}";\n`,
    };
    for (const [name, text] of Object.entries(files)) writeFileSync(join(root, name), text);
    const identity = ["-c", "user.name=t", "-c", "user.email=t@example.com"];
    for (const step of [
      ["init", "-q"],
      ["add", "."],
      [...identity, "-c", "commit.gpgsign=false", "commit", "-qm", "base"],
    ]) {
      const done = spawnSync("git", step, { cwd: root, encoding: "utf8" });
      expect(done.status, done.stderr).toBe(0);
    }
    const tsx = join(process.cwd(), "node_modules", "tsx", "dist", "cli.mjs");
    const run = spawnSync(process.execPath, [tsx, ...args], {
      cwd: root,
      encoding: "utf8",
      input: "",
      timeout: 30_000,
    });
    return { code: run.status, stdout: run.stdout, stderr: run.stderr };
  }

  function expectReport(run: { code: number | null; stdout: string; stderr: string }): void {
    expect(run.code, `${run.stdout}${run.stderr}`).toBe(1);
    expect(run.stderr).toContain("HIT: test/violator.ts");
  }

  // Skipped on Deno, which will not start a folder's name.
  it.skipIf("Deno" in globalThis)(
    "by its name without the extension, beside a folder of that name",
    () => {
      expectReport(startOverViolator(["scripts/phi-scan"]));
    },
  );

  // Standard input is left out: the tsx installed here does not compile what it reads there, and
  // the scanner has syntax Node cannot strip, so that start fails with a syntax error and exit 1.
  // Skipped on Deno, which does not load the module: it ignores `--import` beside `-e`, and it has no
  // `import()` in the inline script it runs for tsx.
  it.skipIf("Deno" in globalThis)("by --import, ahead of an inline script", () => {
    expectReport(startOverViolator(["--import", "./scripts/phi-scan.ts", "-e", "0"]));
  });

  it.skipIf("Deno" in globalThis)("by an import() in an inline script", () => {
    expectReport(startOverViolator(["-e", 'import("./scripts/phi-scan.ts")']));
  });

  it("but scans nothing when another script file imports it", () => {
    const run = startOverViolator(["test/importer.ts"]);
    expect(run.code, run.stderr).toBe(0);
    // Node may warn here about tsx itself, so only the scanner's own output is looked for.
    expect(run.stdout + run.stderr).not.toContain("[phi-scan]");
  });
});
