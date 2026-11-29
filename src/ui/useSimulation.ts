import { useCallback, useEffect, useRef, useState } from 'react';
import type { PartDef, Sheet } from '../core/model';
import { Simulator } from '../core/sim/engine';
import { flattenSheet } from '../core/sim/flatten';
import type { Bit } from '../core/values';
import type { SimDisplay } from './types';

export type SimStatus = 'idle' | 'running' | 'paused';

export interface Trace {
  netId: number;
  name: string;
  changes: { t: number; v: Bit }[];
}

export interface SimApi {
  status: SimStatus;
  time: number;
  speed: number;
  display: SimDisplay;
  traces: Map<number, Trace>;
  unstable: boolean;
  start: () => void;
  pause: () => void;
  restart: () => void;
  stop: () => void;
  halt: () => void;
  clearUnknowns: () => void;
  step: () => void;
  setSpeed: (s: number) => void;
  setInput: (partId: string, value: string | number) => void;
  simulator: () => Simulator | null;
}

const EMPTY: SimDisplay = { pinValues: null, netValues: null, active: false };

export function useSimulation(sheet: Sheet, defs: Map<string, PartDef>): SimApi {
  const [status, setStatus] = useState<SimStatus>('idle');
  const statusRef = useRef<SimStatus>('idle');
  const [time, setTime] = useState(0);
  const [speed, setSpeedState] = useState(1);
  const speedRef = useRef(1);
  const [display, setDisplay] = useState<SimDisplay>(EMPTY);
  const [traces, setTraces] = useState<Map<number, Trace>>(new Map());
  const tracesRef = useRef<Map<number, Trace>>(new Map());
  const [unstable, setUnstable] = useState(false);
  const simRef = useRef<Simulator | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastTs = useRef(0);
  const lastPublish = useRef(0);
  const traceDirty = useRef(false);

  const setStatusBoth = useCallback((s: SimStatus) => {
    statusRef.current = s;
    setStatus(s);
  }, []);

  const cancelLoop = useCallback(() => {
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const publish = useCallback((sim: Simulator) => {
    setDisplay({ pinValues: sim.pinValues(), netValues: sim.netValues(), active: true });
    setTime(sim.time);
    if (traceDirty.current) {
      traceDirty.current = false;
      setTraces(new Map(tracesRef.current));
    }
    setUnstable(sim.unstable);
  }, []);

  const build = useCallback((): Simulator => {
    const map = new Map<number, Trace>();
    // user-made parts are simulated through the circuit inside them
    const flat = flattenSheet(sheet, defs);
    const sim = new Simulator(flat.sheet, flat.defs, {
      onNetChange: (netId, value, t) => {
        const tr = map.get(netId);
        if (!tr) return;
        const last = tr.changes[tr.changes.length - 1];
        if (last && last.t === t) last.v = value;
        else tr.changes.push({ t, v: value });
        if (tr.changes.length > 24000) tr.changes.splice(0, 6000);
        traceDirty.current = true;
      },
      onUnstable: () => setUnstable(true),
    });
    for (const n of sim.nets) {
      map.set(n.id, { netId: n.id, name: n.name, changes: [{ t: 0, v: n.value }] });
    }
    tracesRef.current = map;
    setTraces(new Map(map));
    simRef.current = sim;
    lastPublish.current = 0;
    traceDirty.current = true;
    setUnstable(false);
    setDisplay({ pinValues: sim.pinValues(), netValues: sim.netValues(), active: true });
    setTime(0);
    return sim;
  }, [sheet, defs]);

  const loop = useCallback(
    (ts: number) => {
      if (statusRef.current !== 'running') return;
      const sim = simRef.current;
      if (!sim) return;
      if (!lastTs.current) lastTs.current = ts;
      const dt = Math.min(50, Math.max(0, ts - lastTs.current));
      lastTs.current = ts;
      if (dt > 0) sim.runFor(dt * 1e6 * speedRef.current);
      if (ts - lastPublish.current > 40) {
        lastPublish.current = ts;
        publish(sim);
      }
      rafRef.current = requestAnimationFrame(loop);
    },
    [publish],
  );

  const start = useCallback(() => {
    if (statusRef.current === 'running') return;
    const sim = simRef.current ?? build();
    simRef.current = sim;
    setStatusBoth('running');
    lastTs.current = 0;
    cancelLoop();
    rafRef.current = requestAnimationFrame(loop);
  }, [build, loop, setStatusBoth, cancelLoop]);

  const pause = useCallback(() => {
    cancelLoop();
    setStatusBoth('paused');
    const sim = simRef.current;
    if (sim) publish(sim);
  }, [cancelLoop, setStatusBoth, publish]);

  const restart = useCallback(() => {
    cancelLoop();
    const fresh = build();
    fresh.settle();
    setStatusBoth('paused');
    publish(fresh);
  }, [build, cancelLoop, publish, setStatusBoth]);

  const stop = useCallback(() => {
    cancelLoop();
    const fresh = build();
    fresh.settle();
    publish(fresh);
    setStatusBoth('idle');
  }, [build, cancelLoop, publish, setStatusBoth]);

  /** Stop running but keep time and traces (the Run button un-presses). */
  const halt = useCallback(() => {
    cancelLoop();
    setStatusBoth('idle');
    const sim = simRef.current;
    if (sim) publish(sim);
  }, [cancelLoop, publish, setStatusBoth]);

  /** Try to clear unknown (X) values: let pending logic settle, then refresh the display. */
  const clearUnknowns = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    sim.clearUnknowns();
    publish(sim);
  }, [publish]);

  const step = useCallback(() => {
    let sim = simRef.current;
    if (!sim) sim = build();
    cancelLoop();
    setStatusBoth('paused');
    // advance to the next scheduled event, or by 0.1 ms if the queue is empty
    const next = sim.nextEventTime();
    const target = next != null && next >= sim.time ? next + 1 : sim.time + 100_000;
    sim.advanceTo(Math.min(target, sim.time + 5_000_000));
    publish(sim);
  }, [build, cancelLoop, publish, setStatusBoth]);

  const setSpeed = useCallback((s: number) => {
    speedRef.current = s;
    setSpeedState(s);
  }, []);

  const setInput = useCallback(
    (partId: string, value: string | number) => {
      const sim = simRef.current;
      if (!sim) return;
      sim.setInput(partId, value);
      // Not running: nothing advances time, so propagate the change right now.
      if (statusRef.current !== 'running') sim.settle();
      publish(sim);
    },
    [publish],
  );

  // The simulator is always live: a changed sheet rebuilds it in "edit" state so that
  // switches, buttons and probes work without pressing Run (as in LogicWorks).
  useEffect(() => {
    cancelLoop();
    const sim = build();
    sim.settle();
    setDisplay({ pinValues: sim.pinValues(), netValues: sim.netValues(), active: true });
    setStatusBoth('idle');
  }, [build, cancelLoop, setStatusBoth]);

  useEffect(() => () => cancelLoop(), [cancelLoop]);

  return {
    status,
    time,
    speed,
    display,
    traces,
    unstable,
    start,
    pause,
    restart,
    stop,
    halt,
    clearUnknowns,
    step,
    setSpeed,
    setInput,
    simulator: () => simRef.current,
  };
}
