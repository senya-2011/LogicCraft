import { CircuitSim } from './sim';

const sim = new CircuitSim();
self.onmessage = (e: MessageEvent<{ type: 'run'; text: string; toggled: Record<string, 0 | 1> }>) => {
  const m = e.data;
  (self as unknown as Worker).postMessage(sim.run(m.text, m.toggled));
};
