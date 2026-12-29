import type { LayLine, Line, LineHooks } from '../../coop/session';
import type { GameData } from '../../data';

// A line straight from one phone to the other, by WebRTC: the way browsers do video calls, here with no
// camera or microphone in it. It's encrypted end to end, and nothing of the game goes through a server.
// Reaching each other means each phone learns the other's internet address, as in any straight call.

/** Goodbyes get this long to leave before the line's shut (ms). */
const LAST_WORDS_MS = 400;
/** The same numbers on both ends, so neither has to wait to be told of the other's channels. */
const SURE = 0;
const QUICK = 1;

export const canLay = (): boolean => typeof RTCPeerConnection === 'function';

/** A way in that another phone could use. The other sort can only ever call out. */
const USABLE = /^a=candidate:\S+ \d+ udp /im;

/**
 * Everything it's found out about how it can be reached: once it has it all, or has looked for long enough and
 * has something. A phone that's busy laying a yard can take a while over even the first.
 */
function gathered(pc: RTCPeerConnection, enoughS: number, mostS: number): Promise<string> {
  return new Promise((done, fail) => {
    const began = performance.now();
    const look = (): void => {
      const s = (performance.now() - began) / 1000;
      const sdp = pc.localDescription?.sdp ?? '';
      const all = pc.iceGatheringState === 'complete';
      if (!all && s < mostS && (s < enoughS || !USABLE.test(sdp))) return;
      clearInterval(timer);
      if (sdp) done(sdp);
      else fail(new Error('No way to be reached'));
    };
    const timer = setInterval(look, 100);
    look();
  });
}

export function lineLayer(coop: GameData['coop']): LayLine {
  return async (to, hooks): Promise<Line> => {
    const pc = new RTCPeerConnection({ iceServers: [{ urls: [...coop.stun] }] });
    const sure = pc.createDataChannel('sure', { negotiated: true, id: SURE });
    const quick = pc.createDataChannel('quick', {
      negotiated: true,
      id: QUICK,
      ordered: false,
      maxRetransmits: 0,
    });
    const both = [sure, quick];
    /** What to tell. Nothing, once it's been closed from this end. */
    let tell: LineHooks | null = hooks;
    const gone = (): void => {
      const last = tell;
      tell = null;
      pc.close();
      last?.gone();
    };
    for (const channel of both) {
      channel.binaryType = 'arraybuffer';
      channel.onopen = () => {
        if (both.every((c) => c.readyState === 'open')) tell?.open();
      };
      channel.onmessage = ({ data }: MessageEvent<unknown>) => {
        if (data instanceof ArrayBuffer) tell?.got(new Uint8Array(data));
      };
      channel.onclose = gone;
    }
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') gone();
    };
    try {
      // Said outright, since a browser of a few years ago can't tell which it is by itself.
      if (to === null) await pc.setLocalDescription(await pc.createOffer());
      else {
        await pc.setRemoteDescription({ type: 'offer', sdp: to });
        await pc.setLocalDescription(await pc.createAnswer());
      }
      const way = await gathered(pc, coop.gatherS, coop.connectS);
      return {
        way,
        take: (answer) => pc.setRemoteDescription({ type: 'answer', sdp: answer }),
        send: (certain, bytes) => {
          const channel = certain ? sure : quick;
          if (channel.readyState === 'open') channel.send(bytes as Uint8Array<ArrayBuffer>);
        },
        get waiting() {
          return sure.bufferedAmount;
        },
        close: () => {
          if (!tell) return;
          tell = null;
          setTimeout(() => {
            pc.close();
          }, LAST_WORDS_MS);
        },
      };
    } catch (error) {
      tell = null;
      pc.close();
      throw error;
    }
  };
}
