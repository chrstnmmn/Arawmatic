// Cloudflare SQLite Durable Object with WebSocket Hibernation for sub-second bidirectional sync.
import { DurableObject } from "cloudflare:workers";
import {
  AlertType,
  COMMAND_NAMES,
  CommandType,
  type AlertTypeValue,
  type CommandTypeValue,
  type DeviceStatePayload,
} from "../shared/types";
import type { WorkerRuntimeEnv } from "./security";
import {
  ackCommand,
  buildDeviceStatePayload,
  ingestTelemetry,
  insertAlertByType,
  logErr,
  queueCommand,
  type TelemetryIngestBody,
} from "./service";

export interface WireCommand {
  id: string;
  cmd_type: number;
  cmd_name: string;
  created_at: number;
}

export class DryerHub extends DurableObject<WorkerRuntimeEnv> {
  constructor(ctx: DurableObjectState, env: WorkerRuntimeEnv) {
    super(ctx, env);
    // Keep idle WebSockets alive with 0 GB-s duration billing during hibernation
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async fetch(request: Request): Promise<Response> {
    const role = request.headers.get("X-WS-Role") === "device" ? "device" : "client";
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    this.ctx.acceptWebSocket(server, [role]);

    if (role === "client") {
      try {
        const state = await buildDeviceStatePayload(this.env);
        server.send(JSON.stringify({ type: "state", state }));
      } catch (err) {
        logErr("ws_initial_state_error", err);
      }
    }

    return new Response(null, { status: 101, webSocket: client });
  }

  async pushCommand(cmd: WireCommand): Promise<{ delivered: number }> {
    const payload = JSON.stringify({ type: "command", command: cmd });
    let delivered = 0;
    for (const ws of this.ctx.getWebSockets("device")) {
      try {
        ws.send(payload);
        delivered += 1;
      } catch {
        // Socket will be cleaned up on close/error event
      }
    }
    return { delivered };
  }

  async broadcastState(state?: DeviceStatePayload): Promise<{ sent: number }> {
    const nextState = state ?? (await buildDeviceStatePayload(this.env));
    const clients = this.ctx.getWebSockets("client");
    if (clients.length === 0) return { sent: 0 };

    const payload = JSON.stringify({ type: "state", state: nextState });
    let sent = 0;
    for (const ws of clients) {
      try {
        ws.send(payload);
        sent += 1;
      } catch {
        // Ignore dead socket
      }
    }
    return { sent };
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== "string") return;
    if (message === "ping") {
      ws.send("pong");
      return;
    }

    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(message) as Record<string, unknown>;
    } catch {
      return;
    }

    const tags = this.ctx.getTags(ws);
    const isDevice = tags.includes("device");

    try {
      if (isDevice) {
        if (msg.type === "telemetry" && typeof msg.mode === "number" && typeof msg.temp_c === "number") {
          const res = await ingestTelemetry(this.env, msg as unknown as TelemetryIngestBody);
          if (res.command) {
            ws.send(JSON.stringify({ type: "command", command: res.command }));
          }
          await this.broadcastState();
        } else if (msg.type === "ack" && typeof msg.id === "string") {
          await ackCommand(this.env, msg.id);
          await this.broadcastState();
        } else if (msg.type === "alert") {
          const alertType = (typeof msg.alert_type === "number"
            ? msg.alert_type
            : AlertType.FAULT) as AlertTypeValue;
          const val = typeof msg.value_c === "number" ? msg.value_c : null;
          const detail = typeof msg.detail === "string" ? msg.detail : undefined;
          await insertAlertByType(this.env, alertType, val, detail);
          await this.broadcastState();
        }
      } else if (msg.type === "command" && typeof msg.cmd_type === "number") {
        const cmdType = msg.cmd_type as CommandTypeValue;
        if (cmdType in COMMAND_NAMES && cmdType !== CommandType.DEMO_EVENT) {
          const queued = await queueCommand(this.env, cmdType);
          if (!queued.simulated) {
            await this.pushCommand({
              id: queued.id,
              cmd_type: queued.cmdType,
              cmd_name: queued.cmdName,
              created_at: queued.createdAt,
            });
          }
          await this.broadcastState();
        }
      }
    } catch (err) {
      logErr("ws_message_error", err);
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) {
      ws.close(code, reason);
    } else {
      ws.close();
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    try {
      ws.close(1011, "Internal error");
    } catch {
      // Already closed
    }
  }
}
