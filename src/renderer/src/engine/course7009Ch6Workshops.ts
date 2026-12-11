import type { WModule } from './workshops'

// Course 7009 (DeltaV Implementation I using DeltaV Operate, v15.LTS Rev 1), Module 6: DeltaV Motor Control, PDF pages 238..258.

export const COURSE_7009_CHAPTER6: WModule = {
  module: '7009 · Ch 6 DeltaV Motor Control',
  workshops: [
    {
      id: '7009-ch6-reading',
      title: 'DeltaV Motor Control (reading), pp 238 to 247 and 258',
      objective: 'Identify the two-state motor control module templates; define STATE_MASKS, Named Sets, DEVICE_OPTS, and Condition (CND) / BFI / OR interlocking logic (Module 6 objectives, p 239).',
      note: 'Reference material from Course 7009 Module 6. Tick each item after reviewing the concepts and inspecting the matching screens in DeltaV Explorer and Control Studio.',
      steps: [
        {
          id: '7009-6r-1',
          text: 'Motor Control Module Templates (pp 240–241): access pre-configured two-state motor templates in DeltaV Explorer under Library → ModuleTemplates → Motors-2State (including MTR-11, MTR-11_HOA, MTR-11_ILOCK, MTR-21, MTR-21_ILOCK).',
          goto: 'explorer'
        },
        {
          id: '7009-6r-2',
          text: 'Device Control Function Block — DC (p 242): DC1 is the core motor/valve state machine. Its Common Configuration parameters include CFM_ACT1_TIME (5 s), CFM_ACT2_TIME (10 s), CFM_PASS_TIME (5 s), DEVICE_OPTS, STATE_MASKS, FV_D, MODE (Auto/), PV_D, SP_D, IO_IN_1..2, and IO_OUT_1..2.',
          goto: 'studio'
        },
        {
          id: '7009-6r-3',
          text: 'STATE_MASKS Properties (p 243): defines which DO bits DC1 writes and which DI bits confirm each state. Empty box = 0 on I/O channel; Check mark = 1 on I/O channel; Filled square = value not used; Grayed out = not available. Passive = 0 in named set; Active 1 = 1 in named set.',
          goto: 'studio'
        },
        {
          id: '7009-6r-4',
          text: 'Named Sets (pp 244–245): collections of state strings mapped to integer values 0–255 (e.g. Setup → Named Sets → mtr2-sp: STOP = 0, START = 1, not used 1 = 2, not used 2 = 255). Double-clicking SP_D on DC1 allows browsing Named Sets for custom setpoint labels.',
          goto: 'explorer'
        },
        {
          id: '7009-6r-5',
          text: 'DC Block — Device Options (p 246): DEVICE_OPTS tailors DC1 behavior to process safety requirements: Passive on Active Timeout (DC/OUT_D goes passive if confirmation is not met within confirm time), Passive when confirmed, Trip, Reset required, Permissive, SP Track, and Interlock.',
          goto: 'studio'
        },
        {
          id: '7009-6r-6',
          text: 'DC Block — Interlocking (p 247): Condition (CND) blocks evaluate Boolean expressions (OUT_D = 1 when True, optionally delayed by TIME_DURATION). The Boolean Fan Input (BFI) block traps the first-out trip cause for operator indication, and the OR block indicates bypassed conditions.',
          goto: 'studio'
        }
      ]
    },
    {
      id: '7009-ch6-mtr102',
      title: 'Workshop – Creating MTR-102 (pp 248 to 255)',
      objective: 'Create discharge pump module MTR-102 from MTR-11_ILOCK, configure XI-2/ZX-2 I/O, DEVICE_OPTS, and CND1/CND2 interlocks, add MTR-102 alarm datalink and animated PumpAnimC1 dynamo with Faceplate Expert to Tank101, and verify normal operation and interlock trips in Run.',
      note: 'In DeltaV Explorer drag Library > ModuleTemplates > Motors-2State > MTR-11_ILOCK onto PLANT_AREA_A, rename it MTR-102, and open it in Control Studio. Select DC1: set IO_IN_1 = XI-2 (or XI-2C), IO_OUT_1 = ZX-2 (or ZX-2C), and double-click DEVICE_OPTS to check Reset required (so Passive on Active Timeout, Reset required, Permissive, SP Track, and Interlock are checked). Select CND1: DESC = "XV-101 is closed", Expression = \'//XV-101/DI1/PV_D.CV\'=0. Select CND2: DESC = "Tank101 level is <50", TIME_DURATION = 4, Expression = \'//LI-101/AI1/PV.CV\'<50. Assign To Node (CTLR), open Properties > Displays (Primary control = Tank101, Detail = ILOCK2_DETAIL), Save, and Download. In DeltaV Operate (Configure) open Tank101, stamp MTR-102/ALARMS[1].A_LAALM + Visibility Expert (MTR-102/ALARMS[1].F_LAALM > 0), drag PumpAnimC1 from Dynamo Sets > PumpsAnim, configure Color By (MTR-102/DC1/PV_D.F_CV, Current Value, Exact Match: 0 = Shades of Silver Theme – Blank1, 1 = Shades of Silver Theme – UDF112), click Faceplate Expert (🎛) on DeltaV_ToolBox -> MODULE = DVSYS.MTR-102 -> OK, and Save Tank101. Switch to Run, open XV-101, fill Tank101 to 500 gal, command MTR-102 START/STOP from its faceplate, then test tripping MTR-102 by closing XV-101 and (after reopening XV-101, resetting, and restarting MTR-102) lowering Tank101 level to 10 gal for > 4 s.',
      steps: [
        { id: '7009-6a-1', text: 'Step 1. From DeltaV Explorer, drag and drop the MTR-11_ILOCK template from Library (ModuleTemplates → Motors-2State) to PLANT_AREA_A.', goto: 'explorer' },
        { id: '7009-6a-2', text: 'Step 2. Rename the module MTR-102.', goto: 'explorer' },
        { id: '7009-6a-3', text: 'Step 3. Launch Control Studio on MTR-102.', goto: 'explorer' },
        { id: '7009-6a-3a', text: 'Step 3a. Modify DC1 I/O: IO_IN_1 = XI-2 (C03CH02 or CHM1-09) and IO_OUT_1 = ZX-2 (C04CH02 or CHM1-10).', goto: 'studio' },
        { id: '7009-6a-3b', text: 'Step 3b. Modify DC1 DEVICE_OPTS: check Passive on Active Timeout, Reset required, Permissive, SP Track, and Interlock (leave Passive when confirmed and Trip unchecked).', goto: 'studio' },
        { id: '7009-6a-4a', text: 'Step 4a. Configure CND1: DESC = "XV-101 is closed", Expression = \'//XV-101/DI1/PV_D.CV\'=0.', goto: 'studio' },
        { id: '7009-6a-4b', text: 'Step 4b. Configure CND2: DESC = "Tank101 level is <50", Time Duration = 4 Secs, Expression = \'//LI-101/AI1/PV.CV\'<50.', goto: 'studio' },
        { id: '7009-6a-5', text: 'Step 5. Assign the module to the controller (Assign To Node).', goto: 'studio' },
        { id: '7009-6a-6', text: 'Step 6. Open Properties (Displays tab): set Primary control to Tank101 and modify Detail to match the 2 configured Condition blocks (e.g. ILOCK2_DETAIL).', goto: 'studio' },
        { id: '7009-6a-7', text: 'Step 7. Click Save to save and Download to download MTR-102 to the controller.', goto: 'studio' },
        { id: '7009-6a-8', text: 'Step 8. Launch DeltaV Operate (Configure) and open the Tank101 display.', goto: 'builder' },
        { id: '7009-6a-9', text: 'Step 9. Add the alarm datalink MTR-102/ALARMS[1].A_LAALM with Visibility animation (visible only when an alarm is active, > 0).', goto: 'builder' },
        { id: '7009-6a-10', text: 'Step 10. Add the dynamo PumpAnimC1 from Dynamo set PumpsAnim.', goto: 'builder' },
        { id: '7009-6a-11', text: 'Step 11. Animate the pump\'s color by checking Animate Pump Color or clicking Color... on the Pump Dynamo dialog box to open Color By.', goto: 'builder' },
        { id: '7009-6a-12', text: 'Step 12. In Color By enter Data Source = MTR-102/DC1/PV_D.F_CV, Color By = Current Value, Color Threshold = Exact Match, Value 0 = Shades of Silver Theme – Blank1, Value 1 = Shades of Silver Theme – UDF112.', goto: 'builder' },
        { id: '7009-6a-13', text: 'Steps 13–14. With the Pump dynamo selected, click Faceplate Expert on DeltaV_ToolBox, set MODULE to DVSYS.MTR-102, and click OK.', goto: 'builder' },
        { id: '7009-6a-15', text: 'Step 15. Save the Tank101 display.', goto: 'builder' },
        { id: '7009-6a-16', text: 'Step 16. Run the DeltaV Operate application.', goto: 'builder' },
        { id: '7009-6a-17', text: 'Step 17. Energize (open) XV-101.', goto: 'builder' },
        { id: '7009-6a-18', text: 'Step 18. Fill Tank101 to 500 gallons.', goto: 'builder' },
        { id: '7009-6a-19', text: 'Step 19. Verify that motor control module MTR-102 is operating properly by manipulating SP_D.', goto: 'builder' },
        { id: '7009-6a-20', text: 'Step 20. De-energize (close) XV-101 and verify that the interlock occurs (first-out CND1).', goto: 'builder' },
        { id: '7009-6a-21', text: 'Step 21. Re-open XV-101, reset/start MTR-102, adjust Tank101\'s level to 10 gallons, and verify that the interlock occurs after 4 seconds (first-out CND2).', goto: 'builder' }
      ]
    },
    {
      id: '7009-ch6-opt-xvoption',
      title: 'Optional Workshop – XV-OPTION (pp 256 to 257)',
      objective: 'Create Device Control valve module XV-OPTION from VLVNC-11 with custom 4-state Named Sets for Setpoint (Hold = 0, Flush = 1) and Process Variable (Holding = 0, Flushing = 1), wire to Card 4 Channel 4 / Card 3 Channel 4 (or simulate on CHARMs), and verify in Operate.',
      note: 'In DeltaV Explorer > System Configuration > Setup > Named Sets, copy/paste vlvnc (or mtr2-sp) into a 4-state setpoint Named Set with 0 = Hold and 1 = Flush, and copy/paste vlvnc-pv (or mtr2-pv) into a 4-state PV Named Set with 0 = Holding and 1 = Flushing. Enable C03/CH04 (DI) and C04/CH04 (DO) on CTLR and Download > Control Network (or if using CHARMs, enable SIMULATE_D on DC1). Drag Library > ModuleTemplates > Valves-NormallyClosed > VLVNC-11 onto PLANT_AREA_A, rename to XV-OPTION, open in Control Studio, assign your new Named Sets to DC1 SP_D and PV_D, bind IO_IN_1 / IO_OUT_1 (or SIMULATE_D), Assign To Node (CTLR), Save, and Download. Open XV-OPTION\'s faceplate and command Flush (1 -> Flushing) and Hold (0 -> Holding).',
      steps: [
        { id: '7009-6b-1', text: 'Hint 1. Copy module template VLVNC-11 (Library → ModuleTemplates → Valves-NormallyClosed) to PLANT_AREA_A and rename it XV-OPTION.', goto: 'explorer' },
        { id: '7009-6b-2', text: 'Hint 2. Create two 4-name Named Sets in Explorer → Setup → Named Sets (copy/paste existing sets): Setpoint Hold(0) / Flush(1) and Process Variable Holding(0) / Flushing(1).', goto: 'explorer' },
        { id: '7009-6b-3', text: 'Hint 3. Assign the custom Named Sets to DC1 SP_D and PV_D on XV-OPTION, wire Card 3 Channel 4 (DI) & Card 4 Channel 4 (DO) (or enable SIMULATE_D on CHARMs), assign to CTLR, Save, and Download.', goto: 'studio' },
        { id: '7009-6b-4', text: 'Verify in DeltaV Operate View: open the XV-OPTION faceplate and command Flush(1) → Flushing(1) and Hold(0) → Holding(0).', goto: 'explorer' }
      ]
    }
  ]
}
