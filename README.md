# HFSS-AI

**An AI-driven antenna design and optimization platform for ANSYS HFSS.**

Status: **Active development (source not yet public).** Free single-case trials are open by email — see [Request a Trial](#request-a-trial) below.

[中文](README.zh-CN.md) · [Project Site](https://woodybuendia.site/) · [Technical Guide](https://woodybuendia.site/guide.html) · [Request a Trial](#request-a-trial)

![L-band 8x8 stamped-aluminum circularly polarized array built and solved via HFSS-AI](docs/img/hero-array8x8.png)

---

## Why This Exists

Most of the time spent on an antenna or microwave design is not the finite-element solve itself — it is the friction around the solver: building and modifying parametric geometry, checking coordinates and ports, keeping track of dozens of topology variations over multi-hour runs, and verifying that a "best" result did not quietly violate a size or manufacturing limit.

Handing raw PyAEDT scripts or a thin MCP server to an LLM does not solve that friction; it introduces a different set of failure modes:

- **Silent geometry bugs.** Models with inverted coordinates, floating metal sheets, missing boundaries, or shorted probes burn 20 minutes of solver time before anyone notices.
- **No parametric continuity.** One-off scripts rebuild from scratch on every dimension change, wiping out HFSS's solved variations and history.
- **Context amnesia on long runs.** After 30–60 minutes of iteration, chat history compresses and the agent starts repeating ruled-out dead ends.
- **Unchecked constraints and metric drift.** An agent chasing S11 will happily report a result that exceeds the board outline or relies on a different cut/normalization rule.
- **Black-box execution.** Scripts running in a terminal leave the RF engineer blind to the 3D geometry and curves until the run ends.

**HFSS-AI** is an engineering harness built around ANSYS HFSS (driven underneath via official PyAEDT) to make long-horizon AI-assisted EM design inspectable, repeatable, and safe to review.

---

## Architecture & Core Mechanisms

![Four-layer architecture and seven-step engineering loop](docs/img/arch-workflow-en.png)

HFSS-AI splits the workflow into four decoupled layers:

1. **Interfaces (Web Console & Unified CLI)** — A lightweight Web Console (live interactive 3D preview, S-parameter & pattern overlays, per-topology design cards, run history, notes) alongside a unified CLI for external agents.
2. **Task & Memory Plane (Persistent State Engine)** — Every design job keeps structured disk-backed records (topologies, experiment hypotheses, self-checks, hard constraints, notes). A single context-recovery step reconstructs full engineering state after any session restart or context compaction.
3. **Resident Solver Worker (Remote or Local)** — Runs on the AEDT workstation (over an SSH tunnel or locally), maintaining a persistent PyAEDT gRPC session on an isolated port and working `.aedt` file so it never touches the engineer's own desktop projects. Supports async jobs, resumable batch studies, and incremental hot reload.
4. **Device Packs (Pluggable Project Modules)** — Adding a new antenna or waveguide device means adding a self-contained project pack (band, metrics, hard constraints, symbolic parametric models, and optional physics adapters), without modifying the worker or UI.

### Four Built-In Safeguards

- **Single-source parametric designs.** Each candidate topology is a standalone Python file using symbolic expressions. Without opening AEDT, the platform dry-runs the file in milliseconds to compute exact bounding coordinates, Web 3D primitives, a part-to-part contact graph, probe DC paths, and geometric assertions. When submitted to HFSS, the exact same expressions compile into native HFSS design variables.
- **Structural hashing & non-destructive design isolation.** Changing a dimension updates HFSS variables in place and automatically reuses cached variations. Changing the geometry code increments the structural revision hash and forks a brand-new HFSS Design inside the `.aedt` file — every earlier topology and its full-wave data remain untouched for audit or rollback.
- **Mandatory pre-solve geometry gate.** Before any new topology can be solved or swept, the agent must run an offline dry-run (generating a coordinate/contact report and annotated 3-view drawing) and commit a written self-check verifying the model against user requirements. Unchecked topologies are blocked at the worker boundary.
- **Explicit metric contracts & feasibility separation.** Cuts, frequency bands, normalization rules, and hard constraints (tagged by user, project, or AI origin) are stored declaratively. The leaderboard strictly separates best feasible solutions from out-of-bounds theoretical optima, and raw curve artifacts are archived with SHA-256 hashes.

---

## Inside the Console

![HFSS-AI Web Workbench](docs/img/workbench.png)

*Live Web Workbench (Ku-band coaxial-to-waveguide task): topology cards across the top, schematic & interactive 3D viewport on the left, live S-parameter overlays and metric margins in the center, and the agent's reasoning/tool trace on the right.*

![Design Object Center](docs/img/designs.png)

*Per-topology Design Center: every candidate structure keeps its own 3D geometry, overlaid simulation curves, constraints, and single-variable sensitivity table.*

### Multiple Ways to Drive the Platform

Because state, models, and simulation results live in the task plane and worker, you can drive the same project from whichever entry point fits the job:

| Mode | How It Works | Best For |
| --- | --- | --- |
| **External AI IDE / Coding Agents** | Agents such as Antigravity, Claude Code, Codex, or DeepSeek Harness edit parametric modeling scripts, read reference PDFs, and drive remote solves via the unified CLI. | Complex from-scratch designs (arrays, novel topologies), analytical synthesis + full-wave loops, multi-hour optimization. |
| **Built-In Web Console Chat** | Chat directly inside the browser; the local backend manages persistent DeepSeek Harness (ACP), Claude Code CLI, or Anthropic/OpenAI-compatible API sessions (incl. local Ollama). | Day-to-day tuning on existing templates, quick verification, engineers who prefer a GUI over a terminal. |
| **Harness / Sidebar Plugin** | Embed HFSS-AI inside DeepSeek Harness Web as a sidebar plugin with structured tools for state inspection and solver execution. | Managed team workflows, bounded logging, structured tool execution without shell escaping issues. |
| **Human-in-the-Loop Manual Runs** | Adjust parameters or trigger sweeps directly in the Web UI; results are automatically written back into the task timeline for the AI to see on its next turn. | Sanity checks, manual boundary probes, live engineering reviews. |

---

## Engineering Case Studies

Every result below was produced inside ANSYS AEDT through HFSS-AI using unrenormalized ports (`renormalize=False`) and archived directly in `.aedt` projects.

### 1. L-Band 8×8 LHCP Satellite Terminal Array (`1.525–1.6605 GHz`)

- **Specs & constraints:** Single 50 Ω port, full-band `VSWR ≤ 1.50`, realized LHCP gain `> 21.0 dBic`, boresight `AR ≤ 1.20 dB`, `HPBW ≈ 11° × 11°`, `FBR > 40 dB`, outline `≤ 890 × 890 mm`, low profile, and a mid-project customer constraint pushing total mass `≤ 6.2 kg` with low-cost manufacturability.
- **Process:** Completed across two full generations (`6.62 h` total runtime, `91` remote HFSS jobs, `10` preserved parametric Designs). After a single-layer 6 mm RT/duroid 5880 prototype proved too heavy and costly, the workflow pivoted to **Plan B**: 64 stamped 1.0 mm aluminum parasitic patches grounded via central M4 aluminum studs over a 6.5 mm air gap, proximity-coupled to a thin 1.0 mm domestic F4BM220 dual-level sequential-rotation feed network, fed from the rear by an IEC 61169-16 50 Ω Type-N air coaxial launcher. Combining HFSS `Zin(f)` extraction, transmission-line de-embedding, and ABCD feed synthesis, the final 64-element coax-fed array passed every spec on its first full-wave solve (`15.4 min` per solve).

![L-band 8x8 four-stage model evolution](docs/img/lband-evolution-en.png)

![L-band 8x8 full-wave performance](docs/img/lband-perf-en.png)

| Metric | Target | Gen 1 (6 mm RT5880) | Final Plan B (Stamped Al + Type-N) | Status |
| --- | --- | --- | --- | --- |
| Outline / Thickness / Est. Mass | ≤ 890×890 mm, ≤ 6.2 kg | 950×950×7.0 mm (oversize) | **885 × 885 × 10.5 mm, ~5.7 kg** | Pass |
| Full-band VSWR (50 Ω, unrenorm.) | ≤ 1.50 | 1.18–1.42 (1.67 at high edge) | **1.18 – 1.31** (`S11 ≤ −17.53 dB`) | Pass |
| Realized LHCP Gain | > 21.0 dBic | 21.22 dBic | **22.42 – 23.96 dBic** (center **23.72 dBic**) | Pass |
| Boresight Axial Ratio | ≤ 1.20 dB | 0.64 – 0.84 dB | **0.10 – 1.15 dB** (center **0.20 dB**, 11/11) | Pass |
| HPBW (Az / El) | ~11° × 11° | 10.38° × 11.00° | **10.88° × 11.04°** | Pass |
| Front-to-Back Ratio | > 40 dB | 46.2 dB | **59.2 dB** | Pass |

---

### 2. Ultra-Compact 1–4 GHz PCB Log-Periodic Dipole Array (`≤ 90 × 105 mm`)

- **Physical bottleneck:** A 4:1 bandwidth (`1.0–4.0 GHz`) LPDA on standard `1.6 mm` FR4 (`εr = 4.4`) with `S11 ≤ −10 dB` (`VSWR ≤ 1.925`) across the full band, strictly bounded inside a `90 × 105 mm` chamfered trapezoid. At `1.0 GHz`, a half-wave dipole arm on FR4 requires `~59.3 mm`, while the 90 mm width caps conventional perpendicular arms at `≤ 43 mm` (>27% length compression).
- **Process:** Over `6.47 h` (including a **`6.04 h` unattended continuous loop** and `50` completed full-wave solves), the agent logged and preserved **14 distinct parametric HFSS Designs (`F1–F14`)**. Thirteen vertical miniaturization variants (L-bends, T-hats, C-hooks, high-Z λ/4 meander stubs, 16 via offsets) proved a hard `-8.90 dB` Pareto ceiling caused by the impedance transition between folded front elements and straight rear elements.
- **Breakthrough (`F14`):** Pivoting away from local bends, the agent built a 13-element **43.8° forward-swept V self-similar LPDA** (`89.5 × 104.5 mm`). The trigonometric projection unfolds the first dipole to a full `59.33 mm` straight arm while preserving strict log-periodic scaling (`τ = 0.840`). Verified under multi-frequency adaptive meshing (1/2/4 GHz) and a 61-point sweep: **61/61 points pass from 1.00 to 4.20 GHz** (`worst S11 = −10.01 dB`, `VSWR ≤ 1.92`), smooth end-fire gain `1.79–3.67 dBi`, zero in-band suck-outs. Because `F1–F13` were preserved intact in `.aedt`, all 13 failed structures were later batch-exported to substantiate the physical-limit report for the client.

![LPDA 14-topology exploration grid](docs/img/lpda-topologies-en.png)

![LPDA F14 full-band performance](docs/img/lpda-eval.png)

---

### 3. Additional Benchmarks: Ku-Band Transition & Folded-Waveguide Slot Array

| Project | Outcome | Notes |
| --- | --- | --- |
| **Ku-band Coax-to-WR-62 Transition (15–17 GHz)** | **Delivered** · Worst `S11 = −16.77 dB` (`VSWR ≤ 1.34`, `S21 ≥ −0.09 dB`) | Improved by `4.2 dB` over baseline (`−12.53 dB`) using a single-piece machinable stepped ridge; passed ±0.05 mm single-var and ±0.02 mm combined tolerance checks. |
| **Dual-Pol Folded-Waveguide Slot Array (16.5–17.2 GHz)** | **Delivered** · Full-band worst `SLL = −19.49 dB` (`−21.07 dB` @ `16.8 GHz` vs. `−18 dB` spec) | 16-column 32-port full dual-pol array verified in HFSS: all 16 H-pol ports active `VSWR ≤ 1.99`, peak gain `28.73–29.30 dBi`, XPD `46.0–51.8 dB`, V-pol coexistence `SLL ≤ −18.43 dB`, H/V isolation `−26.7 to −37.3 dB`. |

<p align="center">
  <img src="docs/img/ku-sparams-en.png" width="48%" alt="Ku-band transition S-parameters">
  <img src="docs/img/folded-pattern-en.png" width="48%" alt="Folded-waveguide slot array pattern">
</p>

---

## HFSS-AI vs. Raw PyAEDT vs. Generic HFSS MCP

These sit at different layers of the stack: **PyAEDT** is the solver SDK (which HFSS-AI runs on top of), **MCP** is a tool-calling transport protocol, and **HFSS-AI** is the domain workflow and state-management harness.

| Dimension | Raw PyAEDT Scripts | Generic HFSS MCP Server | HFSS-AI |
| --- | --- | --- | --- |
| **Modeling workflow** | Imperative scripts; agents tend to rewrite and rebuild from scratch | Dozens of atomic CAD tool calls; drawing a 64-element array fragments context and blows up tokens | Single declarative parametric file synced once; drives dry-run, Web 3D, and HFSS |
| **Pre-solve verification** | None — bugs surface after meshing or solving | Passes bad coordinates straight into AEDT | Offline dry-run (coords, contacts, DC path, 3-view drawing) + mandatory self-check gate |
| **Long-horizon runs (3–6 h)** | Blocking terminal; lost on disconnect or compaction | 15-min solves trigger RPC/stdio timeouts; no persistent engineering memory | Resident async worker, resumable studies, variation cache, disk-backed engineering memory |
| **Multi-topology tracking** | Manual folder copies; easy to overwrite prior runs | Flat tool responses with no versioned design history | One topology = one hash-isolated HFSS Design with per-form sensitivity tables |
| **Constraints & auditability** | Ad-hoc scripts; metric definitions drift | Raw numbers without feasibility filtering | Explicit metric contracts, sourced hard constraints, feasible-best isolation, SHA-256 artifacts |
| **Human collaboration** | Black-box script; must grab remote AEDT GUI to inspect | Text-only chat window | Shared Web Console with live 3D, curve overlays, and bidirectional manual/AI run logs |

---

## Current Status

**Working well**
- End-to-end single-device and multi-stage array workflows (modeling, port/mesh setup, full-wave solving, far-field extraction, reporting)
- Offline dry-run geometry verification & self-check gate, plus non-destructive per-topology HFSS Design isolation
- Multi-hour autonomous optimization (`6+` hours continuous) with persistent task state and resumable batch studies
- Multi-backend AI support (Antigravity / Claude Code / Codex / DeepSeek Harness ACP / APIs / local Ollama)

**Still in progress**
- Richer native planar PCB geometry primitives and automatic tolerance/yield sweeps
- Reverse-importing existing complex `.aedt` assemblies with full dependency extraction
- Multi-task parallel scheduling across multiple AEDT workers
- Packaging for external self-hosted deployment

---

## Request a Trial

HFSS-AI is not packaged for public download yet, so we are currently running an **email-based trial** on real antenna problems.

If you want to see how the platform handles a real design task, send an email to **[woodybuendia@gmail.com](mailto:woodybuendia@gmail.com?subject=HFSS-AI%20Trial%20Request)** with:

1. **Antenna specifications** — frequency band, polarization, target `S11` / `VSWR`, gain, axial ratio / sidelobe / beamwidth, envelope size, substrate, and manufacturing constraints.
2. **Reference material (optional)** — reference papers (PDF/DOI), sketches, or baseline dimensions you want reproduced or improved.
3. **Applicant verification** — to keep compute fair, trials are limited to **one request per person**. Please send from a work or university email address (`.edu`, corporate domain) or include one public profile link (GitHub, Google Scholar, ORCID, or LinkedIn).

Once reviewed, we run the design task on our HFSS-AI workstation and email back the simulation curves, geometry renders, and a concise engineering summary (complex jobs are scoped before starting).

---

<sub>This repository hosts the project overview and documentation for [woodybuendia.site](https://woodybuendia.site/). Source code is currently private. · WoodyBuendia, 2026</sub>
