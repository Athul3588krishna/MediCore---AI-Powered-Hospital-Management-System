const crypto = require("crypto");
const jwt = require("jsonwebtoken");

const WS_MAGIC_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const TICKET_TTL_MS = 60 * 1000;
const HEARTBEAT_INTERVAL_MS = 30 * 1000;
const MAX_WS_FRAME_BYTES = 128 * 1024;
const MAX_RTC_ROOM_PEERS = 2;
const SAFE_ROOM_ID_RE = /^[a-zA-Z0-9_-]{6,80}$/;

const wsClients = new Set();
const sseClients = new Set();
const wsTickets = new Map();
const rtcRooms = new Map(); // roomId -> Set<client>

const cleanupTickets = () => {
    const now = Date.now();
    for (const [ticket, info] of wsTickets.entries()) {
        if (info.expiresAt <= now) {
            wsTickets.delete(ticket);
        }
    }
};

/**
 * Create a short-lived single-use opaque ticket for authenticating WebSocket upgrades
 * without exposing long-lived JWTs in URL query strings.
 */
const createWsTicket = (user) => {
    cleanupTickets();
    const ticket = crypto.randomBytes(24).toString("hex");
    wsTickets.set(ticket, {
        userId: String(user._id || user.id),
        role: user.role || "patient",
        expiresAt: Date.now() + TICKET_TTL_MS,
    });
    return { ticket, expiresInSeconds: Math.floor(TICKET_TTL_MS / 1000) };
};

const consumeWsTicket = (ticket) => {
    if (!ticket) return null;
    cleanupTickets();
    const entry = wsTickets.get(ticket);
    if (!entry) return null;
    wsTickets.delete(ticket);
    if (entry.expiresAt <= Date.now()) return null;
    return entry;
};

const encodeWsFrame = (payloadOrText, opcode = 0x1) => {
    const payload = Buffer.isBuffer(payloadOrText) ? payloadOrText : Buffer.from(String(payloadOrText), "utf8");
    const len = payload.length;
    const finAndOpcode = 0x80 | (opcode & 0x0f);
    let header;
    if (len < 126) {
        header = Buffer.from([finAndOpcode, len]);
    } else if (len < 65536) {
        header = Buffer.alloc(4);
        header[0] = finAndOpcode;
        header[1] = 126;
        header.writeUInt16BE(len, 2);
    } else {
        header = Buffer.alloc(10);
        header[0] = finAndOpcode;
        header[1] = 127;
        header.writeBigUInt64BE(BigInt(len), 2);
    }
    return Buffer.concat([header, payload]);
};

const sendWsJson = (client, payload) => {
    if (!client || !client.socket || client.socket.destroyed) return false;
    try {
        client.socket.write(encodeWsFrame(JSON.stringify(payload)));
        return true;
    } catch {
        return false;
    }
};

/**
 * Decode complete RFC 6455 frames from a streaming buffer, returning decoded frames and leftover bytes.
 */
const parseWsFrames = (buffer, maxFrameBytes = MAX_WS_FRAME_BYTES) => {
    const frames = [];
    let offset = 0;

    while (offset + 2 <= buffer.length) {
        const firstByte = buffer[offset];
        const secondByte = buffer[offset + 1];
        const fin = Boolean(firstByte & 0x80);
        const opcode = firstByte & 0x0f;
        const isMasked = Boolean(secondByte & 0x80);
        let payloadLen = secondByte & 0x7f;
        let headerLen = 2;

        if (payloadLen === 126) {
            if (offset + 4 > buffer.length) break;
            payloadLen = buffer.readUInt16BE(offset + 2);
            headerLen = 4;
        } else if (payloadLen === 127) {
            if (offset + 10 > buffer.length) break;
            const bigLen = buffer.readBigUInt64BE(offset + 2);
            if (bigLen > BigInt(maxFrameBytes)) {
                return { frames, remaining: Buffer.alloc(0), error: "frame_too_large" };
            }
            payloadLen = Number(bigLen);
            headerLen = 10;
        }

        if (payloadLen > maxFrameBytes) {
            return { frames, remaining: Buffer.alloc(0), error: "frame_too_large" };
        }

        const maskLen = isMasked ? 4 : 0;
        const totalLen = headerLen + maskLen + payloadLen;
        if (offset + totalLen > buffer.length) break;

        let payload = buffer.subarray(offset + headerLen + maskLen, offset + totalLen);
        if (isMasked) {
            const mask = buffer.subarray(offset + headerLen, offset + headerLen + 4);
            const unmasked = Buffer.alloc(payloadLen);
            for (let i = 0; i < payloadLen; i += 1) {
                unmasked[i] = payload[i] ^ mask[i % 4];
            }
            payload = unmasked;
        } else {
            payload = Buffer.from(payload);
        }

        frames.push({ fin, opcode, payload });
        offset += totalLen;
    }

    return { frames, remaining: buffer.subarray(offset), error: null };
};

