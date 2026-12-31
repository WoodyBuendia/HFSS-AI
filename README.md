# HFSS-AI

**An AI-driven antenna design and full-wave optimization platform for ANSYS HFSS.**

Status: **Active private development (source not public).** Free single-case trials are open by email — see [Request a Trial](#request-a-trial) below.

[中文](README.zh-CN.md) · [Project Site](https://woodybuendia.site/) · [7-Case Casebook](https://woodybuendia.site/casebook.html) · [Request a Trial](#request-a-trial)

![Four 8x8 flagship phased and satcom arrays modeled and solved via HFSS-AI](docs/img/cb-cover-en.png)

---

## Overview

**HFSS-AI** is an AI-driven antenna engineering platform built directly around ANSYS HFSS full-wave finite-element simulation (with CST 2025 cross-solver verification where needed). Starting from technical specifications, public academic literature context, or customer-owned `.aedt` models, it carries out original 3D parametric modeling, impedance and radiation diagnosis, multi-topology exploration, and multi-hour autonomous optimization.

Every S-parameter, active VSWR, axial ratio, and radiation pattern presented here and on [woodybuendia.site](https://woodybuendia.site/) comes directly from full-wave FEM simulation without surrogate shortcuts.

---

## Flagship Casebook V1.0 (7 Campaigns · 1–34 GHz)

Over 15 days (Nov 21 – Dec 6, 2026), HFSS-AI completed **7 complex antenna and phased-array full-wave campaigns** across `1–34 GHz` (`50+` net active hours, `3,700+` autonomous tool calls, up to `128-port` finite arrays and `1.085M`-mesh assemblies) in ANSYS HFSS 2026 R1 (`renormalize=False`, with CST 2025 cross-solver checks).

Read the full illustrated breakdown at **[woodybuendia.site/casebook.html](https://woodybuendia.site/casebook.html)**. If you need the EN/ZH Casebook PDF, please email **[woodybuendia@gmail.com](mailto:woodybuendia@gmail.com?subject=%5BHFSS-AI%5D%20Request%20Flagship%20Casebook%20PDF)** to request a copy.

| # | Campaign (Band) | Starting Input | Active Time / Touch | Key Breakthrough | Full-Wave Simulation Result |
| --- | --- | --- | --- | --- | --- |
| **01** | **Ku Air-Supported RHCP Array** (`10.7–14.5 GHz`) | 1 prompt + LEO Ku low-cost wideband spec | `6.06 h` (+`0.39 h` v2023) · 6 checkpoints | Octagonal stacked patches (`−17% f₀`), 42-via dual cavity + symmetric T-slot (`S21 ≤ −34.8 dB`), phase-center diagnosis | 8×8 128-port tri-DDM **21.27–23.73 dBic** (`93–96%` eff.), **AR 0.93–1.16 dB**, ±45° zero grating lobes |
| **02** | **K–Ka ME-Dipole Phased Array** (`24–34 GHz`) | 1 prompt + IEEE TAP 2024 PDF (5 layers, 75 parts) | `5.07 h` net (`2.61 h` zero-touch 1st run) | Built 75-part 3D via-bridge cell in 33.6 s; 2-step impedance-gradient tune → 1×8 → 8×8 | 8×8 128-port FADDM **19.8–22.4 dBi**, center active **VSWR ≤ 1.85**, ±60°/±40° zero scan blindness |
| **03** | **24 GHz Low-Cost 8×8 Array** (`24–24.5 GHz`) | Client 2-layer R-578Y(GT) parasitic-patch baseline | `3.34 h` (4× 8×8 arrays) · 3 brief turns | Proactively eliminated top Cu/PP layer with 1-layer coplanar ring-slot `F3` + half-array mirror symmetry | 64-port active **VSWR 100% ≤ 1.36**, ±45° E-plane drop **−2.20 / −2.20 dB (0.00 dB)**, ±50° all 4 planes `< 3.0 dB` |
| **04** | **Ku 16-Col Dual-Pol WG Slot Array** (`16.5–17.2 GHz`) | 1.085M-mesh baked `.aedt` + 2 IEEE papers | `11.99 h` (V + Physics + H) | Restored 307 parametric expressions; quantified `b_ridge = −0.127` & `2.25×` Zone-B coax conductance jump | H-pol **SLL ≤ −19.49 dB**, V-pol **SLL −18.17 to −23.73 dB**, **28.73–29.30 dBi**, XPD 46–52 dB + cross-band synthesis |
| **05** | **L-Band 8×8 Satcom Array** (`1.525–1.6605 GHz`) | Mass/cost spec + IEEE AWPL 2011 paper | `6.03 h` (Plan B `2.22 h`, 2 turns) | Proved direct scaling exceeds area `3.4×`; rebuilt 64 stamped-Al patches + dual seq-rot feed + rear Type-N coax | **VSWR 1.18–1.31**, **22.42–23.96 dBic**, **AR 0.10–1.15 dB**, 885×885 mm, `~5.7 kg` (1st-shot 8×8 pass) |
| **06** | **1–4 GHz Ultra-Compact PCB LPDA** (`≤ 90×105 mm`) | 1-sentence tight box (`>27%` arm compression) | `6.47 h` (`6.04 h` unattended, 4 turns) | `F1–F13` mapped `−8.90 dB` vertical ceiling; proposed 43.8° swept-V self-similar `F14` + 30-min client limit report | **61/61 pts S11 ≤ −10.01 dB** (`1.00–4.20 GHz`), smooth gain `1.79–3.67 dBi`, zero in-band suck-outs |
| **07** | **24.1G Solar Grid & 3D Choke-Ring GNSS** | Legacy CST 2025 cell & HFSS 2021 (+radome) | `4.40 h` + `13.14 h` (incl. `3.28 h` radome) | HFSS 2026 + CST 2025 GaAs cross-verification; pure-lathe CNC 5-slot staggered choke base `F3` across 9 freqs | **89.94% optical**, GaAs **17.14 dBi / 89.6% eff.**; GNSS **FBR 30.7 dB**, **Roll-off 16.1 dB** |

<p align="center">
  <img src="docs/img/cb-01-scan.png" width="49%" alt="Ku air-supported 8x8 DDM ±45 degree scan patterns">
  <img src="docs/img/cb-03-scan-cmp.png" width="49%" alt="24 GHz 4-way 8x8 finite array scan envelope comparison">
</p>

![Audited session telemetry across 7 campaigns and end-to-end autonomous time split](docs/img/cb-telemetry-en.png)

*Audited session telemetry across all 7 campaigns (left) and end-to-end K–Ka 8×8 time breakdown (right): 60.7% HFSS full-wave compute vs. 29.0% autonomous design, modeling, and reporting.*

*Additional benchmark delivered earlier:* **Ku-Band Coax-to-WR-62 Transition (15–17 GHz)** — improved worst `S11` from `−12.53 dB` to `−16.77 dB` (`VSWR ≤ 1.34`, `S21 ≥ −0.09 dB`) with a single-piece machinable stepped ridge passing `±0.05 mm` single-var and `±0.02 mm` combined tolerance checks.

---

## Request a Trial

HFSS-AI is not packaged for public download yet, so we are currently running an **email-based trial** on real antenna problems.

If you want to evaluate how the platform handles a real design task, send an email to **[woodybuendia@gmail.com](mailto:woodybuendia@gmail.com?subject=HFSS-AI%20Trial%20Request)** with:

1. **Antenna specifications** — frequency band, polarization, target `S11` / `VSWR`, gain, axial ratio / sidelobe / beamwidth, envelope size, substrate, and manufacturing constraints.
2. **Background reference (optional)** — public academic papers (PDF/DOI) or your own sketches/dimensions for theoretical background context only (we provide original custom engineering design and do not perform 1:1 patent or commercial product replication).
3. **Applicant verification** — to keep compute fair, trials are limited to **one request per person**. Please send from a work or university email address (`.edu`, corporate domain) or include one public profile link (GitHub, Google Scholar, ORCID, or LinkedIn).

Once reviewed, we run the design task on our workstation and email back the HFSS geometry views, full-wave simulation curves, and a concise engineering summary (complex jobs are scoped before starting).

---

<sub>This repository hosts the project overview and full-wave casebook for [woodybuendia.site](https://woodybuendia.site/). Source code is private. · WoodyBuendia, 2026</sub>
