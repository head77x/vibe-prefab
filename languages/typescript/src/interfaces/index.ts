// SPDX-License-Identifier: Apache-2.0
import type { InterfaceDefinition } from "../schema.js";
import { audioInterface } from "./audio.js";
import { databaseInterface } from "./database.js";
import { emailInterface } from "./email.js";
import { httpInterface } from "./http.js";
import { inputInterface } from "./input.js";
import { llmInterface } from "./llm.js";
import { physicsInterface } from "./physics.js";
import { rendererInterface } from "./renderer.js";
import { stageInterface } from "./stage.js";
import { storageInterface } from "./storage.js";
import { uiInterface } from "./ui.js";

/** Interfaces known to this catalog. A component manifest's `implements` must name these. */
export const interfaces = {
  audio: audioInterface,
  database: databaseInterface,
  email: emailInterface,
  http: httpInterface,
  input: inputInterface,
  llm: llmInterface,
  physics: physicsInterface,
  renderer: rendererInterface,
  stage: stageInterface,
  storage: storageInterface,
  ui: uiInterface,
} as const satisfies Record<string, InterfaceDefinition>;
