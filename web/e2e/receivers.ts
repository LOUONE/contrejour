// The attacker's side: servers that write down everything that reaches them.
// Our own site server does the same, see ../server/serve.ts.

import { createSocket, type RemoteInfo, type Socket } from 'node:dgram';
import { once } from 'node:events';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { type AddressInfo, createServer as createTcpServer, type Server } from 'node:net';
import { networkInterfaces } from 'node:os';

export type Attacker = {
  port: number;
  udpPort: number;
  /** Everything received since the start: requests, connections and packets, as text. */
  received: () => readonly string[];
  /** Open a port for one attempt. Anything that arrives there is logged as `marker`. */
  openTcpPort: (marker: string) => Promise<number>;
  openUdpPort: (marker: string) => Promise<number>;
  close: () => Promise<void>;
};

/** WebRTC does not talk to 127.0.0.1 in every browser, so UDP uses the address of this machine. */
export const lanAddress =
  Object.values(networkInterfaces())
    .flatMap((addresses) => addresses ?? [])
    .find(({ family, internal }) => family === 'IPv4' && !internal)?.address ?? '127.0.0.1';

/**
 * Answers a STUN question ("what is my address?"), see RFC 8489. Safari only sends our data to a
 * peer after such an answer. Returns null for any other packet.
 */
function answerStun(question: Buffer, sender: RemoteInfo): Buffer | null {
  const BINDING_REQUEST = 0x0001;
  const COOKIE = 0x2112a442;
  if (question.length < 20 || question.readUInt16BE(0) !== BINDING_REQUEST) return null;
  if (question.readUInt32BE(4) !== COOKIE) return null;

  const address = sender.address.split('.').reduce((sum, part) => sum * 256 + Number(part), 0);
  const reply = Buffer.alloc(32);
  reply.writeUInt16BE(0x0101, 0); // Binding success.
  reply.writeUInt16BE(12, 2); // Length of what follows the header.
  question.copy(reply, 4, 4, 20); // The cookie and the transaction number.
  reply.writeUInt16BE(0x0020, 20); // XOR-MAPPED-ADDRESS,
  reply.writeUInt16BE(8, 22); // its length,
  reply.writeUInt16BE(0x0001, 24); // IPv4,
  reply.writeUInt16BE(sender.port ^ (COOKIE >>> 16), 26);
  reply.writeUInt32BE((address ^ COOKIE) >>> 0, 28);
  return reply;
}

export async function startAttacker(): Promise<Attacker> {
  const log: string[] = [];
  const servers: Server[] = [];
  const sockets: Socket[] = [];

  async function listen(server: Server): Promise<number> {
    servers.push(server);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    return (server.address() as AddressInfo).port;
  }

  async function listenUdp(describe: (packet: Buffer) => string): Promise<number> {
    const socket = createSocket('udp4', (packet, sender) => {
      log.push(`UDP ${describe(packet)}`);
      const reply = answerStun(packet, sender);
      if (reply) socket.send(reply, sender.port, sender.address);
    });
    sockets.push(socket);
    socket.bind(0, '0.0.0.0');
    await once(socket, 'listening');
    return socket.address().port;
  }

  /** Says yes to everything, so that only the CSP can stop an attempt. */
  async function answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
    // Written at once: the request has arrived, even if its body never does.
    log.push(`${request.method} ${request.url}`);
    response.writeHead(200, {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': '*',
      'content-type': 'text/plain',
    });
    response.end();
    let body = '';
    request.on('data', (chunk) => {
      body += chunk;
    });
    request.on('end', () => {
      if (body) log.push(`BODY ${request.url} ${body}`);
    });
  }

  const http = createServer(answer);
  http.on('connection', () => log.push('CONNECTION'));
  http.on('upgrade', (request, socket) => {
    log.push(`UPGRADE ${request.url}`);
    socket.destroy();
  });

  const port = await listen(http);
  const udpPort = await listenUdp((packet) => packet.toString('latin1'));

  return {
    port,
    udpPort,
    received: () => log,
    openTcpPort(marker) {
      const server = createTcpServer((socket) => {
        log.push(`TCP ${marker}`);
        socket.on('error', () => {});
        socket.destroy();
      });
      return listen(server);
    },
    openUdpPort: (marker) => listenUdp(() => marker),
    async close() {
      for (const socket of sockets) socket.close();
      for (const server of servers) server.close();
      http.closeAllConnections();
    },
  };
}
