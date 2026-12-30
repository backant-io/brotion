import { connect as dial } from 'node:net';
import { connect as secure } from 'node:tls';

import { LOCAL, type Way } from './rex.ts';

/** TLS to the name of the Mac in the private network, over the SOCKS5 proxy of Tailscale. */
export const wayTo = (host: string, proxy: string): Way => host === 'local' ? LOCAL : {
  host,
  createConnection: (_o, done) => {
    const [ip, port] = proxy.split(':'), s = dial(Number(port), ip), fail = (why: string) => { s.destroy(); done?.(new Error(why), undefined as never); };
    let step = 0, got = Buffer.alloc(0);
    s.setTimeout(12_000, () => fail('The Mac does not answer. Is it on and awake?'));
    s.once('error', e => fail(e.message));
    s.on('connect', () => s.write(Buffer.from([5, 1, 0])));
    const read = (d: Buffer) => {
      got = Buffer.concat([got, d]);
      if (step === 0 && got.length >= 2) { step = 1; got = got.subarray(2); const n = Buffer.from(host); s.write(Buffer.concat([Buffer.from([5, 1, 0, 3, n.length]), n, Buffer.from([443 >> 8, 443 & 255])])); }
      if (step !== 1 || got.length < 5) return;
      if (got[1] !== 0) return fail('The Mac is not in the private network. Is it on and awake?');
      const size = got[3] === 1 ? 10 : got[3] === 4 ? 22 : 7 + got[4];
      if (got.length < size) return;
      step = 2;
      s.off('data', read); s.setTimeout(0); s.removeAllListeners('error');
      const t = secure({ socket: s, servername: host, ALPNProtocols: ['http/1.1'] });
      t.once('error', e => done?.(e, undefined as never));
      t.once('secureConnect', () => done?.(null, t));
    };
    s.on('data', read);
    return undefined as never;
  },
};
