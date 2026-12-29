// SPDX-License-Identifier: Apache-2.0
import { Component } from "../../framework/component.js";
import { awsCredentials, signAwsRequest } from "../../interfaces/aws-sign.js";
import {
  cloneDatabaseItem,
  databaseItemError,
  databaseKeyError,
  databasePageError,
  databaseQueryError,
  databaseTable,
  databaseTableError,
  type DatabaseBatchWriteRequest,
  type DatabaseDeleteRequest,
  type DatabaseGetRequest,
  type DatabaseItem,
  type DatabaseKey,
  type DatabasePutRequest,
  type DatabaseQueryRequest,
  type DatabaseScanRequest,
  type DatabaseSortOp,
  type DatabaseTable,
} from "../../interfaces/database.js";
import { marshalItem, unmarshalItem } from "./dynamo.js";

type DynamoAnswer = { Item?: Record<string, unknown>; Items?: Record<string, unknown>[]; LastEvaluatedKey?: Record<string, unknown>; Attributes?: Record<string, unknown>; UnprocessedItems?: Record<string, unknown[]>; message?: string; __type?: string };

/**
 * A document database stored in Amazon DynamoDB. Implements database. Requests are signed with AWS
 * Signature Version 4 and sent with fetch, so tests can point endpoint at a local mock. Tables must
 * already exist; this component does not create them.
 *
 * @platform node
 * @implements database
 * @tags database, aws, dynamodb, node
 */
export class DatabaseDynamodb extends Component {
  /** Tables this store accepts: { name, partitionKey, sortKey? }. The DynamoDB table name is tablePrefix + name. */
  tables: DatabaseTable[] = [];
  tablePrefix = "";
  region = "us-east-1";
  /** Empty uses the regional DynamoDB endpoint. Set this to a local mock in tests. */
  endpoint = "";
  accessKeyId = "";
  secretAccessKey = "";
  sessionToken = "";

