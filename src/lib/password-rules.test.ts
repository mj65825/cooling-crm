import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { passwordProblem, MIN_LENGTH, MAX_LENGTH } from "./password-rules.ts";

const ok = (pw: string, ctx = {}) => assert.equal(passwordProblem(pw, ctx), null, `should be accepted: ${pw}`);
const bad = (pw: string, pattern: RegExp, ctx = {}) => {
  const p = passwordProblem(pw, ctx);
  assert.ok(p && pattern.test(p), `should be refused (${pattern}): ${pw} -> ${p}`);
};

describe("good passwords", () => {
  test("long passphrases and ordinary strong passwords are accepted, with or without symbols or capitals", () => {
    ok("correct horse battery staple");
    ok("purple tractor sings loudly at noon");
    ok("tangerine-mountain-whisper-47");
    ok("kJ8#mQ2vLx9$pR4n");
    ok("this is a long sentence with the word password in it");   // long passphrases may contain ordinary words
    ok("all lowercase but long enough to be fine");               // no forced capitals or symbols
    ok("ÜberLängere Passphrase mit Umlauten 7");                  // non-English characters
  });
  test("exactly the minimum and maximum lengths", () => {
    ok("tjxqvbznwkmr"); // exactly 12
    const long = "amber walnut cobalt harbor violet meadow pencil falcon quartz ember river silver garden lantern thunder marble orchard canyon sparrow velvet"
      .slice(0, MAX_LENGTH);
    assert.equal(long.length, MAX_LENGTH);
    ok(long);           // exactly 128
  });
});

describe("length", () => {
  test("short, long, and empty are refused with a clear message", () => {
    bad("short1", /at least 12/);
    bad("elevenchars", /at least 12/);
    bad("", /at least 12/);
    bad("x".repeat(MAX_LENGTH + 1), /at most 128/);
    assert.equal(MIN_LENGTH, 12);
  });
});

describe("sequences and repeats", () => {
  test("number and letter runs, up or down", () => {
    bad("123456789012", /in order/);
    bad("mypass9876xyzq", /in order/);
    bad("abcdefghijkl", /in order/);
    bad("zyxwvutsrqpo", /in order/);
    bad("Tr0ub4dor&1234", /in order/);
    ok("my 3 dogs are 2026 years old now");   // 3, 2026 are not 4-long runs
    ok("lucky number 135792468 forever");     // steps of two are not runs
  });
  test("repeated characters and repeated patterns", () => {
    bad("aaaaaaaaaaaa", /different|repeating/);
    bad("kkkkkxxxxxxx9", /different|repeating/);
    bad("abababababab", /different|repeating/);
    bad("Zq7!Zq7!Zq7!Zq7!", /different|repeating/);
    bad("Hx4kPm9wTv2nHx4kPm9wTv2nHx4kPm9wTv2n", /repeating/); // a longer pattern repeated would pass the character count, so it needs its own check
    bad("1x1x1x1x1x1x1x", /repeating|different/);
  });
  test("too few different characters", () => {
    bad("aabbaabbabab", /different|repeating/);
    bad("ababababbaba", /different|repeating/);
  });
});

describe("keyboard patterns and common passwords", () => {
  test("keyboard runs, forward, backward and wrapped in other text", () => {
    bad("qwertyuiopas", /keyboard/);
    bad("zaq1xsw2cde3", /keyboard|in order/);
    bad("mypoiuytrewq99", /keyboard/);
    bad("Xasdfgh7788!x", /keyboard/);
  });
  test("the classic patterns: Password1!, p@ssw0rd, Welcome2026", () => {
    bad("Password123456", /too common|in order|easy/);
    bad("Password1!Password1!", /repeating|common|easy/);
    bad("p@ssw0rd!!!!", /repeating|common/);
    bad("P@ssw0rd2026!", /common/);
    bad("Welcome2026!!", /common/);
    bad("Letmein2026!", /common|easy/);
    bad("iloveyou2026", /common|easy/);
    bad("Cooling2026!!", /common/);
    bad("CoolingCRM!2026", /common/);
    bad("Mumbai@12345", /common|in order/);
  });
  test("short passwords containing bad words are refused", () => {
    bad("mypassword!!x7", /easy|common/);
    bad("xQwertyZ99!!", /keyboard|easy/);
  });
});

describe("personal details", () => {
  const ctx = { email: "priya.sharma@acme.example", fullName: "Priya Sharma" };
  test("name or email name inside the password is refused", () => {
    bad("Sharma-tractor-2026-blue", /name/, ctx);
    bad("blue priya moon over lake 9", /name/, ctx);
    bad("priyasharma is my login ok", /name|email/, ctx);
  });
  test("short name parts and the same words for someone else are fine", () => {
    ok("blue-tractor-singing-1x", { email: "ravi@acme.example", fullName: "Ravi Ko" }); // 'ko' too short to matter
    ok("sharma-tractor-moon-lake-9", { email: "ravi@acme.example", fullName: "Ravi Kumar" });
  });
});

describe("it never crashes on odd input", () => {
  test("emoji, spaces, control characters, non-strings", () => {
    ok("🔥🌲🎲 fire tree dice 🎯 sunrise");
    ok("lots   of   spaces   between   these   words"); // extra spaces are allowed
    bad("            x y z q w v   ", /repeating/);       // but a long run of one character is not
    assert.doesNotThrow(() => passwordProblem("\u0000\u0001\u0002\u0003\u0004\u0005\u0006\u0007\u0008\u0009\u000a\u000b"));
    assert.ok(passwordProblem(undefined as unknown as string));
    assert.ok(passwordProblem(12345678901234 as unknown as string));
  });
});
