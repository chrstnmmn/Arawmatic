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
  stepStandaloneDemo,
  touchStandaloneDemoTimestamp,
  type TelemetryIngestBody,
} from "./service";

export interface WireCommand {
  id: string;
  cmd_type: number;
  cmd_name: string;
  arg0?: number;
  arg1?: number;
  created_at: number;
}

interface DeviceSocketMeta {
  lastMsgAt?: number;
}

const STANDALONE_DEMO_KEY = "standaloneDemo";

export class DryerHub extends DurableObject<WorkerRuntimeEnv> {
  constructor(ctx: DurableObjectState, env: WorkerRuntimeEnv) {
    super(ctx, env);
    // Keep idle WebSockets alive with 0 GB-s duration billing during hibernation
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  private getOfflineTimeoutSec(): number {
    return Math.max(5, Number(this.env.OFFLINE_TIMEOUT_SEC || "12"));
  }

  private async scheduleWatchdog(): Promise<void> {
    const timeoutMs = (this.getOfflineTimeoutSec() + 1) * 1000;
    await this.ctx.storage.setAlarm(Date.now() + timeoutMs);
  }

  async setStandaloneDemo(enabled: boolean): Promise<void> {
    await this.ctx.storage.put(STANDALONE_DEMO_KEY, enabled);
    if (enabled && this.ctx.getWebSockets("device").length === 0 && this.ctx.getWebSockets("client").length > 0) {
      await this.ctx.storage.setAlarm(Date.now() + 1000);
    }
  }

  async onHttpTelemetry(): Promise<void> {
    await this.ctx.storage.put(STANDALONE_DEMO_KEY, false);
    await this.scheduleWatchdog();
    await this.broadcastState();
  }

  async getConnectionCounts(): Promise<{ devices: number; clients: number }> {
    return {
      devices: this.ctx.getWebSockets("device").length,
      clients: this.ctx.getWebSockets("client").length,
    };
  }

  async ensureDemoTicker(): Promise<void> {
    const counts = await this.getConnectionCounts();
    if (counts.devices === 0 && counts.clients > 0) {
      await this.ctx.storage.put(STANDALONE_DEMO_KEY, true);
      await this.ctx.storage.setAlarm(Date.now() + 1000);
    }
  }

  async alarm(): Promise<void> {
    try {
      const nowMs = Date.now();
      const timeoutMs = this.getOfflineTimeoutSec() * 1000;

      // Close stale half-open device sockets (e.g., sudden HMI power cut without TCP FIN)
      for (const ws of this.ctx.getWebSockets("device")) {
        const meta = (ws.deserializeAttachment() as DeviceSocketMeta | null) ?? null;
        if (!meta?.lastMsgAt || nowMs - meta.lastMsgAt > timeoutMs) {
          try {
            ws.close(1001, "Heartbeat timeout");
          } catch {
            // Already closed
          }
        }
      }

      const counts = await this.getConnectionCounts();
      if (counts.devices > 0) {
        if (counts.clients > 0) {
          await this.scheduleWatchdog();
        }
        return;
      }

      const standalone = (await this.ctx.storage.get<boolean>(STANDALONE_DEMO_KEY)) === true;
      if (standalone && counts.clients > 0) {
        const { keepRunning } = await stepStandaloneDemo(this.env);
        if (keepRunning) {
          await this.broadcastState();
          await this.ctx.storage.setAlarm(Date.now() + 1000);
        } else {
          await touchStandaloneDemoTimestamp(this.env);
          await this.broadcastState();
          await this.ctx.storage.setAlarm(Date.now() + 8000);
        }
        return;
      }

      // Real HMI is powered off / disconnected: push offline: true immediately to all open apps
      await this.broadcastState();
    } catch (err) {
      logErr("demo_alarm_error", err);
    }
  }

  async fetch(request: Request): Promise<Response> {
    const role = request.headers.get("X-WS-Role") === "device" ? "device" : "client";
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    this.ctx.acceptWebSocket(server, [role]);

    if (role === "device") {
      server.serializeAttachment({ lastMsgAt: Date.now() } satisfies DeviceSocketMeta);
      await this.ctx.storage.put(STANDALONE_DEMO_KEY, false);
      await this.scheduleWatchdog();
    } else {
      try {
        const hasDevice = this.ctx.getWebSockets("device").length > 0;
        const state = await buildDeviceStatePayload(this.env, hasDevice);
        server.send(JSON.stringify({ type: "state", state }));
        if (!hasDevice) {
          const standalone = (await this.ctx.storage.get<boolean>(STANDALONE_DEMO_KEY)) === true;
          if (standalone && !state.offline) {
            await this.ctx.storage.setAlarm(Date.now() + 1000);
          } else if (!state.offline) {
            await this.scheduleWatchdog();
          }
        }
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
    const hasDevice = this.ctx.getWebSockets("device").length > 0;
    const nextState = state ?? (await buildDeviceStatePayload(this.env, hasDevice));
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
        ws.serializeAttachment({ lastMsgAt: Date.now() } satisfies DeviceSocketMeta);
        if (msg.type === "telemetry" && typeof msg.mode === "number" && typeof msg.temp_c === "number") {
          await this.ctx.storage.put(STANDALONE_DEMO_KEY, false);
          await this.scheduleWatchdog();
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
          const deviceConnected = this.ctx.getWebSockets("device").length > 0;
          const queued = await queueCommand(this.env, cmdType, deviceConnected);
          if (!queued.simulated) {
            await this.pushCommand({
              id: queued.id,
              cmd_type: queued.cmdType,
              cmd_name: queued.cmdName,
              created_at: queued.createdAt,
            });
          } else {
            await this.ensureDemoTicker();
          }
          await this.broadcastState();
        }
      }
    } catch (err) {
      logErr("ws_message_error", err);
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    const wasDevice = this.ctx.getTags(ws).includes("device");
    if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) {
      ws.close(code, reason);
    } else {
      ws.close();
    }
    if (wasDevice && this.ctx.getWebSockets("device").length === 0) {
      await this.scheduleWatchdog();
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    const wasDevice = this.ctx.getTags(ws).includes("device");
    try {
      ws.close(1011, "Internal error");
    } catch {
      // Already closed
    }
    if (wasDevice && this.ctx.getWebSockets("device").length === 0) {
      await this.scheduleWatchdog();
    }
  }
}
