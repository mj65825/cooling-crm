import { getDb } from "@/lib/db";
import { AccessError } from "@/lib/crm";
import { exportContact } from "@/lib/privacy";
import { getCurrentUser } from "@/lib/session";

// Downloads everything held about one contact as a JSON file. Admin only.
// Anyone else gets the same "not found" as a page that does not exist.
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return new Response("Not found", { status: 404 });

  const contactId = Number(new URL(request.url).searchParams.get("contact_id"));
  if (!Number.isInteger(contactId) || contactId <= 0) return new Response("Bad request", { status: 400 });

  try {
    const data = exportContact(getDb(), user, contactId);
    return new Response(JSON.stringify(data, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="contact-${contactId}-data.json"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    if (e instanceof AccessError) return new Response("Not found", { status: 404 });
    throw e;
  }
}
