// SPDX-License-Identifier: Apache-2.0
import type { InterfaceDefinition } from "../schema.js";

/**
 * physics: simulates bodies and colliders and reports what touches what (Unity's physics world). Bodies
 * (rigidbody, character-controller) and colliders register by message; the world steps on a fixed time
 * step in its update, sends each body its new state (onBodyState), and sends each collider its contacts
 * (onContact). Queries (raycast, overlap) answer by reply.
 *
 * Implementations: physics-world (a small built-in engine: 2D circles, boxes, capsules, convex polygons
 * with rotation; 3D spheres, axis-aligned boxes, vertical capsules, heightfield terrains). Swapping the engine = a new component
 * that implements this interface and passes runPhysicsConformance().
 */

export type Vec3 = [number, number, number];
export type ColliderShape = "circle" | "box" | "capsule" | "polygon" | "sphere" | "heightfield";
export type ContactKind = "enter" | "stay" | "exit";

/** What a collider hears from the world (and broadcasts as onCollisionEnter, onTriggerStay…). */
export type Contact = { kind: ContactKind; trigger: boolean; other: string; otherLayer: string; point: Vec3; normal: Vec3; relativeSpeed: number };

const id = { type: "string", description: "Collider, body, joint, or effector id.", required: true };
const reply = { type: "Reply", description: "Where to send the answer." };

export const physicsInterface: InterfaceDefinition = {
  name: "physics",
  description:
    "A physics world: colliders, bodies, joints, and effectors register by message; it steps on a fixed time step, sends bodies onBodyState and colliders onContact, and answers raycast / overlap / moveCharacter queries.",
  actions: {
    setCollider: { description: "Add or update a collider (shape, layer, trigger, material, and its pose when it has no body).", payload: { collider: { type: "ColliderDef", description: "The collider.", required: true }, to: { type: "ResolvedAddress", description: "Who hears onContact.", required: true } } },
    removeCollider: { description: "Remove a collider.", payload: { id } },
    setBody: { description: "Add or update a body (type, mass, drag, gravity scale, pose, velocity).", payload: { body: { type: "BodyDef", description: "The body.", required: true }, to: { type: "ResolvedAddress", description: "Who hears onBodyState.", required: true } } },
    removeBody: { description: "Remove a body.", payload: { id } },
    addForce: { description: "Push a body: force, impulse, acceleration, or velocityChange (ForceMode), optionally at a point.", payload: { id, force: { type: "Vec3", description: "Force.", required: true }, mode: { type: "string", description: "force | impulse | acceleration | velocityChange" }, point: { type: "Vec3", description: "World point (2D: adds torque)." } } },
    addTorque: { description: "Turn a body (2D).", payload: { id, torque: { type: "number", description: "Torque.", required: true }, mode: { type: "string", description: "force | impulse" } } },
    teleport: { description: "Set a body's position, rotation, or velocity.", payload: { id, position: { type: "Vec3", description: "Position." }, rotation: { type: "number", description: "Rotation (2D)." }, velocity: { type: "Vec3", description: "Velocity." } } },
    setJoint: { description: "Add a joint between a body and another (or the world).", payload: { joint: { type: "JointDef", description: "The joint.", required: true }, to: { type: "ResolvedAddress", description: "Who hears onBreak." } } },
    removeJoint: { description: "Remove a joint.", payload: { id } },
    setEffector: { description: "Add an effector working inside a trigger collider.", payload: { effector: { type: "EffectorDef", description: "The effector.", required: true } } },
    removeEffector: { description: "Remove an effector.", payload: { id } },
    setGravity: { description: "Change gravity.", payload: { gravity: { type: "Vec3", description: "Acceleration.", required: true } } },
    raycast: {
      description: "Cast a ray; answers the nearest hit (or all hits).",
      payload: { origin: { type: "Vec3", description: "Start.", required: true }, direction: { type: "Vec3", description: "Direction.", required: true }, maxDistance: { type: "number", description: "Length." }, layers: { type: "string[]", description: "Only these layers." }, all: { type: "boolean", description: "Answer every hit." }, reply: { ...reply, required: true } },
      replies: { hit: { type: "boolean", description: "Something was hit." }, thing: { type: "string", description: "The hit Thing." }, point: { type: "Vec3", description: "Where." }, normal: { type: "Vec3", description: "Surface normal." }, distance: { type: "number", description: "How far." }, hits: { type: "RayHit[]", description: "Every hit (all)." } },
    },
    overlap: { description: "Answer the Things whose colliders touch a circle / sphere.", payload: { center: { type: "Vec3", description: "Center.", required: true }, radius: { type: "number", description: "Radius.", required: true }, layers: { type: "string[]", description: "Only these layers." }, reply: { ...reply, required: true } }, replies: { things: { type: "string[]", description: "Things." } } },
    moveCharacter: {
      description: "Move a kinematic body by a distance, sliding along solid colliders.",
      payload: { id, delta: { type: "Vec3", description: "Motion.", required: true }, stepOffset: { type: "number", description: "Highest step climbed." }, reply },
      replies: { position: { type: "Vec3", description: "Where it ended." }, grounded: { type: "boolean", description: "Standing on something." }, hits: { type: "string[]", description: "Things touched." } },
    },
    getBody: { description: "Answer a body's state.", payload: { id, reply: { ...reply, required: true } }, replies: { position: { type: "Vec3", description: "Position." }, rotation: { type: "number", description: "Rotation." }, velocity: { type: "Vec3", description: "Velocity." }, angularVelocity: { type: "number", description: "Spin." } } },
  },
};
