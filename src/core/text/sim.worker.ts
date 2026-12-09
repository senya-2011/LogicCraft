import { CircuitSim } from './sim';

const sim = new CircuitSim();
self.onmessage = (e: MessageEvent<{ type: 'run'; text: string } | { type: 'eval'; toggled: Record<string, 0 | 1> }>) => {
  const m = e.data;
  (self as unknown as Worker).postMessage(m.type === 'run' ? sim.run(m.text) : sim.eval(m.toggled));
};
