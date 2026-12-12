// Password rules, following the modern approach in NIST SP 800-63B:
//   * LENGTH matters most (12 minimum, long passphrases and pasting allowed, 128 maximum);
//   * NO forced uppercase / lowercase / symbol rules (they push people into "Password1!");
//   * BLOCK the passwords attackers try first: sequences, repeats, keyboard runs, very
//     common passwords, and anything built from the person's own name or email.
// Passwords are also protected by the second step (the phone code), a 5-try lockout, and a
// slow hash, so these rules do not have to be extreme. A small built-in list is used;
// nothing is sent to any outside service.

export const MIN_LENGTH = 12;
export const MAX_LENGTH = 128;

// Most common bases. "Password1!", "p@ssw0rd" and "welcome2026" all reduce to one of these.
const COMMON = new Set([
  "password", "passwd", "pass", "admin", "administrator", "root", "toor", "user", "guest", "test", "testing",
  "default", "changeme", "welcome", "login", "letmein", "access", "secret", "hello", "hellohello",
  "qwerty", "qwertyuiop", "abc123", "iloveyou", "trustno1", "monkey", "dragon", "master", "shadow",
  "sunshine", "princess", "football", "baseball", "basketball", "soccer", "hockey", "cricket", "superman",
  "batman", "starwars", "freedom", "whatever", "summer", "winter", "spring", "autumn", "flower", "cookie",
  "computer", "internet", "michael", "jennifer", "charlie", "jessica", "amanda", "nicole", "ashley",
  "thomas", "robert", "daniel", "george", "andrew", "joshua", "matthew", "ranger", "buster", "harley",
  "jordan", "tigger", "pepper", "ginger", "maggie", "killer", "hunter", "ninja", "mustang", "maverick",
  "bailey", "cheese", "chocolate", "lovely", "angel", "blessed", "london", "liverpool", "arsenal",
  "india", "mumbai", "delhi", "chennai", "bangalore", "hyderabad", "krishna", "ganesh", "lakshmi",
  "sachin", "rahul", "anand", "bollywood", "company", "business", "cooling", "coolingcrm", "crm",
  "datacenter", "datacentre", "passw0rd", "p4ssword", "p4ssw0rd",
]);

// Words that make a SHORT password weak wherever they appear. Long passphrases (over 20
// letters and digits) are allowed to contain them as ordinary words.
const BAD_SUBSTRINGS = ["password", "letmein", "iloveyou", "qwerty", "trustno1", "changeme", "admin123"];

const KEYBOARD_ROWS = ["1234567890", "qwertyuiop", "asdfghjkl", "zxcvbnm", "qazwsxedcrfvtgbyhnujmikolp"];
const KEY_WALKS = new Set<string>();
for (const row of KEYBOARD_ROWS)
  for (let i = 0; i + 5 <= row.length; i++) {
    const w = row.slice(i, i + 5);
    KEY_WALKS.add(w);
    KEY_WALKS.add([...w].reverse().join(""));
  }

// Well-known walks across the keyboard that are not on a single row.
const KEY_PATTERNS = [
  "1qaz2wsx", "zaq1xsw2", "zaq12wsx", "1qazxsw2", "qazwsx", "qazxsw", "1q2w3e4r", "q1w2e3r4", "qweasd",
  "qweasdzxc", "1234qwer", "qwer1234", "qwerasdf", "asdfzxcv", "poiuytrewq", "mnbvcxz", "lkjhgfdsa",
];

// Four or more characters in a row that count up or down: 1234, 4321, abcd, dcba.
function hasSequentialRun(lower: string, run = 4): boolean {
  const chars = [...lower];
  let up = 1, down = 1;
  for (let i = 1; i < chars.length; i++) {
    const a = chars[i - 1], b = chars[i];
    const bothAlnum = /[a-z0-9]/.test(a) && /[a-z0-9]/.test(b);
    const d = b.codePointAt(0)! - a.codePointAt(0)!;
    up = bothAlnum && d === 1 ? up + 1 : 1;
    down = bothAlnum && d === -1 ? down + 1 : 1;
    if (up >= run || down >= run) return true;
  }
  return false;
}

// aaaa..., or a short unit repeated three or more times (abababab, ab12ab12ab12).
function hasRepeats(s: string): boolean {
  if (/(.)\1{3,}/u.test(s)) return true;
  const n = s.length;
  // The whole password is one chunk of any size, repeated: length without extra strength.
  for (let unit = 1; unit <= n / 2; unit++)
    if (n % unit === 0 && s === s.slice(0, unit).repeat(n / unit)) return true;
  for (let unit = 1; unit <= 6; unit++) {
    if (n < unit * 3) break;
    let all = true;
    for (let i = unit; i < n && all; i++) all = s[i] === s[i % unit];
    if (all) return true;
  }
  return false;
}

const LEET: Record<string, string> = { "0": "o", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s" };
const alnum = (s: string) => s.replace(/[^a-z0-9]/g, "");

function isCommonForm(form: string): boolean {
  return COMMON.has(form) || COMMON.has(form.replace(/\d+$/, ""));
}

// Returns a plain-English problem, or null if the password is acceptable.
export function passwordProblem(
  password: string,
  context: { email?: string; fullName?: string } = {},
): string | null {
  if (typeof password !== "string") return "Enter a password";
  const length = [...password].length;
  if (length < MIN_LENGTH) return `Use at least ${MIN_LENGTH} characters. A sentence of several random words works well.`;
  if (length > MAX_LENGTH) return `Use at most ${MAX_LENGTH} characters.`;

  const lower = password.toLowerCase();
  const swap = (s: string) => alnum([...s].map((c) => LEET[c] ?? c).join("")); // p@ssw0rd -> password
  const plain = alnum(lower);          // letters and digits only
  const deleet = swap(lower);
  // Everything up to the last letter, so "P@ssw0rd2026!" is judged as "p@ssw0rd" (the year is just a suffix).
  const head = lower.replace(/[^a-z]+$/, "");

  if (new Set([...lower]).size < 6) return "Use more different characters.";
  if (hasSequentialRun(lower)) return "Avoid runs of characters in order, such as 1234 or abcd.";
  if (hasRepeats(lower)) return "Avoid repeating the same character or a short pattern over and over.";
  for (const form of [lower, plain])
    for (let i = 0; i + 5 <= form.length; i++)
      if (KEY_WALKS.has(form.slice(i, i + 5))) return "Avoid keyboard patterns such as qwerty or asdfg.";
  if (KEY_PATTERNS.some((p) => plain.includes(p))) return "Avoid keyboard patterns such as qwerty or 1qaz2wsx.";
  if (isCommonForm(plain) || isCommonForm(deleet) || COMMON.has(alnum(head)) || COMMON.has(swap(head)))
    return "That password is too common. Choose something less predictable.";
  if (plain.length <= 20 && BAD_SUBSTRINGS.some((w) => plain.includes(w) || deleet.includes(w)))
    return "That password is too easy to guess. Choose something less predictable.";

  // Built from the person's own details?
  const local = alnum((context.email ?? "").split("@")[0].toLowerCase());
  if (local.length >= 4 && plain.includes(local)) return "Do not include your email name in your password.";
  for (const part of (context.fullName ?? "").toLowerCase().split(/\s+/).map(alnum))
    if (part.length >= 4 && plain.includes(part)) return "Do not include your name in your password.";

  return null;
}