const verifyTokenSafe = (token) => {
    if (!token || !process.env.JWT_SECRET) return null;
    try {
        return jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
    } catch {
        return null;
    }
};

const removeClientFromRtcRoom = (client, roomId) => {
    const room = rtcRooms.get(roomId);
    if (!room) return;
    if (!room.delete(client)) return;
    client.rtcRooms.delete(roomId);
    for (const peer of room) {
        sendWsJson(peer, {
            type: "webrtc:peer-left",
            roomId,
            peerId: client.peerId,
        });
    }
    if (room.size === 0) {
        rtcRooms.delete(roomId);
    }
};

const removeClientFromAllRtcRooms = (client) => {
    if (!client?.rtcRooms?.size) return;
    for (const roomId of Array.from(client.rtcRooms)) {
        removeClientFromRtcRoom(client, roomId);
    }
};

const cleanupClient = (client) => {
    wsClients.delete(client);
    removeClientFromAllRtcRooms(client);
};

const authorizeRtcRoom = async (client, roomId) => {
    if (!SAFE_ROOM_ID_RE.test(roomId)) {
        return { allowed: false, message: "Invalid video room identifier." };
    }
    try {
        // Lazy require avoids loading Mongoose models in pure unit tests
        const Appointment = require("../models/Appointment");
        if (!Appointment.db || Appointment.db.readyState !== 1) {
            return { allowed: false, message: "Database unavailable for room verification." };
        }
        const appointment = await Appointment.findOne({
            meetingRoomId: roomId,
            visitType: "video",
            status: { $in: ["pending", "confirmed"] },
        })
            .populate("patient", "user")
            .populate("doctor", "user")
            .lean();

        if (!appointment) {
            return { allowed: false, message: "Active video appointment not found for this room." };
        }

        if (client.role === "admin") {
            return { allowed: true };
        }

        const patientUserId = appointment.patient?.user ? String(appointment.patient.user) : null;
        const doctorUserId = appointment.doctor?.user ? String(appointment.doctor.user) : null;
        if (client.userId === patientUserId || client.userId === doctorUserId) {
            if (
                client.userId === patientUserId &&
                appointment.prepaidInvoice &&
                appointment.isPrepaid === false
            ) {
                return {
                    allowed: false,
                    message: "Please complete your video consultation payment before joining the call.",
                };
            }
            return { allowed: true };
        }

        return { allowed: false, message: "Forbidden: you are not assigned to this video consultation." };
    } catch {
        return { allowed: false, message: "Could not verify video room authorization." };
    }
};

