// SPDX-License-Identifier: Apache-2.0
import { Component, type ComponentClass, RESERVED_NAMES } from "./framework/component.js";

/** One property, payload field, or reply field. */
export type FieldSpec = {
  type: string;
  description: string;
  required?: boolean;
  default?: unknown;
};

export type ActionSpec = {
  description: string;
  /** Fields of the message payload. A `reply` field (type "Reply") means the action answers by reply. */
  payload?: Record<string, FieldSpec>;
  /** What the answer sent to the Reply contains. */
  replies?: Record<string, FieldSpec>;
};

export type LifecycleHook = "start" | "update" | "destroy";

/** component.json: the public contract of one Component. */
export type ComponentManifest = {
  name: string;
  /** Exported class name in index.ts. */
  class: string;
  version: string;
  language: "typescript";
  description: string;
  /** Where the component can run. */
  platform: "any" | "browser" | "node";
  /** Interfaces (from src/interfaces) whose actions this component provides. */
  implements?: string[];
  properties: Record<string, FieldSpec>;
  actions: Record<string, ActionSpec>;
  /** Reserved hooks the component implements. */
  lifecycle: LifecycleHook[];
  tags?: string[];
};

/** A named set of actions that several interchangeable components provide (storage, renderer, input). */
export type InterfaceDefinition = {
  name: string;
  description: string;
  actions: Record<string, ActionSpec>;
};

const NAME = /^[a-z][a-z0-9-]*$/;
const CLASS = /^[A-Z][A-Za-z0-9]*$/;
const VERSION = /^[0-9]+\.[0-9]+\.[0-9]+$/;
const HOOKS: LifecycleHook[] = ["start", "update", "destroy"];

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

function checkFields(label: string, value: unknown, errors: string[]): void {
  if (!isRecord(value)) {
    errors.push(`${label} must be an object.`);
    return;
  }
  for (const [name, field] of Object.entries(value)) {
    if (!isRecord(field) || typeof field.type !== "string" || !field.type || typeof field.description !== "string" || !field.description) {
      errors.push(`${label}.${name} must have a type and a description.`);
    }
  }
}

/** Check the shape of a component.json. Returns a list of problems (empty when valid). */
export function validateManifest(value: unknown, options: { interfaceNames?: readonly string[] } = {}): string[] {
  const errors: string[] = [];
  if (!isRecord(value)) return ["Manifest must be an object."];
  if (typeof value.name !== "string" || !NAME.test(value.name)) errors.push("name must be lowercase kebab-case.");
  if (typeof value.class !== "string" || !CLASS.test(value.class)) errors.push("class must be a PascalCase class name.");
  if (typeof value.version !== "string" || !VERSION.test(value.version)) errors.push("version must look like 0.1.0.");
  if (value.language !== "typescript") errors.push('language must be "typescript".');
  if (typeof value.description !== "string" || value.description.trim() === "") errors.push("description must be a non-empty string.");
  if (!["any", "browser", "node"].includes(value.platform as string)) errors.push('platform must be "any", "browser", or "node".');
  checkFields("properties", value.properties, errors);
  if (!isRecord(value.actions)) {
    errors.push("actions must be an object.");
  } else {
    for (const [name, action] of Object.entries(value.actions)) {
      if (RESERVED_NAMES.has(name)) errors.push(`actions.${name} uses a reserved name.`);
      if (!isRecord(action) || typeof action.description !== "string" || !action.description) {
        errors.push(`actions.${name} must have a description.`);
        continue;
      }
      if (action.payload !== undefined) checkFields(`actions.${name}.payload`, action.payload, errors);
      if (action.replies !== undefined) checkFields(`actions.${name}.replies`, action.replies, errors);
    }
  }
  if (!Array.isArray(value.lifecycle) || !value.lifecycle.every((hook) => HOOKS.includes(hook as LifecycleHook))) {
    errors.push('lifecycle must list hooks from "start", "update", "destroy".');
  }
  if (value.implements !== undefined) {
    if (!Array.isArray(value.implements) || !value.implements.every((n) => typeof n === "string")) {
      errors.push("implements must be an array of interface names.");
    } else if (options.interfaceNames) {
      for (const name of value.implements as string[]) {
        if (!options.interfaceNames.includes(name)) errors.push(`implements names an unknown interface "${name}".`);
      }
    }
  }
  return errors;
}

/** Public methods a class adds on top of Component (its actions and lifecycle hooks). */
export function publicMethods(type: ComponentClass): string[] {
  const names = new Set<string>();
  for (let proto = type.prototype; proto && proto !== Component.prototype; proto = Object.getPrototypeOf(proto)) {
    for (const name of Object.getOwnPropertyNames(proto)) {
      if (name === "constructor") continue;
      const descriptor = Object.getOwnPropertyDescriptor(proto, name);
      if (descriptor && typeof descriptor.value === "function") names.add(name);
    }
  }
  return [...names];
}

const comparable = (value: unknown) => {
  try {
    return JSON.stringify(value);
  } catch {
    return undefined;
  }
};

/**
 * Check a component class against its manifest:
 * properties are exactly the instance's public fields (with matching JSON defaults),
 * every public method is a listed action or lifecycle hook, and every implemented interface's actions exist.
 */
export function checkComponent(type: ComponentClass, manifest: ComponentManifest, interfaces: Record<string, InterfaceDefinition> = {}): string[] {
  const errors: string[] = [];
  if (type.name !== manifest.class) errors.push(`class is "${type.name}" but the manifest says "${manifest.class}".`);
  if (!(type.prototype instanceof Component)) errors.push(`${type.name} must extend Component.`);

  const instance = new type() as unknown as Record<string, unknown>;
  const fields = Object.keys(instance).filter((key) => typeof instance[key] !== "function");
  const declared = Object.keys(manifest.properties);
  for (const field of fields) if (!declared.includes(field)) errors.push(`property "${field}" is missing from the manifest (internal state should use #private fields).`);
  for (const name of declared) {
    if (!fields.includes(name)) {
      errors.push(`manifest property "${name}" is not a field of ${type.name}.`);
      continue;
    }
    const expected = manifest.properties[name]?.default;
    if (expected !== undefined && comparable(expected) !== comparable(instance[name])) {
      errors.push(`property "${name}" defaults to ${comparable(instance[name])} but the manifest says ${comparable(expected)}.`);
    }
  }

  const methods = publicMethods(type);
  for (const method of methods) {
    if (HOOKS.includes(method as LifecycleHook)) continue;
    if (!(method in manifest.actions)) errors.push(`public method "${method}" is not a listed action (helpers should be #private methods).`);
  }
  for (const action of Object.keys(manifest.actions)) {
    if (!methods.includes(action)) errors.push(`manifest action "${action}" is not a method of ${type.name}.`);
  }
  const hooks = HOOKS.filter((hook) => methods.includes(hook));
  if ([...hooks].sort().join() !== [...manifest.lifecycle].sort().join()) {
    errors.push(`lifecycle is [${manifest.lifecycle.join(", ")}] but the class implements [${hooks.join(", ")}].`);
  }

  for (const name of manifest.implements ?? []) {
    const definition = interfaces[name];
    if (!definition) continue;
    for (const action of Object.keys(definition.actions)) {
      if (!(action in manifest.actions)) errors.push(`implements "${name}" but has no "${action}" action.`);
    }
  }
  return errors;
}
