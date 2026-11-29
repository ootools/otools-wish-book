// Records actual Web Audio scheduling without needing an audio device.
export function createAudioProbe() {
  const nodes = [];
  let now = 10;
  let broken = false;
  class AudioContext {
    state = "suspended";
    destination = {};
    get currentTime() {
      return now;
    }
    resume() {
      return Promise.reject(Error("audio device unavailable"));
    }
    createOscillator() {
      if (broken) throw Error("audio device unavailable");
      const node = {
        frequency: {
          setValueAtTime(value) {
            node.hz = value;
          },
        },
        starts: [],
        stops: [],
        disconnected: false,
        connect() {
          return { connect() {} };
        },
        start(at) {
          node.starts.push(at);
        },
        stop(at) {
          node.stops.push(at);
        },
        disconnect() {
          node.disconnected = true;
        },
      };
      nodes.push(node);
      return node;
    }
    createGain() {
      return {
        gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        disconnect() {},
      };
    }
  }
  return {
    nodes,
    AudioContext,
    setTime(value) {
      now = value;
    },
    setBroken(value) {
      broken = value;
    },
  };
}
