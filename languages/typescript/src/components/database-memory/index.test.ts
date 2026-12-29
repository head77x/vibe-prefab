// SPDX-License-Identifier: Apache-2.0
import { runDatabaseConformance } from "../../interfaces/database.testkit.js";
import { DatabaseMemory } from "./index.js";

runDatabaseConformance("database-memory", DatabaseMemory, () => ({}));
