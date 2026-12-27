import nodemailer from "nodemailer";
import { getSiteUrl } from "./siteUrl";
import type { InquiryDetails } from "./inquiryValidation";
import { formatEuro, orderReference, type ShopOrder } from "./shop";
import { publicText } from "./publicText";
import { isPublicLocale } from "./publicLocale";
import { MAIN_CONTACT_EMAIL, MAIN_CONTACT_LOCATION, MAIN_CONTACT_NUMBER } from "@/utils/defines/CONTACTS";

export function getNotificationRecipients(): string[] {
  const configured = process.env.NOTIFICATION_TO_EMAIL?.trim();
  if (!configured) {
    throw new Error("NOTIFICATION_TO_EMAIL must contain at least one email address.");
  }

  let recipients: unknown;
  try {
    recipients = JSON.parse(configured);
  } catch {
    // Keep existing single-address values working during configuration changes.
    recipients = configured.split(",");
  }

  if (!Array.isArray(recipients) || recipients.length === 0 ||
      recipients.some((email) => typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))) {
    throw new Error("NOTIFICATION_TO_EMAIL must be a JSON array of valid email addresses.");
  }

  return [...new Set(recipients.map((email: string) => email.trim()))];
}

function getTransporter() {
  const host = process.env.GMAIL_HOST;
  const port = process.env.GMAIL_PORT;
  const user = process.env.GMAIL_USERNAME;
  const pass = process.env.GMAIL_PASSWORD;
  const secure = process.env.GMAIL_ENCRYPTION?.toLowerCase() === "ssl";

  if (!host || !port || !user || !pass) {
    throw new Error(
      "Missing Gmail config: GMAIL_HOST, GMAIL_PORT, GMAIL_USERNAME, GMAIL_PASSWORD must be set."
    );
  }

  return nodemailer.createTransport({
    host,
    port: Number(port),
    secure: port === "465" || secure,
    auth: { user, pass },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
    ...(process.env.GMAIL_ENCRYPTION?.toLowerCase() === "tls" && { requireTLS: true }),
  });
}

function getFrom() {
  const fromAddress = process.env.GMAIL_FROM_ADDRESS || process.env.GMAIL_USERNAME;
  const fromName = process.env.GMAIL_FROM_NAME || "Notification Center";
  return fromName ? `"${fromName}" <${fromAddress}>` : fromAddress;
}

export type CharterPayload = {
  name: string;
  email: string;
  phone?: string | null;
  charter_type: string;
  date_from: string;
  date_to: string;
  group_size: number;
  note?: string | null;
};

export type TransportationPayload = {
  name: string;
  email: string;
  phone?: string | null;
  date_start: string;
  deadline_date: string;
  start_point: string;
  end_point: string;
  boat_weight_kg?: number | null;
  boat_length_m?: number | null;
  boat_beam_m?: number | null;
  boat_draft_m?: number | null;
  boat_height_m?: number | null;
  note?: string | null;
};

export type ContactPayload = {
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  message: string;
};

function formatCharterHtml(data: CharterPayload): string {
  return `
    <h2>New Charter Request</h2>
    <p><strong>Name:</strong> ${escapeHtml(data.name)}</p>
    <p><strong>Email:</strong> ${escapeHtml(data.email)}</p>
    ${data.phone ? `<p><strong>Phone:</strong> ${escapeHtml(data.phone)}</p>` : ""}
    <p><strong>Yacht model:</strong> ${escapeHtml(data.charter_type)}</p>
    <p><strong>Date from:</strong> ${escapeHtml(data.date_from)}</p>
    <p><strong>Date to:</strong> ${escapeHtml(data.date_to)}</p>
    <p><strong>Group size:</strong> ${data.group_size}</p>
    ${data.note ? `<p><strong>Note:</strong><br/>${escapeHtml(data.note).replace(/\n/g, "<br/>")}</p>` : ""}
  `.trim();
}

