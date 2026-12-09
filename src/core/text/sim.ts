import { compileCircuit } from './lang';
import { evalNetlist, type McNetlist } from '../mc/lower';

export interface RunResult {
  errors: { line: number; message: string }[];
  simErrors: string[];
  inputs: { name: string; initial: 0 | 1; button: boolean }[];
  outs: { name: string; v: number }[];
  stable: boolean;
  cells: number;
}

/** compiles the text once and then evaluates it for different switch positions (runs in a worker or in the page) */
export class CircuitSim {
  private nl?: McNetlist;
  private inputs: RunResult['inputs'] = [];
  private errors: RunResult['errors'] = [];
  private simErrors: string[] = [];

  run(text: string, toggled: Record<string, 0 | 1> = {}): RunResult {
    const c = compileCircuit(text, { netlistOnly: true });
    this.errors = c.errors;
    this.inputs = c.inputs;
    this.nl = undefined;
    this.simErrors = [];
    if (c.netlist && !c.errors.length) this.nl = c.netlist;
    return this.eval(toggled);
  }

  eval(toggled: Record<string, 0 | 1>): RunResult {
    const base = { errors: this.errors, simErrors: this.simErrors, inputs: this.inputs };
    if (!this.nl) return { ...base, outs: [], stable: true, cells: 0 };
    const nl = this.nl;
    const init = new Map(nl.inputs.map((i) => [i.id, (i.kind === 'block' ? i.initial : (toggled[i.name] ?? i.initial)) as 0 | 1]));
    const ev = evalNetlist(nl, init);
    return { ...base, outs: nl.outputs.map((o) => ({ name: o.name, v: ev.v[o.net] })), stable: ev.stable, cells: nl.gates.length };
  }
}
