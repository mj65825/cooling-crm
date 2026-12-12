// Fills a database with FAKE demo data: invented companies, people and deals.
// Used only by `npm run demo`. Never run this against the real business database.
import type { DatabaseSync } from "node:sqlite";
import { acceptInvite, confirmTotpSetup, createUser, resetAccess, totpCode } from "../src/lib/auth.ts";
import * as crm from "../src/lib/crm.ts";
import type { User } from "../src/lib/crm.ts";

export const DEMO_PASSWORD = "DemoPass-2026!"; // demo only; the demo server listens on this computer only
// Demo only: a fixed key so the fake demo accounts' 2FA secrets are encrypted like real ones.
// A REAL deployment uses its own secret key file that is never shared or committed (see SECURITY.md).
export const DEMO_SECRET_KEY = "ZGVtby1vbmx5LWtleS1ub3QtZm9yLXJlYWwtdXNlISE=";

export type DemoAccount = { email: string; name: string; role: string; secret: string };

export function seedDemo(db: DatabaseSync): DemoAccount[] {
  const now = new Date();
  const tz = crm.getTimezone(db);
  const day = (offset: number) => crm.todayIn(tz, new Date(now.getTime() + offset * 86_400_000));

  db.exec("insert into teams (id, name) values (1, 'India sales'), (2, 'Europe and Americas')");

  // ----- People (each completes the real invite + 2FA flow) -----
  const rootId = Number(
    db.prepare("insert into users (email, full_name, role) values ('admin@demo.test','Asha Verma','admin')").run().lastInsertRowid,
  );
  const admin: User = { id: rootId, role: "admin", team_id: null };
  const people: { email: string; name: string; role: "admin" | "manager" | "rep"; team: number | null }[] = [
    { email: "admin@demo.test", name: "Asha Verma", role: "admin", team: null },
    { email: "manager@demo.test", name: "Meera Nair", role: "manager", team: 1 },
    { email: "ravi@demo.test", name: "Ravi Kumar", role: "rep", team: 1 },
    { email: "sofia@demo.test", name: "Sofia Martin", role: "rep", team: 2 },
  ];
  const accounts: DemoAccount[] = [];
  const users: Record<string, User> = {};
  for (const p of people) {
    const id = p.email === "admin@demo.test"
      ? rootId
      : createUser(db, admin, now, { email: p.email, full_name: p.name, role: p.role, team_id: p.team }).id;
    const invite = resetAccess(db, admin, now, id);
    const setup = acceptInvite(db, invite.token, DEMO_PASSWORD, now, invite.pin);
    confirmTotpSetup(db, invite.token, totpCode(setup.secret, Math.floor(now.getTime() / 30_000)), now);
    accounts.push({ email: p.email, name: p.name, role: p.role, secret: setup.secret });
    users[p.email] = { id, role: p.role, team_id: p.team };
  }
  db.prepare("update users set last_totp_step = null").run(); // first demo login works immediately
  db.prepare("update users set team_id = 1 where email = 'manager@demo.test'").run();
  const meera = users["manager@demo.test"], ravi = users["ravi@demo.test"], sofia = users["sofia@demo.test"];
  db.prepare("update users set locale = 'en-US' where email = 'sofia@demo.test'").run();

  // ----- Companies and contacts (all invented) -----
  type Role = "engineering" | "procurement" | "decision_maker";
  const company = (
    owner: User, name: string, country: string, source: string,
    contacts: [string, Role, string][],
  ) => {
    const id = crm.createCompany(db, owner, { name, country, lead_source: source });
    for (const [n, role, mail] of contacts) crm.createContact(db, owner, { company_id: id, name: n, role, email: mail, phone: "+00 000 000 0000" });
    return id;
  };
  const quillon = company(ravi, "Quillon Datacenters", "India", "trade_show", [["Anita Rao", "decision_maker", "anita@quillon.example"], ["Dev Patel", "engineering", "dev@quillon.example"]]);
  const halcyon = company(ravi, "Halcyon Compute Pvt Ltd", "India", "referral", [["Karthik S", "engineering", "karthik@halcyon.example"]]);
  const ondine = company(ravi, "Ondine Data Halls", "India", "outreach", [["Farah Khan", "procurement", "farah@ondine.example"], ["Rohit Mehta", "decision_maker", "rohit@ondine.example"]]);
  const cirrus = company(ravi, "Cirrus Vale Hosting", "India", "web", [["Neha Joshi", "engineering", "neha@cirrusvale.example"]]);
  const bramble = company(sofia, "Bramblewick Colocation", "Germany", "referral", [["Lukas Brandt", "procurement", "lukas@bramblewick.example"], ["Eva Hoffmann", "engineering", "eva@bramblewick.example"]]);
  const fenn = company(sofia, "Fennimore Hosting", "Ireland", "trade_show", [["Aoife Byrne", "decision_maker", "aoife@fennimore.example"]]);
  const tess = company(sofia, "Tessellate Cloud Systems", "United States", "web", [["Jordan Blake", "engineering", "jordan@tessellate.example"]]);
  const kestrel = company(sofia, "Kestrel Rack Services", "Netherlands", "outreach", [["Pieter de Vries", "procurement", "pieter@kestrel.example"]]);
  const marlowe = company(sofia, "Marlowe Hyperscale", "United States", "web", [["Casey Lin", "procurement", "casey@marlowe.example"]]);
  const palisade = company(sofia, "Palisade Compute", "Canada", "partner", [["Morgan Tait", "decision_maker", "morgan@palisade.example"]]);
  const orrin = company(meera, "Orrin Edge Networks", "Singapore", "trade_show", [["Wei Tan", "decision_maker", "wei@orrin.example"], ["Priya Menon", "engineering", "priya@orrin.example"]]);
  const zephyrine = company(meera, "Zephyrine Digital", "United Arab Emirates", "partner", [["Omar Haddad", "procurement", "omar@zephyrine.example"]]);

  // ----- Deals, notes, reminders -----
  type Note = [("call" | "meeting" | "email" | "note"), string, number]; // type, text, days ago
  type Follow = [number, string, boolean?]; // days from today (negative = overdue), what to do, done?
  const deal = (
    owner: User, companyId: number, f: Omit<crm.DealFields, "currency"> & { currency: string },
    notes: Note[] = [], follows: Follow[] = [],
  ) => {
    const id = crm.createDeal(db, owner, { company_id: companyId, ...f });
    for (const [type, body, ago] of notes) {
      const aid = crm.addActivity(db, owner, { deal_id: id, type, body });
      db.prepare("update activities set created_at = datetime('now', ?) where id = ?").run(`-${ago} days`, aid);
    }
    for (const [offset, note, done] of follows) {
      const fid = crm.addFollowUp(db, owner, { deal_id: id, due_date: day(offset), note });
      if (done) crm.completeFollowUp(db, owner, fid);
    }
    return id;
  };

  deal(ravi, quillon, { title: "Hall 2 immersion cooling rollout", stage: "sample_trial", value: 18_500_000, currency: "INR", confidence: 60, expected_close: day(75), lead_source: "trade_show", product_line: "Single-phase immersion coolant", volume_litres: 20000, incoterms: "DAP", sample_shipped_on: day(-10), trial_result: "pending" },
    [["meeting", "Site visit at Mumbai hall. Their engineers want a 2-week thermal trial on one tank before ordering. Decision maker Anita joined for the last 20 minutes.", 12],
     ["call", "Dev confirmed the sample arrived and the trial tank is filled. Readings to be shared on Friday.", 4]],
    [[-2, "Ask Dev for the trial temperature readings"], [10, "Send commercial quote for the full 20,000 L"]]);
  deal(ravi, quillon, { title: "Glycol coolant top-up 2027", stage: "won", value: 2_400_000, currency: "INR", confidence: 100, expected_close: day(-20), lead_source: "trade_show", product_line: "Glycol-water coolant concentrate", volume_litres: 4000, incoterms: "FCA" },
    [["note", "PO received. Dispatch scheduled from the Pune warehouse.", 20]]);
  deal(ravi, halcyon, { title: "GPU pod pilot (two-phase)", stage: "qualified", value: 7_500_000, currency: "INR", confidence: 35, expected_close: day(110), lead_source: "referral", product_line: "Two-phase engineered fluid", volume_litres: 3000 },
    [["call", "Karthik explained they are testing a 4-rack GPU pod. Budget is approved but the vendor list is not final.", 6]],
    [[-1, "Send two-phase fluid datasheet and safety data sheet"]]);
  const negotiation = deal(ravi, ondine, { title: "Retrofit: direct-to-chip coolant", stage: "negotiation", value: 12_000_000, currency: "INR", confidence: 75, expected_close: day(20), lead_source: "outreach", product_line: "Direct-to-chip coolant", volume_litres: 9000, incoterms: "DDP", sample_shipped_on: day(-45), trial_result: "passed" },
    [["email", "From: Farah Khan\nSubject: Re: Quote ORN-2217\n\nHi Ravi,\nThe trial results look good to our engineers. Procurement needs payment terms of 45 days and delivery in two batches. Can you confirm both by next Thursday?\n\nRegards,\nFarah", 3],
     ["meeting", "Price discussion. They asked for a 6% volume discount. I offered 4% for a 12-month supply agreement.", 8]],
    [[5, "Confirm 45-day terms and two-batch delivery with finance"]]);
  crm.addActivity(db, meera, { deal_id: negotiation, type: "note", body: "Coaching note: hold at 4% unless they commit to the 12-month agreement. Loop me in if procurement pushes back." });
  deal(ravi, cirrus, { title: "Pilot rack, 500 L", stage: "lead", value: 900_000, currency: "INR", confidence: 10, expected_close: day(150), lead_source: "web", product_line: "Single-phase immersion coolant", volume_litres: 500 },
    [["email", "Website enquiry: interested in a small immersion pilot for one rack. Asked for pricing and lead time.", 1]],
    [[2, "Call Neha to qualify the project"]]);

  deal(sofia, bramble, { title: "Frankfurt campus dielectric fluid", stage: "quote", value: 420_000, currency: "EUR", confidence: 55, expected_close: day(45), lead_source: "referral", product_line: "Dielectric immersion fluid", volume_litres: 35000, incoterms: "DAP", sample_shipped_on: day(-30), trial_result: "passed" },
    [["meeting", "Video call with Lukas and Eva. Trial passed. Quote sent for 35,000 L, delivery to Frankfurt in two shipments.", 5]],
    [[-3, "Follow up on the quote with Lukas"], [14, "Ask Eva for the site's fluid-handling requirements"]]);
  deal(sofia, fenn, { title: "Dublin expansion Phase 1", stage: "negotiation", value: 310_000, currency: "EUR", confidence: 70, expected_close: day(25), lead_source: "trade_show", product_line: "Dielectric immersion fluid", volume_litres: 26000, incoterms: "DAP", sample_shipped_on: day(-50), trial_result: "passed" },
    [["call", "Aoife wants a framework agreement with fixed pricing for 12 months. Legal is reviewing our terms.", 2]],
    [[4, "Send revised pricing schedule"]]);
  deal(sofia, tess, { title: "Austin immersion pilot", stage: "sample_trial", value: 150_000, currency: "USD", confidence: 40, expected_close: day(90), lead_source: "web", product_line: "Single-phase immersion coolant", volume_litres: 12000, incoterms: "FOB", sample_shipped_on: day(-6), trial_result: "pending" },
    [["note", "Sample shipped by air freight. Customs clearance took two days.", 6]],
    [[7, "Check in on trial progress"]]);
  deal(sofia, kestrel, { title: "Amsterdam glycol supply, 3 years", stage: "qualified", value: 95_000, currency: "EUR", confidence: 30, expected_close: day(120), lead_source: "outreach", product_line: "Glycol-water coolant concentrate", volume_litres: 15000 },
    [["call", "Pieter is comparing three suppliers. Price and delivery reliability matter most.", 9]],
    [[3, "Send reference list of existing customers"]]);
  deal(sofia, marlowe, { title: "Virginia hyperscale hall", stage: "lost", value: 800_000, currency: "USD", confidence: 0, expected_close: day(-15), lead_source: "web", product_line: "Two-phase engineered fluid", volume_litres: 60000 },
    [["note", "Lost: customer chose a competitor on price for a very large volume. Keep in touch for the next phase.", 15]]);
  deal(sofia, palisade, { title: "Toronto edge sites", stage: "won", value: 64_000, currency: "USD", confidence: 100, expected_close: day(-35), lead_source: "partner", product_line: "Glycol-water coolant concentrate", volume_litres: 5000 },
    [["note", "Delivered and invoiced. Customer happy; asked about adding two more sites next year.", 30]]);

  deal(meera, orrin, { title: "Singapore colo hall retrofit", stage: "quote", value: 260_000, currency: "USD", confidence: 50, expected_close: day(60), lead_source: "trade_show", product_line: "Single-phase immersion coolant", volume_litres: 18000, incoterms: "DAP", sample_shipped_on: day(-25), trial_result: "passed" },
    [["meeting", "Presented results to Wei and Priya. They need a formal quote in USD with Singapore delivery.", 7]],
    [[6, "Send formal quote"]]);
  deal(meera, zephyrine, { title: "Dubai desert-climate cooling fluid", stage: "qualified", value: 1_100_000, currency: "AED", confidence: 25, expected_close: day(100), lead_source: "partner", product_line: "Dielectric immersion fluid", volume_litres: 8000, incoterms: "DAP" },
    [["call", "Introduced by our regional partner. Omar needs a fluid rated for high ambient temperatures.", 10]],
    [[-4, "Send high-temperature performance data"]]);

  return accounts;
}
