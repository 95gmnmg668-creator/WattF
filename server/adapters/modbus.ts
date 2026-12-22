import { connect } from 'node:net';

/** Reads holding registers over Modbus TCP. Function 3 (read) is the only one this client knows. */
export function readRegisters(target: { host: string; port: number; unit: number }, address: number, count: number): Promise<DataView> {
  return new Promise((resolve, reject) => {
    const id = Math.floor(Math.random() * 0xffff);
    const request = Buffer.alloc(12);
    request.writeUInt16BE(id, 0);
    request.writeUInt16BE(6, 4);
    request.writeUInt8(target.unit, 6);
    request.writeUInt8(3, 7);
    request.writeUInt16BE(address, 8);
    request.writeUInt16BE(count, 10);
    let got = Buffer.alloc(0);
    const socket = connect({ host: target.host, port: target.port });
    const fail = (message: string) => { socket.destroy(); reject(new Error(message)); };
    const timer = setTimeout(() => fail('geen antwoord'), 5000);
    let open = false;
    // accepted, but hung up before answering: often because the inverter already has its one connection
    const hungUp = () => new Error(open && !got.length ? 'omvormer hangt op' : 'verbinding verbroken');
    socket.on('error', (e: NodeJS.ErrnoException) => reject(open && (e.code === 'ECONNRESET' || e.code === 'EPIPE') ? hungUp() : e)).on('connect', () => { open = true; socket.write(request); }).on('close', () => { clearTimeout(timer); reject(hungUp()); });
    socket.on('data', (chunk) => {
      got = Buffer.concat([got, chunk]);
      if (got.length < 9) return;
      if (got.readUInt16BE(0) !== id || got.readUInt16BE(2) !== 0) return fail('onverwacht antwoord');
      if (got.readUInt8(7) === 0x83) return fail(`omvormer weigert, code ${got.readUInt8(8)}`);
      if (got.readUInt8(7) !== 3 || got.readUInt8(8) !== count * 2) return fail('onverwacht antwoord');
      if (got.length < 9 + count * 2) return;
      const data = new Uint8Array(got.subarray(9, 9 + count * 2));
      socket.destroy();
      resolve(new DataView(data.buffer));
    });
  });
}
