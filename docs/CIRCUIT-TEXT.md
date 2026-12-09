# Circuit text

Text → Circuit Text Editor... opens a window with a text editor on the left and a live simulation on the right.

```
circuit full adder
in a, b, cin            # switches; in a = 1: starts on; button x: push button
out sum, cout           # probes
sum  = a ^ b ^ cin      # ~ not   & and   ^ xor   | or   (precedence ~ & ^ |)
cout = (a & b) | (cin & (a ^ b))
```

- Functions: `and or xor nand nor xnor not buf` with any number of arguments (wide gates are folded into the available gates). Constants `0` and `1`.
- `out y = expr` declares the probe and defines the signal at once. A statement may continue on the next line while parentheses are open. Comments: `#` or `//`.
- Signals may be used before they are defined, so latches are written naturally: `q = nor(r, qn)` and `qn = nor(s, q)`.
- Errors are shown with the line number. The simulation (right) uses the same reduction to NOR cells as the Minecraft export, click an input to switch it.
- **Draw on this sheet / in a new tab**: the text becomes gates, switches, probes and wires (columns by logic depth, every wire has its own channel so crossing wires never connect). **From this sheet** writes the current sheet back as text (gates, switches and probes; other parts are listed as skipped). **Save text...** writes a `.lctext` file.
- Code: `src/core/text/lang.ts` (parser, drawing, writer), `src/ui/TextCircuitDialog.tsx`, tests in `tests/unit/text-lang.test.ts`.
