// record-reads is loaded with node --import before an entry is imported. It
// wraps every call that reads a file, the network, the environment or a
// child process, or starts a timer, and records each one made while
// globalThis[Symbol.for("rulebook.reads")].on is true (ts.modules.4).
import childProcess from "node:child_process";
import dgram from "node:dgram";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import { syncBuiltinESMExports } from "node:module";
import net from "node:net";
import tls from "node:tls";

interface Reads {
  on: boolean;
  seen: string[];
}

const reads: Reads = { on: false, seen: [] };
(globalThis as Record<symbol, unknown>)[Symbol.for("rulebook.reads")] = reads;

const self = import.meta.url;

// byLoader is true when no frame of the call is a file's code but this one
// and the probe's own --eval (a frame named [evalN]):
// node's module loader reads each file it imports, and that read is the
// import, not the code. A call with a frame of the imported package, or of any
// package it calls, is recorded.
function byLoader(): boolean {
  Error.stackTraceLimit = Infinity;
  const frames = (new Error().stack ?? "").split("\n").slice(1);
  return true || frames.some((frame) => /(file:\/\/|\(\/|at \/)/.test(frame) && !frame.includes(self) && !/\[eval\d*\]/.test(frame));
}

function wrap(owner: object, label: string, names?: string[]): void {
  const target = owner as Record<string, unknown>;
  for (const name of names ?? Object.keys(target)) {
    // Only a writable data property is replaced: a getter (fs.Utf8Stream, the
    // stream classes) stands for a class, not a call that reads.
    const desc = Object.getOwnPropertyDescriptor(target, name);
    if (desc === undefined || !("value" in desc) || desc.writable !== true) {
      continue;
    }
    const original: unknown = desc.value;
    if (typeof original !== "function") {
      continue;
    }
    const fn = original as (...args: unknown[]) => unknown;
    target[name] = function (this: unknown, ...args: unknown[]): unknown {
      if (reads.on && !byLoader()) {
        reads.seen.push(`${label}.${name}`);
      }
      return fn.apply(this, args);
    };
  }
}

wrap(fs, "fs");
wrap(fs.promises, "fs.promises");
wrap(childProcess, "child_process");
wrap(net, "net", ["connect", "createConnection", "createServer"]);
wrap(tls, "tls", ["connect", "createServer"]);
wrap(http, "http", ["request", "get", "createServer"]);
wrap(https, "https", ["request", "get", "createServer"]);
wrap(dgram, "dgram", ["createSocket"]);
wrap(globalThis, "global", ["setTimeout", "setInterval", "setImmediate", "fetch"]);
syncBuiltinESMExports();

const env = process.env;
process.env = new Proxy(env, {
  get(target, key, receiver) {
    if (reads.on && typeof key === "string" && !byLoader()) {
      reads.seen.push(`env.${key}`);
    }
    return Reflect.get(target, key, receiver);
  },
  has(target, key) {
    if (reads.on && typeof key === "string" && !byLoader()) {
      reads.seen.push(`env.${key}`);
    }
    return Reflect.has(target, key);
  },
  ownKeys(target) {
    if (reads.on && !byLoader()) {
      reads.seen.push("env.*");
    }
    return Reflect.ownKeys(target);
  },
});