const handleRtcSignalMessage = async (client, msg) => {
    if (!msg || typeof msg !== "object") return;
    const { type, roomId } = msg;
    if (typeof type !== "string" || !type.startsWith("webrtc:")) return;
    if (typeof roomId !== "string" || !SAFE_ROOM_ID_RE.test(roomId)) {
        sendWsJson(client, { type: "webrtc:error", roomId, message: "Invalid room ID." });
        return;
    }

    if (type === "webrtc:join") {
        const auth = await authorizeRtcRoom(client, roomId);
        if (client.socket.destroyed || !wsClients.has(client)) return;
        if (!auth.allowed) {
            sendWsJson(client, { type: "webrtc:error", roomId, message: auth.message });
            return;
        }

        let room = rtcRooms.get(roomId);
        if (!room) {
            room = new Set();
            rtcRooms.set(roomId, room);
        }

        // Replace any stale socket for the same user (e.g., refreshed tab)
        for (const existing of Array.from(room)) {
            if (existing !== client && existing.userId === client.userId) {
                removeClientFromRtcRoom(existing, roomId);
            }
        }

        room = rtcRooms.get(roomId);
        if (!room) {
            room = new Set();
            rtcRooms.set(roomId, room);
        }

        if (!room.has(client) && room.size >= MAX_RTC_ROOM_PEERS) {
            sendWsJson(client, {
                type: "webrtc:error",
                roomId,
                code: "room_full",
                message: "This video room already has 2 active participants.",
            });
            return;
        }

        const existingPeers = Array.from(room)
            .filter((peer) => peer !== client)
            .map((peer) => ({ peerId: peer.peerId, role: peer.role }));

        room.add(client);
        client.rtcRooms.add(roomId);

        sendWsJson(client, {
            type: "webrtc:joined",
            roomId,
            peerId: client.peerId,
            peers: existingPeers,
        });

        for (const peer of room) {
            if (peer === client) continue;
            sendWsJson(peer, {
                type: "webrtc:peer-joined",
                roomId,
                peerId: client.peerId,
                role: client.role,
            });
        }
        return;
    }

    if (type === "webrtc:leave") {
        removeClientFromRtcRoom(client, roomId);
        return;
    }

    // Relay SDP/ICE/media-state only between authorized peers currently inside the room
    const room = rtcRooms.get(roomId);
    if (!room || !room.has(client)) {
        sendWsJson(client, { type: "webrtc:error", roomId, message: "Join the video room before signaling." });
        return;
    }

    const relayableTypes = new Set(["webrtc:offer", "webrtc:answer", "webrtc:ice-candidate", "webrtc:media-state"]);
    if (!relayableTypes.has(type)) return;

    const outbound = {
        type,
        roomId,
        from: client.peerId,
        role: client.role,
    };
    if (type === "webrtc:offer" || type === "webrtc:answer") {
        outbound.sdp = msg.sdp;
    } else if (type === "webrtc:ice-candidate") {
        outbound.candidate = msg.candidate;
    } else if (type === "webrtc:media-state") {
        outbound.audioEnabled = Boolean(msg.audioEnabled);
        outbound.videoEnabled = Boolean(msg.videoEnabled);
    }

    const targetPeerId = typeof msg.to === "string" ? msg.to : null;
    for (const peer of room) {
        if (peer === client) continue;
        if (targetPeerId && peer.peerId !== targetPeerId) continue;
        sendWsJson(peer, outbound);
    }
};

/**
 * Attach a zero-dependency RFC 6455 WebSocket server to an HTTP server instance on /ws.
 * Supports real-time domain broadcasts and authenticated 1:1 WebRTC signaling.
 */
const attachWebSocketServer = (httpServer) => {
    if (!httpServer || httpServer.__medicoreWsAttached) return;
    httpServer.__medicoreWsAttached = true;

    const heartbeat = setInterval(() => {
        const pingFrame = encodeWsFrame(Buffer.alloc(0), 0x9);
        for (const client of wsClients) {
            if (client.socket.destroyed || !client.isAlive) {
                cleanupClient(client);
                try {
                    client.socket.destroy();
                } catch {
                    // ignore
                }
                continue;
            }
            client.isAlive = false;
            try {
                client.socket.write(pingFrame);
            } catch {
                cleanupClient(client);
            }
        }
    }, HEARTBEAT_INTERVAL_MS);

    if (typeof heartbeat.unref === "function") heartbeat.unref();
    httpServer.on("close", () => clearInterval(heartbeat));

    httpServer.on("upgrade", (req, socket) => {
        try {
            const url = new URL(req.url || "/", "http://localhost");
            if (url.pathname !== "/ws") {
                socket.destroy();
                return;
            }
            const key = req.headers["sec-websocket-key"];
            if (!key) {
                socket.destroy();
                return;
            }

            let identity = consumeWsTicket(url.searchParams.get("ticket"));
            if (!identity) {
                const authHeader = req.headers.authorization;
                const bearerToken =
                    authHeader && authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
                const decoded = verifyTokenSafe(bearerToken);
                if (decoded) {
                    identity = { userId: String(decoded.id), role: decoded.role || null };
                }
            }

            if (!identity) {
                socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
                socket.destroy();
                return;
            }

            const acceptKey = crypto
                .createHash("sha1")
                .update(key + WS_MAGIC_GUID)
                .digest("base64");

            socket.write(
                [
                    "HTTP/1.1 101 Switching Protocols",
                    "Upgrade: websocket",
                    "Connection: Upgrade",
                    `Sec-WebSocket-Accept: ${acceptKey}`,
                    "\r\n",
                ].join("\r\n")
            );

            const client = {
                socket,
                peerId: crypto.randomBytes(8).toString("hex"),
                userId: String(identity.userId),
                role: identity.role || null,
                rtcRooms: new Set(),
                isAlive: true,
            };
            wsClients.add(client);

            let recvBuffer = Buffer.alloc(0);
            let fragOpcode = null;
            let fragChunks = [];
            let fragBytes = 0;

            sendWsJson(client, { type: "connected", peerId: client.peerId, timestamp: new Date().toISOString() });

            socket.on("data", (chunk) => {
                if (!chunk || chunk.length === 0) return;
                client.isAlive = true;

                if (recvBuffer.length + chunk.length > MAX_WS_FRAME_BYTES * 2) {
                    cleanupClient(client);
                    socket.destroy();
                    return;
                }
                recvBuffer = Buffer.concat([recvBuffer, chunk]);
                const { frames, remaining, error } = parseWsFrames(recvBuffer);
                if (error) {
                    cleanupClient(client);
                    socket.destroy();
                    return;
                }
                recvBuffer = remaining;

                for (const frame of frames) {
                    if (frame.opcode === 0x8) {
                        cleanupClient(client);
                        socket.end();
                        return;
                    }
                    if (frame.opcode === 0x9) {
                        try {
                            socket.write(encodeWsFrame(frame.payload.subarray(0, 125), 0xa));
                        } catch {
                            cleanupClient(client);
                        }
                        continue;
                    }
                    if (frame.opcode === 0xa) {
                        client.isAlive = true;
                        continue;
                    }

                    // Text frames (including fragmented continuation frames)
                    if (frame.opcode === 0x1 || frame.opcode === 0x0) {
                        if (frame.opcode === 0x1) {
                            fragOpcode = 0x1;
                            fragChunks = [];
                            fragBytes = 0;
                        }
                        if (fragOpcode !== 0x1) continue;

                        fragBytes += frame.payload.length;
                        if (fragBytes > MAX_WS_FRAME_BYTES) {
                            cleanupClient(client);
                            socket.destroy();
                            return;
                        }
                        fragChunks.push(frame.payload);

                        if (frame.fin) {
                            const text = Buffer.concat(fragChunks).toString("utf8");
                            fragOpcode = null;
                            fragChunks = [];
                            fragBytes = 0;
                            try {
                                const parsed = JSON.parse(text);
                                handleRtcSignalMessage(client, parsed).catch(() => {});
                            } catch {
                                // Ignore malformed JSON frames
                            }
                        }
                    }
                }
            });
            socket.on("close", () => cleanupClient(client));
            socket.on("error", () => cleanupClient(client));
        } catch {
            socket.destroy();
        }
    });
};

