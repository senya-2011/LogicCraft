<p align="center"><b>English</b> · <a href="CIRCUIT-TEXT.ru.md">Русский</a></p>

# Circuit code

**Code → Circuit Code Editor...** opens a window with a text editor on the left and, on the right, a live simulation tab and a reference tab. **Code → Code Reference...** opens it on the reference.

```
circuit full adder
in a, b, cin            # switches; in a = 1: starts on; button x: push button
out sum, cout           # probes
sum  = a ^ b ^ cin      # ~ not   & and   ^ xor   | or   (precedence ~ & ^ |)
cout = (a & b) | (cin & (a ^ b))
```

## Language
| line | meaning |
|---|---|
| `circuit name` | title of the circuit (optional) |
| `in a, b, c` | switches, the inputs; `in a = 1` starts on |
| `button go` | a push button (on only while pressed) |
| `out sum, cout` | probes (lamps), the outputs; every output must be defined |
| `y = expr` | defines the signal `y` (name: letters, digits, `_ . [ ]`) |
| `out y = expr` | declares the output `y` and defines it at once |
| `~a  a & b  a ^ b  a \| b` | NOT, AND, XOR, OR (strongest first); `( )` groups |
| `and(...) or(...) xor(...)` | functions with any number of arguments (wide gates are folded into the available gates) |
| `nand(...) nor(...) xnor(...)` | the same with an inverted output |
| `not(a)  buf(a)` | inverter and buffer |
| `0  1` | constants (ground, +5V) |
| `# comment`, `// comment` | comment to the end of the line; a statement may continue on the next line while `(` is open |

Signals may be used before they are defined, so latches are written naturally: `q = nor(r, qn)` and `qn = nor(s, q)`. Errors are shown with the line number.

## Editor
The editor colours commands, functions, numbers, operators and comments, marks the lines with errors, and completes as you type: commands at the start of a line, functions (`xor(`) and the signal names already used in the text. The editor is a floating window above the application, not a modal dialog. Drag it by the title: near the left or right screen edge a preview shows where it will snap (half of the screen), near the top it maximizes, like in Windows; pulling it away restores the size. Resize it from any edge or corner, and drag the divider between the code and the side panel. Double click on the title maximizes. You keep working on the sheet while it is open; *Draw on this sheet* does not close it, and *fit to window* uses the visible part of the sheet. It remembers its place and size. The editor has line numbers (lines with errors are red) and the window can be resized by its bottom-right corner or maximized to the size of the LogicCraft window with the □ button in its title (click again to restore). Arrow keys choose, **Tab** or **Enter** accepts, **Esc** closes. A `.lctext` file can be opened with **File → Open** (the editor opens straight away) or with *Open text...* in the editor.

## Buttons
- **Simulation** (right): the inputs (`in`, `button`) are always listed and can be set at any moment, like ordinary variables; nothing is calculated while you type or click. Press the green **▶** (or Ctrl+Enter) to compile and compute the outputs for the current inputs; a big circuit runs in the background and the red **■** stops it. It uses the same reduction to NOR cells as the Minecraft export.
- **Schematic:** *From this sheet* writes the current sheet as text (gates, switches and probes; other parts are listed as skipped); *Draw on this sheet* / *Draw in a new tab* turn the text into gates, switches, probes and wires (columns by logic depth; every wire has its own channel, so crossing wires never connect).
- **Export:** *Open text...* and *Save text...* (`.lctext`), *Export .lcraft*, *Export .cct* (LogicWorks) and *Export to Minecraft* (datapack zip, see [MINECRAFT.md](MINECRAFT.md)) work straight from the text, without drawing it first.

Code: `src/core/text/lang.ts` (parser, drawing, writer), `src/ui/TextCircuitDialog.tsx`; tests in `tests/unit/text-lang.test.ts`.
