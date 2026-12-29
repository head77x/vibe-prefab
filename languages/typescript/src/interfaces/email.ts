// SPDX-License-Identifier: Apache-2.0
import type { Reply } from "../framework/component.js";
import type { InterfaceDefinition } from "../schema.js";

/**
 * email: send one message with sendMail. Implementations: email-memory (records messages, for tests
 * and local development) and email-ses (Amazon SES v2). A failed send answers { error }.
 * The action is sendMail because send is the Component method that posts a message to another component.
 */

export type EmailSendRequest = {
  to: string | string[];
  subject: string;
  text: string;
  html?: string;
  from?: string;
  replyTo?: string;
  reply?: Reply;
};

export type EmailMessage = {
  messageId: string;
  to: string[];
  subject: string;
  text: string;
  html?: string;
  from: string;
  replyTo?: string;
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAILBOX = /^(?:"?([^"<]*)"?\s*)?<([^<>\s]+)>$/;

/** Trim and lowercase an address, or undefined when it is not an email. */
export function normalizeEmail(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const email = value.trim().toLowerCase();
  return EMAIL.test(email) ? email : undefined;
}

/**
 * A sender as a bare address or `Name <email>`. `email` is normalized; `formatted` keeps a display
 * name when one was given, which SES accepts in FromEmailAddress.
 */
export function parseMailbox(value: unknown): { email: string; formatted: string } | undefined {
  if (typeof value !== "string") return undefined;
  const raw = value.trim();
  const angled = MAILBOX.exec(raw);
  if (angled) {
    const email = normalizeEmail(angled[2]);
    if (!email) return undefined;
    const name = (angled[1] ?? "").trim();
    return { email, formatted: name ? `${name} <${email}>` : email };
  }
  const email = normalizeEmail(raw);
  return email ? { email, formatted: email } : undefined;
}

/** Recipients as a non-empty list of normalized addresses, or undefined when any address is invalid. */
export function emailRecipients(to: unknown): string[] | undefined {
  const list = typeof to === "string" ? [to] : Array.isArray(to) ? to : undefined;
  if (!list || list.length === 0) return undefined;
  const recipients: string[] = [];
  for (const item of list) {
    const email = normalizeEmail(item);
    if (!email) return undefined;
    recipients.push(email);
  }
  return recipients;
}

/** A message when a send request cannot be used. */
export function emailSendError(request: { to?: unknown; subject?: unknown; text?: unknown; html?: unknown; from?: unknown; replyTo?: unknown }, defaultFrom = ""): string | undefined {
  if (!emailRecipients(request.to)) return "to must be an email address or a list of them.";
  if (typeof request.subject !== "string" || request.subject.trim() === "") return "subject must be a non-empty string.";
  if (typeof request.text !== "string" || request.text === "") return "text must be a non-empty string.";
  if (request.html !== undefined && typeof request.html !== "string") return "html must be a string.";
  const from = parseMailbox(request.from ?? defaultFrom);
  if (!from) return "from must be an email address. Set from on the request or the component.";
  if (request.replyTo !== undefined && request.replyTo !== "" && !normalizeEmail(request.replyTo)) return "replyTo must be an email address.";
  return undefined;
}

const reply = { type: "Reply", description: "Where to send the answer." };
const error = { type: "string", description: "Set instead of the result when the request failed." };

export const emailInterface: InterfaceDefinition = {
  name: "email",
  description: "Sends one email with sendMail. Failed requests answer with { error }.",
  actions: {
    sendMail: {
      description: "Send one message. Answers the provider's message id. Named sendMail because send is the Component method that posts a message.",
      payload: {
        to: { type: "string | string[]", description: "Recipient address, or a list of them.", required: true },
        subject: { type: "string", description: "Subject line.", required: true },
        text: { type: "string", description: "Plain-text body.", required: true },
        html: { type: "string", description: "Optional HTML body." },
        from: { type: "string", description: "Sender address, or Name <email>. The component's from is used when this is omitted." },
        replyTo: { type: "string", description: "Optional Reply-To address." },
        reply,
      },
      replies: { messageId: { type: "string", description: "The provider's id for the sent message." }, error },
    },
  },
};