/**
 * Register a Server-Sent Events (SSE) listener on Express.
 */
const registerSseClient = (req, res) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const client = {
        res,
        userId: req.user ? String(req.user._id || req.user.id) : null,
        role: req.user?.role || null,
    };
    sseClients.add(client);
    res.write(`data: ${JSON.stringify({ type: "connected", timestamp: new Date().toISOString() })}\n\n`);

    req.on("close", () => {
        sseClients.delete(client);
    });
};

const isRecipientAllowed = (client, targets) => {
    if (!targets) return true;
    const { roles, userIds } = targets;
    const roleMatch = Array.isArray(roles) && roles.length > 0 && client.role && roles.includes(client.role);
    const userMatch = Array.isArray(userIds) && userIds.length > 0 && client.userId && userIds.includes(String(client.userId));
    return Boolean(roleMatch || userMatch);
};

/**
 * Broadcast a real-time domain event to authorized WebSocket and SSE clients.
 * Pass `targets: { roles?: string[], userIds?: string[] }` to restrict delivery.
 */
const broadcastEvent = (type, payload = {}, targets = null) => {
    const normalizedTargets = targets
        ? {
              roles: Array.isArray(targets.roles) ? targets.roles.filter(Boolean) : [],
              userIds: Array.isArray(targets.userIds) ? targets.userIds.filter(Boolean).map(String) : [],
          }
        : null;

    const message = JSON.stringify({ type, payload, timestamp: new Date().toISOString() });
    const frame = encodeWsFrame(message);

    for (const client of wsClients) {
        if (!isRecipientAllowed(client, normalizedTargets)) continue;
        if (!client.socket.destroyed) {
            try {
                client.socket.write(frame);
            } catch {
                cleanupClient(client);
            }
        } else {
            cleanupClient(client);
        }
    }

    for (const client of sseClients) {
        if (!isRecipientAllowed(client, normalizedTargets)) continue;
        try {
            client.res.write(`data: ${message}\n\n`);
        } catch {
            sseClients.delete(client);
        }
    }
};

module.exports = {
    createWsTicket,
    consumeWsTicket,
    encodeWsFrame,
    parseWsFrames,
    attachWebSocketServer,
    registerSseClient,
    broadcastEvent,
    isRecipientAllowed,
};
