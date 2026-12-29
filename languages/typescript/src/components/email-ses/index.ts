// SPDX-License-Identifier: Apache-2.0
import { Component } from "../../framework/component.js";
import { awsCredentials, signAwsRequest } from "../../interfaces/aws-sign.js";
import { emailRecipients, emailSendError, type EmailSendRequest, normalizeEmail, parseMailbox } from "../../interfaces/email.js";

type SesAnswer = { MessageId?: string; message?: string; Message?: string };

/**
 * Email sent through Amazon SES v2. Implements email. Requests are signed with AWS Signature
 * Version 4 and sent with fetch, so tests can point endpoint at a local mock. The sender identity
 * must already be verified in SES.
 *
 * @platform node
 * @implements email
 * @tags email, aws, ses, node
 */
export class EmailSes extends Component {
  /** Default sender when a send omits from. A bare address or Name <email>. Must be a verified SES identity. */
  from = "";
  /** AWS region of the SES endpoint. */
  region = "us-east-1";
  /** Empty uses the regional SES endpoint. Set this to a local mock in tests. */
  endpoint = "";
  accessKeyId = "";
  secretAccessKey = "";
  sessionToken = "";

  /**
   * Send one message through SES.
   * @replies messageId: string - The SES message id.
   */
  sendMail({ to, subject, text, html, from, replyTo, reply }: EmailSendRequest): void {
    const error = emailSendError({ to, subject, text, html, from, replyTo }, this.from);
    if (error) return this.reply(reply, { error });
    this.#run(reply, async () => {
      const sender = (parseMailbox(from ?? this.from) as { formatted: string }).formatted;
      const body: Record<string, unknown> = {
        FromEmailAddress: sender,
        Destination: { ToAddresses: emailRecipients(to) },
        Content: {
          Simple: {
            Subject: { Data: subject, Charset: "UTF-8" },
            Body: {
              Text: { Data: text, Charset: "UTF-8" },
              ...(html ? { Html: { Data: html, Charset: "UTF-8" } } : {}),
            },
          },
        },
      };
      const replyToAddress = replyTo ? normalizeEmail(replyTo) : undefined;
      if (replyToAddress) body.ReplyToAddresses = [replyToAddress];
      const answer = await this.#call(body);
      if (!answer.MessageId) throw new Error("SES did not return a MessageId.");
      return { messageId: answer.MessageId };
    });
  }

  #run(reply: EmailSendRequest["reply"], work: () => Promise<Record<string, unknown>>): void {
    this.defer(
      work().then(
        (answer) => this.reply(reply, answer),
        (failure: unknown) => this.reply(reply, { error: failure instanceof Error ? failure.message : String(failure) }),
      ),
    );
  }

  async #call(body: Record<string, unknown>): Promise<SesAnswer> {
    const credentials = awsCredentials(this);
    if (!credentials) throw new Error("AWS credentials are missing. Set accessKeyId and secretAccessKey, or AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY.");
    const url = new URL("/v2/email/outbound-emails", this.endpoint || `https://email.${this.region}.amazonaws.com`);
    const payload = JSON.stringify(body);
    const headers = signAwsRequest({
      method: "POST",
      url,
      headers: { "content-type": "application/json" },
      body: payload,
      region: this.region,
      service: "ses",
      credentials,
    });
    const response = await fetch(url, { method: "POST", headers, body: payload });
    const text = await response.text();
    const answer = (text ? JSON.parse(text) : {}) as SesAnswer;
    if (!response.ok) throw new Error(answer.message || answer.Message || `SES send failed with ${response.status}.`);
    return answer;
  }
}

export default EmailSes;
