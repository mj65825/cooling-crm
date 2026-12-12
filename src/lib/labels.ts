// Display names for stored codes. Pure data, safe to use anywhere.
export const STAGE_LABEL: Record<string, string> = {
  lead: "Lead", qualified: "Qualified", sample_trial: "Sample / Trial", quote: "Quote",
  negotiation: "Negotiation", won: "Won", lost: "Lost",
};
export const SOURCE_LABEL: Record<string, string> = {
  web: "Website", referral: "Referral", trade_show: "Trade show",
  outreach: "Outreach", partner: "Partner", other: "Other",
};
export const ROLE_LABEL: Record<string, string> = {
  engineering: "Engineering", procurement: "Procurement",
  decision_maker: "Decision maker", other: "Other",
};
export const TRIAL_LABEL: Record<string, string> = {
  pending: "Pending", passed: "Passed", failed: "Failed",
};
export const ACTIVITY_LABEL: Record<string, string> = {
  call: "Call", meeting: "Meeting", email: "Email (pasted)", note: "Note",
};
export const label = (map: Record<string, string>, key: string | null | undefined) =>
  key ? (map[key] ?? key) : "";

// What each role can do, in plain words (shown when choosing a role).
export const ROLE_INFO: Record<"rep" | "manager" | "admin", { label: string; description: string }> = {
  rep: { label: "Rep", description: "Sees only their own companies, contacts and deals. Right for most salespeople." },
  manager: { label: "Manager", description: "Sees their own plus their team's, and who has overdue reminders. Must belong to a team." },
  admin: { label: "Admin", description: "Sees and can delete everything, handles privacy requests and manages people. Keep this to two people." },
};
