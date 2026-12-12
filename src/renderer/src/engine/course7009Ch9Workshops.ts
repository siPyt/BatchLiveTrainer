import type { WModule } from './workshops'

// Course 7009 — DeltaV Implementation I using DeltaV Operate (v15.LTS, Rev 1)
// Module 9: DeltaV Cascade Control (PDF pages 332–404)

export const COURSE_7009_CHAPTER9: WModule = {
  module: '7009 · Ch 9 DeltaV Cascade Control',
  workshops: [
    {
      id: '7009-ch9-reading',
      title: 'DeltaV Cascade Control (reading), pp 332 to 398',
      objective:
        'Describe top-down Unassigned I/O configuration, Cascade Control primary/secondary loop dynamics and BKCAL anti-windup, Module Blocks and Embedded vs Linked Composites, ISA-101 Human Centered Design High-Performance dynamos and color themes, and the Continuous Historian & Process History View.',
      note: 'Review pages 332–398 before starting the Tank201 cascade control workshops. Tick each item after reviewing the concepts.',
      steps: [
        {
          id: '7009-9r-1',
          text: 'Top-Down I/O & Unassigned I/O References (pp 335–341): Device Signal Tags (such as XI-3 and ZX-3) can be typed directly into function block IO_IN / IO_OUT parameters before physical hardware is assigned; DeltaV places them in Control Strategies > Unassigned I/O References until dragged onto a hardware channel or CHARM.',
          goto: 'explorer'
        },
        {
          id: '7009-9r-2',
          text: 'Cascade Control, Module Blocks & Composites (pp 342–347): A Primary (Master) loop drives the CAS_IN setpoint of a faster Secondary (Slave) loop while BKCAL_OUT -> BKCAL_IN prevents integral windup and forces the Master into IMAN when the Slave leaves CAS. CASCADE_MASTER uses a Module Block for the Slave; Embedded Composites encapsulate sub-diagrams inside one module.',
          goto: 'studio'
        },
        {
          id: '7009-9r-3',
          text: 'Human Centered Design (ISA-101), High-Performance Dynamos & Themes (pp 356–368): frsModules_HighPerf dynamos use grayscale/muted tones during normal operation so abnormal modes and alarms stand out immediately, include rich Mouse Hover Windows, and read theme color tables from Globals > User (initialized via UserSettings.grf).',
          goto: 'builder'
        },
        {
          id: '7009-9r-4',
          text: 'Continuous Historian & Process History View (pp 384–395): Module History Collection selects parameters, sample periods, and representation; enabling Continuous Historian on PROPLUS, assigning plant areas, and downloading starts historical collection for multi-pen charts and Min/Max/Time Average statistics in Process History View.',
          goto: 'trend'
        }
      ]
    },
    {
      id: '7009-ch9-mtr203',
      title: 'Workshop – Creating MTR-203 (pp 336 to 341)',
      objective:
        'Create two-state motor module MTR-203 in PLANT_AREA_B with top-down Unassigned I/O References XI-3 and ZX-3, bind and enable their hardware channels, download, and verify online.',
      note: 'Drag Library > Module Templates > Motors-2State > MTR-11 to PLANT_AREA_B, rename to MTR-203, open in Control Studio, set DC1 IO_IN_1 = XI-3 and IO_OUT_1 = ZX-3, set Primary control = Tank201, Assign to CTLR, and Save. In DeltaV Explorer > Unassigned I/O References, drag/assign XI-3 to C03/CH03 (or CHM1-11) and ZX-3 to C04/CH03 (or CHM1-12), confirm replacement, enable both channels in Properties, download cards 3 & 4 (or CIOC), download MTR-203, and verify START/STOP online.',
      steps: [
        { id: '7009-9a-1', text: 'Steps 1–3. Copy MTR-11 from Motors-2State to PLANT_AREA_B, rename it to MTR-203, and open MTR-203 in Control Studio.', goto: 'explorer' },
        { id: '7009-9a-2', text: 'Steps 4–6. Configure DC1 IO_IN_1 = XI-3 and IO_OUT_1 = ZX-3 (Unassigned I/O), set Primary Control = Tank201, Assign to CTLR, and Save.', goto: 'studio' },
        { id: '7009-9a-3', text: 'Steps 7–8. Drag/assign XI-3 to C03/CH03 (or CHM1-11) and ZX-3 to C04/CH03 (or CHM1-12) from Unassigned I/O References, confirm replacement, and enable both channels.', goto: 'explorer' },
        { id: '7009-9a-4', text: 'Steps 9–10. Download Cards 3 & 4 (or CIOC/Controller) and Download MTR-203.', goto: 'explorer' },
        { id: '7009-9a-5', text: 'Step 11. View MTR-203 On-Line in Control Studio, write SP_D = START, and verify PV_D confirms RUNNING.', goto: 'studio' }
      ]
    },
    {
      id: '7009-ch9-fic20x',
      title: 'Workshop – Creating FIC-20X (pp 348 to 355)',
      objective:
        'Create CASCADE_MAS_1 from CASCADE_MASTER in PLANT_AREA_B, rename slave Module Block CASCADE_SLAVE1 to FIC-20X, configure PID1 and Embedded Composite FLOWSIM (CALC1 + FILTER), and download FIC-20X.',
      note: 'Drag Analog Control > CASCADE_MASTER to PLANT_AREA_B, expand CASCADE_MAS_1, rename CASCADE_SLAVE1 to FIC-20X, and open FIC-20X in Control Studio. Set PID1 PV_SCALE = 0–100 GPM, GAIN = 0.5, RESET = 3, RATE = 0, CONTROL_OPTS = Reverse Acting, IO_OPTS = Increase to Open. Drag Special Items > Custom Block -> Embedded Composite FLOWSIM, Drill Down, add Analog Control > CALC/LOGIC (Extensible Parameters IN=1, OUT=1; IF \'//MTR-203/DC1/PV_D.CV\' = \'mtr2-pv:RUNNING\' THEN \'OUT1.CV\' := \'IN1.CV\'; ELSE \'OUT1.CV\' := 0; ENDIF;) and FILTER (TIMECONST = 2), rename PARAM1 -> VO and PARAM2 -> PV, wire VO -> CALC1 -> FILTER -> PV, Back Out, wire PID1.OUT -> FLOWSIM.VO and FLOWSIM.PV -> PID1.IN, set Primary control = Tank201, Assign to CTLR, Save, and Download.',
      steps: [
        { id: '7009-9b-1', text: 'Steps 1–3. Drag CASCADE_MASTER to PLANT_AREA_B, expand CASCADE_MAS_1, rename CASCADE_SLAVE1 to FIC-20X, and open FIC-20X in Control Studio.', goto: 'explorer' },
        { id: '7009-9b-2', text: 'Step 4. Configure FIC-20X PID1: PV_SCALE 0–100 GPM, GAIN = 0.5, RESET = 3, RATE = 0, Reverse Acting, and Increase to Open.', goto: 'studio' },
        { id: '7009-9b-3', text: 'Step 5. Drag Custom Block from Special Items to add Embedded Composite block FLOWSIM.', goto: 'studio' },
        { id: '7009-9b-4', text: 'Step 6. Drill Down into FLOWSIM, add CALC/LOGIC (CALC1), set Extensible Parameters IN = 1 and OUT = 1, and enter the MTR-203 RUNNING expression.', goto: 'studio' },
        { id: '7009-9b-5', text: 'Steps 7–11. Add FILTER (TIMECONST = 2), rename PARAM1 -> VO and PARAM2 -> PV, wire VO -> CALC1 -> FILTER -> PV, and Back Out.', goto: 'studio' },
        { id: '7009-9b-6', text: 'Steps 12–16. Wire PID1 <-> FLOWSIM, set Primary Control = Tank201, Assign FIC-20X to CTLR, Save, and Download FIC-20X.', goto: 'studio' }
      ]
    },
    {
      id: '7009-ch9-tank201',
      title: 'Workshop – Creating Tank201 (pp 369 to 371)',
      objective:
        'Create picture Tank201 from the main template, place High-Performance dynamos HP_MA1_VLV_ (FIC-20X) and HP_MD1_PMP_ (MTR-203), configure Previous/Next navigation, and verify operation in Run.',
      note: 'In DeltaV Operate (Configure) choose File > New Picture -> Name = Tank201, Template = main. Expand Dynamo Sets > frsModules_HighPerf and drag HP_MA1_VLV_ (MODULE = FIC-20X) and HP_MD1_PMP_ (MODULE = MTR-203) onto Tank201. Double-click Previous/Next buttons to set Previous = Tank101 and Next = Ovw_ref, Save Tank201, switch to Run, start MTR-203, set FIC-20X to AUTO, and adjust FIC-20X SP to verify flow response.',
      steps: [
        { id: '7009-9c-1', text: 'Steps 1–2. Create a new picture named Tank201 using the main template in DeltaV Operate (Configure).', goto: 'builder' },
        { id: '7009-9c-2', text: 'Steps 3–4. Add High-Performance dynamos HP_MA1_VLV_ (FIC-20X) and HP_MD1_PMP_ (MTR-203) from frsModules_HighPerf.', goto: 'builder' },
        { id: '7009-9c-3', text: 'Steps 5–6. Configure Previous = Tank101 and Next = Ovw_ref on Tank201 and Save the picture.', goto: 'builder' },
        { id: '7009-9c-4', text: 'Steps 7–8. Switch to Run, start MTR-203, place FIC-20X in AUTO, change FIC-20X SP, and verify flow control.', goto: 'builder' }
      ]
    },
    {
      id: '7009-ch9-lev2sim',
      title: 'Workshop – Creating LEV2-SIM (pp 372 to 376)',
      objective:
        'Build Tank 201 level simulation module LEV2-SIM using an INTEGRATOR block, External Reference inputs TANK_INLET (FIC-102) and TANK_OUTLET (FIC-20X), and output parameter 201_LEV.',
      note: 'Create new module LEV2-SIM in PLANT_AREA_B (via Control Studio File > New or Explorer), drag Math > Integrator onto the diagram, double-click Filtered by: and click Select All. Configure ENABLE_IN_2 = 1 (True), INTEG_TYPE = 0 to ? - demand reset, REV_FLOW2 = 1 (negative integration), TIME_UNIT1 = Minutes, TIME_UNIT2 = Minutes. Add Special Items > Input Parameters TANK_INLET (External Reference FIC-102/PID1/PV) and TANK_OUTLET (External Reference FIC-20X/PID1/PV), Output Parameter 201_LEV (Floating Point), wire TANK_INLET -> IN_1, TANK_OUTLET -> IN_2, OUT -> 201_LEV, Assign to CTLR, Save, Download, and test OP_CMD_INT = 1 online.',
      steps: [
        { id: '7009-9d-1', text: 'Steps 1–3. Create LEV2-SIM in PLANT_AREA_B, add Math > Integrator (INTEGRATOR), and select All parameter filters.', goto: 'studio' },
        { id: '7009-9d-2', text: 'Step 4. Set ENABLE_IN_2 = 1 (True), INTEG_TYPE = 0 to ? - demand reset, REV_FLOW2 = 1 (negative integration), and TIME_UNIT1 / TIME_UNIT2 = Minutes.', goto: 'studio' },
        { id: '7009-9d-3', text: 'Steps 5–7. Add External Reference inputs TANK_INLET (FIC-102/PID1/PV) & TANK_OUTLET (FIC-20X/PID1/PV), Output Parameter 201_LEV, and wire them to INTEGRATOR.', goto: 'studio' },
        { id: '7009-9d-4', text: 'Steps 8–9. Assign LEV2-SIM to CTLR, Save, Download, verify integration On-Line, and test OP_CMD_INT = 1 reset.', goto: 'studio' }
      ]
    },
    {
      id: '7009-ch9-lic20x',
      title: 'Workshop – Creating LIC-20X (pp 377 to 380)',
      objective:
        'Rename CASCADE_MAS_1 to LIC-20X, configure master level PID parameters, scaling, alarms, and External Reference input 201_LEV, and download LIC-20X and FIC-20X.',
      note: 'In DeltaV Explorer rename CASCADE_MAS_1 to LIC-20X and open in Control Studio. Configure PID1: PV_SCALE = 0–1000 gal, OUT_SCALE = 0–100 GPM, GAIN = 8, RESET = 30, RATE = 0, CONTROL_OPTS = Direct Acting, IO_OPTS = Increase to Open, SP_HI_LIM = 1000, SP_LO_LIM = 0, HI_ALM = 950 (Enabled), LO_ALM = 100 (Enabled). Add Special Items > Input Parameter 201_LEV (External Reference LEV2-SIM/201_LEV) wired to PID1.IN, set Primary control = Tank201, Assign to CTLR, Save & Download LIC-20X, and Download FIC-20X.',
      steps: [
        { id: '7009-9e-1', text: 'Step 1. Rename CASCADE_MAS_1 to LIC-20X in PLANT_AREA_B and open LIC-20X in Control Studio.', goto: 'explorer' },
        { id: '7009-9e-2', text: 'Step 2. Configure LIC-20X PID1 (0–1000 gal, OUT_SCALE 0–100 GPM, Gain=8, Reset=30, Rate=0, Direct Acting, Increase to Open, SP limits 0–1000, HI_ALM=950, LO_ALM=100).', goto: 'studio' },
        { id: '7009-9e-3', text: 'Steps 3–4. Add External Reference Input Parameter 201_LEV (LEV2-SIM/201_LEV), wire it to PID1.IN, and set Primary Control = Tank201.', goto: 'studio' },
        { id: '7009-9e-4', text: 'Steps 5–7. Assign LIC-20X to CTLR, Save & Download LIC-20X, and re-download slave module FIC-20X.', goto: 'studio' }
      ]
    },
    {
      id: '7009-ch9-lic20x-disp',
      title: 'Workshop – Add LIC-20X to Tank201 Display (pp 381 to 383)',
      objective:
        'Add High-Performance level dynamo HP_MA3_CV_ML_ (LIC-20X) and tank/piping graphics to Tank201, verify cascade AUTO/CAS control, test IMAN tracking when FIC-20X leaves CAS, and verify HI/LO alarms.',
      note: 'Open Tank201 in Configure, drag frsModules_HighPerf > HP_MA3_CV_ML_ (MODULE = LIC-20X) plus tank/line graphics, Save Tank201, choose Window > Close All, and switch to Run. Open Tank201, start inlet flow (FIC-102) and MTR-203, set FIC-20X to CAS and LIC-20X to AUTO, adjust LIC-20X SP, then switch FIC-20X to AUTO to verify LIC-20X enters IMAN and tracks FIC-20X SP, return FIC-20X to CAS, and verify LIC-20X HIGH (950) and LOW (100) alarms.',
      steps: [
        { id: '7009-9f-1', text: 'Steps 1–4. Add HP_MA3_CV_ML_ (MODULE = LIC-20X) and tank/piping graphics to Tank201, Save Tank201, and Close All pictures.', goto: 'builder' },
        { id: '7009-9f-2', text: 'Steps 5–6. Switch to Run, place FIC-20X in CAS and LIC-20X in AUTO, adjust LIC-20X SP, and verify cascade level control.', goto: 'builder' },
        { id: '7009-9f-3', text: 'Step 7. Place FIC-20X in AUTO and verify LIC-20X enters IMAN with OUT tracking FIC-20X SP, then return FIC-20X to CAS.', goto: 'builder' },
        { id: '7009-9f-4', text: 'Step 8. Trip and acknowledge LIC-20X HIGH (> 950 gal) and LOW (<= 100 gal) alarms in Run.', goto: 'builder' }
      ]
    },
    {
      id: '7009-ch9-historian',
      title: 'Workshop – Continuous Historian (pp 384 to 395)',
      objective:
        'Add PID1/OUT.CV to LIC-20X History Collection, enable and download Continuous Historian on PROPLUS for PLANT_AREA_B, and build a Process History View chart with Show Statistics enabled.',
      note: 'In DeltaV Explorer right-click LIC-20X > History Collection…, click Add…, add PID1/OUT.CV (Enabled), then Save and Download LIC-20X. Expand Physical Network > Control Network > PROPLUS, open Continuous Historian > Properties and check Enabled, drag PLANT_AREA_B onto Continuous Historian, and choose Download > Continuous Historian. Adjust LIC-20X SP in AUTO, open Process History View, select File > New > Chart…, add PV.CV, SP.CV, and OUT.CV for both LIC-20X and FIC-20X, double-click LIC-20X/PID1/PV.CV to check Show Statistics (Min, Max, Time Average), and click OK.',
      steps: [
        { id: '7009-9g-1', text: 'Steps 1–4. Open LIC-20X History Collection, add PID1/OUT.CV (Enabled) alongside PV.CV and SP.CV, and Save & Download LIC-20X.', goto: 'explorer' },
        { id: '7009-9g-2', text: 'Steps 5–9. Enable Continuous Historian under PROPLUS, assign PLANT_AREA_B to Continuous Historian, and Download Continuous Historian.', goto: 'explorer' },
        { id: '7009-9g-3', text: 'Steps 10–12. Adjust LIC-20X SP in AUTO to collect samples, launch Process History View, and open File > New > Chart.', goto: 'trend' },
        { id: '7009-9g-4', text: 'Steps 13–16. Add PV.CV, SP.CV, and OUT.CV of LIC-20X & FIC-20X, enable Show Statistics (Min, Max, Time Average) on LIC-20X/PID1/PV.CV, and view the chart.', goto: 'trend' }
      ]
    },
    {
      id: '7009-ch9-opt-trend',
      title: 'Optional Workshop 1 – Add Embedded Trend (p 399)',
      objective:
        'Place an Embedded Trend on Tank201 monitoring LIC-20X parameters using the Embedded Trend button on DeltaV_ToolBox.',
      note: 'Open Tank201 in DeltaV Operate (Configure), click Embedded Trend on DeltaV_ToolBox, click on Tank201 to place it, configure LIC-20X trend pens, and Save Tank201.',
      steps: [
        { id: '7009-9h-1', text: 'Add an Embedded Trend monitoring LIC-20X to Tank201 and Save Tank201.', goto: 'builder' }
      ]
    },
    {
      id: '7009-ch9-opt-theme',
      title: 'Optional Workshop 2 – Change Color Theme (p 400)',
      objective:
        'Duplicate a global color theme into Globals > User, rename the tables to Theme_Colors, BorderEdgeColor, and Named_Colors, and update Tank201 background color.',
      note: 'In DeltaV Operate (Configure), click Duplicate Color Table on DeltaV_ToolBox, pick a theme (e.g. DarkBlue, LightBlue, Tan, or DarkGray), click OK, expand System Tree > Globals > User, right-click each duplicated table > Rename… to strip the theme suffix (Theme_Colors, BorderEdgeColor, Named_Colors), update Tank201 background color via Edit > Picture…, and Save Tank201.',
      steps: [
        { id: '7009-9i-1', text: 'Duplicate a theme’s color tables into Globals > User, rename them to Theme_Colors, BorderEdgeColor, and Named_Colors, update Tank201 background color, and Save Tank201.', goto: 'builder' }
      ]
    },
    {
      id: '7009-ch9-opt-scale',
      title: 'Optional Workshop 3 – Modify FIC-20X Scaling (p 401)',
      objective:
        'Increase FIC-20X PV_SCALE high limit above 100 GPM so outlet capacity exceeds inlet capacity, update LIC-20X OUT_SCALE to match, and Save & Download both modules.',
      note: 'In Control Studio change FIC-20X PID1 PV_SCALE to 0–150 GPM (any max > 100 GPM), Save & Download FIC-20X, then change LIC-20X PID1 OUT_SCALE to match (0–150 GPM) and Save & Download LIC-20X.',
      steps: [
        { id: '7009-9j-1', text: 'Increase FIC-20X PV_SCALE max > 100 GPM (e.g. 0–150 GPM), match LIC-20X OUT_SCALE, and Save & Download both modules.', goto: 'studio' }
      ]
    },
    {
      id: '7009-ch9-opt-nav',
      title: 'Optional Workshop 4 – Modify Navigation (p 402)',
      objective:
        'Update Tank101 and Ovw_ref navigation (Previous/Next links or Replace Picture pushbuttons) to link to Tank201 and Save both pictures.',
      note: 'Open Tank101 and Ovw_ref in DeltaV Operate (Configure), add a Pushbutton targeting Tank201.grf or set Previous/Next Picture to Tank201, and Save both Tank101 and Ovw_ref.',
      steps: [
        { id: '7009-9k-1', text: 'Update Tank101 and Ovw_ref navigation to link to Tank201 and Save both pictures.', goto: 'builder' }
      ]
    },
    {
      id: '7009-ch9-opt-reset',
      title: 'Optional Workshop 5 – Reset Integrator (p 403)',
      objective:
        'Add a numeric data-entry datalink for LEV2-SIM/INTEGRATOR/OP_CMD_INT on Tank201 and write 1 in Run to reset Tank 201 simulated level to zero.',
      note: 'Open Tank201 in Configure, stamp datalink DVSYS.LEV2-SIM/INTEGRATOR/OP_CMD_INT.F_CV, apply Data Entry Expert (Numeric Entry), Save Tank201, switch to Run, and write 1 to reset LEV2-SIM level to 0.',
      steps: [
        { id: '7009-9l-1', text: 'Add a numeric-entry datalink for LEV2-SIM/INTEGRATOR/OP_CMD_INT on Tank201, Save Tank201, and write 1 in Run to reset 201_LEV.', goto: 'builder' }
      ]
    }
  ]
}
