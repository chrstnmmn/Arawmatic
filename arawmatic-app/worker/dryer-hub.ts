// Cloudflare SQLite Durable Object with WebSocket Hibernation for sub-second bidirectional sync.
import { DurableObject } from "cloudflare:workers";
import {
  AlertType,
  COMMAND_NAMES,
  CommandType,
  DryerMode,
  FaultBit,
  HOTSPOT_LIMIT_C,
  PREFLIGHT_ALL_MASK,
  generateThermalGrid,
  type AlertTypeValue,
  type CommandTypeValue,
  type DeviceStatePayload,
  type DryerModeValue,
} from "../shared/types";
import type { WorkerRuntimeEnv } from "./security";
import {
  ackCommand,
  buildDeviceStatePayload,
  ingestTelemetry,
  insertAlertByType,
  logErr,
  queueCommand,
  recordAndFanOutAlert,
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

interface ClientSocketMeta {
  visible?: boolean;
  updatedAt?: number;
}

const STANDALONE_DEMO_KEY = "standaloneDemo";
const ALERT_DEDUP_MS = 20_000;

export class DryerHub extends DurableObject<WorkerRuntimeEnv> {
  private cachedState: DeviceStatePayload | null = null;
  private standaloneDemoCache: boolean | null = null;
  private nextWatchdogAt = 0;
  private lastD1PersistMs = 0;
  private lastD1Mode = -1;
  private lastD1Preflight = -1;
  private lastD1Demo = -1;
  private lastAlertAtMs = new Map<string, number>();

  constructor(ctx: DurableObjectState, env: WorkerRuntimeEnv) {
    super(ctx, env);
    // Keep idle WebSockets alive with 0 GB-s duration billing during hibernation
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  private hasForegroundClientSync(): boolean {
    for (const ws of this.ctx.getWebSockets("client")) {
      const meta = (ws.deserializeAttachment() as ClientSocketMeta | null) ?? null;
      if (meta?.visible === true) {
        return true;
      }
    }
    return false;
  }

  async hasForegroundClient(): Promise<boolean> {
    return this.hasForegroundClientSync();
  }

  private async emitUnitAlert(
    alertKey: string,
    fn: (skipPush: boolean) => Promise<void>
  ): Promise<void> {
    const nowMs = Date.now();
    const prevMs = this.lastAlertAtMs.get(alertKey) ?? 0;
    if (nowMs - prevMs < ALERT_DEDUP_MS) {
      return;
    }
    this.lastAlertAtMs.set(alertKey, nowMs);
    const skipPush = this.hasForegroundClientSync();
    await fn(skipPush);
    await this.invalidateAndBroadcast();
  }

  private getOfflineTimeoutSec(): number {
    return Math.max(5, Number(this.env.OFFLINE_TIMEOUT_SEC || "12"));
  }

  private withLiveClock(state: DeviceStatePayload): DeviceStatePayload {
    const nowSec = Math.floor(Date.now() / 1000);
    const hasDevice = this.ctx.getWebSockets("device").length > 0;
    const timeoutSec = this.getOfflineTimeoutSec();
    const lastSeenSec = Math.max(0, nowSec - state.updatedAt);
    const offline = lastSeenSec > timeoutSec;
    return {
      ...state,
      offline,
      deviceConnected: hasDevice,
      offlineTimeoutSec: timeoutSec,
      lastSeenSec,
      serverTime: nowSec,
    };
  }

  private async ensureCachedState(): Promise<DeviceStatePayload> {
    if (this.cachedState !== null) {
      return this.cachedState;
    }
    const hasDevice = this.ctx.getWebSockets("device").length > 0;
    const loaded = await buildDeviceStatePayload(this.env, hasDevice);
    this.cachedState = loaded;
    return loaded;
  }

  private async ensureStandaloneDemoFlag(enabled: boolean): Promise<void> {
    if (this.standaloneDemoCache === enabled) {
      return;
    }
    this.standaloneDemoCache = enabled;
    await this.ctx.storage.put(STANDALONE_DEMO_KEY, enabled);
  }

  private async scheduleWatchdogIfNeeded(force = false): Promise<void> {
    const nowMs = Date.now();
    if (!force && this.nextWatchdogAt - nowMs >= 6000) {
      return;
    }
    const timeoutMs = (this.getOfflineTimeoutSec() + 1) * 1000;
    const target = nowMs + timeoutMs;
    this.nextWatchdogAt = target;
    await this.ctx.storage.setAlarm(target);
  }

  async getLiveState(): Promise<DeviceStatePayload> {
    if (this.cachedState !== null) {
      return this.withLiveClock(this.cachedState);
    }
    return this.ensureCachedState();
  }

  async invalidateAndBroadcast(): Promise<{ sent: number }> {
    const hasDevice = this.ctx.getWebSockets("device").length > 0;
    const fresh = await buildDeviceStatePayload(this.env, hasDevice);
    this.cachedState = fresh;
    return this.broadcastState(fresh);
  }

  async applyDemoSnapshot(
    statePatch: Partial<DeviceStatePayload>,
    cmd?: WireCommand
  ): Promise<{ delivered: number }> {
    let delivered = 0;
    if (cmd) {
      const pushed = await this.pushCommand(cmd);
      delivered = pushed.delivered;
    }
    const base = await this.ensureCachedState();
    const nowSec = Math.floor(Date.now() / 1000);
    const hasDevice = this.ctx.getWebSockets("device").length > 0;
    const next: DeviceStatePayload = {
      ...base,
      ...statePatch,
      deviceConnected: hasDevice,
      offlineTimeoutSec: this.getOfflineTimeoutSec(),
      serverTime: nowSec,
    };
    this.cachedState = next;
    await this.broadcastState(next);
    return { delivered };
  }

  async setStandaloneDemo(enabled: boolean): Promise<void> {
    this.standaloneDemoCache = enabled;
    await this.ctx.storage.put(STANDALONE_DEMO_KEY, enabled);
    if (enabled && this.ctx.getWebSockets("device").length === 0 && this.ctx.getWebSockets("client").length > 0) {
      this.nextWatchdogAt = Date.now() + 1000;
      await this.ctx.storage.setAlarm(this.nextWatchdogAt);
    }
  }

  async onHttpTelemetry(): Promise<void> {
    await this.ensureStandaloneDemoFlag(false);
    await this.scheduleWatchdogIfNeeded();
    await this.invalidateAndBroadcast();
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
      await this.ensureStandaloneDemoFlag(true);
      this.nextWatchdogAt = Date.now() + 1000;
      await this.ctx.storage.setAlarm(this.nextWatchdogAt);
    }
  }

  async alarm(): Promise<void> {
    this.nextWatchdogAt = 0;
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
          await this.scheduleWatchdogIfNeeded(true);
        }
        return;
      }

      const standalone =
        this.standaloneDemoCache !== null
          ? this.standaloneDemoCache
          : (await this.ctx.storage.get<boolean>(STANDALONE_DEMO_KEY)) === true;
      this.standaloneDemoCache = standalone;

      if (standalone && counts.clients > 0) {
        const { keepRunning } = await stepStandaloneDemo(this.env);
        if (keepRunning) {
          await this.invalidateAndBroadcast();
          this.nextWatchdogAt = Date.now() + 1000;
          await this.ctx.storage.setAlarm(this.nextWatchdogAt);
        } else {
          await touchStandaloneDemoTimestamp(this.env);
          await this.invalidateAndBroadcast();
          this.nextWatchdogAt = Date.now() + 8000;
          await this.ctx.storage.setAlarm(this.nextWatchdogAt);
        }
        return;
      }

      // Real HMI is powered off / disconnected: push offline state immediately to all open apps
      if (this.cachedState !== null) {
        const wasOffline = this.cachedState.offline;
        const offlineState = this.withLiveClock(this.cachedState);
        this.cachedState = offlineState;
        await this.broadcastState(offlineState);
        if (!wasOffline && offlineState.offline && !standalone) {
          const ts = Math.floor(Date.now() / 1000);
          await this.emitUnitAlert("offline", async (skipPush) => {
            await recordAndFanOutAlert(
              this.env,
              {
                alertType: AlertType.FAULT,
                severity: "danger",
                titleEn: "Dryer Offline — Power Lost",
                bodyEn: "No signal from Arawmatic #01. Check power or farm Wi-Fi.",
                titleTl: "Offline ang Dryer",
                bodyTl: "Walang signal mula sa Arawmatic #01. I-check ang kuryente o Wi-Fi.",
                valueC: null,
                url: "/#live",
                tag: `arawmatic-offline-${ts}`,
              },
              { skipPush }
            );
          });
        }
      } else {
        await this.invalidateAndBroadcast();
      }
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
      await this.ensureStandaloneDemoFlag(false);
      await this.scheduleWatchdogIfNeeded(true);
    } else {
      server.serializeAttachment({ visible: true, updatedAt: Date.now() } satisfies ClientSocketMeta);
      try {
        const hasDevice = this.ctx.getWebSockets("device").length > 0;
        const state = await this.getLiveState();
        server.send(JSON.stringify({ type: "state", state }));
        if (!hasDevice) {
          const standalone =
            this.standaloneDemoCache !== null
              ? this.standaloneDemoCache
              : (await this.ctx.storage.get<boolean>(STANDALONE_DEMO_KEY)) === true;
          this.standaloneDemoCache = standalone;
          if (standalone && !state.offline) {
            this.nextWatchdogAt = Date.now() + 1000;
            await this.ctx.storage.setAlarm(this.nextWatchdogAt);
          } else if (!state.offline) {
            await this.scheduleWatchdogIfNeeded(true);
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
    const clients = this.ctx.getWebSockets("client");
    if (clients.length === 0) return { sent: 0 };

    const nextState = state ?? (await this.getLiveState());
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
        const nowMs = Date.now();
        ws.serializeAttachment({ lastMsgAt: nowMs } satisfies DeviceSocketMeta);
        if (msg.type === "telemetry" && typeof msg.mode === "number" && typeof msg.temp_c === "number") {
          const base = await this.ensureCachedState();
          const nowSec = Math.floor(nowMs / 1000);
          const body = msg as unknown as TelemetryIngestBody;
          const mode = body.mode as DryerModeValue;
          const tempC = body.temp_c;
          const thermalMinC = typeof body.thermal_min_c === "number" ? body.thermal_min_c : tempC - 2;
          const thermalAvgC = typeof body.thermal_avg_c === "number" ? body.thermal_avg_c : tempC;
          const thermalMaxC = typeof body.thermal_max_c === "number" ? body.thermal_max_c : tempC + 1;
          const thermalGrid =
            Array.isArray(body.thermal_grid) && body.thermal_grid.length === 768
              ? body.thermal_grid
              : base.mode === mode && base.thermalGrid.length === 768
                ? base.thermalGrid
                : generateThermalGrid(mode, thermalMinC, thermalAvgC, thermalMaxC);
          const preflightMask =
            typeof body.preflight_mask === "number"
              ? body.preflight_mask & PREFLIGHT_ALL_MASK
              : PREFLIGHT_ALL_MASK;
          const isDemo = body.is_demo === true || body.is_demo === 1;
          const ackCmdId = typeof body.ack_command_id === "string" ? body.ack_command_id : "";

          const nextState: DeviceStatePayload = {
            ...base,
            mode,
            actuatorBits: typeof body.actuator_bits === "number" ? body.actuator_bits : 0,
            faultFlags: typeof body.fault_flags === "number" ? body.fault_flags : 0,
            batchId: typeof body.batch_id === "number" ? body.batch_id : base.batchId,
            restingCycles: typeof body.resting_cycles === "number" ? body.resting_cycles : 0,
            elapsedSec: typeof body.elapsed_sec === "number" ? body.elapsed_sec : 0,
            remainingSec: typeof body.remaining_sec === "number" ? body.remaining_sec : 0,
            tempC,
            humidityRh: typeof body.humidity_rh === "number" ? body.humidity_rh : 0,
            gasResOhm: typeof body.gas_res_ohm === "number" ? body.gas_res_ohm : 40000,
            moisturePct: typeof body.moisture_pct === "number" ? body.moisture_pct : 0,
            thermalMinC,
            thermalAvgC,
            thermalMaxC,
            thermalGrid,
            preflightMask,
            isDemo,
            offline: false,
            deviceConnected: true,
            offlineTimeoutSec: this.getOfflineTimeoutSec(),
            lastSeenSec: 0,
            updatedAt: nowSec,
            pendingCommand:
              ackCmdId && base.pendingCommand?.id === ackCmdId ? null : base.pendingCommand,
            serverTime: nowSec,
          };
          this.cachedState = nextState;

          // Zero-wait broadcast directly to open phone WebSockets before any D1/storage I/O
          await this.broadcastState(nextState);

          if (base.mode !== mode) {
            if (
              mode === DryerMode.CLOUD_REST &&
              (thermalMaxC >= HOTSPOT_LIMIT_C || (nextState.faultFlags & FaultBit.OVERTEMP) !== 0)
            ) {
              this.ctx.waitUntil(
                this.emitUnitAlert(`type_${AlertType.HOTSPOT}`, async (skipPush) => {
                  await insertAlertByType(this.env, AlertType.HOTSPOT, thermalMaxC, undefined, {
                    skipPush,
                  });
                }).catch((err) => logErr("hotspot_transition_alert_error", err))
              );
            } else if (mode === DryerMode.FAULT) {
              this.ctx.waitUntil(
                this.emitUnitAlert(`type_${AlertType.FAULT}`, async (skipPush) => {
                  await insertAlertByType(this.env, AlertType.FAULT, null, undefined, { skipPush });
                }).catch((err) => logErr("fault_transition_alert_error", err))
              );
            } else if (mode === DryerMode.COMPLETE) {
              this.ctx.waitUntil(
                this.emitUnitAlert(`type_${AlertType.BATCH_COMPLETE}`, async (skipPush) => {
                  await insertAlertByType(this.env, AlertType.BATCH_COMPLETE, null, undefined, {
                    skipPush,
                  });
                }).catch((err) => logErr("complete_transition_alert_error", err))
              );
            }
          }

          const isDemoInt = isDemo ? 1 : 0;
          const importantChange =
            mode !== this.lastD1Mode ||
            preflightMask !== this.lastD1Preflight ||
            isDemoInt !== this.lastD1Demo ||
            Boolean(ackCmdId);
          const shouldPersist = importantChange || nowMs - this.lastD1PersistMs >= 3000;
          if (shouldPersist) {
            this.lastD1PersistMs = nowMs;
            this.lastD1Mode = mode;
            this.lastD1Preflight = preflightMask;
            this.lastD1Demo = isDemoInt;
          }

          this.ctx.waitUntil(
            (async () => {
              try {
                await this.ensureStandaloneDemoFlag(false);
                await this.scheduleWatchdogIfNeeded();
                if (shouldPersist) {
                  const res = await ingestTelemetry(this.env, body);
                  if (res.command) {
                    try {
                      ws.send(JSON.stringify({ type: "command", command: res.command }));
                    } catch {
                      // Socket may have closed
                    }
                  }
                }
              } catch (err) {
                logErr("telemetry_async_persist_error", err);
              }
            })()
          );
        } else if (msg.type === "ack" && typeof msg.id === "string") {
          const ackId = msg.id;
          if (this.cachedState?.pendingCommand?.id === ackId) {
            const nextState: DeviceStatePayload = {
              ...this.cachedState,
              pendingCommand: null,
              serverTime: Math.floor(nowMs / 1000),
            };
            this.cachedState = nextState;
            await this.broadcastState(nextState);
          }
          this.ctx.waitUntil(
            ackCommand(this.env, ackId).catch((err) => logErr("ack_async_error", err))
          );
        } else if (msg.type === "alert") {
          const alertType = (typeof msg.alert_type === "number"
            ? msg.alert_type
            : AlertType.FAULT) as AlertTypeValue;
          const val = typeof msg.value_c === "number" ? msg.value_c : null;
          const detail = typeof msg.detail === "string" ? msg.detail : undefined;
          await this.emitUnitAlert(`type_${alertType}`, async (skipPush) => {
            await insertAlertByType(this.env, alertType, val, detail, { skipPush });
          });
        }
      } else if (msg.type === "visibility") {
        ws.serializeAttachment({
          visible: Boolean(msg.visible),
          updatedAt: Date.now(),
        } satisfies ClientSocketMeta);
      } else if (msg.type === "command" && typeof msg.cmd_type === "number") {
        const cmdType = msg.cmd_type as CommandTypeValue;
        if (cmdType in COMMAND_NAMES && cmdType !== CommandType.DEMO_EVENT) {
          const deviceConnected = this.ctx.getWebSockets("device").length > 0;
          if (deviceConnected) {
            const cmdId = crypto.randomUUID();
            const cmdName = COMMAND_NAMES[cmdType];
            const nowSec = Math.floor(Date.now() / 1000);
            // Push immediately to HMI before any D1 write
            await this.pushCommand({
              id: cmdId,
              cmd_type: cmdType,
              cmd_name: cmdName,
              created_at: nowSec,
            });
            if (this.cachedState !== null) {
              const nextState: DeviceStatePayload = {
                ...this.cachedState,
                pendingCommand: { id: cmdId, cmdType, cmdName, createdAt: nowSec },
                serverTime: nowSec,
              };
              this.cachedState = nextState;
              await this.broadcastState(nextState);
            }
            this.ctx.waitUntil(
              queueCommand(this.env, cmdType, true, cmdId).catch((err) =>
                logErr("command_async_persist_error", err)
              )
            );
          } else {
            const queued = await queueCommand(this.env, cmdType, false);
            if (queued.simulated) {
              await this.ensureDemoTicker();
            }
            await this.invalidateAndBroadcast();
          }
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
      await this.scheduleWatchdogIfNeeded(true);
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
      await this.scheduleWatchdogIfNeeded(true);
    }
  }
}
