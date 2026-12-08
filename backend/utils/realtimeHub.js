const crypto = require("crypto");
const jwt = require("jsonwebtoken");

const WS_MAGIC_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

const wsClients = new Set();
const sseClients = new Set();

const encodeWsFrame = (text) => {
    const payload = Buffer.from(text, "utf8");
    const len = payload.length;
    let header;
    if (len < 126) {
        header = Buffer.from([0x81, len]);
    } else if (len < 65536) {
        header = Buffer.alloc(4);
        header[0] = 0x81;
        header[1] = 126;
        header.writeUInt16BE(len, 2);
    } else {
        header = Buffer.alloc(10);
        header[0] = 0x81;
        header[1] = 127;
        header.writeBigUInt64BE(BigInt(len), 2);
    }
    return Buffer.concat([header, payload]);
};

const verifyTokenSafe = (token) => {
    if (!token || !process.env.JWT_SECRET) return null;
    try {
        return jwt.verify(token, process.env.JWT_SECRET);
    } catch {
        return null;
    }
};

/**
 * Attach a zero-dependency RFC 6455 WebSocket server to an HTTP server instance on /ws.
 */
const attachWebSocketServer = (httpServer) => {
    if (!httpServer || httpServer.__medicoreWsAttached) return;
    httpServer.__medicoreWsAttached = true;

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

            const token = url.searchParams.get("token");
            const decoded = verifyTokenSafe(token);
            if (!decoded) {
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

            const client = { socket, userId: String(decoded.id) };
            wsClients.add(client);

            socket.write(encodeWsFrame(JSON.stringify({ type: "connected", timestamp: new Date().toISOString() })));

            socket.on("data", (buf) => {
                // Handle WebSocket close (0x8) or ping (0x9) control frames cleanly
                const opcode = buf[0] & 0x0f;
                if (opcode === 0x8) {
                    wsClients.delete(client);
                    socket.end();
                } else if (opcode === 0x9) {
                    socket.write(Buffer.from([0x8a, 0x00]));
                }
            });
            socket.on("close", () => wsClients.delete(client));
            socket.on("error", () => wsClients.delete(client));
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

    const client = { res, userId: req.user ? String(req.user._id) : null };
    sseClients.add(client);
    res.write(`data: ${JSON.stringify({ type: "connected", timestamp: new Date().toISOString() })}\n\n`);

    req.on("close", () => {
        sseClients.delete(client);
    });
};

/**
 * Broadcast a real-time domain event to connected WebSocket and SSE clients.
 */
const broadcastEvent = (type, payload = {}) => {
    const message = JSON.stringify({ type, payload, timestamp: new Date().toISOString() });
    const frame = encodeWsFrame(message);

    for (const client of wsClients) {
        if (!client.socket.destroyed) {
            try {
                client.socket.write(frame);
            } catch {
                wsClients.delete(client);
            }
        }
    }

    for (const client of sseClients) {
        try {
            client.res.write(`data: ${message}\n\n`);
        } catch {
            sseClients.delete(client);
        }
    }
};

module.exports = { attachWebSocketServer, registerSseClient, broadcastEvent };
