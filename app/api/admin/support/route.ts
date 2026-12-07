import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export async function PATCH(request: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "super_admin") return NextResponse.json({ error: "Super Admin access required." }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });

  const ticketId = String(body.ticket_id || "");
  const action = String(body.action || "");
  if (!ticketId) return NextResponse.json({ error: "Ticket is required." }, { status: 400 });

  const admin = createAdminClient();
  const { data: ticket, error: ticketError } = await admin.from("support_tickets")
    .select("id,school_id,status,priority,last_response_at,updated_at")
    .eq("id", ticketId)
    .maybeSingle();
  if (ticketError) return NextResponse.json({ error: "Unable to load support ticket." }, { status: 500 });
  if (!ticket) return NextResponse.json({ error: "Support ticket not found." }, { status: 404 });

  if (action === "status") {
    const status = String(body.status || "");
    if (!["open", "in_progress", "waiting_on_school", "resolved", "closed"].includes(status)) {
      return NextResponse.json({ error: "Invalid status." }, { status: 400 });
    }
    const patch: Record<string, unknown> = { status, updated_at: new Date().toISOString() };
    if (status === "resolved") patch.resolved_at = new Date().toISOString();
    if (status === "closed") patch.closed_at = new Date().toISOString();
    const { data: changed, error } = await admin.from("support_tickets").update(patch)
      .eq("id", ticketId).eq("status", ticket.status).select("id").maybeSingle();
    if (error) return NextResponse.json({ error: "Unable to update support ticket status." }, { status: 500 });
    if (!changed) return NextResponse.json({ error: "Ticket status changed concurrently. Refresh and retry." }, { status: 409 });

    const { error: auditError } = await admin.from("audit_logs").insert({
      user_id: ctx.user.id, school_id: ticket.school_id, action: "support_ticket_status_changed",
      entity_type: "support_ticket", entity_id: ticketId,
      old_values: { status: ticket.status }, new_values: { status }
    });
    if (auditError) {
      const rollback = await admin.from("support_tickets").update({ status: ticket.status, updated_at: ticket.updated_at })
        .eq("id", ticketId).eq("status", status);
      return NextResponse.json({ error: rollback.error ? "Ticket status audit failed and rollback requires reconciliation." : "Ticket status was restored because audit logging failed." }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  if (action === "priority") {
    const priority = String(body.priority || "");
    if (!["low", "medium", "high", "urgent"].includes(priority)) {
      return NextResponse.json({ error: "Invalid priority." }, { status: 400 });
    }
    const { data: changed, error } = await admin.from("support_tickets").update({ priority, updated_at: new Date().toISOString() })
      .eq("id", ticketId).eq("priority", ticket.priority).select("id").maybeSingle();
    if (error) return NextResponse.json({ error: "Unable to update support ticket priority." }, { status: 500 });
    if (!changed) return NextResponse.json({ error: "Ticket priority changed concurrently. Refresh and retry." }, { status: 409 });

    const { error: auditError } = await admin.from("audit_logs").insert({
      user_id: ctx.user.id, school_id: ticket.school_id, action: "support_ticket_priority_changed",
      entity_type: "support_ticket", entity_id: ticketId,
      old_values: { priority: ticket.priority }, new_values: { priority }
    });
    if (auditError) {
      const rollback = await admin.from("support_tickets").update({ priority: ticket.priority, updated_at: ticket.updated_at })
        .eq("id", ticketId).eq("priority", priority);
      return NextResponse.json({ error: rollback.error ? "Ticket priority audit failed and rollback requires reconciliation." : "Ticket priority was restored because audit logging failed." }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  if (action === "reply") {
    const message = String(body.message || "").trim();
    if (!message || message.length > 10000) {
      return NextResponse.json({ error: "A reply message of 1–10,000 characters is required." }, { status: 400 });
    }
    const { data: createdMessage, error: messageError } = await admin.from("support_ticket_messages")
      .insert({ ticket_id: ticketId, sender_id: ctx.user.id, message, is_internal: false })
      .select("id")
      .single();
    if (messageError || !createdMessage) return NextResponse.json({ error: "Unable to save support reply." }, { status: 400 });

    const now = new Date().toISOString();
    const { data: changed, error: updateError } = await admin.from("support_tickets")
      .update({ status: "in_progress", last_response_at: now, updated_at: now })
      .eq("id", ticketId)
      .eq("status", ticket.status)
      .select("id")
      .maybeSingle();
    if (updateError || !changed) {
      const cleanup = await admin.from("support_ticket_messages").delete().eq("id", createdMessage.id);
      return NextResponse.json({ error: cleanup.error ? "Reply save failed and the message requires reconciliation." : "Ticket changed concurrently; reply was removed. Refresh and retry." }, { status: 409 });
    }

    const { error: auditError } = await admin.from("audit_logs").insert({
      user_id: ctx.user.id, school_id: ticket.school_id, action: "support_ticket_reply",
      entity_type: "support_ticket", entity_id: ticketId,
      new_values: { message_id: createdMessage.id, status: "in_progress" }
    });
    if (auditError) {
      const messageCleanup = await admin.from("support_ticket_messages").delete().eq("id", createdMessage.id);
      const ticketCleanup = await admin.from("support_tickets").update({
        status: ticket.status, last_response_at: ticket.last_response_at, updated_at: ticket.updated_at
      }).eq("id", ticketId).eq("status", "in_progress");
      if (messageCleanup.error || ticketCleanup.error) {
        return NextResponse.json({ error: "Reply audit failed and automatic rollback was incomplete. Reconciliation is required." }, { status: 500 });
      }
      return NextResponse.json({ error: "Reply was rolled back because audit logging failed." }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
}