function formatTransportationHtml(data: TransportationPayload): string {
  const optional = [
    data.boat_weight_kg != null && `Weight: ${data.boat_weight_kg} kg`,
    data.boat_length_m != null && `Length: ${data.boat_length_m} m`,
    data.boat_beam_m != null && `Beam: ${data.boat_beam_m} m`,
    data.boat_draft_m != null && `Draft: ${data.boat_draft_m} m`,
    data.boat_height_m != null && `Height: ${data.boat_height_m} m`,
  ].filter(Boolean);
  return `
    <h2>New Transportation Request</h2>
    <p><strong>Name:</strong> ${escapeHtml(data.name)}</p>
    <p><strong>Email:</strong> ${escapeHtml(data.email)}</p>
    ${data.phone ? `<p><strong>Phone:</strong> ${escapeHtml(data.phone)}</p>` : ""}
    <p><strong>Date start:</strong> ${escapeHtml(data.date_start)}</p>
    <p><strong>Deadline:</strong> ${escapeHtml(data.deadline_date)}</p>
    <p><strong>From:</strong> ${escapeHtml(data.start_point)}</p>
    <p><strong>To:</strong> ${escapeHtml(data.end_point)}</p>
    ${optional.length ? `<p><strong>Boat:</strong> ${optional.join(", ")}</p>` : ""}
    ${data.note ? `<p><strong>Note:</strong><br/>${escapeHtml(data.note).replace(/\n/g, "<br/>")}</p>` : ""}
  `.trim();
}

