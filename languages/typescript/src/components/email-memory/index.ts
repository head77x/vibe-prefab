// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";
import { emailRecipients, emailSendError, type EmailMessage, type EmailSendRequest, normalizeEmail, parseMailbox } from "../../interfaces/email.js";

/**
 * Email that records every sendMail in memory instead of delivering it. Implements email; for tests,
 * local development, and demo mode. list answers the recorded messages so a test can read an OTP.
 *
 * @implements email
 * @tags email, test
 */
export class EmailMemory extends Component {
  /** Default sender when a send omits from. */
  from = "noreply@example.com";

  readonly #sent: EmailMessage[] = [];
  #next = 1;

  /**
   * Record one message and answer its id.
   * @replies messageId: string - The id of the recorded message.
   */
  sendMail({ to, subject, text, html, from, replyTo, reply }: EmailSendRequest): void {
    const error = emailSendError({ to, subject, text, html, from, replyTo }, this.from);
    if (error) return this.reply(reply, { error });
    const message: EmailMessage = {
      messageId: `mem-${this.#next++}`,
      to: emailRecipients(to) as string[],
      subject,
      text,
      from: (parseMailbox(from ?? this.from) as { formatted: string }).formatted,
      ...(html ? { html } : {}),
      ...(replyTo ? { replyTo: normalizeEmail(replyTo) as string } : {}),
    };
    this.#sent.push(message);
    this.reply(reply, { messageId: message.messageId });
  }

  /**
   * The messages recorded so far, oldest first.
   * @replies messages: EmailMessage[] - Copies of the recorded messages.
   */
  list({ reply }: { reply?: Reply }): void {
    this.reply(reply, { messages: this.#sent.map((message) => ({ ...message, to: [...message.to] })) });
  }

  /**
   * Drop every recorded message.
   * @replies cleared: number - How many messages were dropped.
   */
  clear({ reply }: { reply?: Reply } = {}): void {
    const cleared = this.#sent.length;
    this.#sent.length = 0;
    this.reply(reply, { cleared });
  }
}

export default EmailMemory;
