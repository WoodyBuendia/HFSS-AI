# HFSS-AI

**An AI-driven antenna design and optimization platform for ANSYS HFSS.**

Status: **Active development (source not yet public).** Free single-case trials are open by email — see [Request a Trial](#request-a-trial) below.

[中文](README.zh-CN.md) · [Project Site](https://woodybuendia.site/) · [7-Case Casebook](https://woodybuendia.site/casebook.html) · [Technical Guide](https://woodybuendia.site/guide.html) · [Request a Trial](#request-a-trial)

![Four 8x8 flagship phased and satcom arrays modeled and solved via HFSS-AI](docs/img/cb-cover-en.png)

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

## Flagship Casebook V1.0 (7 Campaigns · 1–34 GHz)

Over 15 days (Nov 21 – Dec 6, 2026), HFSS-AI completed **7 complex antenna and phased-array full-wave campaigns** across `1–34 GHz` (`50+` net active hours, `3,700+` autonomous tool calls, up to `128-port` finite arrays and `1.085M`-mesh assemblies) in ANSYS HFSS 2026 R1 (`renormalize=False`, with CST 2025 cross-solver checks).

Read the full illustrated breakdown at **[woodybuendia.site/casebook.html](https://woodybuendia.site/casebook.html)**. If you need the EN/ZH Casebook PDF, please email **[woodybuendia@gmail.com](mailto:woodybuendia@gmail.com?subject=%5BHFSS-AI%5D%20Request%20Flagship%20Casebook%20PDF)** to request a copy.

| # | Campaign (Band) | Starting Input | Active Time / Touch | Key Breakthrough | Full-Wave Simulation Result |
| --- | --- | --- | --- | --- | --- |
| **01** | **Starlink-Style Ku RHCP Array** (`10.7–14.5 GHz`) | 1 prompt + SpaceX Patent `US 12,218,434 B2` | `6.06 h` (+`0.39 h` v2023) · 6 checkpoints | Octagonal stacked patches (`−17% f₀`), 42-via dual cavity + symmetric T-slot (`S21 ≤ −34.8 dB`), phase-center diagnosis | 8×8 128-port tri-DDM **21.27–23.73 dBic** (`93–96%` eff.), **AR 0.93–1.16 dB**, ±45° zero grating lobes |
| **02** | **K–Ka ME-Dipole Phased Array** (`24–34 GHz`) | 1 prompt + IEEE TAP 2024 PDF (5 layers, 75 parts) | `5.07 h` net (`2.61 h` zero-touch 1st run) | Built 75-part 3D via-bridge cell in 33.6 s; 2-step impedance-gradient tune → 1×8 → 8×8 | 8×8 128-port FADDM **19.8–22.4 dBi**, center active **VSWR ≤ 1.85**, ±60°/±40° zero scan blindness |
| **03** | **24 GHz Low-Cost 8×8 Array** (`24–24.5 GHz`) | Client 2-layer R-578Y(GT) parasitic-patch baseline | `3.34 h` (4× 8×8 arrays) · 3 brief turns | Proactively eliminated top Cu/PP layer with 1-layer coplanar ring-slot `F3` + half-array mirror symmetry | 64-port active **VSWR 100% ≤ 1.36**, ±45° E-plane drop **−2.20 / −2.20 dB (0.00 dB)**, ±50° all 4 planes `< 3.0 dB` |
| **04** | **Ku 16-Col Dual-Pol WG Slot Array** (`16.5–17.2 GHz`) | 1.085M-mesh baked `.aedt` + 2 IEEE papers | `11.99 h` (V + Physics + H) | Restored 307 parametric expressions; quantified `b_ridge = −0.127` & `2.25×` Zone-B coax conductance jump | H-pol **SLL ≤ −19.49 dB**, V-pol **SLL −18.17 to −23.73 dB**, **28.73–29.30 dBi**, XPD 46–52 dB + 2 one-shot CLIs |
| **05** | **L-Band 8×8 Satcom Array** (`1.525–1.6605 GHz`) | Mass/cost spec + IEEE AWPL 2011 paper | `6.03 h` (Plan B `2.22 h`, 2 turns) | Proved direct scaling exceeds area `3.4×`; rebuilt 64 stamped-Al patches + dual seq-rot feed + rear Type-N coax | **VSWR 1.18–1.31**, **22.42–23.96 dBic**, **AR 0.10–1.15 dB**, 885×885 mm, `~5.7 kg` (1st-shot 8×8 pass) |
| **06** | **1–4 GHz Ultra-Compact PCB LPDA** (`≤ 90×105 mm`) | 1-sentence tight box (`>27%` arm compression) | `6.47 h` (`6.04 h` unattended, 4 turns) | `F1–F13` mapped `−8.90 dB` vertical ceiling; proposed 43.8° swept-V self-similar `F14` + 30-min client limit report | **61/61 pts S11 ≤ −10.01 dB** (`1.00–4.20 GHz`), smooth gain `1.79–3.67 dBi`, zero in-band suck-outs |
| **07** | **24.1G Solar Grid & 3D Choke-Ring GNSS** | Legacy CST 2025 cell & HFSS 2021 (+radome) | `4.40 h` + `13.14 h` (incl. `3.28 h` radome) | HFSS 2026 + CST 2025 GaAs cross-verification; pure-lathe CNC 5-slot staggered choke base `F3` across 9 freqs | **89.94% optical**, GaAs **17.14 dBi / 89.6% eff.**; GNSS **FBR 30.7 dB**, **Roll-off 16.1 dB** |

<p align="center">
  <img src="docs/img/cb-01-scan.png" width="49%" alt="Starlink-style Ku 8x8 DDM ±45 degree scan patterns">
  <img src="docs/img/cb-03-scan-cmp.png" width="49%" alt="24 GHz 4-way 8x8 finite array scan envelope comparison">
</p>

![Audited session telemetry across 7 campaigns and end-to-end autonomous time split](docs/img/cb-telemetry-en.png)

*Audited session telemetry across all 7 campaigns (left) and end-to-end K–Ka 8×8 time breakdown (right): 60.7% HFSS full-wave compute vs. 29.0% autonomous design, modeling, and reporting.*

*Additional benchmark delivered earlier:* **Ku-Band Coax-to-WR-62 Transition (15–17 GHz)** — improved worst `S11` from `−12.53 dB` to `−16.77 dB` (`VSWR ≤ 1.34`, `S21 ≥ −0.09 dB`) with a single-piece machinable stepped ridge passing `±0.05 mm` single-var and `±0.02 mm` combined tolerance checks.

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