  /**
   * Create or overwrite one item.
   * @replies item: DatabaseItem - The stored item.
   */
  put({ table, item, reply }: DatabasePutRequest): void {
    const spec = databaseTable(this.tables, table);
    const error = databaseTableError(this.tables, table) ?? (spec ? databaseItemError(spec, item) : undefined);
    if (error) return this.reply(reply, { error });
    this.#run(reply, async () => {
      await this.#call("PutItem", { TableName: this.#name(table), Item: marshalItem(item) });
      return { item: cloneDatabaseItem(item) };
    });
  }

  /**
   * Read one item by its key.
   * @replies item: DatabaseItem | null - The item, or null when none is stored.
   */
  get({ table, key, reply }: DatabaseGetRequest): void {
    const spec = databaseTable(this.tables, table);
    const error = databaseTableError(this.tables, table) ?? (spec ? databaseKeyError(spec, key) : undefined);
    if (error) return this.reply(reply, { error });
    this.#run(reply, async () => {
      const answer = await this.#call("GetItem", { TableName: this.#name(table), Key: marshalItem(key) });
      return { item: unmarshalItem(answer.Item as never) };
    });
  }

  /**
   * Remove one item.
   * @replies removed: boolean - True when an item existed.
   */
  delete({ table, key, reply }: DatabaseDeleteRequest): void {
    const spec = databaseTable(this.tables, table);
    const error = databaseTableError(this.tables, table) ?? (spec ? databaseKeyError(spec, key) : undefined);
    if (error) return this.reply(reply, { error });
    this.#run(reply, async () => {
      const answer = await this.#call("DeleteItem", { TableName: this.#name(table), Key: marshalItem(key), ReturnValues: "ALL_OLD" });
      return { removed: Boolean(answer.Attributes) };
    });
  }

  /**
   * Read items that share a partition key.
   * @replies items: DatabaseItem[] - Matching items.
   * @replies lastKey: DatabaseKey - Pass as startKey to read the next page.
   */
  query(request: DatabaseQueryRequest): void {
    const table = databaseTable(this.tables, request.table);
    const error = databaseTableError(this.tables, request.table) ?? (table ? databaseQueryError(table, request) : undefined);
    if (error || !table) return this.reply(request.reply, { error: error ?? "Unknown table." });
    this.#run(request.reply, async () => {
      const names: Record<string, string> = { "#pk": table.partitionKey };
      const values: Record<string, unknown> = { ":pk": marshalItem({ pk: request.partition }).pk };
      let condition = "#pk = :pk";
      const op = request.sortOp ?? (request.sort === undefined ? undefined : "eq");
      if (op && table.sortKey) {
        names["#sk"] = table.sortKey;
        values[":sk"] = marshalItem({ sk: request.sort as string | number }).sk;
        condition += ` AND ${sortCondition(op)}`;
        if (op === "between") values[":sk2"] = marshalItem({ sk: request.sortTo as string | number }).sk;
      }
      const answer = await this.#call("Query", {
        TableName: this.#name(table.name),
        KeyConditionExpression: condition,
        ExpressionAttributeNames: names,
        ExpressionAttributeValues: values,
        ScanIndexForward: request.forward !== false,
        ...(request.limit ? { Limit: request.limit } : {}),
        ...(request.startKey ? { ExclusiveStartKey: marshalItem(request.startKey) } : {}),
      });
      return pageAnswer(answer);
    });
  }

  /**
   * Read items of a table in key order.
   * @replies items: DatabaseItem[] - Items of this page.
   * @replies lastKey: DatabaseKey - Pass as startKey to read the next page.
   */
  scan({ table, limit, startKey, reply }: DatabaseScanRequest): void {
    const spec = databaseTable(this.tables, table);
    const error = databaseTableError(this.tables, table) ?? (spec ? databasePageError(limit, startKey, spec) : undefined);
    if (error) return this.reply(reply, { error });
    this.#run(reply, async () => {
      const answer = await this.#call("Scan", {
        TableName: this.#name(table),
        ...(limit ? { Limit: limit } : {}),
        ...(startKey ? { ExclusiveStartKey: marshalItem(startKey) } : {}),
      });
      return pageAnswer(answer);
    });
  }

  /**
   * Put and delete several items of one table.
   * @replies written: number - How many items were put.
   * @replies deleted: number - How many items were removed.
   */
  batchWrite({ table, puts = [], deletes = [], reply }: DatabaseBatchWriteRequest): void {
    const spec = databaseTable(this.tables, table);
    const error = databaseTableError(this.tables, table) ?? puts.map((item) => databaseItemError(spec as DatabaseTable, item)).find(Boolean) ?? deletes.map((key) => databaseKeyError(spec as DatabaseTable, key)).find(Boolean);
    if (error || !spec) return this.reply(reply, { error: error ?? "Unknown table." });
    this.#run(reply, async () => {
      const requests = [
        ...puts.map((item) => ({ PutRequest: { Item: marshalItem(item) } })),
        ...deletes.map((key) => ({ DeleteRequest: { Key: marshalItem(key) } })),
      ];
      for (let i = 0; i < requests.length; i += 25) {
        let pending: Record<string, unknown[]> = { [this.#name(table)]: requests.slice(i, i + 25) };
        for (let attempt = 0; attempt < 5 && Object.keys(pending).length > 0; attempt++) {
          const answer = await this.#call("BatchWriteItem", { RequestItems: pending });
          pending = (answer.UnprocessedItems ?? {}) as Record<string, unknown[]>;
        }
        if (Object.values(pending).some((items) => items.length > 0)) throw new Error("DynamoDB left unprocessed batch writes.");
      }
      return { written: puts.length, deleted: deletes.length };
    });
  }

  #name(table: string): string {
    return `${this.tablePrefix}${table}`;
  }

  #run(reply: DatabasePutRequest["reply"], work: () => Promise<Record<string, unknown>>): void {
    this.defer(
      work().then(
        (answer) => this.reply(reply, answer),
        (failure: unknown) => this.reply(reply, { error: failure instanceof Error ? failure.message : String(failure) }),
      ),
    );
  }

  async #call(target: string, body: Record<string, unknown>): Promise<DynamoAnswer> {
    const credentials = awsCredentials(this);
    if (!credentials) throw new Error("AWS credentials are missing. Set accessKeyId and secretAccessKey, or AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY.");
    const url = new URL(this.endpoint || `https://dynamodb.${this.region}.amazonaws.com/`);
    const payload = JSON.stringify(body);
    const headers = signAwsRequest({
      method: "POST",
      url,
      headers: { "content-type": "application/x-amz-json-1.0", "x-amz-target": `DynamoDB_20120810.${target}` },
      body: payload,
      region: this.region,
      service: "dynamodb",
      credentials,
    });
    const response = await fetch(url, { method: "POST", headers, body: payload });
    const text = await response.text();
    const answer = (text ? JSON.parse(text) : {}) as DynamoAnswer;
    if (!response.ok) throw new Error(answer.message || answer.__type || `DynamoDB ${target} failed with ${response.status}.`);
    return answer;
  }
}

function sortCondition(op: DatabaseSortOp): string {
  if (op === "eq") return "#sk = :sk";
  if (op === "lt") return "#sk < :sk";
  if (op === "le") return "#sk <= :sk";
  if (op === "gt") return "#sk > :sk";
  if (op === "ge") return "#sk >= :sk";
  if (op === "begins_with") return "begins_with(#sk, :sk)";
  return "#sk BETWEEN :sk AND :sk2";
}

function pageAnswer(answer: DynamoAnswer): { items: DatabaseItem[]; lastKey?: DatabaseKey } {
  const items = (answer.Items ?? []).map((item) => unmarshalItem(item as never) as DatabaseItem);
  const last = unmarshalItem(answer.LastEvaluatedKey as never);
  return last ? { items, lastKey: last as DatabaseKey } : { items };
}

export default DatabaseDynamodb;