function formatContactHtml(data: ContactPayload): string {
  const name = `${escapeHtml(data.first_name)} ${escapeHtml(data.last_name)}`.trim();
  return `
    <h2>New Contact Form Submission</h2>
    <p><strong>Name:</strong> ${name}</p>
    <p><strong>Email:</strong> ${escapeHtml(data.email)}</p>
    <p><strong>Phone:</strong> ${escapeHtml(data.phone)}</p>
    ${data.message ? `<p><strong>Message:</strong><br/>${escapeHtml(data.message).replace(/\n/g, "<br/>")}</p>` : ""}
  `.trim();
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function sendContactNotification(data: ContactPayload): Promise<void> {
  const transporter = getTransporter();
  const name = `${data.first_name} ${data.last_name}`.trim();
  await transporter.sendMail({
    from: getFrom(),
    to: getNotificationRecipients(),
    subject: `[Exelero] New Contact from ${name}`,
    html: formatContactHtml(data),
    text: `New Contact Form\n\nName: ${name}\nEmail: ${data.email}\nPhone: ${data.phone}${data.message ? `\n\nMessage:\n${data.message}` : ""}`,
  });
}

export async function sendInquiryNotification(data: InquiryDetails & {
  id: string;
  type: "boat" | "partner";
  subject: string;
  path: string;
}, recipient: string): Promise<void> {
  const sourceUrl = `${getSiteUrl()}${data.path}`;
  const fields = [["Name", data.name], ["Email", data.email], ["Phone", data.phone || "Not provided"], ...(data.message ? [["Message", data.message]] : []), ...Object.entries(data.answers)];
  const result = await getTransporter().sendMail({
    from: getFrom(),
    to: recipient,
    replyTo: { name: data.name, address: data.email },
    messageId: `<${data.id}.${Buffer.from(recipient).toString("base64url")}@exeleroyachting.com>`,
    subject: `[Exelero] ${data.subject} inquiry from ${data.name}`,
    html: `<h2>New ${data.type} inquiry: ${escapeHtml(data.subject)}</h2><p><a href="${escapeHtml(sourceUrl)}">View ${data.type}</a></p>${fields.map(([label, value]) => `<p><strong>${escapeHtml(label)}:</strong><br/>${escapeHtml(value).replace(/\n/g, "<br/>")}</p>`).join("")}`,
    text: `${data.subject} inquiry\n${sourceUrl}\n\n${fields.map(([label, value]) => `${label}: ${value}`).join("\n")}`,
  });
  if (result.rejected?.length || !result.accepted?.length) throw new Error("Notification recipient was not accepted.");
}

export async function sendCharterNotification(data: CharterPayload): Promise<void> {
  const transporter = getTransporter();
  await transporter.sendMail({
    from: getFrom(),
    to: getNotificationRecipients(),
    subject: `[Exelero] New Charter Request from ${data.name}`,
    html: formatCharterHtml(data),
    text: `New Charter Request\n\nName: ${data.name}\nEmail: ${data.email}\nYacht model: ${data.charter_type}\nDate from: ${data.date_from}\nDate to: ${data.date_to}\nGroup size: ${data.group_size}${data.note ? `\nNote: ${data.note}` : ""}`,
  });
}

export async function sendTransportationNotification(data: TransportationPayload): Promise<void> {
  const transporter = getTransporter();
  await transporter.sendMail({
    from: getFrom(),
    to: getNotificationRecipients(),
    subject: `[Exelero] New Transportation Request from ${data.name}`,
    html: formatTransportationHtml(data),
    text: `New Transportation Request\n\nName: ${data.name}\nEmail: ${data.email}\nDate start: ${data.date_start}\nDeadline: ${data.deadline_date}\nFrom: ${data.start_point}\nTo: ${data.end_point}${data.note ? `\nNote: ${data.note}` : ""}`,
  });
}

// Table layout and inline styles: email clients ignore stylesheets and flexbox.
function brandedEmail(heading: string, body: string): string {
  const site = getSiteUrl();
  return `<!doctype html><html><body style="margin:0;padding:0;background:#f5f8f8;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f8f8;padding:24px 12px;font-family:'Source Sans 3',Arial,sans-serif;color:#19313c;">
<tr><td align="center"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid #d8e0e3;border-radius:8px;overflow:hidden;">
<tr><td style="background:#19313c;padding:20px 32px;border-bottom:4px solid #1dbae7;"><a href="${site}"><img src="${site}/assets/images/logo/footer-logo.png" width="130" height="36" alt="Exelero Yachting" style="display:block;border:0;"></a></td></tr>
<tr><td style="padding:32px;font-size:16px;line-height:1.55;"><h1 style="margin:0 0 16px;font-size:24px;line-height:1.3;color:#19313c;">${escapeHtml(heading)}</h1>${body}</td></tr>
<tr><td style="padding:20px 32px;border-top:1px solid #d8e0e3;font-size:13px;line-height:1.6;color:#60747b;">Exelero Yachting · ${escapeHtml(MAIN_CONTACT_LOCATION)}<br><a href="mailto:${MAIN_CONTACT_EMAIL}" style="color:#146a88;">${MAIN_CONTACT_EMAIL}</a> · <a href="tel:${MAIN_CONTACT_NUMBER.replace(/\s/g, "")}" style="color:#146a88;">${MAIN_CONTACT_NUMBER}</a></td></tr>
</table></td></tr></table></body></html>`;
}

function orderSummaryHtml(order: ShopOrder, t: (value: string) => string): string {
  const cell = "padding:10px 0;border-bottom:1px solid #d8e0e3;vertical-align:top;";
  const rows = order.items.map(item => `<tr><td style="${cell}">${escapeHtml(item.name)}${item.sku ? `<br><span style="color:#60747b;font-size:13px;">${escapeHtml(item.sku)}</span>` : ""}</td><td style="${cell}text-align:center;white-space:nowrap;">× ${item.quantity}</td><td style="${cell}text-align:right;white-space:nowrap;">${formatEuro(item.price * item.quantity, order.locale)}</td></tr>`).join("");
  const lines = (values: (string | null)[]) => values.filter(Boolean).map(value => escapeHtml(value!)).join("<br>");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:15px;margin:8px 0 24px;">${rows}
<tr><td colspan="2" style="padding:12px 0;font-weight:700;">${escapeHtml(t("Total incl. VAT"))}</td><td style="padding:12px 0;text-align:right;font-weight:700;white-space:nowrap;">${formatEuro(order.total, order.locale)}</td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:15px;"><tr>
<td style="vertical-align:top;padding:0 12px 16px 0;width:50%;"><strong>${escapeHtml(t("Delivery address"))}</strong><br>${lines([order.name, order.address, `${order.postal_code} ${order.city}`, order.country, order.phone])}</td>
${order.company_name ? `<td style="vertical-align:top;padding:0 0 16px;width:50%;"><strong>${escapeHtml(t("Invoice to"))}</strong><br>${lines([order.company_name, order.company_vat, order.company_address])}</td>` : ""}
</tr></table>${order.note ? `<p style="margin:0 0 16px;"><strong>${escapeHtml(t("Note"))}</strong><br>${escapeHtml(order.note).replace(/\n/g, "<br>")}</p>` : ""}`;
}

export async function sendOrderConfirmation(order: ShopOrder): Promise<void> {
  const locale = isPublicLocale(order.locale) ? order.locale : "en";
  const t = (value: string) => publicText(locale, value);
  const reference = orderReference(order.order_number);
  await getTransporter().sendMail({
    from: getFrom(),
    to: { name: order.name, address: order.email },
    replyTo: MAIN_CONTACT_EMAIL,
    messageId: `<order-${order.id}.customer@exeleroyachting.com>`,
    subject: `${t("Order request received")} ${reference} · Exelero Yachting`,
    html: brandedEmail(`${t("Thank you for your order")}, ${order.name}`, `<p style="margin:0 0 16px;">${escapeHtml(t("We have received your order request"))} <strong>${reference}</strong>. ${escapeHtml(t("No payment has been taken. We will confirm availability and email you an invoice with payment details, usually within one business day."))}</p>${orderSummaryHtml(order, t)}<p style="margin:0;">${escapeHtml(t("Questions about your order? Reply to this email."))}</p>`),
    text: `${t("Thank you for your order")}, ${order.name}\n\n${t("We have received your order request")} ${reference}. ${t("No payment has been taken. We will confirm availability and email you an invoice with payment details, usually within one business day.")}\n\n${order.items.map(item => `${item.quantity} × ${item.name} — ${formatEuro(item.price * item.quantity, order.locale)}`).join("\n")}\n${t("Total incl. VAT")}: ${formatEuro(order.total, order.locale)}`,
  });
}

export async function sendOrderNotification(order: ShopOrder): Promise<void> {
  const t = (value: string) => value;
  const reference = orderReference(order.order_number);
  await getTransporter().sendMail({
    from: getFrom(),
    to: getNotificationRecipients(),
    replyTo: { name: order.name, address: order.email },
    messageId: `<order-${order.id}.team@exeleroyachting.com>`,
    subject: `[Exelero] New shop order ${reference} from ${order.name} — ${formatEuro(order.total)}`,
    html: brandedEmail(`New order ${reference}`, `<p style="margin:0 0 16px;">${escapeHtml(order.name)} · <a href="mailto:${escapeHtml(order.email)}" style="color:#146a88;">${escapeHtml(order.email)}</a>${order.company_name ? ` · ${escapeHtml(order.company_name)}` : ""}</p><p style="margin:0 0 16px;">Stock has been reserved. Send the customer an invoice with payment details, then update the order status.</p>${orderSummaryHtml(order, t)}<p style="margin:0;"><a href="${getSiteUrl()}/account?tab=shop-orders" style="display:inline-block;background:#146a88;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;font-weight:600;">Open orders</a></p>`),
    text: `New order ${reference}\n${order.name} <${order.email}> ${order.phone}\n\n${order.items.map(item => `${item.quantity} × ${item.name}${item.sku ? ` (${item.sku})` : ""} — ${formatEuro(item.price * item.quantity)}`).join("\n")}\nTotal: ${formatEuro(order.total)}\n\n${getSiteUrl()}/account?tab=shop-orders`,
  });
}
