import type { WModule } from './workshops'

// Course 7009 — DeltaV Implementation I using DeltaV Operate (v15.LTS, Rev 1)
// Module 7: DeltaV Regulatory Control (PDF pages 259–294)

export const COURSE_7009_CHAPTER7: WModule = {
  module: '7009 · Ch 7 DeltaV Regulatory Control',
  workshops: [
    {
      id: '7009-ch7-reading',
      title: 'DeltaV Regulatory Control (reading), pp 259 to 269, 280 to 287 and 294',
      objective:
        'Determine DST license requirements and substitution rules; define Function Block Modes, numeric Fieldbus mode values, and Mode Fields (Target, Actual, Normal, Permitted); define a Regulatory Control module using PID_LOOP; and understand Uploading Parameter Changes.',
      note: 'Review pages 259–269 and 280–287 before starting the workshops. Tick each item after reading it and inspecting Setup > Licenses > I/O License Demand..., Library > ModuleTemplates > Analog Control > PID_LOOP, and right-click FIC-102 > Upload.',
      steps: [
        {
          id: '7009-7r-1',
          text: 'DST Licensing & Substitution (pp 262–263): DST licensing counts distinct referenced Analog Outputs (AO), Analog Inputs (AI), Discrete Outputs (DO), and Discrete Inputs (DI). More functional DST licenses can substitute for less functional ones (e.g., an AO license can cover an AI DST). View demand in DeltaV Explorer via System Configuration > Setup > Licenses > right-click > I/O License Demand…',
          goto: 'explorer'
        },
        {
          id: '7009-7r-2',
          text: 'DeltaV Licenses & System ID Key (pp 264–266): license files (.lia) must match the System ID Key number (USB / dongle, or Soft key licensing introduced in DeltaV v15.LTS) and are assigned to nodes via drag and drop.',
          goto: 'explorer'
        },
        {
          id: '7009-7r-3',
          text: 'Function Block Modes & Numeric Values (pp 267–268): AUTO (16.0 Target / 16.0 Actual), CAS (48.0 Target / 32.0 Actual), MAN (8.0 / 8.0), RCAS (80.0 / 64.0), ROUT (144.0 / 128.0), IMAN (2.0 Actual — back-calculation anti-windup), LO (4.0 Actual — local override tracking), OOS (1.0 / 1.0). Always use numeric values when writing modes to Fieldbus devices.',
          goto: 'studio'
        },
        {
          id: '7009-7r-4',
          text: 'Mode Fields (p 269): Target (mode requested by operator from Permitted list), Actual (current executing mode), Normal (expected normal operating mode — metadata read by ISAN, not used by algorithm), and Permitted (list of allowed operator mode requests).',
          goto: 'studio'
        },
        {
          id: '7009-7r-5',
          text: 'Uploading Parameter Changes & Read Online Value (pp 280–284): right-click a downloaded module (in PLANT_AREA_A or CTLR > Assigned Modules) and select Upload to write online tuning/parameter changes back to the configuration database. Click Read Online Value to refresh live controller values before uploading.',
          goto: 'explorer'
        },
        {
          id: '7009-7r-6',
          text: 'Downloading with an Upload & Parameter Security (pp 285–287): downloading a module after external online changes prompts with Upload (no parameters selected by default; clicking OK performs housekeeping without overwriting database values). Parameter Security defines which parameters are eligible for upload.',
          goto: 'explorer'
        }
      ]
    },
    {
      id: '7009-ch7-fic102',
      title: 'Workshop – Creating FIC-102 (pp 270 to 279)',
      objective:
        'Record DST usage before and after configuring FIC-102, configure regulatory flow loop FIC-102 from PID_LOOP, add alarm datalink, animated Valve14 dynamo with Faceplate Expert, and connecting Lines to Tank101, and verify loop control, detail tuning, and real-time trend in Run.',
      note: 'In DeltaV Explorer expand System Configuration > Setup, right-click Licenses > I/O License Demand… (record DI, DO, AI, AO), then drag Library > ModuleTemplates > Analog Control > PID_LOOP onto PLANT_AREA_A, rename FIC-102, and open in Control Studio. Configure IO_IN = FT-2 (or FT-2C), IO_OUT = FY-2 (or FY-2C), GAIN = 0.5, RESET = 3, PV_SCALE = 0 - 100 GPM, IO_OPTS = Increase to Open, CONTROL_OPTS = Reverse Acting, HI_ALM enabled = 90, LO_ALM enabled = 10, Assign To Node (CTLR), Properties > Displays Primary control = Tank101, Save, and Download. Check Setup > Licenses > I/O License Demand… again (AI +1, AO +1). In DeltaV Operate (Configure) open Tank101, add FIC-102/ALARMS[1].A_LAALM + Visibility Expert (> 0), drag Valve14 from Valves2, right-click Valve14 > Animations > Color (DVSYS.FIC-102/PID1/OUT.F_CV >= 1: 0 = Blank1, 1 = UDF112), apply Faceplate Expert (DVSYS.FIC-102), connect equipment with the Line tool (╱), and Save. Switch to Run, open FIC-102 faceplate, set AUTO and SP (e.g. 50 GPM), open Detail to adjust tuning, and open Real-Time Trend.',
      steps: [
        { id: '7009-7a-1', text: 'Step 1. Launch the DeltaV Explorer.', goto: 'explorer' },
        { id: '7009-7a-2', text: 'Step 2. Right-click on Licenses under Setup and then select I/O License Demand… (prior to configuring FIC-102).', goto: 'explorer' },
        { id: '7009-7a-3', text: 'Step 3. Record the number of DSTs configured prior to FIC-102 (DI, DO, AI, AO).', goto: 'explorer' },
        { id: '7009-7a-4', text: 'Step 4. From DeltaV Explorer, drag and drop the Analog Control – PID_LOOP template in the Library to PLANT_AREA_A.', goto: 'explorer' },
        { id: '7009-7a-5', text: 'Step 5. Rename the module FIC-102.', goto: 'explorer' },
        { id: '7009-7a-6', text: 'Step 6. Launch Control Studio on FIC-102.', goto: 'studio' },
        { id: '7009-7a-6a', text: 'Step 6a. Modify PID1 I/O: IO_IN = FT-2 (C01CH02 or CHM1-03) and IO_OUT = FY-2 (C02CH02 or CHM1-04).', goto: 'studio' },
        { id: '7009-7a-6b', text: 'Step 6b. Modify PID1 tuning: GAIN = 0.5 and RESET = 3 seconds/repeat.', goto: 'studio' },
        { id: '7009-7a-6c', text: 'Step 6c. Modify PID1 PV_SCALE to 0 - 100 GPM.', goto: 'studio' },
        { id: '7009-7a-6d', text: 'Step 6d. Modify PID1 options: IO_OPTS = Increase to Open and CONTROL_OPTS = Reverse Acting.', goto: 'studio' },
        { id: '7009-7a-7', text: 'Step 7. Enable HI_ALM and modify the limit to 90.', goto: 'studio' },
        { id: '7009-7a-8', text: 'Step 8. Enable LO_ALM and modify the limit to 10.', goto: 'studio' },
        { id: '7009-7a-9', text: 'Step 9. Click Assign To Node to assign FIC-102 to the controller.', goto: 'studio' },
        { id: '7009-7a-10', text: 'Step 10. Click Properties > Displays to set Primary control display to Tank101.', goto: 'studio' },
        { id: '7009-7a-11', text: 'Step 11. Click Save and Download to download FIC-102 to the controller.', goto: 'studio' },
        { id: '7009-7a-12', text: 'Step 12. Return to DeltaV Explorer after downloading FIC-102.', goto: 'explorer' },
        { id: '7009-7a-13', text: 'Step 13. Right-click on Licenses under Setup and select I/O License Demand…', goto: 'explorer' },
        { id: '7009-7a-14', text: 'Step 14. Record the number of DSTs configured after FIC-102 (AI and AO each increased by 1; DI and DO unchanged).', goto: 'explorer' },
        { id: '7009-7a-15', text: 'Step 15. Launch DeltaV Operate (Configure) and open Tank101.', goto: 'builder' },
        { id: '7009-7a-16', text: 'Step 16. Add alarm datalink FIC-102/ALARMS[1].A_LAALM with Visibility Expert (visible when an alarm is active).', goto: 'builder' },
        { id: '7009-7a-17', text: 'Step 17. Add dynamo Valve14 from Dynamo set Valves2.', goto: 'builder' },
        { id: '7009-7a-18', text: 'Steps 18–20. Right-click Valve14 > Animations > Color tab: animate FIC-102 is OPEN (DVSYS.FIC-102/PID1/OUT.F_CV >= 1) with 1 = Shades of Silver Theme – UDF112 and 0 = Shades of Silver Theme – Blank1.', goto: 'builder' },
        { id: '7009-7a-21', text: 'Steps 21–22. With Valve14 selected, click Faceplate Expert in DeltaV_ToolBox, set MODULE to DVSYS.FIC-102, and click OK.', goto: 'builder' },
        { id: '7009-7a-23', text: 'Step 23. Connect the tank, pump, and valves together using Lines.', goto: 'builder' },
        { id: '7009-7a-24', text: 'Step 24. Save the Tank101 display.', goto: 'builder' },
        { id: '7009-7a-25', text: 'Step 25. Switch DeltaV Operate to Run.', goto: 'builder' },
        { id: '7009-7a-26', text: 'Step 26. Verify FIC-102 functionality by setting MODE to AUTO and manipulating SP so PV tracks SP.', goto: 'builder' },
        { id: '7009-7a-27', text: 'Step 27. Open the Detail picture for FIC-102 and adjust the tuning parameters.', goto: 'builder' },
        { id: '7009-7a-27n', text: 'Note. Open the real-time trend from FIC-102’s faceplate.', goto: 'builder' }
      ]
    },
    {
      id: '7009-ch7-opt-tune',
      title: 'Optional Workshop 1 – Tune FIC-102 (pp 288 to 289)',
      objective:
        'Apply a 2.6 second input filter on FIC-102’s AI channel/CHARM, tune FIC-102 with DeltaV Tune from its Detail picture, and upload the new tuning parameters to the database.',
      note: '1. In DeltaV Explorer expand CTLR > I/O > C01, double-click CH02 (FT-2), set FILTER (sec) to 2.6, click OK, and right-click C01 > Download > Card (or Control Network > Download > Control Network). 2. In DeltaV Operate (Run) open FIC-102 faceplate, set MAN mode, click Detail > Tune Process, click Test Process, apply a manual output step (e.g. 60%) and wait >= 10 s, click Review Test, then Update Tuning (and return FIC-102 to AUTO). 3. In DeltaV Explorer right-click FIC-102 > Upload, tick PID1/GAIN and PID1/RESET (and RATE if changed), click OK, then Close.',
      steps: [
        { id: '7009-7b-1', text: 'Hint 1. Apply a 2.6 second FILTER on FIC-102’s input (FT-2 / FT-2C) and download.', goto: 'explorer' },
        { id: '7009-7b-2', text: 'Hints 2–3. Launch DeltaV Tune from FIC-102’s detail picture, Test the process, and Update with new tuning parameters.', goto: 'builder' },
        { id: '7009-7b-3', text: 'Upload. Right-click FIC-102 in DeltaV Explorer > Upload and write the new tuning parameters to the configuration database.', goto: 'explorer' }
      ]
    },
    {
      id: '7009-ch7-opt-colors',
      title: 'Optional Workshop 2 – Global Color Tables (pp 290 to 291)',
      objective:
        'Create a Global User Threshold Table named flow_color, link piping/lines, pump, and valve animations to flow_color, and verify changing flow_color updates all linked objects.',
      note: '1. In DeltaV Operate (Configure) expand THISNODE > Globals in the System Tree, right-click User > New Threshold Table…, name it flow_color, choose No Flow and Product Flow colors, and click OK. 2. Right-click your Line(s), PumpAnimC1, and Valve14 > Animations, select Shared Threshold Table flow_color (for Valve14 choose Data Conversion = Shared Threshold Table), and Save Tank101. 3. Double-click Globals > User > flow_color, pick a new Product Flow color, and click OK.',
      steps: [
        { id: '7009-7c-1', text: 'Hint 1. Create Global User Threshold Table flow_color under Globals > User in the System Tree.', goto: 'builder' },
        { id: '7009-7c-2', text: 'Hint 2. Modify piping/lines, pump, and valve animations on Tank101 to use flow_color and save Tank101.', goto: 'builder' },
        { id: '7009-7c-3', text: 'Hint 3. Select a new Product Flow color in flow_color and verify all linked objects update.', goto: 'builder' }
      ]
    },
    {
      id: '7009-ch7-opt-mode',
      title: 'Optional Workshop 3 – Mode not Normal (pp 292 to 293)',
      objective:
        'Add datalink FIC-102/PID1/MODE.A_ACTUAL to Tank101 and animate it with ISAN so it flashes red whenever FIC-102’s actual mode is not AUTO and is invisible when AUTO.',
      note: '1. In DeltaV Operate (Configure) open Tank101, click Datalink Stamper, enter DVSYS.FIC-102/PID1/MODE.A_ACTUAL, and stamp it above Valve14. 2. Right-click the MODE.A_ACTUAL datalink > Animations (or Visibility Expert), keep/enter DVSYS.FIC-102/PID1/MODE.F_ISAN = 0, click OK, and Save Tank101. Switch to Run and toggle FIC-102 between MAN (flashes red MAN) and AUTO (invisible).',
      steps: [
        { id: '7009-7d-1', text: 'Hint 1. Add the datalink FIC-102/PID1/MODE.A_ACTUAL to Tank101.', goto: 'builder' },
        { id: '7009-7d-2', text: 'Hint 2. Animate FIC-102/PID1/MODE.A_ACTUAL using the ISAN (Is Actual Normal) field so it flashes red when not AUTO and is invisible when AUTO, and save Tank101.', goto: 'builder' }
      ]
    }
  ]
}
