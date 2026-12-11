import type { WModule } from './workshops'

// Course 7009 (DeltaV Implementation I using DeltaV Operate, v15.LTS Rev 1), Module 2: The Simulated Process, PDF pages 59..106.

export const COURSE_7009_CHAPTER2: WModule = {
  module: '7009 · Ch 2 The Simulated Process',
  workshops: [
    {
      id: '7009-ch2-reading',
      title: 'The Simulated Process (reading), pp 59 to 106',
      objective: 'Define the process to be controlled, plant areas, controller commissioning & placeholders, Device Signal Tags (Traditional & CHARMs), total downloads and Diagnostics (Module 2 objectives, p 60).',
      note: 'Reference material from Course 7009 Module 2. Tick each item after reviewing the P&IDs and concepts and locating the matching nodes in DeltaV Explorer.',
      steps: [
        {
          id: '7009-2r-1',
          text: 'PLANT_AREA_A — Drawing 7009-PID01 (p 62): Tank T-101 with TI-101/TT-1, LEVEL-101/LY-1 and LT-1/LI-101 (interlock 01: low level shuts down MTR-102), discharge pump ZX-2/XI-2 (MTR-102), solenoid block valve XV-1/LSO-1 (XV-101, interlock 02: closed valve shuts down MTR-102) and flow loop FT-2/FY-2 (FIC-102) feeding T-201.',
          goto: 'dv09process'
        },
        {
          id: '7009-2r-2',
          text: 'PLANT_AREA_B — Drawing 7009-PID02 (p 63): Tank T-201 receiving from FIC-102 (fail-close valve and FT-2), level transmitter 201 LEV, cascade master LIC-20X to secondary flow loop FIC-20X (FT-X and fail-close valve), and discharge pump ZX-3/XI-3 (MTR-203).',
          goto: 'dv09process'
        },
        {
          id: '7009-2r-3',
          text: 'Plant Areas (pp 64–65): contain control modules, define user privilege boundaries and define workstation alarm boundaries. To control an area from a workstation, the user must hold operate privilege on that area and the area must be assigned to the workstation’s Alarms and Events subsystem.',
          goto: 'explorer'
        },
        {
          id: '7009-2r-4',
          text: 'Decommissioned controllers, commissioning, Status indicators and placeholders (pp 69–82): decommissioned LEDs (Power green ON, Error red 1 s flash, Active/Standby OFF, Pri/Sec yellow random flash); Identify (Flash lights); commissioning name rules (1–16 chars, ≥1 letter, $, - or _); Auto-sensing I/O; Status indicators Help; decommissioning leaves a controller placeholder in Control Network while hardware returns to Decommissioned Nodes.',
          goto: 'explorer'
        },
        {
          id: '7009-2r-5',
          text: 'DST licensing, Traditional I/O and Electronic Marshalling CHARMs (pp 86–94): each wired AI/AO/DI/DO signal used in a module assigned to a controller consumes one DST license. Traditional DSTs are configured on CTLR > I/O > C01..C04 > CH01..CH02; CHARM DSTs are configured after commissioning a CIOC onto I/O Network, auto-sensing CHARMs (CHM1-01..10) and dragging the CIOC onto Assigned I/O.',
          goto: 'explorer'
        },
        {
          id: '7009-2r-6',
          text: 'Downloading DeltaV configuration (pp 97–102): Total/Full Download vs Partial Download; status triangles (? unknown -> Download Status > Update; blue triangle = database differs from node; yellow triangle over the node icon = no configuration, total download required); Download Subsets (Setup Data, Changed Setup Data, Controller Cold Restart Memory, Re-send Last Known Good Download).',
          goto: 'explorer'
        }
      ]
    },
    {
      id: '7009-ch2-areas',
      title: 'Workshop – Defining Plant Areas (pp 66 to 68)',
      objective: 'Locate Control Strategies in DeltaV Explorer, create PLANT_AREA_A and PLANT_AREA_B, and assign PLANT_AREA_A to workstation Alarms and Events.',
      note: 'In DeltaV Explorer: right-click Control Strategies > New Area, type PLANT_AREA_A and press Enter; repeat for PLANT_AREA_B. For Step 4, expand Physical Network > Control Network > PROPLUS, right-click Alarms And Events > Assign Area... (or drag PLANT_AREA_A onto Alarms And Events) and assign PLANT_AREA_A.',
      steps: [
        { id: '7009-2a-1', text: 'Steps 1–2. From DeltaV Explorer, right-click Control Strategies > New Area and name it PLANT_AREA_A.', goto: 'explorer' },
        { id: '7009-2a-2', text: 'Step 3. Repeat Steps 1 and 2 to add a new area called PLANT_AREA_B.', goto: 'explorer' },
        { id: '7009-2a-3', text: 'Step 4. Assign PLANT_AREA_A to the Alarms and Events subsystem of your workstation (PROPLUS > Alarms And Events > Assign Area).', goto: 'explorer' }
      ]
    },
    {
      id: '7009-ch2-commission',
      title: 'Workshop – Commissioning the Controller (pp 83 to 85)',
      objective: 'Use Identify before and after commissioning, commission the controller with a name, description, network redundancy and Auto-sense I/O, view Status indicator Help, decommission to a placeholder, and re-commission onto the placeholder.',
      note: 'Under Physical Network > Decommissioned Nodes, right-click CTLR-02F896 > Properties and, under Identify, select Flash lights, then Stop flashing (Step 1). Drag CTLR-02F896 onto Control Network (or right-click > Commission...), replace the default name with your own Name (the course uses CTLR), enter a Description, check Enable network redundancy for this node, click OK and click Yes on Auto-sense DeltaV I/O cards (Step 2). Right-click the commissioned controller > Help and click the Status indicators link (Step 3). Open Properties > Controller tab and select Flash lights, then Stop flashing on the commissioned controller (Step 4). Right-click the controller > Decommission and confirm (Step 5: a placeholder stays in Control Network and CTLR-02F896 returns to Decommissioned Nodes). Finally, drag CTLR-02F896 onto the placeholder (or right-click the placeholder > Commission Controller...) to re-commission it (Step 6).',
      steps: [
        { id: '7009-2c-1', text: 'Step 1. Identify the decommissioned controller (CTLR-02F896 > Properties > Identify: Flash lights, then Stop flashing).', goto: 'explorer' },
        { id: '7009-2c-2', text: 'Step 2. Commission the controller onto Control Network: name it (replace CTLR-02F896 with a name such as CTLR), enter a Description, enable network redundancy, and answer Yes to Auto-sense I/O.', goto: 'explorer' },
        { id: '7009-2c-3', text: 'Step 3. Access Status indicators Help on the controller (right-click controller > Help, then click the Status indicators link).', goto: 'explorer' },
        { id: '7009-2c-4', text: 'Step 4. Identify the controller again after being commissioned (Properties > Controller tab > Flash lights, then Stop flashing).', goto: 'explorer' },
        { id: '7009-2c-5', text: 'Step 5. Decommission the controller (right-click controller > Decommission): verify the placeholder in Control Network and CTLR-02F896 in Decommissioned Nodes.', goto: 'explorer' },
        { id: '7009-2c-6', text: 'Step 6. Commission the controller again onto the placeholder created in Step 2.', goto: 'explorer' }
      ]
    },
    {
      id: '7009-ch2-traditional-dsts',
      title: 'Workshop – Configuring Traditional DSTs (pp 90 to 91)',
      objective: 'Locate the controller cards C01–C04 in DeltaV Explorer, enable channels 1 and 2, and configure their Device Tags.',
      note: 'Expand your commissioned controller > I/O > C01..C04 in DeltaV Explorer. Double-click (or right-click > Properties) CH01 and CH02 on each card, set the Device Tag, check Enable, and click OK. Note (p 90): Traditional I/O and CHARM DST names cannot be identical.',
      steps: [
        { id: '7009-2t-1', text: 'Card C01 (Analog Input): CH01 = LT-1, CH02 = FT-2, both Checked (Enabled).', goto: 'explorer' },
        { id: '7009-2t-2', text: 'Card C02 (Analog Output): CH01 = LY-1, CH02 = FY-2, both Checked (Enabled).', goto: 'explorer' },
        { id: '7009-2t-3', text: 'Card C03 (Discrete Input): CH01 = LSO-1, CH02 = XI-2, both Checked (Enabled).', goto: 'explorer' },
        { id: '7009-2t-4', text: 'Card C04 (Discrete Output): CH01 = XV-1, CH02 = ZX-2, both Checked (Enabled).', goto: 'explorer' }
      ]
    },
    {
      id: '7009-ch2-charm-dsts',
      title: 'Workshop – Configuring CHARM DSTs (pp 95 to 96)',
      objective: 'Commission the CIOC in DeltaV Explorer, auto-sense CHARMs, configure CHM1-01 through CHM1-10, and assign the CIOC to your controller.',
      note: 'Under Decommissioned Nodes, drag CIOC-33343A onto I/O Network (or right-click > Commission...), name it (e.g. CIOC) and click Yes on Auto-Sense CHARMs (Step 1). Expand I/O Network > CIOC > CHARMs and open each CHARM (double-click, or right-click > Properties). On the General tab check Enabled, choose the CHARM functionality and type the Device Tag, then click OK; Auto-sense has already filled in the CHARM class and CHARM hardware type of the installed CHARM. CHM1-01 LT-1 (Analog Input 4-20 mA), CHM1-02 LY-1 (Analog Output 4-20 mA), CHM1-03 FT-2 (Analog Input 4-20 mA), CHM1-04 FY-2 (Analog Output 4-20 mA), CHM1-05 & CHM1-06 Not Used with the default name (Enabled unchecked), CHM1-07 LSO-1 (Discrete Input), CHM1-08 XV-1 (Discrete Output), CHM1-09 XI-2 (Discrete Input), CHM1-10 ZX-2 (Discrete Output) (Step 2). Note (p 95): DST names cannot duplicate Traditional I/O — if Traditional DSTs are already enabled on C01..C04, append a suffix such as C (LT-1C, LY-1C, FT-2C, FY-2C, LSO-1C, XV-1C, XI-2C, ZX-2C) so both workshops can be verified together! Finally assign all CHARMs to your controller: drag the CIOC onto Assigned I/O under the controller (or right-click CIOC > Assign to Controller...); the CIOC and each CHARM then show the controller name in brackets (Step 3). Assign Now... in a CHARM\'s Properties assigns only that one CHARM.',
      steps: [
        { id: '7009-2m-1', text: 'Step 1. Commission CIOC-33343A onto I/O Network, name it, and Auto-sense CHARMs.', goto: 'explorer' },
        { id: '7009-2m-2', text: 'Step 2. In each CHARM\'s Properties set the CHARM functionality, Device Tag and Enabled: CHM1-01..CHM1-04 & CHM1-07..CHM1-10 enabled with their tags, CHM1-05 & CHM1-06 Not Used with the default name (unchecked).', goto: 'explorer' },
        { id: '7009-2m-3', text: 'Step 3. Assign all CHARMs to your commissioned controller (drag the CIOC onto Assigned I/O under the controller).', goto: 'explorer' }
      ]
    },
    {
      id: '7009-ch2-download',
      title: 'Workshop – Downloading Control Network (pp 103 to 105)',
      objective: 'Download the Control Network with Verify the configuration enabled, confirm the blue download triangles clear, and launch DeltaV Diagnostics.',
      note: 'In DeltaV Explorer, right-click Control Network > Download ▸ Control Network (Step 1). On Confirm Total Download, leave Verify the configuration checked and click Yes, then Close when 100% complete — all blue triangles disappear, and so does the yellow No configuration triangle on the controller and CIOC icons (Step 2). Click the Diagnostics button on the Explorer toolbar (or right-click Control Network > Diagnose, or DeltaV Applications > Diagnostics) and check that your controller, workstation and CIOC show GOOD integrity (Steps 3–4).',
      steps: [
        { id: '7009-2d-1', text: 'Step 1. Right-click Control Network > Download ▸ Control Network after configuring DSTs.', goto: 'explorer' },
        { id: '7009-2d-2', text: 'Step 2. Keep Verify the configuration checked, click Yes to complete the download, and confirm blue triangles are removed.', goto: 'explorer' },
        { id: '7009-2d-3', text: 'Steps 3–4. Launch DeltaV Diagnostics after the download and check out your system.', goto: 'diagnostics' }
      ]
    }
  ]
}
